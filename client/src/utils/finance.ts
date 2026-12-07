export type FinanceEntry = {
  id: number; kind: string; method: string; amount: string | number; currency: string;
  baseAmount: string | number; baseCurrency: string; balanceAfter?: string | number;
  label: string; category?: string; reference?: string; saleId?: number; reversalForId?: number; createdAt: string;
};

export const financeMoney = (amount: string | number, currency: string) =>
  `${Number(amount).toLocaleString(undefined, { maximumFractionDigits: currency === 'USD' ? 2 : 0 })} ${currency}`;

export const financeKey = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
};
