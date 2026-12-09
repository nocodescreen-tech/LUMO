import { describe, expect, it, vi } from 'vitest';
vi.mock('../store/useAuthStore', () => ({ useAuthStore: {} }));
import { invoiceCurrency, purchaseAmount, validPurchaseRate } from './purchaseCurrency';

describe('purchase invoice currency', () => {
    it('converts CDF catalog cost into USD without relabeling the amount', () => {
        expect(purchaseAmount('4000', 'CDF', 'USD', 2500)).toBe(1.6);
        expect(purchaseAmount(4000, 'CDF', 'USD', 2800)).toBe(1.43);
    });
    it('converts USD catalog cost into CDF and keeps native values intact', () => {
        expect(purchaseAmount(4, 'USD', 'CDF', 2500)).toBe(10000);
        expect(purchaseAmount(4000, 'CDF', 'CDF', 2500)).toBe(4000);
        expect(purchaseAmount('4.25', 'USD', 'USD', null)).toBe(4.25);
    });
    it('refuses to invent a currency, price, or rate', () => {
        expect(invoiceCurrency('FC')).toBe('CDF');
        expect(invoiceCurrency('ZAR')).toBeNull();
        expect(purchaseAmount(4000, 'CDF', 'USD', null)).toBeNull();
        expect(purchaseAmount('', 'CDF', 'CDF', 2500)).toBeNull();
        expect(purchaseAmount(4000, null, 'CDF', 2500)).toBeNull();
        expect(validPurchaseRate(0)).toBeNull();
    });
});
