import { afterEach, expect, test, vi } from 'vitest';
import { buildInvoiceHtml, buildTicketHtml, writeAndPrint } from '../utils/printHelpers';
import { readTicketFormat, writeTicketFormat } from '../utils/ticketFormat';

const dated = '2026-12-07T10:00:00.000Z';
const company = { entreprise: { devise: 'CDF', nom: 'Comptoir <Nord>' } };

afterEach(() => { localStorage.clear(); vi.restoreAllMocks(); });

test('58 mm and 80 mm print the same recorded USD amounts and safely escape product names', () => {
  const sale = { id: 7, createdAt: dated, devise: 'USD', montantTotal: 12.75, tauxChange: 2500, items: [{ nom: '<test>', prixUnitaire: 12.75, quantite: 1 }] };
  for (const width of [58,80] as const) {
    const html = buildTicketHtml(sale, company, width);
    expect(html).toContain('--ticket-width: '+width+'mm');
    expect(html).toContain('box-sizing: border-box');
    const dom = new DOMParser().parseFromString(html, 'text/html');
    expect(dom.body.textContent).toContain('12.75 USD');
    expect(dom.body.textContent).toContain('Comptoir <Nord>');
    expect(dom.body.textContent).toContain('<test>');
    expect(dom.querySelector('test')).toBeNull();
  }
});

test('credit and unknown tender are not shown as cash received or change', () => {
  const sale = { id: 8, date: dated, devise: 'CDF', montantTotal: 7000, montantRecu: 0, items: [] };
  for (const methodePaiement of ['Crédit', 'Mobile Money', 'Espèces', undefined]) {
    const html = buildTicketHtml({ ...sale, methodePaiement }, company, 80);
    expect(html).not.toMatch(/Montant reçu|Monnaie à rendre|Soit ≈/);
  }
  const cash = buildTicketHtml({ ...sale, methodePaiement:'Espèces', montantRecu:8000 }, company, 80);
  expect(cash).toContain('Montant reçu');
  expect(cash).toContain('Monnaie à rendre');
  expect(cash).toContain('1,000 CDF');
});

test('the paper preference is device-local and defaults safely', () => {
  expect(readTicketFormat()).toBe(80);
  expect(writeTicketFormat(58)).toBe(true);
  expect(readTicketFormat()).toBe(58);
  vi.spyOn(Storage.prototype,'getItem').mockImplementation(()=>{throw new Error('blocked')});
  expect(readTicketFormat()).toBe(80);
});

test('credit receipt labels the deposit and the balance at the time of sale', () => {
  const html=buildTicketHtml({id:9,date:dated,devise:'USD',montantTotal:15.15,montantRecu:2.15,methodePaiement:'Crédit'},company,58);
  expect(html).toContain('Acompte encaissé');
  expect(html).toContain('2.15 USD');
  expect(html).toContain('Solde à la vente');
  expect(html).toContain('13 USD');
  expect(html).not.toContain('Monnaie à rendre');
});

test('a load event and the fallback timer do not print twice', () => {
  vi.useFakeTimers();
  try{
    const frame = { remove: vi.fn() };
    const events=new EventTarget();
    const print=vi.fn();
    const win={
      frameElement:frame,focus:vi.fn(),print,
      document:{open:vi.fn(),write:vi.fn(),close:vi.fn(),readyState:'loading'},
      addEventListener:events.addEventListener.bind(events),
      removeEventListener:events.removeEventListener.bind(events),
    } as unknown as Window;
    writeAndPrint(win,'<!doctype html><title>Test</title>');
    events.dispatchEvent(new Event('load'));
    vi.advanceTimersByTime(2500);
    expect(print).toHaveBeenCalledTimes(1);
    events.dispatchEvent(new Event('afterprint'));
    expect(frame.remove).toHaveBeenCalledTimes(1);
  } finally {vi.useRealTimers();}
});

test('ticket logos are constrained to the printable content width on both rolls', () => {
  const profile = { entreprise: { ...company.entreprise, logo: '/test-wide-logo.png' } };
  for (const width of [58,80] as const) {
    const dom = new DOMParser().parseFromString(buildTicketHtml({id: 10}, profile, width), 'text/html');
    expect(dom.querySelector('img.ticket-logo')?.getAttribute('src')).toBe('/test-wide-logo.png');
    expect(dom.querySelector('style')?.textContent).toMatch(/\.ticket-logo\s*\{[^}]*max-width:\s*100%/);
  }
});

test('both receipt widths and invoice show recorded configuration and serial without IMEI, unsafe markup, or duplicates',()=>{
  const sale={id:15,createdAt:dated,devise:'USD',montantTotal:18,tauxChange:2500,articles:[{
    nom:'Portable ancien',nomAffiche:'Portable - Standard',prixUnitaire:18,quantite:1,
    metadata:{RAM:'8 Go',CPU:'Core i5',GPU:'Intel UHD <i>',Autre:{omitted:true}},
    serialUnits:[{serial:'000ABC',imei:'not-for-a-ticket'},{serial:'000ABC'},{serial:'002 DEF'}],
  }]};
  for(const html of [buildTicketHtml(sale,company,58),buildTicketHtml(sale,company,80),buildInvoiceHtml(sale,company)]){
    const doc=new DOMParser().parseFromString(html,'text/html');
    const details=doc.querySelector('.sale-line-details');
    expect(Array.from(details?.children??[]).map(x=>x.textContent)).toEqual([
      'RAM : 8 Go','CPU : Core i5','GPU : Intel UHD <i>','N° de série : 000ABC','N° de série : 002 DEF',
    ]);
    expect(details?.querySelector('i')).toBeNull();
    expect(doc.body.textContent).not.toContain('not-for-a-ticket');
    expect(doc.body.textContent).toContain('Portable - Standard');
  }
});
