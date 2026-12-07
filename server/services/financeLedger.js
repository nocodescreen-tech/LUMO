const { createHash, randomUUID } = require('node:crypto');
const Joi = require('joi');
const { Op } = require('sequelize');
const { sequelize } = require('../config/database');
const { CashSession, Client, FinanceEntry, Sale, User } = require('../models');
const { convertCurrency } = require('../utils/currency');
const { normalizeCurrency, roundMoney, saleExchangeRate, isCreditPayment, isRefundedStatus } = require('../utils/saleAccounting');

const fail = (status, message) => Object.assign(new Error(message), { statusCode: status });
const schema = Joi.object({
  amount: Joi.number().positive().max(10000000000000).precision(2).strict().required(),
  currency: Joi.string().valid('USD', 'CDF'),
  method: Joi.string().valid('CASH', 'MOBILE', 'BANK', 'OTHER').required(),
  requestKey: Joi.string().guid({ version: 'uuidv4' }).required(),
  amountExpected: Joi.number().positive().precision(2).strict(),
  label: Joi.string().trim().max(160).required(),
  reference: Joi.string().trim().max(160).allow('').optional(),
  category: Joi.string().trim().max(60).allow('').optional()
});
const isOut = kind => ['EXPENSE', 'CASH_OUT'].includes(kind);
const visible = ({ fingerprint, requestKey, ...entry }) => entry;

async function postEntry(req, kind, data, { clientId = null, saleId = null, legacy = false } = {}) {
  const { value, error } = schema.validate(data);
  if (error) throw fail(400, error.details[0].message);
  if (value.method !== 'OTHER' && !value.currency) throw fail(400, 'Choisissez la devise du paiement.');
  if (value.method === 'OTHER' && !legacy) throw fail(400, 'Choisissez un mode de paiement réel.');
  if (['CASH_IN', 'CASH_OUT'].includes(kind) && value.method !== 'CASH') throw fail(400, 'Utilisez un mouvement en espèces.');
  if (kind === 'EXPENSE' && !value.category) throw fail(400, 'Indiquez la catégorie de la dépense.');
  const userId = req.user.tenantId;
  const fingerprint = createHash('sha256').update(JSON.stringify([
    kind, clientId, saleId, value.amount, value.currency, value.method, value.amountExpected,
    value.label, value.reference || '', value.category || ''
  ])).digest('hex');

  return sequelize.transaction(async transaction => {
    // Same first lock as sale creation and cash closure, so a payment lands in only one session.
    const lock = transaction.LOCK.UPDATE;
    const owner = await User.findByPk(userId, { transaction, lock });
    if (!owner) throw fail(404, 'Boutique introuvable.');
    const previous = await FinanceEntry.findOne({ where: { userId, requestKey: value.requestKey }, transaction });
    if (previous) {
      if (previous.fingerprint !== fingerprint) throw fail(409, 'Ce numéro de demande correspond déjà à un autre mouvement.');
      return { entry: visible(previous.toJSON()), replayed: true };
    }

    const baseCurrency = normalizeCurrency(owner.entreprise?.devise);
    const currency = value.currency || baseCurrency;
    if (currency === 'CDF' && !Number.isInteger(value.amount)) throw fail(400, 'Le montant en CDF doit être entier.');
    const rate = saleExchangeRate(null, owner);
    if (!Number.isFinite(rate) || rate <= 0) throw fail(400, 'Configurez un taux de change valide.');
    const baseAmount = roundMoney(convertCurrency(value.amount, currency, baseCurrency, rate));
    if (!Number.isFinite(baseAmount) || baseAmount <= 0 || baseAmount > 1000000000000000) throw fail(400, 'Le montant converti est hors limites.');
    if (value.amountExpected != null && baseAmount !== value.amountExpected) {
      throw fail(409, 'Le montant converti a changé. Actualisez le taux et réessayez.');
    }

    let session = null;
    if (value.method === 'CASH') {
      session = await CashSession.findOne({ where: { userId, status: 'OPEN' }, transaction });
      if (!session) throw fail(409, 'Ouvrez la caisse pour enregistrer ce mouvement en espèces.');
    }
    let client = null;
    let balanceAfter = null;
    if (kind === 'DEBT_PAYMENT') {
      client = await Client.findOne({ where: { id: clientId, userId }, transaction, lock });
      if (!client) throw fail(404, 'Client introuvable.');
      const balance = roundMoney(Number(client.detteTotale || 0));
      if (baseAmount > balance) throw fail(409, 'Le règlement dépasse le solde dû par le client.');
      if (saleId) {
        const sale = await Sale.findOne({ where: { id: saleId, userId, clientId }, transaction, lock });
        if (!sale || isRefundedStatus(sale.statut) || !isCreditPayment(sale.methodePaiement, sale.statut)) {
          throw fail(404, 'Vente à crédit introuvable pour ce client.');
        }
        const original = convertCurrency(Number(sale.montantTotal) - Number(sale.remise || 0), normalizeCurrency(sale.devise), baseCurrency, saleExchangeRate(sale, owner));
        const allocations = await FinanceEntry.findAll({ where: { userId, saleId, kind }, transaction, attributes: ['baseAmount', 'baseCurrency', 'rate', 'reversalForId'] });
        const allocated = allocations.reduce((sum, row) => sum + (row.reversalForId ? -1 : 1) * convertCurrency(row.baseAmount, row.baseCurrency, baseCurrency, Number(row.rate)), 0);
        if (baseAmount > roundMoney(original - allocated)) throw fail(409, 'Le règlement dépasse le solde de cette vente.');
      }
      balanceAfter = roundMoney(balance - baseAmount);
      await client.update({ detteTotale: balanceAfter }, { transaction });
    }

    const entry = await FinanceEntry.create({
      userId, actorId: req.user.id, kind, method: value.method, amount: value.amount, currency,
      baseAmount, baseCurrency, rate, cashSessionId: session?.id ?? null, clientId, saleId, balanceAfter,
      label: value.label, category: value.category || null, reference: value.reference || null,
      requestKey: value.requestKey, fingerprint
    }, { transaction });
    return { entry: visible(entry.toJSON()), replayed: false };
  });
}

