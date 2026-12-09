import { normalizeAmount } from './currencyHelpers';

export type InvoiceCurrency = 'CDF' | 'USD';
export const validPurchaseRate = (rate: unknown) => {
    const parsed = Number(rate);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
};

export const invoiceCurrency = (currency: unknown): InvoiceCurrency | null =>
    currency === 'USD' ? 'USD' : currency === 'CDF' || currency === 'FC' ? 'CDF' : null;

export const purchaseAmount = (value: unknown, from: InvoiceCurrency | null, to: InvoiceCurrency, rate: number | null) => {
    if (!from || value == null || value === '' || (typeof value !== 'string' && typeof value !== 'number')) return null;
    const amount = Number(value);
    if (!Number.isFinite(amount) || amount < 0) return null;
    if (from !== to && rate === null) return null;
    return normalizeAmount(amount, from, to, rate ?? 0);
};
