import {expect,test} from 'vitest';
import * as XLSX from 'xlsx';
import {contactDirectoryReport} from '../utils/contactDirectoryReport';
import {buildReportHtml} from '../utils/reportPDF';
import {buildStyledWorkbook} from '../utils/styledWorkbook';

const shop = 'Boutique fictive & associés';
const contact = {
  id: 991, nom: 'Contact <Démo>', telephone: '000142', email: 'demo@example.invalid',
  adresse: '=ADRESSE TEST', categorie: 'Informatique', entrepriseId: 913, detteTotale: 90000, noteInterne: 'Ne jamais imprimer',
};

test.each([['clients','fr','Clients',4],['suppliers','en','Suppliers',5]] as const)(
  'exports only directory fields for %s in both formats', (kind, lang, tab, size) => {
    const report = contactDirectoryReport(kind,[contact],2,lang);
    const html = buildReportHtml(report.pdfRows,{title:report.title,subtitle:report.scope,columns:report.columns,
      user:{entreprise:{nom:shop},preferences:{language:lang}}})!;
    const doc = new DOMParser().parseFromString(html,'text/html');
    const cells = Array.from(doc.querySelectorAll('tbody td'),node=>node.textContent);
    expect(cells).toEqual(report.sheet.rows[0]);
    expect(cells).toHaveLength(size);
    expect(cells[0]).toBe('Contact <Démo>');
    expect(doc.body.textContent.split(shop)).toHaveLength(2);
    expect(doc.querySelector('.meta')?.textContent).toContain(report.scope);
    expect(html).not.toMatch(/noteInterne|entrepriseId|90000|Ne jamais imprimer/);
    const workbook=XLSX.read(buildStyledWorkbook(XLSX,[report.sheet],{company:shop,language:lang}),{type:'array'});
    const ws=workbook.Sheets[tab];
    expect(XLSX.utils.sheet_to_json(ws,{header:1}).flat().filter(v=>v===shop)).toHaveLength(1);
    expect(ws.B6).toMatchObject({t:'s',v:'000142'});
    expect(ws.D6).toMatchObject({t:'s',v:'=ADRESSE TEST'});
    expect(ws.D6.f).toBeUndefined();
    expect(ws.E6?.v).toBe(kind==='suppliers' ? 'Informatique' : undefined);
    expect(ws.A3.v).toContain(report.scope);
  }
);

test('missing or malformed contact fields are left blank', () => {
  const report=contactDirectoryReport('clients',[{nom:'Démo',telephone:undefined,email:{internal:true}}],1,'fr');
  expect(report.sheet.rows[0]).toEqual(['Démo','','','']);
});
