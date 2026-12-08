import {afterEach,expect,test} from 'vitest';
import { buildInvoiceHtml,buildTicketHtml } from '../utils/printHelpers';
import { saleAmounts,sumHistoricalSales } from '../utils/historicalSaleAmounts';
import {useAuthStore} from '../store/useAuthStore';

const originalRate=useAuthStore.getState().exchangeRate;
const profile={entreprise:{nom:'Fictitious shop',devise:'CDF'}};
afterEach(()=>useAuthStore.setState({exchangeRate:originalRate}));
const parse=(html:string)=>new DOMParser().parseFromString(html,'text/html');

test('changing the live exchange rate cannot change an invoice or receipt from a recorded sale',()=>{
 const sale={id:3,createdAt:'2026-12-08T12:00:00Z',devise:'USD',montantTotal:'12.75',tauxChange:'2500.00',
  articles:[{nom:'Article',prixUnitaire:12.75,quantite:1,totalLigneOrigine:'12.75'}]};
 useAuthStore.setState({exchangeRate:3200});
 for(const html of [buildInvoiceHtml(sale,profile),buildTicketHtml(sale,profile,58)]){
  const doc=parse(html);
  expect(doc.body.textContent).toContain('12.75 USD');
  expect(doc.querySelector('.sale-fx-equivalent')?.textContent).toContain('31,875 CDF');
  expect(doc.body.textContent).not.toContain('40,800');
 }
 const usd=saleAmounts({devise:'FC',montantTotal:8125,tauxChange:2500},'USD');
 expect(usd.displayCurrencyAmount).toBe(3.25);
});
test.each([undefined,null,0,-1,'',true,'NaN',Infinity])('legacy rate %s never produces a labelled alternate amount',tauxChange=>{
 useAuthStore.setState({exchangeRate:3200});
 const sale={id:4,devise:'USD',montantTotal:9,tauxChange};
 const invoice=parse(buildInvoiceHtml(sale,profile));
 expect(invoice.body.textContent).toContain('9 USD');
 expect(invoice.body.textContent).toContain('Taux de change non enregistré');
 expect(invoice.querySelector('.sale-fx-equivalent')).toBeNull();
 expect(parse(buildTicketHtml(sale,profile,80)).querySelector('.sale-fx-equivalent')).toBeNull();
 expect(saleAmounts(sale,'CDF').displayCurrencyAmount).toBeNull();
 expect(saleAmounts(sale,'USD').displayCurrencyAmount).toBe(9);
});
test('a missing currency is not relabelled and missing conversions are excluded, not zeroed',()=>{
 const unknown={devise:null,tauxChange:2500,montantTotal:30};
 const missing={devise:'USD',montantTotal:42};
 const native={devise:'CDF',montantTotal:5000,methodePaiement:'Cash'};
 const known={devise:'USD',montantTotal:10,tauxChange:2500,methodePaiement:'Cash'};
 expect(saleAmounts(unknown,'CDF')).toMatchObject({saleCurrency:null,originalAmount:30,displayCurrencyAmount:null});
 expect(parse(buildInvoiceHtml(unknown,profile)).body.textContent).toContain('Devise d’origine non renseignée.');
 expect(sumHistoricalSales([unknown,missing,native,known],'CDF')).toEqual({
  totalRevenue:30000,averageValue:15000,count:4,excluded:2,methodSplit:{Cash:30000},
 });
 expect(sumHistoricalSales([unknown,missing],'CDF').totalRevenue).toBeNull();
 expect(sumHistoricalSales([{...native,montantTotal:0}],'CDF').totalRevenue).toBe(0);
});
