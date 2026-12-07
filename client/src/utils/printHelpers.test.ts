import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { generateDebtReceipt, generateTicket } from './printHelpers';

const sale = {
  id: 12, devise: 'CDF', devisePaiement: 'USD', tauxChange: 2500,
  montantTotal: 25000, montantRecu: 15, methodePaiement: 'Espèces',
  createdAt: '2026-12-07T10:00:00Z',
  articles: [{ nom: 'Produit', prixUnitaire: 25000, quantite: 1 }]
};

function receipt() {
  return document.querySelector('iframe')?.contentDocument?.body.textContent?.replace(/\s+/g, ' ').trim();
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  document.querySelectorAll('iframe').forEach(frame => frame.remove());
  vi.clearAllTimers();
  vi.useRealTimers();
});

describe('reçu de caisse', () => {
  it('imprime le total en CDF, le reçu et la monnaie en USD', () => {
    generateTicket(sale, { preferences: { language: 'fr' } });
    expect(receipt()).toMatch(/TOTAL\s+25\D?000 CDF/);
    expect(receipt()).toMatch(/Montant reçu\s*15 USD/);
    expect(receipt()).toMatch(/Monnaie à rendre\s*5 USD/);
  });

  it('ne présente pas un crédit ni un remboursement comme des espèces reçues', () => {
    generateTicket({ ...sale, methodePaiement: 'Crédit', statut: 'Dette', montantRecu: 0 });
    expect(receipt()).toContain('Crédit');
    expect(receipt()).not.toContain('Montant reçu');
    document.querySelectorAll('iframe').forEach(frame => frame.remove());
    generateTicket({ ...sale, statut: 'Remboursée' });
    expect(receipt()).toContain('REMBOURSÉ');
    expect(receipt()).not.toContain('Monnaie à rendre');
  });
});


it('imprime le montant versé, le montant imputé et le solde avec les devises distinctes', () => {
  generateDebtReceipt({
    id: 17, kind: 'DEBT_PAYMENT', method: 'CASH', label: 'Règlement client',
    amount: 75000, currency: 'CDF', baseAmount: 30, baseCurrency: 'USD', balanceAfter: 20,
    createdAt: '2026-12-07T10:00:00Z', saleId: 8, reference: 'T-100'
  }, 'Client Test', { preferences: { language: 'fr' } });
  expect(receipt()).toMatch(/Montant versé\s*75\D?000 CDF/);
  expect(receipt()).toMatch(/Montant imputé\s*30 USD/);
  expect(receipt()).toMatch(/Solde restant après règlement\s*20 USD/);
  expect(receipt()).toMatch(/Vente\s*#8/);
});
