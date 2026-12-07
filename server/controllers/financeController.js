const { CashSession } = require('../models');
const { sendResponse } = require('../utils/response');
const { postEntry, reverseEntry, listEntries, randomUUID, fail } = require('../services/financeLedger');

const sendEntry = (res, result) => sendResponse(res, result.replayed ? 200 : 201, result.entry,
  result.replayed ? 'Mouvement déjà enregistré.' : 'Mouvement enregistré.');

exports.createCashMovement = async (req, res, next) => {
  try {
    const { kind, ...data } = req.body || {};
    if (!['CASH_IN', 'CASH_OUT'].includes(kind)) throw fail(400, 'Sens du mouvement invalide.');
    return sendEntry(res, await postEntry(req, kind, data));
  } catch (error) { return next(error); }
};

exports.getCashJournal = async (req, res, next) => {
  try {
    const userId = req.user.tenantId;
    const where = { userId, ...(req.query.sessionId ? { id: req.query.sessionId } : { status: 'OPEN' }) };
    if (req.query.sessionId && !/^\d+$/.test(req.query.sessionId)) throw fail(400, 'Session invalide.');
    const session = await CashSession.findOne({ where, attributes: ['id'] });
    if (!session) return sendResponse(res, 200, { entries: [], nextBefore: null });
    return sendResponse(res, 200, await listEntries(userId, { cashSessionId: session.id }, req.query));
  } catch (error) { return next(error); }
};

exports.createExpense = async (req, res, next) => {
  try { return sendEntry(res, await postEntry(req, 'EXPENSE', req.body)); }
  catch (error) { return next(error); }
};

exports.getExpenses = async (req, res, next) => {
  try { return sendResponse(res, 200, await listEntries(req.user.tenantId, { kind: 'EXPENSE' }, req.query)); }
  catch (error) { return next(error); }
};

exports.settleDebt = async (req, res, next) => {
  try {
    if (!/^\d+$/.test(req.params.id)) throw fail(400, 'Client invalide.');
    const { montant, saleId, ...data } = req.body || {};
    if (saleId != null && (!Number.isSafeInteger(saleId) || saleId <= 0)) throw fail(400, 'Vente invalide.');
    const legacy = data.method == null && data.requestKey == null && data.currency == null;
    // Older clients can still post a store-currency balance payment; never guess that it was cash.
    const payment = legacy
      ? { amount: Number(montant), label: 'Règlement (ancien client)', method: 'OTHER', requestKey: randomUUID() }
      : { amount: montant, label: 'Règlement client', ...data };
    return sendEntry(res, await postEntry(req, 'DEBT_PAYMENT', payment, { clientId: Number(req.params.id), saleId: saleId ?? null, legacy }));
  } catch (error) { return next(error); }
};

exports.getDebtPayments = async (req, res, next) => {
  try {
    if (!/^\d+$/.test(req.params.id)) throw fail(400, 'Client invalide.');
    return sendResponse(res, 200, await listEntries(req.user.tenantId, { clientId: Number(req.params.id), kind: 'DEBT_PAYMENT' }, req.query));
  } catch (error) { return next(error); }
};


exports.reverseMovement = async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1 || id > 2147483647) throw fail(400, 'Mouvement invalide.');
    return sendEntry(res, await reverseEntry(req, id, req.body));
  } catch (error) { return next(error); }
};
