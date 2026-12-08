export const expiryFilters = ['expired','today','near','soon'] as const;
export type ExpiryFilter = typeof expiryFilters[number];

export function expiryFilter(value: string | null): ExpiryFilter | '' {
  return expiryFilters.find(filter=>filter===value) ?? '';
}

export const expiryNoticeDaysOptions = [7,14,30] as const;
export function expiryNoticeDays(value:unknown){
  return expiryNoticeDaysOptions.find(days=>value===days||value===String(days))??30;
}

const expiryTargets = ['expired','today','near'].map(filter=>'/inventory?tab=lots&expiry='+filter);
const notificationTargets = new Set([
  '/inventory','/inventory?tab=lots',...expiryTargets,...expiryNoticeDaysOptions.map(days=>'/inventory?tab=lots&expiry=near&days='+days),
  '/expense-approvals','/budgets','/receivables','/leave','/access-governance',
]);

export const isNotificationTarget = (path: unknown): path is string =>
  typeof path === 'string' && notificationTargets.has(path);

export function lotExpiryStage(expiry: string | undefined | null, today: string, until: string) {
  if (!expiry) return 'undated';
  if (expiry < today) return 'expired';
  if (expiry === today) return 'today';
  return until && expiry <= until ? 'near' : 'later';
}
