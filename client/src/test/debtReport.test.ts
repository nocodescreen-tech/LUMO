import {expect,test} from 'vitest';
import * as XLSX from 'xlsx';
import {debtReport} from '../utils/debtReport';
import {buildReportHtml} from '../utils/reportPDF';
import {buildStyledWorkbook} from '../utils/styledWorkbook';

const shop='Boutique Démo & associés';
const row={nom:'Client fictif',detteTotale:'12.50',telephone:'000142'};

test.each([['USD','USD',12.5],['FC','CDF',12.5]])('PDF and Excel retain original currency %s', (source,currency,amount)=>{
 const report=debtReport([row],source,'en');
 const user={entreprise:{nom:shop,devise:source},preferences:{language:'en',currency:currency==='USD'?'CDF':'USD'}};
 const html=buildReportHtml(report.pdfRows,{title:report.title,user,columns:report.columns,footerNote:report.note})!;
 const dom=new DOMParser().parseFromString(html,'text/html');
 expect(dom.body.textContent.split(shop)).toHaveLength(2);
 expect(dom.querySelector('tbody tr')?.textContent).toContain('12.5');
 expect(dom.querySelector('tbody td:last-child')?.textContent).toBe(currency);
 expect(dom.querySelector('tbody')?.textContent).not.toContain('≈');
 const excel=XLSX.read(buildStyledWorkbook(XLSX,[report.sheet],{company:shop,language:'en'}),{type:'array'});
 const sheet=excel.Sheets.Debts;
 expect(sheet.C6).toMatchObject({t:'s',v:'000142'});
 expect(sheet.D6).toMatchObject({t:'n',v:amount});
 expect(sheet.E6).toMatchObject({t:'s',v:currency});
 expect(XLSX.utils.sheet_to_json(sheet,{header:1}).flat().filter(v=>v===shop)).toHaveLength(1);
});

test('missing and unexpected currencies are not invented and invalid balances remain empty',()=>{
 const report=debtReport([{...row,detteTotale:'invalide'}],'EUR','fr');
 expect(report.pdfRows[0]).toMatchObject({balance:null,currency:''});
 expect(report.note).toContain('non renseignée');
 expect(report.sheet.rows[0].slice(-2)).toEqual([null,'']);
});
