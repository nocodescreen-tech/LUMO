import {exportStyledWorkbook} from '../utils/exportUtils';
import {reportNumber} from '../utils/styledWorkbook';
import {generateReportPDF} from '../utils/reportPDF';
import './finance-commercial.css';
import React,{useEffect,useRef,useState} from 'react';
import {BookOpen,RefreshCw,Download,Printer,Lock,Wallet} from 'lucide-react';
import api from '../api/axios';
import {postFinancial} from '../api/financialOperation';
import {useAuthStore} from '../store/useAuthStore';
import {PageSkeleton} from '../design-system/PageSkeleton';
import {LoadFailure} from '../design-system/LoadFailure';
import Modal from '../components/common/Modal';
import {toast} from 'sonner';
import './superadmin.css';
type Tab='balance'|'ledger'|'journal'|'income-statement'|'position'|'cash-flow'|'cash-reconciliation'|'accounts'|'locks';
type Column={key:string;label:string;money?:boolean};
const tabs:{key:Tab;label:string}[]=[{key:'balance',label:'Balance'},{key:'ledger',label:'Grand livre'},{key:'journal',label:'Journal'},{key:'income-statement',label:'Résultat'},{key:'position',label:'Situation financière'},{key:'cash-flow',label:'Flux'},{key:'cash-reconciliation',label:'Rapprochement'},{key:'accounts',label:'Plan de comptes'},{key:'locks',label:'Verrouillage'}];
const columns:Record<Tab,Column[]>={balance:[{key:'currency',label:'Devise'},{key:'account',label:'Compte'},{key:'label',label:'Libellé'},{key:'opening',label:'Ouverture enregistrée',money:true},{key:'debit',label:'Débit',money:true},{key:'credit',label:'Crédit',money:true},{key:'closing',label:'Solde D−C',money:true}],ledger:[{key:'createdAt',label:'Date UTC'},{key:'event',label:'Opération'},{key:'reference',label:'Référence'},{key:'counterpart',label:'Contrepartie'},{key:'debit',label:'Débit',money:true},{key:'credit',label:'Crédit',money:true},{key:'balance',label:'Solde D−C',money:true}],journal:[{key:'createdAt',label:'Date UTC'},{key:'event',label:'Événement'},{key:'reference',label:'Référence'},{key:'debitAccount',label:'Débit'},{key:'creditAccount',label:'Crédit'},{key:'amount',label:'Montant',money:true},{key:'currency',label:'Devise'}],'income-statement':[{key:'currency',label:'Devise'},{key:'revenue',label:'Ventes',money:true},{key:'serviceRevenue',label:'Prestations',money:true},{key:'costOfGoods',label:'Coût des ventes',money:true},{key:'operatingExpenses',label:'Charges',money:true},{key:'payroll',label:'Personnel',money:true},{key:'inventoryLoss',label:'Pertes stock',money:true},{key:'inventoryGain',label:'Gains stock',money:true},{key:'recordedResult',label:'Résultat enregistré',money:true}],position:[{key:'currency',label:'Devise'},{key:'assets',label:'Actifs nets enregistrés',money:true},{key:'liabilities',label:'Passifs nets enregistrés',money:true},{key:'result',label:'Résultat cumulé',money:true},{key:'unclassified',label:'Non classé',money:true},{key:'controlDifference',label:'Écart D−C',money:true}],'cash-flow':[{key:'currency',label:'Devise'},{key:'event',label:'Événement'},{key:'inflow',label:'Entrées',money:true},{key:'outflow',label:'Sorties',money:true}],'cash-reconciliation':[{key:'id',label:'Caisse'},{key:'branchKey',label:'Succursale (0 = centrale)'},{key:'currency',label:'Devise'},{key:'status',label:'État'},{key:'openingBalance',label:'Fond initial',money:true},{key:'journalInflow',label:'Entrées journal',money:true},{key:'journalOutflow',label:'Sorties journal',money:true},{key:'journalExpected',label:'Attendu journal',money:true},{key:'expectedBalance',label:'Attendu caisse',money:true},{key:'closingBalance',label:'Compté',money:true},{key:'journalDifference',label:'Écart journal',money:true},{key:'countDifference',label:'Écart comptage',money:true},{key:'currencyMismatches',label:'Anomalies devise'}],accounts:[{key:'code',label:'Code interne'},{key:'label',label:'Compte'},{key:'category',label:'Classe'},{key:'normal',label:'Sens normal'}],locks:[{key:'through',label:'Verrouillé jusqu’au (UTC)'},{key:'note',label:'Motif'},{key:'actorId',label:'Agent'},{key:'createdAt',label:'Date UTC'}]};
const labels:Record<string,string>={ASSET:'Actif',LIABILITY:'Passif',REVENUE:'Produit',EXPENSE:'Charge',DEBIT:'Débit',CREDIT:'Crédit',OPEN:'Ouverte',CLOSED:'Clôturée'};
const today=()=>new Date().toISOString().slice(0,10);
const first=()=>today().slice(0,7)+'-01';
const lastDay=()=>new Date(Date.now()-86400000).toISOString().slice(0,10);
const money=(v:any)=>v==null?'—':Number(v).toLocaleString('fr-FR',{maximumFractionDigits:2});
const show=(r:any,c:Column)=>r[c.key]==null?'—':c.money?money(r[c.key]):c.key==='createdAt'?new Date(r[c.key]).toISOString().replace('T',' ').slice(0,19):['category','normal','status'].includes(c.key)?labels[r[c.key]]||String(r[c.key]):String(r[c.key]);
const err=(e:any)=>e.response?.data?.message||e.message||'Opération impossible';
const paged=(tab:Tab)=>['ledger','journal','cash-reconciliation','locks'].includes(tab);
export default function Accounting(){
 const [tab,setTab]=useState<Tab>('balance'),[from,setFrom]=useState(first),[to,setTo]=useState(today),[period,setPeriod]=useState({from:first(),to:today()}),[currency,setCurrency]=useState('CDF'),[account,setAccount]=useState('CASH'),[accounts,setAccounts]=useState<any[]>([]),[page,setPage]=useState(1),[version,setVersion]=useState(0),[data,setData]=useState<any>(null),[loading,setLoading]=useState(true),[failed,setFailed]=useState(false);
 const [journalCurrency,setJournalCurrency]=useState(''),[eventDraft,setEventDraft]=useState(''),[refDraft,setRefDraft]=useState(''),[journalQuery,setJournalQuery]=useState({event:'',reference:''});
 const [lockOpen,setLockOpen]=useState(false),[through,setThrough]=useState(''),[note,setNote]=useState(''),[confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false);
 const [exportOpen,setExportOpen]=useState(false),[exportBusy,setExportBusy]=useState(false),[exportError,setExportError]=useState('');
 const exportLock=useRef(false);
 const refresh=()=>setVersion(v=>v+1);
 useEffect(()=>{const ctl=new AbortController();api.get('/finance/accounting/accounts',{signal:ctl.signal}).then(r=>{if(!ctl.signal.aborted)setAccounts(r.data.data.accounts)}).catch(()=>{});return()=>ctl.abort()},[version]);
 const legacy=['journal','income-statement','cash-flow'].includes(tab),path='/finance/'+(legacy?'':'accounting/')+tab,params=tab==='position'?{asOf:period.to}:tab==='ledger'?{...period,account,currency,page,limit:25}:tab==='journal'?{...period,currency:journalCurrency,...journalQuery,page,limit:25}:tab==='balance'||tab==='income-statement'||tab==='cash-flow'?period:{page,limit:25};
 useEffect(()=>{const ctl=new AbortController();setLoading(true);setFailed(false);setData(null);
 api.get(path,{signal:ctl.signal,params}).then(r=>{if(!ctl.signal.aborted)setData(r.data.data)}).catch(()=>{if(!ctl.signal.aborted)setFailed(true)}).finally(()=>{if(!ctl.signal.aborted)setLoading(false)});return()=>ctl.abort()},[tab,period,currency,account,page,version,journalCurrency,journalQuery]);
 const rows:any[]=tab==='position'?data?.summary||[]:tab==='accounts'?data?.accounts||[]:data?.rows||[];
 const cols=columns[tab],name=tabs.find(t=>t.key===tab)?.label||tab;
 const reportScope=tab==='position'?'Situation au '+period.to+' UTC':['balance','ledger','journal','income-statement','cash-flow'].includes(tab)?period.from+' — '+period.to+' UTC':'Sans filtre de période';
 const filterScope=tab==='journal'?[journalCurrency||'Toutes devises',journalQuery.event||'Tous événements',journalQuery.reference||'Toutes références'].join(' · '):tab==='ledger'?account+' · '+currency:'—';
 const apply=(e:React.FormEvent)=>{e.preventDefault();if(tab!=='position'&&from>to){toast.error('Période invalide');return;}setPeriod({from,to});if(tab==='journal')setJournalQuery({event:eventDraft.trim(),reference:refDraft.trim()});setPage(1)};
 const coverage='Écritures LUMO enregistrées uniquement. Rapport partiel, non certifié.';
 const exportReport=async(format:'xlsx'|'pdf',scope:'page'|'all')=>{
  if(exportLock.current||loading||failed)return;
  exportLock.current=true;setExportBusy(true);setExportError('');
  try {
   let reportRows=rows,opening=data?.opening;
   if(scope==='all'){
    const {data:response}=await api.get(path,{params:{...params,page:undefined,limit:undefined,scope:'all'}});
    const all=response?.data;
    if(all?.allRows!==true||all.timezone!=='UTC'||!Array.isArray(all.rows)||all.total!==all.rows.length)
      throw new Error('Réponse incomplète. Aucun fichier partiel n’a été créé.');
    reportRows=all.rows;opening=all.opening;
   }
   if(!reportRows.length)throw new Error('Aucune écriture ne correspond à ces filtres.');
   const scopeLabel=scope==='all'?'Toutes les lignes filtrées':paged(tab)?'Page '+page:'Lignes affichées';
   const openingNote=tab==='ledger'?'Solde d’ouverture : '+money(opening)+' '+currency:'';
   const summary=[reportScope,filterScope,scopeLabel,reportRows.length+' ligne(s)',openingNote].filter(Boolean).join(' · ');
   if(format==='xlsx'){
    await exportStyledWorkbook([
     {name,title:'Comptabilité · '+name,headers:cols.map(c=>c.label),
      rows:reportRows.map(r=>cols.map(c=>c.money?reportNumber(r[c.key]):show(r,c))),scope:summary},
     {name:'Périmètre',headers:['Repère','Valeur'],rows:[['Rapport',name],['Périmètre comptable',coverage],['Période',reportScope],['Filtres',filterScope],['Export',scopeLabel],['Lignes',reportRows.length],
      ...(tab==='ledger'?[['Solde d’ouverture ('+currency+')',reportNumber(opening)]]:[])]},
    ],'LUMO-'+tab+'-'+(scope==='all'?'complet':'page')+'-'+today());
   }else{
    const u=useAuthStore.getState().user;
    generateReportPDF(reportRows.map(r=>Object.fromEntries(cols.map(c=>[c.key,show(r,c)]))),
     {title:name,subtitle:summary,user:u,columns:cols.map(c=>({key:c.key,label:c.label,align:c.money?'right':'left'})),footerNote:coverage});
   }
   setExportOpen(false);
  }catch(e){if(paged(tab))setExportError(err(e));else toast.error(err(e));}
  finally{exportLock.current=false;setExportBusy(false);}
 };
 const lock=async(e:React.FormEvent)=>{e.preventDefault();if(busy||!confirmed)return;setBusy(true);try{await postFinancial('/finance/accounting/locks',{through,note,confirm:true},'accounting.lock');setLockOpen(false);setPage(1);refresh();toast.success('Période verrouillée')}catch(e){toast.error(err(e))}finally{setBusy(false)}};
 return <section className="sa-console fc-page"><header className="sa-header"><div><div className="sa-kicker"><BookOpen size={15}/> LUMO / ACCOUNTING</div><h1>Comptabilité et contrôle</h1><p>Écritures, rapports par devise et rapprochements.</p></div><button className="sa-button sa-secondary" disabled={loading} onClick={refresh}><RefreshCw size={15}/> Actualiser</button></header>
 <div className="sa-view" style={{marginTop:20}}><div className="sa-notice">Comptabilité interne partielle. Les rapports ne sont pas des états financiers statutaires : soldes d’ouverture, capitaux, fiscalité et écritures historiques restent à reprendre. Les devises ne sont jamais additionnées.</div><div className="sa-ops-tabs" style={{flexWrap:'wrap'}}>{tabs.map(t=><button key={t.key} aria-pressed={tab===t.key} className={'sa-button '+(tab===t.key?'sa-primary':'sa-secondary')} onClick={()=>{if(tab!==t.key){setTab(t.key);setPage(1);setData(null)}}}>{t.label}</button>)}</div>
 <section className="sa-panel"><header className="sa-panel-head"><div><h2>{name}</h2><p>{tab==='position'?'Situation cumulée du journal au jour choisi, non un bilan complet.':tab==='cash-reconciliation'?'Les écarts historiques signalent un rapprochement nécessaire.':tab==='locks'?'Interdit les nouvelles écritures antidatées dans les périodes verrouillées.':'Données enregistrées par entreprise, dates UTC.'}</p></div><div className="sa-row-actions">{tab==='locks'&&<button className="sa-button sa-primary" onClick={()=>{setThrough('');setNote('');setConfirmed(false);setLockOpen(true)}}><Lock size={14}/> Verrouiller</button>} {paged(tab)?<button className="sa-button sa-secondary" disabled={loading||failed} data-accounting-export onClick={()=>{setExportError('');setExportOpen(true)}}><Download size={14}/> Exporter</button>:<>
  <button className="sa-button sa-secondary" disabled={exportBusy||loading||failed||!rows.length} onClick={()=>void exportReport('xlsx','page')}><Download size={14}/> Excel</button>
  <button className="sa-button sa-secondary" disabled={exportBusy||loading||failed||!rows.length} onClick={()=>void exportReport('pdf','page')}><Printer size={14}/> PDF</button>
 </>}</div></header>
 {['balance','ledger','journal','income-statement','position','cash-flow'].includes(tab)&&<form className="sa-toolbar" onSubmit={apply}>{tab!=='position'&&<label>Du <input type="date" required value={from} onChange={e=>setFrom(e.target.value)}/></label>}<label>{tab==='position'?'Au':'Au'} <input type="date" required value={to} onChange={e=>setTo(e.target.value)}/></label>{tab==='journal'&&<><label>Événement exact<input maxLength={100} value={eventDraft} onChange={e=>setEventDraft(e.target.value)}/></label><label>Référence exacte<input maxLength={100} value={refDraft} onChange={e=>setRefDraft(e.target.value)}/></label></>}<button className="sa-button sa-secondary">Appliquer</button></form>}
 {tab==='journal'&&<div className="sa-toolbar"><label>Devise<select value={journalCurrency} onChange={e=>{setJournalCurrency(e.target.value);setPage(1)}}><option value="">Toutes</option><option>USD</option><option>CDF</option></select></label><small>Filtres appliqués : {filterScope}</small></div>}
 {tab==='ledger'&&<div className="sa-toolbar"><label>Compte <select value={account} onChange={e=>{setAccount(e.target.value);setPage(1)}}>{(accounts.length?accounts:[{code:'CASH',label:'Caisse'}]).map(a=><option key={a.code} value={a.code}>{a.label}</option>)}</select></label><label>Devise <select value={currency} onChange={e=>{setCurrency(e.target.value);setPage(1)}}><option>CDF</option><option>USD</option></select></label></div>}
 {loading?<PageSkeleton/>:failed?<LoadFailure onRetry={refresh}/>:<>{tab==='ledger'&&<div className="sa-notice">Solde d’ouverture issu des écritures antérieures : {money(data?.opening)} {currency}</div>}{tab==='income-statement'&&<div className="fc-summary">{rows.map(r=><article key={r.currency}><small>Résultat enregistré · {r.currency}</small><strong className={Number(r.recordedResult)<0?'fc-negative':'fc-positive'}>{money(r.recordedResult)} {r.currency}</strong><span>Ventes : {money(r.revenue)} · Charges : {money(r.operatingExpenses)}</span></article>)}</div>}<div className="sa-table-wrap"><table className="sa-table"><thead><tr>{cols.map(c=><th key={c.key}>{c.label}</th>)}</tr></thead><tbody>{rows.map((r,i)=><tr key={r.id||r.code||i}>{cols.map(c=><td key={c.key} style={c.money?{fontVariantNumeric:'tabular-nums',textAlign:'right'}:undefined}>{show(r,c)}</td>)}</tr>)}</tbody></table></div>{!rows.length&&<div className="sa-empty">Aucune écriture correspondante</div>}{paged(tab)&&<footer className="sa-pager"><span>Page {page} · {data?.total||0} lignes</span><div><button className="sa-button sa-secondary" disabled={page<=1} onClick={()=>setPage(p=>p-1)}>Précédent</button><button className="sa-button sa-secondary" disabled={page*25>=(data?.total||0)} onClick={()=>setPage(p=>p+1)}>Suivant</button></div></footer>}</>}</section></div>
 <Modal isOpen={exportOpen} onClose={()=>{if(!exportBusy)setExportOpen(false)}} title={'Exporter · '+name} icon={Download}
  subtitle="Choisissez la page affichée ou toutes les lignes correspondant aux filtres actifs.">
  <section className="fc-export-options" aria-busy={exportBusy}>
   <p>{reportScope} · {filterScope}</p>
   {exportError&&<p role="alert">{exportError}</p>}
   {exportBusy&&<p role="status">Préparation de l’export…</p>}
   <div><strong>Toutes les lignes filtrées</strong>
    <button type="button" className="sa-button sa-primary" data-accounting-full-xlsx disabled={exportBusy} onClick={()=>void exportReport('xlsx','all')}>Excel complet</button>
    <button type="button" className="sa-button sa-secondary" data-accounting-full-pdf disabled={exportBusy} onClick={()=>void exportReport('pdf','all')}>PDF complet</button>
   </div>
   <div><strong>Page {page} uniquement</strong>
    <button type="button" className="sa-button sa-secondary" data-accounting-page-xlsx disabled={exportBusy||!rows.length} onClick={()=>void exportReport('xlsx','page')}>Excel de la page</button>
    <button type="button" className="sa-button sa-secondary" disabled={exportBusy||!rows.length} onClick={()=>void exportReport('pdf','page')}>PDF de la page</button>
   </div>
  </section>
 </Modal>
 <Modal isOpen={lockOpen} onClose={()=>{if(!busy)setLockOpen(false)}} title="Verrouiller les écritures antérieures" icon={Lock}><form className="sa-form" onSubmit={lock}><div className="sa-notice">Opération irréversible dans LUMO. Elle bloque les nouvelles écritures datées jusqu’à ce jour inclus, mais ne valide pas les comptes et ne crée pas d’écritures de clôture.</div><label>Dernier jour verrouillé (UTC)<input type="date" required max={lastDay()} value={through} onChange={e=>setThrough(e.target.value)}/></label><label>Motif<textarea required maxLength={250} rows={3} value={note} onChange={e=>setNote(e.target.value)}/></label><label className="sa-check"><input type="checkbox" required checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> Je confirme avoir contrôlé les écritures concernées.</label><button className="sa-button sa-primary" disabled={busy||!confirmed}>Verrouiller définitivement</button></form></Modal></section>
}
