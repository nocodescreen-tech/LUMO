import { describe, expect, it } from 'vitest';
import { posCashTender } from '../utils/posCashTender';

describe('POS cash tender', () => {
  it('explicitly treats a blank field as exact payment', () => {
    expect(posCashTender('', 12.05, 'USD')).toEqual({state:'exact',received:12.05,difference:0});
  });
  it('uses whole francs and rejects underpayment', () => {
    expect(posCashTender('150000', 125000, 'CDF')).toEqual({state:'paid',received:150000,difference:25000});
    expect(posCashTender('124999', 125000, 'CDF')).toMatchObject({state:'short',difference:1});
    expect(posCashTender('150000,50', 125000, 'CDF').state).toBe('invalid');
  });
  it('accepts French decimal input and computes change in cents', () => {
    expect(posCashTender('20,10', 12.35, 'USD')).toEqual({state:'paid',received:20.1,difference:7.75});
    expect(posCashTender('12.34', 12.35, 'USD')).toMatchObject({state:'short',difference:.01});
    expect(posCashTender('12.35', 12.35, 'USD')).toMatchObject({state:'paid',difference:0});
  });
  it('rejects negative, fractional cent and unsupported numeric syntax', () => {
    for (const raw of ['-20','12.345','1e4','NaN','Infinity','1000000000001']) {
      expect(posCashTender(raw, 12.35, 'USD').state).toBe('invalid');
    }
  });
});
