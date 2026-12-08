// Compare amounts in whole francs or cents, not floating point differences.
export function posCashTender(raw: string, total: number, currency: string) {
  const usd = currency === 'USD';
  const factor = usd ? 100 : 1;
  const normalized = raw.trim().replace(',', '.');
  const valid = usd ? /^\d+(?:\.\d{1,2})?$/.test(normalized) : /^\d+$/.test(normalized);
  if (!normalized) return { state: 'exact' as const, received: total, difference: 0 };
  const received = Number(normalized);
  if (!valid || received > 1e12) return { state: 'invalid' as const, received: 0, difference: 0 };
  const delta = Math.round(received * factor) - Math.round(total * factor);
  return {state: delta < 0 ? 'short' as const : 'paid' as const, received, difference: Math.abs(delta) / factor};
}
