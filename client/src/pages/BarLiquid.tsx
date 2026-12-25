import {useEffect,useState} from 'react';
import {Droplets,RefreshCw} from 'lucide-react';
import api from '../api/axios';
import {postFinancial} from '../api/financialOperation';
type Product={id:number;nom:string;devise:string;availableStock?:number;serialTracked?:boolean;variantes?:unknown[];metadata?:Record<string,unknown>};
type Bottle={id:number;productName:string;volumeMl:number;remainingMl:number;revision:number;currency:'CDF'|'USD';costMinor:string};
type Movement={id:number;bottleId:number;kind:'OPEN'|'WASTE'|'SERVICE';quantityMl:number;reason:string};
type Result={bottles:Bottle[];recent:Movement[];page:number;pages:number;count:number};
const errorText=(e:any)=>e?.response?.data?.message||e?.message||'Opération indisponible';
export default function BarLiquid({onStockChange,refreshVersion}:{onStockChange:()=>void;refreshVersion:number}){
 const [data,setData]=useState<Result|null>(null),[page,setPage]=useState(1),[products,setProducts]=useState<Product[]>([]),[catalogPage,setCatalogPage]=useState(1),[catalogPages,setCatalogPages]=useState(1);
 const [productId,setProductId]=useState(''),[volume,setVolume]=useState(''),[full,setFull]=useState(false);
 const [waste,setWaste]=useState<Bottle|null>(null),[qty,setQty]=useState(''),[reason,setReason]=useState(''),[confirmed,setConfirmed]=useState(false);
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[error,setError]=useState(false);
 const load=async()=>{try{const r=await api.get('/bar/liquid',{params:{page}});setData(r.data.data);setError(false);if(page>r.data.data.pages)setPage(r.data.data.pages);}catch(e){setError(true);setNotice(errorText(e));}};
 const catalog=async()=>{try{const r=await api.get('/products',{params:{page:catalogPage,limit:100}});setProducts(r.data.data.data);setCatalogPages(r.data.data.pagination.pages||1);}catch(e){setNotice(errorText(e));}};
 useEffect(()=>{void load();},[page,refreshVersion]);useEffect(()=>{void catalog();},[catalogPage]);
 async function act(fn:()=>Promise<unknown>,message:string,reset:()=>void){
  if(busy)return;setBusy(true);setNotice('');
  try{await fn();reset();onStockChange();setNotice(message);}catch(e){setNotice(errorText(e));}finally{await load();await catalog();setBusy(false);}
 }
 const eligible=products.filter(p=>Number(p.availableStock??0)>0&&!p.serialTracked&&!p.variantes?.length&&!p.metadata?.posFamilyName&&!p.metadata?.barRecipe);
 function choose(value:string){setProductId(value);const item=eligible.find(p=>String(p.id)===value);setVolume(item?.metadata?.volumeMl==null?'':String(item.metadata.volumeMl));setFull(false);}
 return <section id="bar-stock" className="sa-panel bar-section bar-liquid"><header className="sa-panel-head"><div><h2><Droplets size={19}/> Stock liquide</h2><p>Les bouteilles ouvertes sont comptées séparément du stock scellé. Aucun revenu à l’ouverture.</p></div><button className="sa-button sa-secondary" onClick={()=>{void load();void catalog();}} disabled={busy}><RefreshCw size={16}/> Actualiser</button></header>
 {notice&&<p className="sa-notice" role={error?'alert':'status'}>{notice}</p>}
 <form className="bar-form" onSubmit={e=>{e.preventDefault();if(!full)return;void act(()=>postFinancial('/bar/liquid/open',{productId:Number(productId),volumeMl:Number(volume),confirmedFull:true},'bar.bottle.open'),'Bouteille ouverte : volume transféré, aucune charge enregistrée.',()=>{setProductId('');setVolume('');setFull(false);});}}>
 <h3>Ouvrir une bouteille scellée</h3><label>Article du stock central<select required value={productId} onChange={e=>choose(e.target.value)} disabled={busy}><option value="">Choisir une bouteille</option>{eligible.map(p=><option key={p.id} value={p.id}>{p.nom} · {p.devise}</option>)}</select></label>
 <div className="sa-row-actions"><button type="button" className="sa-button sa-secondary" disabled={busy||catalogPage<=1} onClick={()=>{choose('');setCatalogPage(n=>n-1);}}>Précédent</button><span>Catalogue {catalogPage}/{catalogPages}</span><button type="button" className="sa-button sa-secondary" disabled={busy||catalogPage>=catalogPages} onClick={()=>{choose('');setCatalogPage(n=>n+1);}}>Suivant</button></div>
 <label>Contenance exacte (ml)<input type="number" min={1} max={100000} required value={volume} disabled={busy} onChange={e=>{setVolume(e.target.value);setFull(false);}}/></label>
 <label className="sa-check"><input type="checkbox" checked={full} required disabled={busy} onChange={e=>setFull(e.target.checked)}/> Je confirme l’ouverture physique d’une bouteille pleine de cette contenance.</label>
 <button className="sa-button sa-primary" disabled={busy||!full||!productId}>Confirmer l’ouverture</button>
 </form>
 {data&&!error? <>{!data.bottles.length&&<p className="sa-empty">Aucune bouteille ouverte. Sélectionnez une bouteille scellée pour commencer.</p>}<div className="bar-grid">{data.bottles.map(b=><article key={b.id} className="bar-table"><h3>#{b.id} · {b.productName}</h3><strong>{b.remainingMl} / {b.volumeMl} ml</strong><progress max={b.volumeMl} value={b.remainingMl} aria-label="Volume restant"/><button className="sa-button sa-secondary" disabled={busy} onClick={()=>{setWaste(b);setQty('');setReason('');setConfirmed(false);}}>Enregistrer une perte</button></article>)}</div>
 <div className="sa-row-actions bar-liquid-pager"><button className="sa-button sa-secondary" disabled={busy||page<=1} onClick={()=>setPage(n=>n-1)}>Précédent</button><span>{data.count} bouteille(s) ouvertes · Page {page}/{data.pages}</span><button className="sa-button sa-secondary" disabled={busy||page>=data.pages} onClick={()=>setPage(n=>n+1)}>Suivant</button></div>
 {waste&&<form className="bar-form" onSubmit={e=>{e.preventDefault();if(!confirmed)return;void act(()=>postFinancial('/bar/liquid/'+waste.id+'/waste',{revision:waste.revision,quantityMl:Number(qty),reason,confirmLoss:true},'bar.bottle.waste'),'Perte comptabilisée, aucun retour en stock.',()=>setWaste(null));}}><h3>Perte · bouteille #{waste.id}</h3><label>Volume perdu (ml)<input type="number" min={1} max={waste.remainingMl} value={qty} required onChange={e=>setQty(e.target.value)}/></label><label>Motif<input required maxLength={250} value={reason} onChange={e=>setReason(e.target.value)}/></label><label className="sa-check"><input type="checkbox" required checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> Je confirme le volume physiquement perdu.</label><div className="sa-row-actions"><button className="sa-button sa-primary" disabled={busy||!confirmed}>Confirmer la perte</button><button type="button" className="sa-button sa-secondary" disabled={busy} onClick={()=>setWaste(null)}>Retour</button></div></form>}
 <div className="bar-form"><h3>Derniers mouvements liquides</h3>{data.recent.map(m=><div className="sa-setting-row" key={m.id}><strong>Bouteille #{m.bottleId} · {m.kind==='OPEN'?'Ouverture':m.kind==='SERVICE'?'Service recette':'Perte'} · {m.quantityMl} ml</strong><small>{m.reason}</small></div>)}</div></>:<p className="sa-empty">{error?'Stock liquide indisponible. Réessayez.':'Chargement du stock liquide…'}</p>}
 </section>;
}
