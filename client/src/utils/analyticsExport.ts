import {normalizeAmount, formatCurrencyAmount} from './currencyHelpers';
import type {ReportColumn} from './reportPDF';
import type {ReportSheet} from './styledWorkbook';

type Analytics = {
  periodData?: {date: string; revenue: number}[];
  stockByCategory?: {label: string; value: number}[];
  topProducts?: {nom: string; quantite: number; revenu: number}[];
  monthlyRevenue?: {labels: string[]; values: number[]};
};
type AnalyticsRow = {section: string; label: string; units?: number; revenue?: number};
export const analyticsSourceCurrency = 'CDF' as const; // statsController.getAnalytics coverage.currency

export function analyticsExports(data: Analytics, language: string, displayCurrency: string, rate: number, period: string) {
  const en = language === 'en';
  const locale = en ? 'en-GB' : 'fr-FR';
  const currency = displayCurrency === 'USD' ? 'USD' : 'CDF';
  const dateLabel = (iso: string) => {
    const date = new Date(iso);
    return Number.isFinite(+date) ? date.toLocaleDateString(locale,{timeZone:'UTC'}) : iso;
  };
  const revenue = (amount: number | undefined) => Number.isFinite(Number(amount)) && amount != null ? Number(amount) : undefined;
  const groups: {name: string; rows: Omit<AnalyticsRow,'section'>[]}[] = [
    {name: en ? 'Sales by date' : 'Ventes par date', rows: (data.periodData ?? []).map(row => ({label:dateLabel(row.date), revenue:revenue(row.revenue)}))},
    {name: en ? 'Stock by category' : 'Stock par catégorie', rows: (data.stockByCategory ?? []).map(row => ({label:row.label,units:row.value}))},
    {name: en ? 'Top products' : 'Produits les plus vendus', rows: (data.topProducts ?? []).map(row => ({label:row.nom,units:row.quantite,revenue:revenue(row.revenu)}))},
    {name: en ? 'Monthly revenue' : 'Revenus mensuels', rows: (data.monthlyRevenue?.labels ?? []).map((label,i) => ({label,revenue:revenue(data.monthlyRevenue?.values[i])}))},
  ];
  const title = en ? 'Advanced statistics' : 'Statistiques avancées';
  const columns: ReportColumn[] = [
    {key:'section',label:en?'Section':'Rubrique'},
    {key:'label',label:en?'Date / Name':'Date / Libellé'},
    {key:'units',label:en?'Units':'Unités',align:'right'},
    {key:'revenue',label:en?'Revenue':'Revenus',align:'right',money:true},
  ];
  const rows: AnalyticsRow[] = groups.flatMap(group=>group.rows.map((row,i)=>({section:i===0?group.name:'',...row})));
  const noData = en ? 'No data for this period' : 'Aucune donnée pour cette période';
  const scope = `${period} · UTC · ${currency}`;
  const sheets: ReportSheet[] = groups.map(({name,rows},i)=>{
    const names = en ? ['Date (UTC)','Category','Product','Month (UTC)'] : ['Date (UTC)','Catégorie','Produit','Mois (UTC)'];
    const showUnits = i===1||i===2, showRevenue=i!==1;
    return {
      name, scope, headers:[names[i],...(showUnits?[columns[2].label]:[]),...(showRevenue?[`${columns[3].label} (${currency})`]:[])],
      rows: rows.length ? rows.map(row=>[row.label,...(showUnits?[row.units]:[]),...(showRevenue?[row.revenue===undefined?null:normalizeAmount(row.revenue,analyticsSourceCurrency,currency,rate)]:[])]) : [[noData]],
    };
  });
  return {
    title, subtitle:scope,
    columns, pdfRows:rows.length ? rows : [{section:'',label:noData}],
    sheets, currency,
  };
}

export function formatAnalyticsAmount(cdf: number, currency: string, rate: number, language: string) {
  return formatCurrencyAmount(normalizeAmount(cdf,analyticsSourceCurrency,currency,rate),currency,language==='en'?'en-GB':'fr-FR');
}
