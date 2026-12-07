import {useEffect,useState} from 'react';
import {BarChart3,ScanLine,ShoppingCart,ShoppingBag,Truck,FileText,Sparkles,AlertCircle} from 'lucide-react';
import api from '../api/axios';
import {useAuthStore} from '../store/useAuthStore';

const modules={
 pos:{icon:ShoppingCart,fr:'Point de vente',en:'Point of sale'},
 barcode:{icon:ScanLine,fr:'Lecteur de codes-barres',en:'Barcode scanner'},
 purchases:{icon:ShoppingBag,fr:'Achats',en:'Purchases'},
 suppliers:{icon:Truck,fr:'Fournisseurs',en:'Suppliers'},
 documents:{icon:FileText,fr:'Documents commerciaux',en:'Commercial documents'},
 analytics:{icon:BarChart3,fr:'Statistiques détaillées',en:'Detailed analytics'},
 ai:{icon:Sparkles,fr:'Assistant IA',en:'AI assistant'},
};
const essentials:Record<string,[string,string]>={products:['Produits','Products'],sales:['Historique des ventes','Sales history'],clients:['Clients','Customers']};
type Id=keyof typeof modules;
type Plan={revision:number;enabled:string[];configured:boolean};
type Payload={plan:Plan;catalog:Record<string,string[]>;core:string[]};
type Notice={kind:'error'|'success';text:string};

export default function ModuleSettings(){
 const {language,user,setWorkspaceModules}=useAuthStore(),fr=language!=='en';
 const [data,setData]=useState<Payload|null>(null),[loading,setLoading]=useState(true),[pending,setPending]=useState<string|null>(null),[notice,setNotice]=useState<Notice|null>(null),[reload,setReload]=useState(0);
 const tr=(a:string,b:string)=>fr?a:b;
 const name=(id:string)=>id in essentials?essentials[id][fr?0:1]:(modules[id as Id]?.[fr?'fr':'en']||id);
 useEffect(()=>{
  const ctl=new AbortController();setLoading(true);
  api.get('/workspace/module-settings',{signal:ctl.signal}).then(r=>{if(!ctl.signal.aborted)setData(r.data.data);})
   .catch(()=>{if(!ctl.signal.aborted)setData(null);})
   .finally(()=>{if(!ctl.signal.aborted)setLoading(false);});
  return()=>ctl.abort();
 },[reload,user?.id]);
 async function change(id:Id,enabled:boolean){
  if(!data||pending||!user?.id)return;
  const actor=user.id;setPending(id);setNotice(null);
  try{
   const {data:r}=await api.put('/workspace/module-settings',{id,enabled,revision:data.plan.revision});
   const next=r.data.plan as Plan;
   if(useAuthStore.getState().user?.id!==actor)return;
   setData(v=>v&&{...v,plan:next});
   if(next.configured)setWorkspaceModules(actor,next.enabled);
   const linked=(r.data.added as string[]).filter(dep=>dep!==id).map(name);
   setNotice({kind:'success',text:linked.length?tr('Prérequis activés : ','Required modules enabled: ')+linked.join(', ')+'.':
      tr('Configuration enregistrée.','Configuration saved.')});
  }catch(err){
   const result=(err as {response?:{data?:{error?:string;blockers?:string[];plan?:Plan}}})?.response?.data;
   if(result?.error==='MODULE_REQUIRED'){
    setNotice({kind:'error',text:tr('Désactivez d’abord : ','Turn off these modules first: ')+(result.blockers||[]).map(name).join(', ')+'.'});
   }else if(result?.error==='MODULE_OPEN_REGISTER'){
    setNotice({kind:'error',text:tr('Clôturez les caisses ouvertes avant de retirer le point de vente.','Close open registers before turning off the point of sale.')});
   }else if(result?.error==='MODULE_PLAN_CHANGED'&&result.plan){
    const plan=result.plan;setData(v=>v&&{...v,plan});
    if(plan.configured)setWorkspaceModules(actor,plan.enabled);
    setNotice({kind:'error',text:tr('La configuration a changé. Elle est à jour : réessayez.','The configuration changed. It has been refreshed; try again.')});
   }else setNotice({kind:'error',text:tr('Modification non enregistrée. Réessayez.','Change was not saved. Try again.')});
  }finally{setPending(null);}
 }
 if(loading)return <p role="status">{tr('Chargement des modules…','Loading modules…')}</p>;
 if(!data)return <div role="alert" className="lumo-module-message"><p>{tr('Les modules ne sont pas disponibles pour le moment.','Modules are temporarily unavailable.')}</p><button type="button" className="btn-premium" onClick={()=>setReload(v=>v+1)}>{tr('Réessayer','Try again')}</button></div>;
 return <section className="lumo-module-settings" aria-label={tr('Modules de l’entreprise','Workspace modules')}>
  <p>{tr('La navigation de l’équipe suit ces réglages, sans supprimer les données ni ajouter de permissions.','Team navigation follows these settings without deleting records or granting permissions.')}</p>
  <div className="lumo-module-core"><strong>{tr('Toujours disponibles selon les rôles','Always available according to permissions')}</strong><span>{data.core.map(name).join(' · ')}</span></div>
  {notice&&<div className="lumo-module-message" role={notice.kind==='error'?'alert':'status'} data-kind={notice.kind}><AlertCircle size={17} aria-hidden="true"/>{notice.text}</div>}
  <div className="lumo-module-grid">{(Object.keys(modules) as Id[]).map(id=>{
   const meta=modules[id],Icon=meta.icon,checked=data.plan.enabled.includes(id),deps=data.catalog[id]||[];
   const missing=deps.filter(dep=>!(data.core.includes(dep)||data.plan.enabled.includes(dep)));
   return <article key={id} className="lumo-module-option">
    <span className="lumo-module-icon"><Icon size={20} aria-hidden="true"/></span>
    <div><h3>{name(id)}</h3><p>{deps.length?tr('Requiert : ','Requires: ')+deps.map(name).join(', '):tr('Aucun module supplémentaire requis.','No additional module required.')}</p>
    {missing.length>0&&<small>{tr('Activés ensemble : ','Enabled together: ')+missing.map(name).join(', ')}</small>}</div>
    <button type="button" role="switch" aria-label={name(id)} aria-checked={checked} disabled={!!pending} onClick={()=>void change(id,!checked)}>
     {pending===id?tr('En cours…','Saving…'):checked?tr('Actif','On'):tr('Inactif','Off')}
    </button>
   </article>;
  })}</div>
 </section>;
}
