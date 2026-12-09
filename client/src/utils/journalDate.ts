export const JOURNAL_TIME_ZONE = 'Africa/Kinshasa';
const dayParts = new Intl.DateTimeFormat('en-CA', {timeZone:JOURNAL_TIME_ZONE,year:'numeric',month:'2-digit',day:'2-digit'});
const asDate = (value: unknown) => {
  if (!(typeof value === 'string' || value instanceof Date)) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
};

export function journalDay(value: unknown) {
  const date = asDate(value);
  return date ? dayParts.formatToParts(date).filter(part=>['year','month','day'].includes(part.type)).map(part=>part.value).join('-') : '';
}

export function journalTimestamp(value: unknown) {
  const date = asDate(value);
  if (!date) return '';
  const time = new Intl.DateTimeFormat('en-GB',{timeZone:JOURNAL_TIME_ZONE,hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(date);
  return journalDay(date) + ' ' + time;
}
