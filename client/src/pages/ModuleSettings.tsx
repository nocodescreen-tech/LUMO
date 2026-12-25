import SetupGuide from '../components/setup/SetupGuide';
import {useEffect,useState} from 'react';
import {BarChart3,ScanLine,ShoppingCart,ShoppingBag,Truck,FileText,Sparkles,AlertCircle,type LucideIcon} from 'lucide-react';
import api from '../api/axios';
import {useAuthStore} from '../store/useAuthStore';
import {workspaceIcons} from '../design-system/workspaceNavigation';

const modules={
 pos:{icon:ShoppingCart,fr:'Point de vente',en:'Point of sale',hint:['Encaissez les ventes au comptoir.','Ring up counter sales.']},
 bar:{icon:workspaceIcons['/bar'],fr:'Service Bar',en:'Bar service',hint:['Tables, commandes et encaissement à la caisse centrale.','Tables, orders and central cash checkout.']},
 barcode:{icon:ScanLine,fr:'Lecteur de codes-barres',en:'Barcode scanner',hint:['Scannez les produits en caisse.','Scan products at checkout.']},
 purchases:{icon:ShoppingBag,fr:'Achats',en:'Purchases',hint:['Enregistrez et suivez vos approvisionnements.','Record and track purchases.']},
 suppliers:{icon:Truck,fr:'Fournisseurs',en:'Suppliers',hint:['Gérez vos partenaires et leurs coordonnées.','Manage supplier contacts.']},
 documents:{icon:FileText,fr:'Documents commerciaux',en:'Commercial documents',hint:['Créez des devis, factures et bons de livraison.','Create quotes, invoices and delivery notes.']},
 analytics:{icon:BarChart3,fr:'Statistiques détaillées',en:'Detailed analytics',hint:['Analysez les ventes et la performance.','Review sales and performance.']},
 ai:{icon:Sparkles,fr:'Assistant IA',en:'AI assistant',hint:['Consultez les recommandations du tableau de bord.','Review dashboard recommendations.']},
 crm:{icon:workspaceIcons['/crm'],fr:'CRM et performance',en:'Sales CRM',hint:['Suivez les prospects, relances et objectifs commerciaux.','Track leads, follow-ups and sales targets.']},
 budgets:{icon:workspaceIcons['/budgets'],fr:'Budgets et engagements',en:'Budgets and commitments',hint:['Suivez les dépenses engagées et disponibles.','Track spending commitments and available budgets.']},
 expenseApprovals:{icon:workspaceIcons['/expense-approvals'],fr:'Approbations de dépenses',en:'Expense approvals',hint:['Soumettez, contrôlez et validez des demandes.','Submit, review and approve requests.']},
 accounting:{icon:workspaceIcons['/accounting'],fr:'Comptabilité',en:'Accounting',hint:['Consultez le journal et les clôtures.','Review journal entries and closing periods.']},
 receivables:{icon:workspaceIcons['/receivables'],fr:'Créances et échéances',en:'Receivables and due dates',hint:['Suivez les soldes, échéances et règlements des clients.','Track customer balances, due dates and payments.']},
 treasury:{icon:workspaceIcons['/treasury'],fr:'Trésorerie',en:'Treasury',hint:['Gérez les comptes bancaires, Mobile Money et rapprochements.','Manage bank and mobile money accounts and reconciliations.']},
 hr:{icon:workspaceIcons['/hr'],fr:'Ressources humaines',en:'Human resources',hint:['Tenez les dossiers et l’historique de l’équipe.','Maintain staff records and history.']},
 staffAssignments:{icon:workspaceIcons['/staff-assignments'],fr:'Affectations d’équipe',en:'Staff assignments',hint:['Rattachez les collaborateurs aux points de travail.','Assign staff to work locations.']},
 leave:{icon:workspaceIcons['/leave'],fr:'Congés et absences',en:'Leave and absences',hint:['Suivez les demandes et absences de l’équipe.','Track leave requests and absences.']},
 payroll:{icon:workspaceIcons['/payroll'],fr:'Paie et rémunérations',en:'Payroll and compensation',hint:['Gérez les rémunérations et bulletins.','Manage compensation and payslips.']},
} as const;
const groups=[
 {id:'commerce',names:['Commerce','Sales'],ids:['crm','pos','bar','barcode','documents','analytics','ai']},
 {id:'stock',names:['Stock et achats','Stock and purchasing'],ids:['purchases','suppliers']},
 {id:'finance',names:['Finance','Finance'],ids:['budgets','expenseApprovals','accounting','receivables','treasury']},
 {id:'people',names:['Équipe et RH','People and HR'],ids:['hr','staffAssignments','leave','payroll']},
] as const;
const essentials:Record<string,[string,string]>={products:['Produits','Products'],sales:['Historique des ventes','Sales history'],clients:['Clients','Customers']};
type Id=keyof typeof modules;
type Plan={revision:number;enabled:string[];configured:boolean};
type Payload={plan:Plan;catalog:Record<string,string[]>;core:string[]};
type Notice={kind:'error'|'success';text:string};

