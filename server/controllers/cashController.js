const { CashSession, Sale, FinanceEntry, User } = require('../models');
const { Op } = require('sequelize');
const { sequelize } = require('../config/database');
const { logActivite } = require('./activiteController');
const { sendResponse } = require('../utils/response');
const { normalizeCurrency, roundMoney, summarizeRegister } = require('../utils/saleAccounting');

const { cashAdjustments } = require('../services/financeLedger');

const parseBalance = (value) => {
    if (value === undefined || value === null || value === '') return undefined;
    if (typeof value !== 'number' && typeof value !== 'string') return NaN;
    const number = Number(value);
    return number >= 0 && Number.isFinite(number) ? number : NaN;
};

async function registerTotals(session, owner, end, transaction) {
    const currency = normalizeCurrency(owner?.entreprise?.devise);
    const sales = await Sale.findAll({
        where: { userId: session.userId, createdAt: { [Op.between]: [session.openingTime, end] } },
        attributes: ['montantTotal', 'remise', 'devise', 'devisePaiement', 'tauxChange', 'methodePaiement', 'statut'],
        transaction
    });
    const rows = await FinanceEntry.findAll({
        where: { userId: session.userId, cashSessionId: session.id }, transaction,
        attributes: ['kind', 'baseAmount', 'baseCurrency', 'rate', 'reversalForId']
    });
    const sum = values => roundMoney(values.reduce((a, b) => a + Number(b), 0));
    const adjustments = cashAdjustments(rows, currency);
    const ledgerExpenses = sum(adjustments.expenses);
    // An open session only stores the pre-existing expense total. Closed sessions
    // use the persisted snapshot and are not recomputed from new settings.
    const ordinary = summarizeRegister(session, sales, currency, owner);
    return {
        ...ordinary, currency, totalExpenses: roundMoney(ordinary.totalExpenses + ledgerExpenses),
        additionalCash: sum(adjustments.additions), withdrawnCash: sum(adjustments.withdrawals),
        expectedBalance: roundMoney(ordinary.expectedBalance + sum(adjustments.additions) - sum(adjustments.withdrawals) - ledgerExpenses)
    };
}

exports.getCurrentSession = async (req, res, next) => {
    try {
        const userId = req.user.tenantId;
        const result = await sequelize.transaction(async (transaction) => {
            const owner = await User.findByPk(userId, { transaction, lock: transaction.LOCK.SHARE });
            const session = await CashSession.findOne({ where: { userId, status: 'OPEN' }, transaction });
            if (!session) return null;
            return { ...session.toJSON(), ...await registerTotals(session, owner, new Date(), transaction) };
        });
        return res.status(200).json(result);
    } catch (error) {
        return next(error);
    }
};

exports.openSession = async (req, res, next) => {
    try {
        const userId = req.user.tenantId;
        const openingBalance = parseBalance(req.body.openingBalance);
        if (Number.isNaN(openingBalance)) return res.status(400).json({ message: "Fonds de caisse invalide." });
        const result = await sequelize.transaction(async (transaction) => {
            await User.findByPk(userId, { transaction, lock: transaction.LOCK.UPDATE });
            const existing = await CashSession.findOne({ where: { userId, status: 'OPEN' }, transaction });
            if (existing) return { session: existing, created: false };
            const session = await CashSession.create({
                userId, openingBalance: openingBalance ?? 0, expectedBalance: openingBalance ?? 0,
                note: req.body.note, status: 'OPEN'
            }, { transaction });
            return { session, created: true };
        });
        if (result.created) await logActivite(req.user.id, 'CAISSE', `Ouverture de caisse #${result.session.id}`, 'Caisse', userId);
        return sendResponse(res, result.created ? 201 : 200, result.session, result.created ? 'Caisse ouverte' : 'Session déjà ouverte');
    } catch (error) {
        return next(error);
    }
};

exports.closeSession = async (req, res, next) => {
    try {
        const userId = req.user.tenantId;
        const closingBalance = parseBalance(req.body?.closingBalance);
        if (Number.isNaN(closingBalance)) return res.status(400).json({ message: "Solde compté invalide." });
        const result = await sequelize.transaction(async (transaction) => {
            const owner = await User.findByPk(userId, { transaction, lock: transaction.LOCK.UPDATE });
            const session = await CashSession.findOne({ where: { userId, status: 'OPEN' }, transaction });
            if (!session) return null;
            const closingTime = new Date();
            const totals = await registerTotals(session, owner, closingTime, transaction);
            const { expectedBalance, totalSales, totalExpenses } = totals;
            await session.update({
                closingTime, closingBalance: closingBalance ?? expectedBalance, expectedBalance, totalSales, totalExpenses,
                status: 'CLOSED', note: req.body?.note ?? session.note
            }, { transaction });
            return { ...session.toJSON(), ...totals };
        });
        if (!result) return res.status(404).json({ message: "Aucune session ouverte trouvée." });
        await logActivite(req.user.id, 'CAISSE', `Fermeture de caisse #${result.id} : ${result.closingBalance} ${result.currency}`, 'Caisse', userId);
        return res.status(200).json(result);
    } catch (error) {
        return next(error);
    }
};

exports.getSessions = async (req, res, next) => {
    try {
        const userId = req.user.tenantId;
        const sessions = await CashSession.findAll({
            where: { userId },
            order: [['createdAt', 'DESC']],
            limit: 50
        });
        const { sendResponse } = require('../utils/response');
        sendResponse(res, 200, sessions, 'Historique des sessions récupéré');
    } catch (error) {
        next(error);
    }
};

exports.deleteSession = async (req, res, next) => {
    try {
        const userId = req.user.tenantId;
        const { id } = req.params;
        
        const session = await CashSession.findOne({
            where: { id, userId }
        });

        if (!session) {
            const { sendResponse } = require('../utils/response');
            return sendResponse(res, 404, null, 'Session introuvable');
        }

        if (session.status === 'OPEN' || await FinanceEntry.count({ where: { userId, cashSessionId: session.id } })) {
            return sendResponse(res, 409, null, 'Impossible de supprimer une caisse ouverte ou liée à un journal.');
        }

        await session.destroy();
        
        const { sendResponse } = require('../utils/response');
        sendResponse(res, 200, null, 'Session supprimée avec succès');
    } catch (error) {
        next(error);
    }
};
