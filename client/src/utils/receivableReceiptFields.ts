type Amount = number | string;
export type PaymentReceipt = {
  id: number;
  createdAt: string;
  amount: Amount;
  currency: string;
  tenderAmount?: Amount;
  tenderCurrency?: string;
  tenderRate?: Amount;
  kind: string;
  cashSessionId: number;
  note?: string | null;
};
type ReceiptSale = { clientName?: string; clientId: number; saleId: number };
const format = (n: Amount, currency: string) =>
  Number(n).toLocaleString('fr-FR', { maximumFractionDigits: 2 }) + ' ' + currency;

export function receivableReceiptFields(sale: ReceiptSale, payment: PaymentReceipt): [string, string][] {
  const fields: [string, string][] = [
    ['Client', sale.clientName || '#' + sale.clientId],
    ['Vente', '#' + sale.saleId],
    ['Date', new Date(payment.createdAt).toLocaleString('fr-FR')],
  ];
  if (payment.tenderCurrency && payment.tenderAmount != null) {
    fields.push(['Montant reçu', format(payment.tenderAmount, payment.tenderCurrency)]);
    if (payment.tenderCurrency !== payment.currency && payment.tenderRate != null) {
      fields.push(['Taux (CDF pour 1 USD)', format(payment.tenderRate, 'CDF')]);
    }
  }
  fields.push(
    ['Montant imputé', format(payment.amount, payment.currency)],
    ['Nature', payment.kind === 'DEPOSIT' ? 'Acompte à la vente' : 'Règlement de créance'],
    ['Caisse', '#' + payment.cashSessionId],
    ['Observation', payment.note ?? ''],
  );
  return fields;
}