export function ModuleRow({icon:Icon,title,detail,dependency,enabled,pending,disabled,switchText,onToggle}:{
 icon:LucideIcon;title:string;detail:string;dependency?:string;enabled:boolean;pending?:boolean;disabled?:boolean;
 switchText:string;onToggle:()=>void;
}){
 return <article className="lumo-module-option" data-enabled={enabled}>
  <span className="lumo-module-icon"><Icon size={19} aria-hidden="true"/></span>
  <div className="lumo-module-copy"><h4>{title}</h4><p>{detail}</p>{dependency&&<small>{dependency}</small>}</div>
  <button type="button" role="switch" aria-label={title} aria-checked={enabled} aria-busy={pending||undefined} disabled={disabled} onClick={onToggle}>{switchText}</button>
 </article>;
}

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
   }else if(result?.error==='MODULE_OPEN_BAR_TICKET'){
    setNotice({kind:'error',text:tr('Clôturez les commandes Bar ouvertes avant de désactiver le module.','Close open bar orders before turning off the module.')});
   }else if(result?.error==='MODULE_OPEN_BAR_BOTTLE'){
    setNotice({kind:'error',text:tr('Le stock liquide contient encore des bouteilles ouvertes.','Open bottles remain in liquid inventory.')});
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
  {!data.plan.enabled.length&&<SetupGuide id="modules" title={['Choisir les modules utiles','Choose the modules you need']}
   description={['Commencez par Point de vente pour une caisse, ou Documents commerciaux pour des devis et factures. Les autres modules peuvent attendre.','Start with Point of sale for a till, or Commercial documents for quotes and invoices. Leave other modules off until needed.']}/>}
  <div className="lumo-module-core"><strong>{tr('Toujours disponibles selon les rôles','Always available according to permissions')}</strong><span>{data.core.map(name).join(' · ')}</span></div>
  {notice&&<div className="lumo-module-message" role={notice.kind==='error'?'alert':'status'} data-kind={notice.kind}><AlertCircle size={17} aria-hidden="true"/>{notice.text}</div>}
  {groups.map(group=>{
   const ids=group.ids.filter(id=>Object.hasOwn(data.catalog,id));
   if(!ids.length)return null;
   const count=ids.filter(id=>data.plan.enabled.includes(id)).length;
   return <section className="lumo-module-family" key={group.id} aria-labelledby={'module-family-'+group.id}>
    <header><h3 id={'module-family-'+group.id}>{group.names[fr?0:1]}</h3><small>{count}/{ids.length} {tr('actifs','active')}</small></header>
    <div className="lumo-module-grid">{ids.map(id=>{
     const meta=modules[id],checked=data.plan.enabled.includes(id),deps=(data.catalog[id]||[]).filter(dep=>!data.core.includes(dep));
     const missing=deps.filter(dep=>!data.plan.enabled.includes(dep));
     const dependency=missing.length?tr('Activés ensemble : ','Enabled together: ')+missing.map(name).join(', '):
      deps.length?tr('Requiert : ','Requires: ')+deps.map(name).join(', '):undefined;
     return <ModuleRow key={id} title={name(id)} icon={meta.icon} detail={meta.hint[fr?0:1]} dependency={dependency}
      enabled={checked} pending={pending===id} disabled={!!pending}
      switchText={pending===id?tr('En cours…','Saving…'):checked?tr('Actif','On'):tr('Inactif','Off')} onToggle={()=>void change(id,!checked)}/>;
    })}</div>
   </section>;
  })}
 </section>;
}
