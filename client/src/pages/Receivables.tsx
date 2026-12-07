import './customer-commercial.css';
import {useSearchParams,Link} from 'react-router-dom';
import React,{useEffect,useState} from 'react';
import {Wallet,RefreshCw,FileText,ArrowRight} from 'lucide-react';
import api from '../api/axios';
import {postFinancial} from '../api/financialOperation';
import {openServiceDocument,renderServiceDocument} from '../utils/servicePrint';
import { receivableReceiptFields, type PaymentReceipt } from '../utils/receivableReceiptFields';
import {useAuthStore} from '../store/useAuthStore';
import {normalizeAmount} from '../utils/currencyHelpers';
import Modal from '../components/common/Modal';
import {PageSkeleton} from '../design-system/PageSkeleton';
import {LoadFailure} from '../design-system/LoadFailure';
import {toast} from 'sonner';
import './superadmin.css';
const fmt=(n:any,c:string)=>Number(n).toLocaleString('fr-FR',{maximumFractionDigits:2})+' '+c;
const err=(e:any)=>e.response?.data?.message||e.message||'Opération impossible';
type Row={id:number;saleId:number;clientId:number;clientName?:string;currency:string;original:string;balance:string;dueOn?:string;overdue:boolean};
export default function Receivables(){
 const [params,setParams]=useSearchParams(),clientId=params.get('clientId')||'';const [currency,setCurrency]=useState(''),[sale,setSale]=useState(''),[saleId,setSaleId]=useState('');
 useEffect(()=>{setPage(1)},[clientId]);
 const [data,setData]=useState<any>(null),[summary,setSummary]=useState<any[]>([]),[filter,setFilter]=useState('open'),[page,setPage]=useState(1),[version,setVersion]=useState(0),[loading,setLoading]=useState(true),[failed,setFailed]=useState(false);
 const [selected,setSelected]=useState<Row|null>(null),[detail,setDetail]=useState<any>(null),[detailLoading,setDetailLoading]=useState(false),[detailError,setDetailError]=useState(false),[eventPage,setEventPage]=useState(1),[amount,setAmount]=useState(''),[note,setNote]=useState(''),[confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false);
 const [tenderCurrency,setTenderCurrency]=useState('CDF');
 const rate=Number(useAuthStore(state=>state.exchangeRate));
 const refresh=()=>setVersion(v=>v+1);
 useEffect(()=>{const ctl=new AbortController();setLoading(true);setFailed(false);Promise.all([api.get('/finance/receivables',{signal:ctl.signal,params:{page,limit:20,status:filter,currency,clientId:clientId||undefined,saleId:saleId||undefined}}),api.get('/finance/receivables/summary',{signal:ctl.signal})]).then(([r,s])=>{if(!ctl.signal.aborted){setData(r.data.data);setSummary(s.data.data.rows)}}).catch(()=>{if(!ctl.signal.aborted)setFailed(true)}).finally(()=>{if(!ctl.signal.aborted)setLoading(false)});return()=>ctl.abort()},[page,filter,version,currency,clientId,saleId]);
 useEffect(()=>{if(!selected)return;const ctl=new AbortController();setDetailLoading(true);setDetailError(false);api.get('/finance/receivables/'+selected.id+'/payments',{signal:ctl.signal,params:{page:eventPage,limit:20}}).then(r=>{if(!ctl.signal.aborted)setDetail(r.data.data)}).catch(()=>{if(!ctl.signal.aborted)setDetailError(true)}).finally(()=>{if(!ctl.signal.aborted)setDetailLoading(false)});return()=>ctl.abort()},[selected?.id,eventPage,version]);
 const open=(r:Row)=>{setSelected(r);setDetail(null);setTenderCurrency(r.currency);setAmount('');setNote('');setConfirmed(false);setEventPage(1)};
 const row=detail?.receivable;
 const crossCurrency=row&&tenderCurrency!==row.currency;
 const usableRate=!crossCurrency||(Number.isFinite(rate)&&rate>0);
 const applied=row&&usableRate?normalizeAmount(Number(amount),tenderCurrency,row.currency,rate):0;
 const payable=applied>0&&applied<=Number(row?.balance);
 const submit=async(e:React.FormEvent)=>{e.preventDefault();if(!row||busy||!confirmed||!payable||!usableRate)return;setBusy(true);try{await postFinancial('/finance/receivables/'+row.id+'/payments',{montant:Number(amount),currency:row.currency,tenderCurrency,...(crossCurrency?{exchangeRateExpected:rate}:{}),note},'receivable.pay');setAmount('');setNote('');setConfirmed(false);setEventPage(1);refresh();toast.success('Règlement enregistré')}catch(e){toast.error(err(e))}finally{setBusy(false)}};
 const print=(p:PaymentReceipt)=>{
  if(!selected)return;
  try{
   const win=openServiceDocument();
   const u=useAuthStore.getState().user;
   renderServiceDocument(win,{
    title:'Reçu de règlement',
    reference:'RP-'+p.id,
    company:u?.entreprise?.nom||u?.nom||'Entreprise',
    address:u?.entreprise?.adresse,
    phone:u?.entreprise?.telephone,
    fields:receivableReceiptFields(selected,p),
    notice:'Reçu interne d’un encaissement en espèces enregistré. Ne constitue pas une facture fiscale.'
   });
  }catch(e){toast.error(err(e))}
 };

 return <section className="sa-console cc-page cc-receivables"><header className="sa-header"><div><div className="sa-kicker"><Wallet size={15}/> LUMO / FINANCE</div><h1>Créances et échéances</h1><p>Suivi par vente, paiements partiels et soldes restants.</p></div><button className="sa-button sa-secondary" onClick={refresh}><RefreshCw size={15}/> Actualiser</button></header><div className="sa-view" style={{marginTop:20}}><div className="sa-notice">Cette page couvre les nouvelles créances suivies individuellement. Les dettes historiques non rapprochées restent disponibles dans le module Dettes. Les montants sont exprimés dans leur devise comptable.</div>
 {loading?<PageSkeleton/>:failed?<LoadFailure onRetry={refresh}/>:<><div className="cc-disclosure">Synthèse globale, toutes créances suivies, indépendamment des filtres du registre.</div>{summary.map(s=><div className="sa-metrics" key={s.currency}><article className="sa-metric"><span>Encours · {s.currency}</span><strong>{fmt(s.outstanding,s.currency)}</strong></article><article className="sa-metric"><span>En retard</span><strong>{fmt(s.overdue,s.currency)}</strong></article><article className="sa-metric"><span>Sans échéance</span><strong>{fmt(s.undated,s.currency)}</strong></article></div>)}<section className="sa-panel"><header className="sa-panel-head"><div><h2>Registre des créances</h2><p>Solde réel par transaction.</p></div><select aria-label="Filtrer les créances" value={filter} onChange={e=>{setFilter(e.target.value);setPage(1)}}><option value="open">À régler</option><option value="overdue">En retard</option><option value="paid">Réglées</option><option value="">Toutes</option></select></header><div className="sa-toolbar cc-toolbar">{clientId&&<span>Client #{clientId} <button className="sa-button sa-secondary sa-small" onClick={()=>setParams({})}>Retirer le filtre</button></span>}<label>Devise<select value={currency} onChange={e=>{setCurrency(e.target.value);setPage(1)}}><option value="">Toutes</option><option>USD</option><option>CDF</option></select></label><form onSubmit={e=>{e.preventDefault();setSaleId(sale);setPage(1)}}><label>Vente #<input type="number" min={1} step={1} value={sale} onChange={e=>setSale(e.target.value)}/></label><button className="sa-button sa-secondary">Rechercher</button><button type="button" className="sa-button sa-secondary" onClick={()=>{setSale('');setSaleId('');setPage(1)}}>Effacer</button></form></div><div className="sa-table-wrap"><table className="sa-table"><thead><tr><th>Vente / client</th><th>Montant initial</th><th>Reste dû</th><th>Échéance</th><th>Action</th></tr></thead><tbody>{(data?.rows||[]).map((r:Row)=><tr key={r.id}><td><strong>#{r.saleId}</strong><small>{r.clientName||'#'+r.clientId}</small></td><td>{fmt(r.original,r.currency)}</td><td><strong>{fmt(r.balance,r.currency)}</strong>{Number(r.original)>0&&<progress aria-label="Part réglée" max={100} value={Math.max(0,Math.min(100,(1-Number(r.balance)/Number(r.original))*100))}/>}</td><td>{r.dueOn||'Non fixée'}{r.overdue&&<small className="sa-negative">En retard</small>}</td><td><button className="sa-button sa-secondary sa-small" onClick={()=>open(r)}>Détails <ArrowRight size={14}/></button></td></tr>)}</tbody></table></div>{!data?.rows?.length&&<div className="sa-empty">Aucune créance correspondante</div>}<footer className="sa-pager"><span>{data?.total||0} créances · Page {page}</span><div><button className="sa-button sa-secondary" disabled={page<=1} onClick={()=>setPage(p=>p-1)}>Précédent</button><button className="sa-button sa-secondary" disabled={page*20>=(data?.total||0)} onClick={()=>setPage(p=>p+1)}>Suivant</button></div></footer></section></>}</div>
 <Modal isOpen={!!selected} onClose={()=>{if(!busy)setSelected(null)}} title={'Créance — vente #'+selected?.saleId} subtitle={selected?.clientName} icon={Wallet} maxWidth="800px">{detailLoading?<PageSkeleton/>:detailError?<LoadFailure onRetry={refresh}/>:row&&<div className="sa-view"><div className="sa-facts"><div><span>Initial</span><strong>{fmt(row.original,row.currency)}</strong></div><div><span>Réglé</span><strong>{fmt(Number(row.original)-Number(row.balance),row.currency)}</strong></div><div><span>Reste dû</span><strong>{fmt(row.balance,row.currency)}</strong></div></div>{Number(row.balance)>0&&<form className="sa-form sa-ticket-edit" onSubmit={submit}><h3>Nouveau règlement</h3><label>Devise reçue<select value={tenderCurrency} onChange={e=>{setTenderCurrency(e.target.value);setAmount('');setConfirmed(false)}}><option>USD</option><option>CDF</option></select></label><label>Montant reçu ({tenderCurrency})<input required type="number" min={tenderCurrency==='CDF'?1:0.01} step={tenderCurrency==='CDF'?1:0.01} max={crossCurrency?undefined:Number(row.balance)} value={amount} onChange={e=>{setAmount(e.target.value);setConfirmed(false)}}/></label>{crossCurrency&&<p role="status">{usableRate?'Montant imputé : '+fmt(applied,row.currency)+' · Taux : '+fmt(rate,'CDF')+' pour 1 USD':'Configurez un taux de change valide avant de régler.'}</p>}<label>Observation<input maxLength={250} value={note} onChange={e=>setNote(e.target.value)}/></label><label className="sa-check"><input type="checkbox" required checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> Je confirme le montant reçu en espèces et son équivalent comptable.</label><button className="sa-button sa-primary" disabled={busy||!confirmed||!payable||!usableRate}>Enregistrer le règlement</button></form>}<section className="sa-ticket-edit"><h3>Historique des paiements</h3>{(detail.rows||[]).map((p:PaymentReceipt)=><div key={p.id} className="sa-setting-row"><div><h3>{fmt(p.amount,p.currency)}{p.tenderCurrency&&p.tenderCurrency!==p.currency&&p.tenderAmount!=null?' · reçu : '+fmt(p.tenderAmount,p.tenderCurrency):''}</h3><p>{p.kind==='DEPOSIT'?'Acompte':'Règlement'} · {new Date(p.createdAt).toLocaleString('fr-FR')} · RP-{p.id}</p></div><button className="sa-button sa-secondary sa-small" onClick={()=>print(p)}><FileText size={14}/> Reçu</button></div>)}{!detail.rows?.length&&<p>Aucun règlement enregistré.</p>}<footer className="sa-pager"><span>Page {eventPage}</span><div><button className="sa-button sa-secondary" disabled={eventPage<=1} onClick={()=>setEventPage(p=>p-1)}>Précédent</button><button className="sa-button sa-secondary" disabled={eventPage*20>=detail.total} onClick={()=>setEventPage(p=>p+1)}>Suivant</button></div></footer></section></div>}</Modal></section>
}
