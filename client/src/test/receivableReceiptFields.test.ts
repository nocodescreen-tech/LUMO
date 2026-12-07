import { expect, test } from 'vitest';
import { receivableReceiptFields } from '../utils/receivableReceiptFields';

const sale = { clientId: 4, clientName: 'Client de recette', saleId: 12 };
const payment = { id: 3, createdAt: '2026-12-07T00:00:00Z', amount: '30', currency: 'USD', kind: 'PAYMENT', cashSessionId: 5 };

test('the receipt distinguishes tender and the amount applied to the debt', () => {
  const fields = Object.fromEntries(receivableReceiptFields(sale, {
    ...payment, tenderAmount: '75000', tenderCurrency: 'CDF', tenderRate: '2500',
  }));
  expect(fields['Montant reçu'].replace(/\s/g, '')).toBe('75000CDF');
  expect(fields['Taux (CDF pour 1 USD)'].replace(/\s/g, '')).toBe('2500CDF');
  expect(fields['Montant imputé']).toBe('30 USD');
  expect(fields['Observation']).toBe('');
});
test('an old receipt does not invent a different currency or conversion', () => {
  const fields = Object.fromEntries(receivableReceiptFields(sale, { ...payment, kind: 'DEPOSIT' }));
  expect(fields['Montant reçu']).toBeUndefined();
  expect(fields['Taux (CDF pour 1 USD)']).toBeUndefined();
  expect(fields['Montant imputé']).toBe('30 USD');
  expect(fields['Nature']).toBe('Acompte à la vente');
});
