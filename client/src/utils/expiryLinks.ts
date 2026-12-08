export const expiryFilters = ['expired','today','near','soon'] as const;
export type ExpiryFilter = typeof expiryFilters[number];

export function expiryFilter(value: string | null): ExpiryFilter | '' {
  return expiryFilters.find(filter=>filter===value) ?? '';
}

const expiryTargets = ['expired','today','near'].map(filter=>'/inventory?tab=lots&expiry='+filter);
const notificationTargets = new Set([
  '/inventory','/inventory?tab=lots',...expiryTargets,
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
