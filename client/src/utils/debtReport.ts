import type {ReportColumn} from './reportPDF';
import {reportNumber,type ReportSheet} from './styledWorkbook';

type Debt = {nom: string; email?: string|null; telephone?: string|null; detteTotale: number|string|null};

export function debtReport(debts: readonly Debt[], source: unknown, lang: string) {
  const en = lang === 'en';
  const L = (fr:string,english:string) => en ? english : fr;
  const declared = String(source ?? '').trim().toUpperCase();
  const currency = declared==='FC' ? 'CDF' : ['USD','CDF'].includes(declared) ? declared : '';
  const title = L('Rapport des dettes clients','Customer debt report');
  const note = currency ? L('Soldes dans la devise comptable de la boutique, sans conversion.','Balances use the store accounting currency, without conversion.')
    : L('Devise comptable non renseignée. Les montants ne sont pas convertis.','Accounting currency is unavailable. Amounts are not converted.');
  const columns: ReportColumn[] = [
    {key:'client',label:L('Client','Customer')},
    {key:'email',label:L('E-mail','Email')},
    {key:'phone',label:L('Téléphone','Phone')},
    {key:'balance',label:L('Dette restante','Outstanding balance'),align:'right'},
    {key:'currency',label:L('Devise','Currency')},
  ];
  const rows = debts.map(d=>{
    const amount=reportNumber(d.detteTotale);
    return {client:d.nom,email:d.email??'',phone:d.telephone??'',
      balance:typeof amount==='number'||(typeof amount==='string'&&/^\d+(\.\d+)?$/.test(amount))?amount:null,currency};
  });
  const locale = en ? 'en-GB' : 'fr-FR';
  const pdfRows=rows.map(row=>({...row,balance:typeof row.balance==='number'
    ? row.balance.toLocaleString(locale,{maximumFractionDigits:2}) : row.balance}));
  const sheet:ReportSheet = {name:L('Dettes','Debts'),title,scope:note,headers:columns.map(c=>c.label),
    rows:rows.map(row=>columns.map(c=>row[c.key as keyof typeof row]))};
  return {title,note,columns,pdfRows,sheet};
}
