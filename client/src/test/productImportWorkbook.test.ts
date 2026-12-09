import * as XLSX from 'xlsx';
import {expect,test} from 'vitest';
import {emptyProductImportSheet,reviewSelection} from '../utils/productImportWorkbook';

test.each(['Produits','Products'])('the %s sheet only contains headers, never the example to import', sheetName => {
 const book=XLSX.utils.book_new();
 XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([['Example','000123']]),'Instructions');
 XLSX.utils.book_append_sheet(book,emptyProductImportSheet(XLSX,['Nom','PrixVente','Stock','CodeBarre']),sheetName);
 const roundTrip=XLSX.read(XLSX.write(book,{bookType:'xlsx',type:'array'}),{type:'array'});
 const sheet=roundTrip.Sheets[sheetName];
 expect(XLSX.utils.sheet_to_json(sheet)).toEqual([]);
 expect(XLSX.utils.sheet_to_json(sheet,{header:1})).toEqual([['Nom','PrixVente','Stock','CodeBarre']]);
 expect(roundTrip.Sheets.Instructions.B1).toMatchObject({t:'s',v:'000123'});
 XLSX.utils.sheet_add_aoa(sheet,[['Article fictif',12,3,'000123']],{origin:'A2'});
 expect(XLSX.utils.sheet_to_json(sheet)).toEqual([{Nom:'Article fictif',PrixVente:12,Stock:3,CodeBarre:'000123'}]);
});

test('new previews select nothing and a refresh only preserves lines still eligible',()=>{
 const rows=[{line:2,code:'ready'},{line:3,code:'exists'},{line:4,code:'ready'}];
 expect(reviewSelection(rows)).toEqual([]);
 expect(reviewSelection(rows,[3,4,99])).toEqual([4]);
});
