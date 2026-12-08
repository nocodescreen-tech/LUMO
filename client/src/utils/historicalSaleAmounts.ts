import {normalizeAmount} from './currencyHelpers';
type Currency='CDF'|'USD';

export function recordedCurrency(value:unknown):Currency|null {
 if(typeof value!=='string')return null;
 const code=value.trim().toUpperCase();
 return code==='CDF'||code==='FC'?'CDF':code==='USD'?'USD':null;
}
export function recordedMoney(value:unknown):number|null {
 if(typeof value!=='number'&&(typeof value!=='string'||!value.trim()||!/^[-+]?\d+(?:\.\d+)?$/.test(value.trim())))return null;
 const amount=Number(value);
 return Number.isFinite(amount)?amount:null;
}
export function historicalRate(value:unknown):number|null {
 const rate=recordedMoney(value);
 return rate!==null&&rate>0?rate:null;
}
export function historicalAmount(amount:number|null,from:Currency|null,to:Currency|null,rate:number|null):number|null {
 if(amount===null||!from||!to)return null;
 if(from===to)return amount;
 if(rate===null)return null;
 const converted=normalizeAmount(amount,from,to,rate);
 return Number.isFinite(converted)?converted:null;
}
type Snapshot={devise?:unknown;currency?:unknown;tauxChange?:unknown;montantTotal?:unknown;total?:unknown;methodePaiement?:unknown};
export function saleAmounts(sale:Snapshot,display?:unknown) {
 const originalAmount=recordedMoney(sale.montantTotal??sale.total);
 const saleCurrency=recordedCurrency(sale.devise??sale.currency);
 const rate=historicalRate(sale.tauxChange);
 const altCurrency:Currency|null=saleCurrency==='USD'?'CDF':saleCurrency==='CDF'?'USD':null;
 return {originalAmount,saleCurrency,rate,altCurrency,
  convertedAmount:historicalAmount(originalAmount,saleCurrency,altCurrency,rate),
  displayCurrencyAmount:historicalAmount(originalAmount,saleCurrency,recordedCurrency(display),rate),
 };
}
export function sumHistoricalSales(rows:Snapshot[],display:unknown) {
 let known=0,sum=0;
 const amountsByMethod=new Map<string,number>();
 for(const row of rows){
  const amount=saleAmounts(row,display).displayCurrencyAmount;
  if(amount===null)continue;
  known++;
  sum+=amount;
  const method=typeof row.methodePaiement==='string'?row.methodePaiement:'—';
  amountsByMethod.set(method,(amountsByMethod.get(method)??0)+amount);
 }
 return {totalRevenue:known?sum:null,averageValue:known?sum/known:null,count:rows.length,
  excluded:rows.length-known,methodSplit:Object.fromEntries(amountsByMethod)};
}
