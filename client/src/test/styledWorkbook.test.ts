import {expect,test} from 'vitest';
import * as X from 'xlsx';
import {buildStyledWorkbook,reportNumber} from '../utils/styledWorkbook';

test('exports a styled, filterable XLSX with typed numbers and no injected formulas',()=>{
 const day=new Date('2026-12-08T10:15:00.000Z');
 const bytes=buildStyledWorkbook(X,[
  {name:'Ventes / CDF',title:'Ventes enregistrées',scope:'Magasin principal',headers:['Date','Libellé','Montant','Devise'],rows:[
   [day,'=SUM(A1:A4)',reportNumber('12500.50'),'CDF'],
   [day,'Solde exceptionnel',reportNumber('9999999999999999.01'),'USD'],
   [day,'Sans montant',reportNumber(''),'USD']
  ]},
  {name:'ventes   CDF',headers:['Périmètre'],rows:[]}
 ],{company:'Boutique Élan',createdAt:day});
 const workbook=X.read(bytes,{type:'array',cellDates:true,cellStyles:true});
 expect(workbook.SheetNames).toEqual(['Ventes   CDF','ventes   CDF 2']);
 const sheet=workbook.Sheets[workbook.SheetNames[0]];
 expect(sheet.A1.v).toBe('Boutique Élan');
 expect(sheet.A2.v).toBe('Ventes enregistrées');
 expect(sheet.A3.v).toContain('Magasin principal');
 expect(sheet.A5.v).toBe('Date');
 expect(sheet.A6.w).toBe("2026-12-08 10:15 UTC");
 expect(sheet.B6).toMatchObject({t:'s',v:'=SUM(A1:A4)'});
 expect(sheet.B6.f).toBeUndefined();
 expect(sheet.C6).toMatchObject({t:'n',v:12500.5});
 expect(sheet.C7).toMatchObject({t:'s',v:'9999999999999999.01'});
 expect(sheet.C8).toBeUndefined();
 const zip=X.CFB.read(bytes,{type:'array'});
 const get=(f:string)=>new TextDecoder().decode(new Uint8Array(X.CFB.find(zip,f).content));
 const xml=get('/xl/worksheets/sheet1.xml');
 expect(xml).toContain('ySplit="5" topLeftCell="A6"');
 expect(xml).toContain('<autoFilter ref="A5:D8"');
 expect(xml).toMatch(/<c r="C6" s="7">/);
 expect(xml).toMatch(/<c r="C7"[^>]+s="6">/);
 expect(get('/xl/styles.xml')).toContain('FFA9471B');
});
