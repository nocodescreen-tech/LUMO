import {expect,test} from 'vitest';
import * as XLSX from 'xlsx';
import {analyticsExports,analyticsSourceCurrency,formatAnalyticsAmount} from '../utils/analyticsExport';
import {buildReportHtml} from '../utils/reportPDF';
import {buildStyledWorkbook} from '../utils/styledWorkbook';

const shop='Boutique Démo Tests';
const data={
 periodData:[{date:'2026-12-08',revenue:3125}],
 stockByCategory:[{label:'Accessoires',value:8}],
 topProducts:[{nom:'Stylet',quantite:2,revenu:3125}],
 monthlyRevenue:{labels:['2026-12'],values:[-3125]},
};
test.each([['USD',1.25,'1.25 USD'],['CDF',3125,'3,125 CDF']])('screen, PDF and numeric Excel cells agree in %s', (currency, expected, label)=>{
 const report=analyticsExports(data,'en',currency,2500,'Last 7 days');
 const user={entreprise:{nom:shop,devise:'USD'},preferences:{language:'en',currency}};
 const html=buildReportHtml(report.pdfRows,{title:report.title,subtitle:report.subtitle,user,columns:report.columns,exchangeRate:2500,sourceCurrency:analyticsSourceCurrency})!;
 const doc=new DOMParser().parseFromString(html,'text/html');
 expect(formatAnalyticsAmount(3125,currency,2500,'en')).toBe(label);
 expect(doc.querySelector('tbody tr td:last-child span')?.textContent).toBe(label);
 expect(doc.querySelector('tbody tr:nth-child(2) td:nth-child(3)')?.textContent).toBe('8');
 expect(doc.body.textContent.split(shop)).toHaveLength(2);
 expect(doc.querySelector('.meta')?.textContent).toContain('UTC');
 const excel=XLSX.read(buildStyledWorkbook(XLSX,report.sheets,{company:shop,language:'en'}),{type:'array'});
 expect(excel.SheetNames).toHaveLength(4);
 expect(excel.Sheets['Sales by date']['A6'].v).toBe('08/12/2026');
 expect(excel.Sheets['Sales by date']['B5'].v).toBe(`Revenue (${currency})`);
 expect(excel.Sheets['Sales by date']['B6']).toMatchObject({t:'n',v:expected});
 expect(excel.Sheets['Top products']['C6']).toMatchObject({t:'n',v:expected});
 expect(excel.Sheets['Monthly revenue']['B6']).toMatchObject({t:'n',v:-expected});
 expect(excel.Sheets['Stock by category']['B6']).toMatchObject({t:'n',v:8});
 const values=XLSX.utils.sheet_to_json(excel.Sheets['Sales by date'],{header:1}).flat();
 expect(values.filter(value=>value===shop)).toHaveLength(1);
});
test('empty reports do not invent sales or totals',()=>{
 const report=analyticsExports({},'fr','USD',2500,'7 derniers jours');
 expect(report.pdfRows).toEqual([{section:'',label:'Aucune donnée pour cette période'}]);
 expect(report.sheets.every(s=>s.rows[0].length===1)).toBe(true);
});