const reverseSchema = Joi.object({
  requestKey: Joi.string().guid({ version: 'uuidv4' }).required(),
  reason: Joi.string().trim().min(3).max(130).required()
});

async function reverseEntry(req, id, data) {
  const { value, error } = reverseSchema.validate(data);
  if (error) throw fail(400, error.details[0].message);
  const userId = req.user.tenantId;
  const fingerprint = createHash('sha256').update(JSON.stringify(['REVERSE', id, value.reason])).digest('hex');
  return sequelize.transaction(async transaction => {
    const lock = transaction.LOCK.UPDATE;
    const owner = await User.findByPk(userId, { transaction, lock });
    if (!owner) throw fail(404, 'Boutique introuvable.');
    const retry = await FinanceEntry.findOne({ where: { userId, requestKey: value.requestKey }, transaction });
    if (retry) {
      if (retry.fingerprint !== fingerprint) throw fail(409, 'Ce numéro de demande correspond à un autre mouvement.');
      return { entry: visible(retry.toJSON()), replayed: true };
    }
    const original = await FinanceEntry.findOne({ where: { userId, id }, transaction, lock });
    if (!original) throw fail(404, 'Mouvement introuvable.');
    if (original.reversalForId) throw fail(409, 'Une contre-écriture ne peut pas être annulée à nouveau.');
    if (await FinanceEntry.count({ where: { userId, reversalForId: id }, transaction })) {
      throw fail(409, 'Ce mouvement a déjà été annulé.');
    }
    const baseCurrency = normalizeCurrency(owner.entreprise?.devise);
    if (baseCurrency !== original.baseCurrency) {
      throw fail(409, 'La devise comptable a changé. Faites valider le rapprochement avant cette annulation.');
    }
    let session = null;
    if (original.method === 'CASH') {
      session = await CashSession.findOne({ where: { userId, status: 'OPEN' }, transaction });
      if (!session) throw fail(409, 'Ouvrez une caisse pour contrepasser un mouvement en espèces.');
    }
    let balanceAfter = null;
    if (original.clientId) {
      const client = await Client.findOne({ where: { id: original.clientId, userId }, transaction, lock });
      if (!client) throw fail(409, 'Client archivé : rapprochement manuel nécessaire.');
      balanceAfter = roundMoney(Number(client.detteTotale || 0) + Number(original.baseAmount));
      await client.update({ detteTotale: balanceAfter }, { transaction });
    }
    const entry = await FinanceEntry.create({
      userId, actorId: req.user.id, kind: original.kind, method: original.method,
      amount: original.amount, currency: original.currency, baseAmount: original.baseAmount,
      baseCurrency, rate: original.rate, clientId: original.clientId, saleId: original.saleId,
      cashSessionId: session?.id ?? null, category: original.category, balanceAfter,
      label: `Annulation #${id} : ${value.reason}`, reference: original.reference,
      requestKey: value.requestKey, fingerprint, reversalForId: id
    }, { transaction });
    return { entry: visible(entry.toJSON()), replayed: false };
  });
}

async function listEntries(userId, where, query) {
  const limit = Math.min(100, Math.max(1, Math.trunc(Number(query.limit) || 50)));
  const cursor = Number(query.before);
  const rows = await FinanceEntry.findAll({
    where: { userId, ...where, ...(Number.isSafeInteger(cursor) && cursor > 0 ? { id: { [Op.lt]: cursor } } : {}) },
    limit: limit + 1, order: [['id', 'DESC']]
  });
  return { entries: rows.slice(0, limit).map(row => visible(row.toJSON())), nextBefore: rows.length > limit ? rows[limit - 1].id : null };
}

function cashAdjustments(entries, currency) {
  return entries.reduce((totals, entry) => {
    const amount = (entry.reversalForId ? -1 : 1) * convertCurrency(entry.baseAmount, entry.baseCurrency, currency, Number(entry.rate));
    if (entry.kind === 'EXPENSE') totals.expenses.push(amount);
    else if (isOut(entry.kind)) totals.withdrawals.push(amount);
    else totals.additions.push(amount);
    return totals;
  }, { additions: [], withdrawals: [], expenses: [] });
}

module.exports = { postEntry, reverseEntry, listEntries, cashAdjustments, fail, randomUUID };
