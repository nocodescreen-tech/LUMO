import {describe,expect,it} from 'vitest';
import {effectiveFlags,moduleEnabled} from './workspaceModulePreferences';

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

test('bar is opt-in even on a legacy workspace',()=>{expect(moduleEnabled(null,'bar')).toBe(false);expect(moduleEnabled([],'bar')).toBe(false);expect(moduleEnabled(['bar','pos'],'bar')).toBe(true);});
