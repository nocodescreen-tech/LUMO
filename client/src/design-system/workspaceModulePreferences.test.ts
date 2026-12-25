import {describe,expect,it} from 'vitest';
import {effectiveFlags,moduleEnabled,isBarBusiness} from './workspaceModulePreferences';

describe('workspace module display',()=>{
 it('keeps defaults for former profiles until an owner saves a plan',()=>{
  expect(moduleEnabled(null,'pos')).toBe(true);
  expect(moduleEnabled([],'pos')).toBe(false);
  expect(moduleEnabled(['purchases'],'purchases')).toBe(true);
 });
 it('does not alter the cashier or credit policy while applying optional display flags',()=>{
  expect(effectiveFlags(['cash','debts','ai','barcode'],['analytics'])).toEqual(['cash','debts','analytics']);
  expect(effectiveFlags(['cash','barcode'],null)).toEqual(['cash','barcode']);
 });
});

test('Bar is an immutable business type, not an optional legacy module',()=>{expect(moduleEnabled(null,'bar')).toBe(false);expect(moduleEnabled(['bar','pos'],'bar')).toBe(false);expect(isBarBusiness('bar')).toBe(true);expect(isBarBusiness('commerce-general')).toBe(false);expect(isBarBusiness('Boutique')).toBe(false);});
