const { convertCurrency, FALLBACK_RATE } = require('./currency');

const normalizeCurrency = (value) => String(value || '').trim().toUpperCase() === 'USD' ? 'USD' : 'CDF';
const paymentKey = (value) => String(value || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const isCreditPayment = (method, status) => ['credit', 'dette'].includes(paymentKey(method)) || ['credit', 'dette'].includes(paymentKey(status));
const isCashPayment = (method) => ['especes', 'cash', 'liquide'].includes(paymentKey(method));
const isRefundedStatus = (status) => paymentKey(status).startsWith('rembours');
const roundMoney = (amount) => Number(amount.toFixed(2));
const saleExchangeRate = (sale, owner) => {
  const selected = sale?.tauxChange ?? owner?.preferences?.exchangeRate ?? FALLBACK_RATE;
  const rate = Number(selected);
  // Older records used 1 as an unconfigured placeholder.
  if (sale && (!Number.isFinite(rate) || rate <= 1)) return saleExchangeRate(null, owner);
  return rate;
};

const lineAmounts = (unit, quantity, currency, rate) => {
  const original = roundMoney(unit * quantity);
  return {
    totalLigneOrigine: original,
    totalLigneCDF: convertCurrency(original, currency, 'CDF', rate),
    totalLigneUSD: convertCurrency(original, currency, 'USD', rate)
  };
};

const cashValueInRegister = (total, saleCurrency, paymentCurrency, registerCurrency, rate) =>
  convertCurrency(convertCurrency(total, saleCurrency, paymentCurrency, rate), paymentCurrency, registerCurrency, rate);

function summarizeRegister(session, sales, currency, owner) {
  let totalSales = 0;
  let cashSales = 0;
  for (const sale of sales) {
    if (isRefundedStatus(sale.statut)) continue;
    const rate = saleExchangeRate(sale, owner);
    const net = Math.max(0, Number(sale.montantTotal || 0) - Number(sale.remise || 0));
    const amount = convertCurrency(net, normalizeCurrency(sale.devise || currency), currency, rate);
    totalSales += amount;
    if (isCashPayment(sale.methodePaiement) && !isCreditPayment(sale.methodePaiement, sale.statut)) {
      const saleCurrency = normalizeCurrency(sale.devise || currency);
      const paidIn = normalizeCurrency(sale.devisePaiement || saleCurrency);
      cashSales += cashValueInRegister(net, saleCurrency, paidIn, currency, rate);
    }
  }
  const totalExpenses = Number(session.totalExpenses || 0);
  return {
    totalSales: roundMoney(totalSales),
    totalExpenses,
    cashSales: roundMoney(cashSales),
    expectedBalance: roundMoney(Number(session.openingBalance || 0) + cashSales - totalExpenses)
  };
}

module.exports = { normalizeCurrency, isCreditPayment, isCashPayment, isRefundedStatus, roundMoney, saleExchangeRate, lineAmounts, cashValueInRegister, summarizeRegister };
