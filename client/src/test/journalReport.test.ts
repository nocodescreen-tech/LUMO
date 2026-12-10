import {expect,test} from 'vitest';
import * as XLSX from 'xlsx';
import {activityJournalReport,stockJournalReport} from '../utils/journalReport';
import {buildReportHtml} from '../utils/reportPDF';
import {buildStyledWorkbook} from '../utils/styledWorkbook';
import {journalDay,journalTimestamp} from '../utils/journalDate';

const date='2026-12-09T23:15:30.000Z';
const shop='Boutique Fictive';
const check = (report: ReturnType<typeof stockJournalReport>,lang:string) => {
 const html=buildReportHtml(report.pdfRows,{title:report.title,subtitle:report.scope,columns:report.columns,user:{entreprise:{nom:shop},preferences:{language:lang}}})!;
 const doc=new DOMParser().parseFromString(html,'text/html');
 const workbook=XLSX.read(buildStyledWorkbook(XLSX,[report.sheet],{company:shop,language:lang}),{type:'array'});
 const sheet=workbook.Sheets[report.sheet.name];
 expect(doc.body.textContent.split(shop)).toHaveLength(2);
 expect(sheet.A1.v).toBe(shop);
 expect(sheet.A3.v).toContain(report.scope);
 expect(sheet.A6.v).toBe('2026-12-10 00:15:30');
 expect(doc.querySelector('tbody tr td')?.textContent).toBe(sheet.A6.v);
 return {doc,sheet,html};
};

test('Kinshasa day boundary is independent of browser timezone',()=>{
 expect(journalDay('2026-12-09T22:59:59.999Z')).toBe('2026-12-09');
 expect(journalDay(date)).toBe('2026-12-10');
 expect(journalTimestamp('invalid')).toBe('');
});

test('activity exports label the current page and omit internal metadata',()=>{
 const record={type:'PRODUIT',description:'<Produit test>',createdAt:date,source:'Private source'};
 const report=activityJournalReport([record],'en',{page:3,date:'2026-12-10',total:43});
 const {doc,sheet,html}=check(report,'en');
 expect(report.scope).toContain('Current page : 3 · 43 total result(s)');
 expect(doc.querySelector('tbody')?.textContent).toContain('<Produit test>');
 expect(html).not.toContain('Private source');
 expect(sheet.E6.v).toBe('System');
});

test('stock quantities remain numeric and missing values are blank',()=>{
 const report=stockJournalReport([{createdAt:date,product:{nom:'Produit fictif'},type:'SORTIE',
  quantite:'-2',ancienStock:'12.5',nouveauStock:null,raison:'=Raison fictive'}],'fr',{});
 const {doc,sheet}=check(report,'fr');
 expect(doc.querySelector('tbody')?.textContent).toContain('Sortie');
 expect(sheet.D6).toMatchObject({t:'n',v:-2});
 expect(sheet.E6).toMatchObject({t:'n',v:12.5});
 expect(sheet.F6?.v??null).toBeNull();
 expect(sheet.G6).toMatchObject({t:'s',v:'=Raison fictive'});
 expect(sheet.G6.f).toBeUndefined();
});
