import type {ReportColumn} from './reportPDF';
import {reportNumber,type ReportSheet} from './styledWorkbook';
import {journalTimestamp} from './journalDate';

type Text = string | number | null | undefined;
type ActivityRow = {description?:string; type?:string; module?:string; userNom?:string; createdAt?:unknown};
type StockRow = {createdAt?:unknown; product?:{nom?:string}|null; type?:string; quantite?:Text; ancienStock?:Text; nouveauStock?:Text; raison?:string};
type Scope = {page:number; date?:string; total?:number} | {date?:string};
const text = (v: unknown) => typeof v === 'string' ? v : '';
const quantity = (value: Text) => {
  const parsed = reportNumber(value);
  return typeof parsed === 'number' || (typeof parsed === 'string' && /^[+-]?\d+(\.\d+)?$/.test(parsed)) ? parsed : null;
};
const makeReport = (kind:'activities'|'stock', language:string, selection:Scope, rows: Text[][]) => {
  const en = language==='en';
  const L = (fr:string, english:string) => en ? english : fr;
  const name = kind==='activities' ? L('Activités','Activities') : L('Mouvements','Movements');
  const title = kind==='activities' ? L('Journal des activités','Activity log') : L('Mouvements de stock','Stock movements');
  const scope = [
    'page' in selection ? L('Page affichée','Current page') + ' : ' + selection.page +
      (typeof selection.total==='number' ? ' · '+selection.total+' '+L('résultat(s) au total','total result(s)') : '')
      : L('Mouvements filtrés chargés','Loaded matching movements'),
    selection.date,
  ].filter(Boolean).join(' · ');
  const columns: ReportColumn[] = [{key:'timestamp',label:L('Date et heure (Kinshasa)','Date and time (Kinshasa)')}];
  if(kind==='activities') columns.push(
    {key:'kind',label:L('Type','Type')},{key:'description',label:'Description'},
    {key:'area',label:'Module'},{key:'operator',label:L('Utilisateur','User')});
  else columns.push({key:'product',label:L('Produit','Product')},{key:'kind',label:L('Type','Type')},
    {key:'quantity',label:L('Quantité','Quantity'),align:'right'},
    {key:'before',label:L('Stock avant','Stock before'),align:'right'},
    {key:'after',label:L('Stock après','Stock after'),align:'right'},{key:'reason',label:L('Raison','Reason')});
  const sheet:ReportSheet = {name,title,scope,headers:columns.map(c=>c.label),rows};
  const pdfRows = rows.map(row=>Object.fromEntries(columns.map((c,i)=>[c.key,row[i]])));
  return {title,scope,columns,sheet,pdfRows};
};

export function activityJournalReport(items:readonly ActivityRow[],language:string,scope:Scope) {
  const system = language==='en' ? 'System' : 'Système';
  return makeReport('activities',language,scope,items.map(a=>[
    journalTimestamp(a.createdAt), text(a.type),text(a.description),text(a.module)||system,text(a.userNom)||system,
  ]));
}

export function stockJournalReport(items:readonly StockRow[],language:string,scope:Scope) {
  const labels:Record<string,string> = language==='en' ?
    {ENTREE:'Entry',SORTIE:'Exit',AJUSTEMENT:'Adjustment'} : {ENTREE:'Entrée',SORTIE:'Sortie',AJUSTEMENT:'Ajustement'};
  return makeReport('stock',language,scope,items.map(m=>[
    journalTimestamp(m.createdAt),text(m.product?.nom),Object.hasOwn(labels,text(m.type))?labels[text(m.type)]:text(m.type),
    quantity(m.quantite),quantity(m.ancienStock),quantity(m.nouveauStock),text(m.raison),
  ]));
}
