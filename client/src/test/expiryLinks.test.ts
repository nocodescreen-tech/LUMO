import {expect,test} from 'vitest';
import {expiryFilter,expiryNoticeDays,isNotificationTarget,lotExpiryStage} from '../utils/expiryLinks';

test('allows only known internal expiry notification links and keeps old notifications working',()=>{
 for(const value of ['/inventory?tab=lots','/inventory?tab=lots&expiry=expired','/inventory?tab=lots&expiry=today','/inventory?tab=lots&expiry=near','/inventory?tab=lots&expiry=near&days=7','/inventory?tab=lots&expiry=near&days=14'])expect(isNotificationTarget(value)).toBe(true);
 for(const value of ['/inventory?tab=lots&expiry=unknown','/inventory?tab=lots&expiry=today&extra=1','/inventory?tab=lots&expiry=near&days=07','/inventory?tab=lots&expiry=near&days=7&days=14','/inventory?tab=lots&expiry=today&days=7','//example.invalid/inventory','https://example.invalid/inventory'])expect(isNotificationTarget(value)).toBe(false);
 expect(['7','14','30','07','21',null].map(expiryNoticeDays)).toEqual([7,14,30,30,30,30]);
 expect(expiryFilter('today')).toBe('today');expect(expiryFilter('unknown')).toBe('');
});
test('distinguishes expired, today, future, and undated using the server date',()=>{
 const today='2026-12-08',until='2027-01-07';
 expect(['2026-12-07',today,'2026-12-09',until,'2027-01-08',null].map(date=>lotExpiryStage(date,today,until))).toEqual(['expired','today','near','near','later','undated']);
});
