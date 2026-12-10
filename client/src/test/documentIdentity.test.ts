import {expect,test} from 'vitest';
import {buildInvoiceHtml,buildTicketHtml} from '../utils/printHelpers';
import {buildReportHtml} from '../utils/reportPDF';
import {buildServiceDocument} from '../utils/servicePrint';

const name='Boutique Élan & Cie';
const address='Avenue de la Paix';
const telephone='+243 000 000';
const seller={nom:name,adresse:address,telephone,devise:'CDF'};
const fixture={id:14,createdAt:'2026-12-08T10:00:00.000Z',devise:'CDF',montantTotal:7500,tauxChange:2500,items:[{nom:'Cahier',quantite:1,prixUnitaire:7500}]};
const parse=(html:string)=>new DOMParser().parseFromString(html,'text/html');
const times=(text:string,term:string)=>text.split(term).length-1;

test.each([false,true])('invoice and receipt display one merchant identity (logo: %s)',withLogo=>{
 const owner={entreprise:{...seller,...(withLogo?{logo:'/logo-demo.png'}:{})},preferences:{language:'fr'}};
 for(const html of [buildInvoiceHtml(fixture,owner),buildTicketHtml(fixture,owner,58)]){
  const doc=parse(html),body=doc.body.textContent;
  expect(times(body,name)).toBe(1);
  expect(times(body,address)).toBe(1);
  expect(times(body,telephone)).toBe(1);
  expect(body).toContain('Cahier');
  expect(body).toContain('CDF');
  expect(doc.querySelectorAll('img')).toHaveLength(withLogo?1:0);
 }
});

test('PDF shows the merchant contacts only in the header, and the period once',()=>{
 const html=buildReportHtml([{Produit:'Cahier',Stock:7}],{title:'Rapport des stocks',subtitle:'Décembre 2026',user:{entreprise:seller}});
 expect(html).toBeDefined();
 const doc=parse(html!);
 for(const part of [name,address,telephone,'Décembre 2026'])expect(times(doc.body.textContent,part)).toBe(1);
 expect(doc.title).toBe('Rapport des stocks');
 expect(doc.querySelector('.footer')?.textContent).not.toContain(name);
 expect(doc.querySelector('tbody')?.textContent).toContain('Cahier');
});

test('commercial documents retain the original merchant, with no name repeated in the footer',()=>{
 const doc=document.implementation.createHTMLDocument('');
 buildServiceDocument(doc,{title:'Facture',reference:'FAC-14',company:name,address,phone:telephone,fields:[['Client','Client de recette']],notice:'Mentions'},()=>{});
 expect(times(doc.body.textContent,name)).toBe(1);
 expect(doc.querySelector('footer')?.textContent).not.toContain(name);
});

test('wide PDF reports switch to landscape and repeat the table headings',()=>{
 const columns=Array.from({length:8},(_,i)=>({key:'c'+i,label:'Colonne '+(i+1)}));
 const html=buildReportHtml([{c0:'Article A'},{c0:'Article B'}],{title:'Écritures',subtitle:'Journal filtré',user:{entreprise:seller},columns})!;
 const doc=parse(html);
 expect(html).toContain('size: A4 landscape');
 expect(html).toContain('display: table-header-group');
 expect(doc.querySelectorAll('thead th')).toHaveLength(8);
 expect(doc.querySelector('.meta')?.textContent).toContain('2 ligne(s) exportée(s)');
 expect(times(doc.body.textContent,'Journal filtré')).toBe(1);
 expect(doc.querySelector('.badge')?.textContent).toBe('Rapport interne');
});

test('A4 invoice wraps long identifiers, keeps receipt totals together and omits missing contact details',()=>{
  const longName='REFERENCE-'+ 'X'.repeat(240)+'-FIN';
  const html=buildInvoiceHtml({...fixture,items:[{nom:longName,quantite:1,prixUnitaire:7500}]},{entreprise:{nom:name}});
  const doc=parse(html);
  const css=doc.querySelector('style')?.textContent ?? '';
  expect(css).toContain('size: A4 portrait');
  expect(css).toContain('overflow-wrap: anywhere');
  expect(css).toContain('thead { display: table-header-group; }');
  expect(css).toContain('.total-card, .invoice-footer { break-inside: avoid; }');
  expect(doc.querySelector('tbody')?.textContent).toContain(longName);
  expect(times(doc.body.textContent ?? '', name)).toBe(1);
  expect(doc.body.textContent).not.toMatch(/Adresse de l'entreprise|Téléphone non défini/);
});
