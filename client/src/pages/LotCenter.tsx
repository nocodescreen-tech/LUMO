import React,{useEffect,useState} from 'react';
import {Package,Search,Plus,RefreshCw,ArrowLeftRight,AlertTriangle,History} from 'lucide-react';
import api from '../api/axios';
import {useSearchParams} from 'react-router-dom';
import {expiryFilter,expiryNoticeDays,expiryNoticeDaysOptions,lotExpiryStage} from '../utils/expiryLinks';
import {postFinancial} from '../api/financialOperation';
import Modal from '../components/common/Modal';
import {PageSkeleton} from '../design-system/PageSkeleton';
import {LoadFailure} from '../design-system/LoadFailure';
import {toast} from 'sonner';
type Location={id:number;name:string;active:boolean};
type Mode='lots'|'movements'|'reorder';
type Action='assign'|'transfer'|'dispose'|'reorder';
type Draft={productId:string;warehouseId:string;lotId:string;code:string;manufacturedOn:string;expiresOn:string;quantity:string;reason:string;minimum:string};
const initial:Draft={productId:'',warehouseId:'',lotId:'',code:'',manufacturedOn:'',expiresOn:'',quantity:'1',reason:'',minimum:'0'};
const label:Record<string,string>={ASSIGN:'Identification',SALE:'Vente',REFUND:'Retour',TRANSFER_OUT:'Transfert sortant',TRANSFER_IN:'Transfert entrant',DISPOSAL:'Sortie définitive'};
const expiryLabel={expired:'Périmé',today:'Expire aujourd’hui',near:'À surveiller',later:'Non périmé',undated:'Non daté'};
const dateFr=(iso:string)=>iso.split('-').reverse().join('/');
export default function LotCenter({warehouses}:{warehouses:Location[]}){
 const [params,setParams]=useSearchParams(),expiry=expiryFilter(params.get('expiry'));
 const near=expiry==='near'||expiry==='soon';
 const days=near?expiryNoticeDays(params.get('days')):30;
 const selectExpiry=(value:string)=>{
  setPage(1);
  setParams(current=>{const next=new URLSearchParams(current);next.set('tab','lots');if(value)next.set('expiry',value);else next.delete('expiry');if(value!=='near'&&value!=='soon')next.delete('days');return next;},{replace:true});
 };
 const selectDays=(value:string)=>{
  setPage(1);
  setParams(current=>{const next=new URLSearchParams(current),picked=expiryNoticeDays(value);if(picked===30)next.delete('days');else next.set('days',String(picked));return next;},{replace:true});
 };
 const [mode,setMode]=useState<Mode>('lots'),[data,setData]=useState<any>(null),[page,setPage]=useState(1),[query,setQuery]=useState(''),[search,setSearch]=useState(''),[version,setVersion]=useState(0),[loading,setLoading]=useState(true),[failed,setFailed]=useState(false),[action,setAction]=useState<Action|null>(null),[draft,setDraft]=useState(initial),[busy,setBusy]=useState(false),[lot,setLot]=useState<any>(null);
 const [productQuery,setProductQuery]=useState(''),[products,setProducts]=useState<any[]>([]),[productError,setProductError]=useState(false),[productBusy,setProductBusy]=useState(false);
 const refresh=()=>setVersion(v=>v+1);
 useEffect(()=>{setPage(1);setMode('lots');},[expiry,days]);
 useEffect(()=>{const id=setTimeout(()=>{setSearch(query);setPage(1)},300);return()=>clearTimeout(id)},[query]);
 useEffect(()=>{const ctl=new AbortController();setLoading(true);setFailed(false);const path=mode==='lots'?'':'/'+mode;api.get('/inventory/lots'+path,{signal:ctl.signal,params:{page,limit:20,...(mode==='lots'?{expiry,q:search,...(near&&days!==30?{days}:{})}:{})}}).then(r=>{if(!ctl.signal.aborted)setData(r.data.data)}).catch(()=>{if(!ctl.signal.aborted)setFailed(true)}).finally(()=>{if(!ctl.signal.aborted)setLoading(false)});return()=>ctl.abort()},[mode,page,expiry,near,days,search,version]);
 useEffect(()=>{if(action!=='assign'&&action!=='reorder')return;const ctl=new AbortController();setProductError(false);setProductBusy(true);const id=setTimeout(()=>{api.get('/inventory/balances',{signal:ctl.signal,params:{q:productQuery,limit:25}}).then(r=>{if(!ctl.signal.aborted)setProducts(r.data.data.rows)}).catch(()=>{if(!ctl.signal.aborted)setProductError(true)}).finally(()=>{if(!ctl.signal.aborted)setProductBusy(false)})},250);return()=>{clearTimeout(id);ctl.abort()}},[action,productQuery]);
 const place=(id:number)=>!id?'Non affecté':warehouses.find(w=>w.id===id)?.name||'#'+id;
 const changeMode=(value:Mode)=>{if(value===mode)return;setMode(value);setData(null);setPage(1)};
 const open=(a:Action,row?:any)=>{setAction(a);setLot(row||null);setDraft({...initial,...(row?{productId:String(row.productId),lotId:String(row.id)}:{})});setProductQuery('');setProducts([])};
 const set=(key:keyof Draft,value:string)=>setDraft(d=>({...d,[key]:value}));
 const submit=async(e:React.FormEvent)=>{e.preventDefault();if(!action||busy)return;setBusy(true);
 const base={productId:Number(draft.productId),warehouseId:draft.warehouseId?Number(draft.warehouseId):null};
 try{
 if(action==='reorder')await api.put('/inventory/lots/reorder',{...base,minimum:Number(draft.minimum)});
 else if(action==='assign')await postFinancial('/inventory/lots/assign',{...base,code:draft.code,manufacturedOn:draft.manufacturedOn||null,expiresOn:draft.expiresOn||null,quantity:Number(draft.quantity),reason:draft.reason},'lot.assign');
 else if(action==='transfer')await postFinancial('/inventory/lots/transfer',{productId:base.productId,lotId:Number(draft.lotId),toWarehouseId:base.warehouseId,quantity:Number(draft.quantity),reason:draft.reason},'lot.transfer');
 else await postFinancial('/inventory/lots/dispose',{productId:base.productId,lotId:Number(draft.lotId),quantity:Number(draft.quantity),reason:draft.reason},'lot.dispose');
 toast.success('Opération enregistrée');setAction(null);refresh();
 }catch(e:any){toast.error(e.response?.data?.message||e.message||'Opération impossible')}finally{setBusy(false)}};
 const selected=products.find(p=>String(p.id)===draft.productId);
 const lotBadge=(value:string|null)=>{
  const stage=lotExpiryStage(value,data?.today||'',data?.expiryUntil||'');
  return <div className="lot-expiry-status"><span className={'sa-pill '+(stage==='expired'||stage==='today'?'sa-negative':'sa-neutral')}>{expiryLabel[stage]}</span>{value&&<small>{dateFr(value)}</small>}</div>;
 };
 return <section className="sa-panel"><header className="sa-panel-head"><div><h2>Lots et traçabilité</h2><p>Identification, péremption et disponibilité commerciale.</p></div><button className="sa-button sa-secondary" onClick={refresh}><RefreshCw size={15}/> Actualiser</button></header>
 <div className="sa-toolbar">{([{id:'lots',label:'Lots'},{id:'movements',label:'Mouvements'},{id:'reorder',label:'Réapprovisionnement'}] as const).map(x=><button key={x.id} className={'sa-button '+(mode===x.id?'sa-primary':'sa-secondary')} onClick={()=>changeMode(x.id)}>{x.label}</button>)}</div>
 <div className="sa-notice"><AlertTriangle size={17}/> L’identification ne crée pas de stock. Un produit suivi par lots ne peut être vendu qu’à partir de lots identifiés non périmés. Les lots non datés sont utilisés après les lots datés.</div>
 <div className="sa-toolbar" style={{marginTop:14}}>{mode==='lots'&&<><label className="sa-search"><Search size={16}/><input aria-label="Code de lot" placeholder="Code de lot" value={query} onChange={e=>setQuery(e.target.value)}/></label><select aria-label="Péremption" value={expiry} onChange={e=>selectExpiry(e.target.value)}><option value="">Tous les lots</option><option value="expired">Lots périmés</option><option value="today">Expire aujourd’hui</option><option value="near">Expire dans les {days} prochains jours</option>{expiry==='soon'&&<option value="soon">Aujourd’hui et les {days} prochains jours</option>}</select>{near&&<label>Délai du filtre<select value={days} onChange={e=>selectDays(e.target.value)}>{expiryNoticeDaysOptions.map(n=><option key={n} value={n}>{n} jours</option>)}</select></label>}<button className="sa-button sa-primary" onClick={()=>open('assign')}><Plus size={16}/> Identifier un lot</button></>}{mode==='reorder'&&<button className="sa-button sa-primary" onClick={()=>open('reorder')}><Plus size={16}/> Définir un seuil</button>}</div>
 {!loading&&!failed&&mode==='lots'&&expiry&&data?.today&&<p className="sa-notice" role="status">Lots avec du stock au {dateFr(data.today)}, heure de Kinshasa.{(expiry==='near'||expiry==='soon')&&data.expiryUntil?' Jusqu’au '+dateFr(data.expiryUntil)+' inclus.':''}</p>}
 {loading?<PageSkeleton/>:failed?<LoadFailure onRetry={refresh}/>:<><div className="sa-table-wrap"><table className="sa-table"><thead>{mode==='lots'?<tr><th>Produit / lot</th><th>Emplacement</th><th>Quantité</th><th>Expiration</th><th>Actions</th></tr>:mode==='movements'?<tr><th>Lot</th><th>Mouvement</th><th>Quantité</th><th>Motif / référence</th><th>Date</th></tr>:<tr><th>Produit</th><th>Emplacement</th><th>Disponible</th><th>Seuil</th><th>État</th></tr>}</thead><tbody>{(data?.rows||[]).map((r:any)=>mode==='lots'?<tr key={r.id}><td><strong>{r.productName||'#'+r.productId}</strong><small>{r.code}</small></td><td>{place(r.locationKey)}</td><td>{r.quantity}</td><td>{lotBadge(r.expiresOn)}</td><td><div className="sa-row-actions"><button className="sa-button sa-small sa-secondary" disabled={!r.quantity} onClick={()=>open('transfer',r)}>Transférer</button><button className="sa-button sa-small sa-secondary" disabled={!r.quantity} onClick={()=>open('dispose',r)}>Sortie</button></div></td></tr>:mode==='movements'?<tr key={r.id}><td>#{r.lotId}</td><td>{label[r.kind]||r.kind}</td><td>{r.quantity>0?'+':''}{r.quantity}</td><td>{r.reason}{r.saleId&&<small>Vente #{r.saleId}</small>}</td><td>{new Date(r.createdAt).toLocaleString('fr-FR')}</td></tr>:<tr key={r.id}><td>{r.productName}</td><td>{place(r.locationKey)}</td><td>{r.available}</td><td>{r.minimum}</td><td><span className={'sa-pill '+(r.needsReorder?'sa-negative':'sa-positive')}>{r.needsReorder?'À réapprovisionner':'Suffisant'}</span></td></tr>)}</tbody></table></div>{!data?.rows?.length&&<div className="sa-empty">{mode==='lots'&&expiry?'Aucun lot en stock ne correspond à ce filtre.':'Aucun résultat'}</div>}<footer className="sa-pager"><span>{data?.total||0} résultats · Page {page}</span><div><button className="sa-button sa-secondary" disabled={page<=1} onClick={()=>setPage(p=>p-1)}>Précédent</button><button className="sa-button sa-secondary" disabled={page*20>=(data?.total||0)} onClick={()=>setPage(p=>p+1)}>Suivant</button></div></footer></>}
 <Modal isOpen={!!action} onClose={()=>{if(!busy)setAction(null)}} title={action==='assign'?'Identifier un lot':action==='reorder'?'Seuil de réapprovisionnement':action==='transfer'?'Transférer le lot':'Sortie définitive du lot'} icon={Package}><form className="sa-form" onSubmit={submit}>
 {(action==='assign'||action==='reorder')&&<><label>Recherche produit<input value={productQuery} onChange={e=>{setProductQuery(e.target.value);set('productId','')}} placeholder="Nom du produit"/></label><label>Produit<select required value={draft.productId} onChange={e=>set('productId',e.target.value)} disabled={productBusy}><option value="">{productBusy?'Recherche…':'Sélectionner'}</option>{products.map(p=><option key={p.id} value={p.id}>{p.nom} · Stock {p.stock}</option>)}</select></label>{productError&&<p>Chargement impossible. Modifiez la recherche pour réessayer.</p>}</>}
 {lot&&<div className="sa-notice">{lot.productName||'#'+lot.productId} · {lot.code} · {place(lot.locationKey)} · {lot.quantity} unités</div>}
 {action!=='dispose'&&<label>{action==='transfer'?'Destination':'Emplacement'}<select value={draft.warehouseId} onChange={e=>set('warehouseId',e.target.value)}><option value="" disabled={action==='transfer'&&lot?.locationKey===0}>Non affecté</option>{warehouses.filter(w=>w.active&&(action!=='transfer'||w.id!==lot?.locationKey)).map(w=><option key={w.id} value={w.id}>{w.name}</option>)}</select></label>}
 {action==='assign'&&<><label>Code du lot<input required maxLength={80} value={draft.code} onChange={e=>set('code',e.target.value)}/></label><div className="sa-ticket-fields"><label>Fabrication<input type="date" value={draft.manufacturedOn} onChange={e=>set('manufacturedOn',e.target.value)}/></label><label>Expiration<input type="date" value={draft.expiresOn} onChange={e=>set('expiresOn',e.target.value)}/></label></div><div className="sa-notice">Identifiez uniquement les quantités physiques réellement présentes. La vente de ce produit exigera ensuite un lot identifié.</div></>}
 {action==='reorder'?<label>Seuil minimum<input required type="number" min={0} step={1} value={draft.minimum} onChange={e=>set('minimum',e.target.value)}/></label>:<><label>Quantité<input required type="number" min={1} max={lot?.quantity||2147483647} step={1} value={draft.quantity} onChange={e=>set('quantity',e.target.value)}/></label><label>Motif<textarea required rows={3} maxLength={250} value={draft.reason} onChange={e=>set('reason',e.target.value)}/></label></>}
 {action==='dispose'&&<div className="sa-notice">Cette sortie réduit le stock total et enregistre une perte financière. Confirmez uniquement après vérification physique.</div>}
 <button className="sa-button sa-primary" disabled={busy||!draft.productId||(action==='transfer'&&Number(draft.warehouseId||0)===lot?.locationKey)}>Confirmer</button></form></Modal></section>
}
