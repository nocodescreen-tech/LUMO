export type TicketFormat = 58 | 80;
const key = 'lumo.ticket-format.v1';

export function readTicketFormat(): TicketFormat {
  try { return localStorage.getItem(key) === '58' ? 58 : 80; }
  catch { return 80; }
}
export function writeTicketFormat(format: TicketFormat): boolean {
  try { localStorage.setItem(key, String(format)); return true; }
  catch { return false; }
}
