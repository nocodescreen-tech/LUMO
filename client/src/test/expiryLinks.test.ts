import {expect,test} from 'vitest';
import {expiryFilter,isNotificationTarget,lotExpiryStage} from '../utils/expiryLinks';

test('allows only known internal expiry notification links and keeps old notifications working',()=>{
 for(const value of ['/inventory?tab=lots','/inventory?tab=lots&expiry=expired','/inventory?tab=lots&expiry=today','/inventory?tab=lots&expiry=near'])expect(isNotificationTarget(value)).toBe(true);
 for(const value of ['/inventory?tab=lots&expiry=unknown','/inventory?tab=lots&expiry=today&extra=1','//example.invalid/inventory','https://example.invalid/inventory'])expect(isNotificationTarget(value)).toBe(false);
 expect(expiryFilter('today')).toBe('today');expect(expiryFilter('unknown')).toBe('');
});
test('distinguishes expired, today, future, and undated using the server date',()=>{
 const today='2026-12-08',until='2027-01-07';
 expect(['2026-12-07',today,'2026-12-09',until,'2027-01-08',null].map(date=>lotExpiryStage(date,today,until))).toEqual(['expired','today','near','near','later','undated']);
});
