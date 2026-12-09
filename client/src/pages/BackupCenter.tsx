import './service-commercial.css';
import {useTranslation} from '../hooks/useTranslation';
import React,{useEffect,useState,useRef} from 'react';
import {Clock3,Database,Download,ShieldCheck,Mail,RefreshCw,FileCheck,AlertTriangle} from 'lucide-react';
import api from '../api/axios';
import Modal from '../components/common/Modal';
import BackupRecoveryDetails from '../components/common/BackupRecoveryDetails';
import {backupNeedsReview,backupRecoveryReference,type BackupRecoveryReference} from '../utils/backupRecoveryReference';
import {PageSkeleton} from '../design-system/PageSkeleton';
import {LoadFailure} from '../design-system/LoadFailure';
import {toast} from 'sonner';
import './superadmin.css';
const labels:Record<string,string>={GENERATED:'Générée',DELIVERED:'Transmise au service email',STORED:'Stockée à distance',PARTIAL:'Copie de secours incomplète',FAILED:'Échec',RUNNING:'En cours',DOWNLOAD:'Téléchargement',EMAIL:'Email',SCHEDULED:'Planifiée'};
const failures:Record<string,string>={R2_COPY_FAILED:"R2 non vérifié ; copie Firebase conservée.",FIREBASE_COPY_FAILED:"Copie R2 vérifiée ; copie Firebase manquante.",BOTH_COPIES_FAILED:"Aucune copie confirmée.",BACKUP_STORAGE_CONFIG:"Configuration Cloudflare R2 incomplète.",BACKUP_STORAGE_MODE:"Le stockage de sauvegarde doit être réglé sur R2.",R2_BACKUP_UNVERIFIED:"La copie R2 n’a pas été confirmée. Vérifiez le registre avant toute nouvelle tentative.",FIREBASE_UNAVAILABLE:"Firebase indisponible."};
const names:Record<string,string>={products:'Produits',sales:'Ventes',clients:'Clients',fournisseurs:'Fournisseurs',purchases:'Achats',movements:'Mouvements',sessions:'Caisses',journal:'Journal financier',expenses:'Dépenses',staffPayments:'Paiements équipe',workspaceModulePlan:'Modules de l’entreprise',billingProfile:'Profil de facturation',supportTickets:'Tickets',subUsers:'Équipe',branches:'Succursales',warehouses:'Entrepôts'};
const error=(e:any)=>e.response?.data?.message||e.message||'Opération impossible';
type BackupSchedule={enabled:boolean;time:string;timezone:string;available:boolean};
const validScheduleTime=(time:string)=>/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time);
function BackupScheduleForm({schedule,fr,onSaved}:{schedule:BackupSchedule;fr:boolean;onSaved:(value:BackupSchedule)=>void}){
 const [enabled,setEnabled]=useState(schedule.enabled),[time,setTime]=useState(schedule.time);
 const [saving,setSaving]=useState(false),[notice,setNotice]=useState<{kind:'ok'|'error';text:string}|null>(null);
 const formLock=useRef(false);
 const id=React.useId();
 const changes=enabled!==schedule.enabled||time!==schedule.time;
 const blocked=saving||!changes||enabled&&(!schedule.available||!validScheduleTime(time));
 const save=async(e:React.FormEvent)=>{
  e.preventDefault();
  if(blocked||formLock.current)return;
  formLock.current=true;setSaving(true);setNotice(null);
  try{
   const {data}=await api.put('/backup/schedule',{enabled,time:validScheduleTime(time)?time:schedule.time});
   const stored:BackupSchedule=data.data;
   onSaved(stored);setEnabled(stored.enabled);setTime(stored.time);
   setNotice({kind:'ok',text:fr?'Planification enregistrée.':'Schedule saved.'});
  }catch(e:any){
   const unavailable=e.response?.status===503;
   setNotice({kind:'error',text:unavailable
    ?(fr?'Le serveur n’est pas prêt à envoyer les sauvegardes.':'The server is not ready to send backups.')
    :(fr?'Impossible d’enregistrer. Réessayez.':'Could not save the schedule. Try again.')});
  }finally{formLock.current=false;setSaving(false);}
 };
 return <form className="lumo-backup-schedule" aria-labelledby={id} onSubmit={save}>
  <header><Clock3 size={20} aria-hidden="true"/><div>
   <h3 id={id}>{fr?'Sauvegarde automatique':'Automatic backup'}</h3>
   <p>{fr?'Une archive chiffrée par jour vers Cloudflare R2, à l’heure de Kinshasa.':'One encrypted archive a day to Cloudflare R2, in Kinshasa time.'}</p>
  </div></header>
  {!schedule.available&&<p role="status" className="lumo-backup-schedule-state">{fr?'L’envoi automatique n’est pas disponible sur ce serveur.':'Automatic backup is unavailable on this server.'}</p>}
  <div className="lumo-backup-schedule-controls">
   <label><input type="checkbox" checked={enabled} disabled={saving||(!schedule.available&&!schedule.enabled)} onChange={e=>{setEnabled(e.target.checked);setNotice(null);}}/>{fr?'Activer la sauvegarde quotidienne':'Enable daily backup'}</label>
   <label>{fr?'Heure (Kinshasa)':'Time (Kinshasa)'}<input type="time" required step={60} value={time} disabled={saving||!enabled||!schedule.available} onChange={e=>{setTime(e.target.value);setNotice(null);}}/></label>
   <button className="sa-button sa-primary" disabled={blocked}>{saving?(fr?'Enregistrement…':'Saving…'):(fr?'Enregistrer la planification':'Save schedule')}</button>
  </div>
  <small>{fr?'Si l’heure est déjà passée et qu’aucune tentative n’a eu lieu, le serveur peut lancer la sauvegarde du jour au prochain passage.':'If the time has passed and no backup was attempted today, the scheduler can run it on its next check.'}</small>
  {notice&&<p className={notice.kind==='error'?'lumo-backup-schedule-error':''} role={notice.kind==='error'?'alert':'status'}>{notice.text}</p>}
 </form>;
}
export default function BackupCenter({platform=false}:{platform?:boolean}){
 const {language}=useTranslation(),fr=language!=='en';
 const [data,setData]=useState<any>(null),[loading,setLoading]=useState(true),[failure,setFailure]=useState<null|'demo'|'denied'|'temporary'>(null),[version,setVersion]=useState(0),[page,setPage]=useState(1),[busy,setBusy]=useState(false),[preview,setPreview]=useState<any>(null),[email,setEmail]=useState(false);
 const [statusFilter,setStatusFilter]=useState('');
 const [reference,setReference]=useState<BackupRecoveryReference|null>(null);
 const input=useRef<HTMLInputElement>(null),refresh=()=>setVersion(v=>v+1);
 useEffect(()=>{
  if(!platform&&import.meta.env.VITE_LUMO_PILOT==='1'){setFailure('demo');setLoading(false);return}
  const ctl=new AbortController();setLoading(true);setFailure(null);
  api.get(platform?'/superadmin/backups':'/backup/history',{signal:ctl.signal,params:{page,limit:20}})
    .then(r=>{if(!ctl.signal.aborted)setData(r.data.data)})
    .catch(e=>{if(!ctl.signal.aborted)setFailure(e.response?.data?.code==='PILOT_FEATURE_DISABLED'?'demo':e.response?.status===403?'denied':'temporary')})
    .finally(()=>{if(!ctl.signal.aborted)setLoading(false)});
  return()=>ctl.abort();
 },[platform,page,version]);
 const download=async()=>{if(busy)return;setBusy(true);try{const r=await api.get('/backup/export',{responseType:'blob'});const url=URL.createObjectURL(r.data);const link=document.createElement('a');link.href=url;link.download='lumo-archive-'+new Date().toISOString().slice(0,10)+'.json';document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);toast.success('Archive générée');refresh()}catch(e){toast.error('Génération impossible. Vérifiez la configuration et la taille de vos données.')}finally{setBusy(false)}};
 const send=async()=>{if(busy)return;setBusy(true);try{await api.post('/backup/email',{confirm:true});setEmail(false);toast.success('Archive transmise au service email');refresh()}catch(e){toast.error(error(e))}finally{setBusy(false)}};
 const verify=async(e:React.ChangeEvent<HTMLInputElement>)=>{const file=e.target.files?.[0];e.target.value='';if(!file||busy)return;if(file.size>8*1024*1024){toast.error('Fichier trop volumineux');return}setBusy(true);setPreview(null);try{const parsed=JSON.parse(await file.text());const r=await api.post('/backup/preview',parsed);setPreview(r.data);toast.success('Authenticité vérifiée')}catch(e){toast.error(error(e))}finally{setBusy(false)}};
 return <div className="sa-view service-console"><section className="sa-panel"><header className="sa-panel-head"><div><h2>{platform?'Supervision des sauvegardes':fr?'Sauvegardes':'Backups'}</h2><p>{platform?'Métadonnées uniquement, aucun accès au contenu des archives.':failure==='demo'?(fr?'Fonction réservée à l’espace commercial.':'Available in the commercial workspace only.'):(fr?'Consultez l’historique, téléchargez ou vérifiez une archive chiffrée.':'View backup history, download or verify an encrypted archive.')}</p></div>{!loading&&!failure&&<button className="sa-button sa-secondary" onClick={refresh}><RefreshCw size={15}/> {fr?'Actualiser':'Refresh'}</button>}</header>
 {loading?<PageSkeleton/>:failure==='demo'||failure==='denied'?<div className="settings-backup-notice" role="status">
  <ShieldCheck size={20} aria-hidden="true"/><div>
    <h3>{failure==='demo'?(fr?'Sauvegardes désactivées dans la démo':'Backups disabled in the demo'):(fr?'Accès aux sauvegardes refusé':'Backup access denied')}</h3>
    <p>{failure==='demo'?(fr?'Le pilote utilise des données fictives. La planification, l’export, l’envoi et la vérification d’archives sont désactivés.':'The pilot uses test data. Scheduling, exporting, sending and verifying archives are disabled.'):(fr?'Ce compte ne peut pas consulter les archives. Contactez le propriétaire de l’espace si vous pensez devoir y accéder.':'This account cannot view archives. Contact the workspace owner if you need access.')}</p>
  </div></div>:failure==='temporary'?<LoadFailure compact title={fr?'Historique des sauvegardes indisponible':'Backup history unavailable'} description={fr?'Impossible de consulter l’historique pour le moment. Réessayez dans un instant.':'Backup history could not be loaded. Try again in a moment.'} onRetry={refresh}/>:data&&<><div className="sa-system"><div><ShieldCheck size={20}/><span>Clé serveur</span><strong>{(platform?data.keyConfigured:data.ready)?'Configurée':'Non configurée'}</strong></div><div><Database size={20}/><span>Chiffrement</span><strong>AES-256-GCM</strong></div><div><FileCheck size={20}/><span>Restauration directe</span><strong>Non disponible</strong></div>{platform&&<div><Database size={20}/><span>Planification serveur</span><strong>{data.automaticEnabled?'Activée (configuration)':'Désactivée'}</strong></div>}</div>
 {!platform&&<div className="settings-backup-notice">
  <Database aria-hidden="true" size={20}/><div><h3>{fr?'Dernière archive créée':'Last archive created'}</h3>
   <p>{data.lastSuccess?.finishedAt
    ?<><time dateTime={data.lastSuccess.finishedAt}>{new Date(data.lastSuccess.finishedAt).toLocaleString(fr?'fr-FR':'en-GB')}</time>{fr?' · disponibilité et restauration non vérifiées.':' · availability and recovery not verified.'}</>
    :fr?'Aucune archive réussie dans l’historique.':'No successful archive in the history.'}</p>
  </div></div>}
 {!platform&&data.schedule&&<BackupScheduleForm fr={fr} schedule={data.schedule} onSaved={schedule=>setData((current:any)=>({...current,schedule}))}/>}
 <div className="sa-notice"><AlertTriangle size={18}/> L’archive de l’entreprise ne remplace pas une sauvegarde PostgreSQL complète. « Vérifier » contrôle le fichier sans restaurer de données.</div>
 {!platform&&<div className="sa-toolbar" style={{marginTop:16}}><button className="sa-button sa-primary" disabled={busy||!data.ready} onClick={download}><Download size={16}/> Télécharger</button><button className="sa-button sa-secondary" disabled={busy||!data.ready} onClick={()=>setEmail(true)}><Mail size={16}/> Envoyer par email</button><button className="sa-button sa-secondary" disabled={busy||!data.ready} onClick={()=>input.current?.click()}><FileCheck size={16}/> Vérifier une archive</button><input ref={input} type="file" accept=".json,application/json" hidden onChange={verify}/></div>}
 <div className="sa-toolbar"><label>Statut sur cette page<select value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}><option value="">Tous</option>{['GENERATED','DELIVERED','STORED','PARTIAL','FAILED','RUNNING'].map(k=><option key={k} value={k}>{labels[k]}</option>)}</select></label><small>{data.rows.filter((r:any)=>!statusFilter||r.status===statusFilter).length} opérations affichées sur cette page</small></div>
 <div className="sa-table-wrap"><table className="sa-table lumo-backup-runs"><thead><tr>{platform&&<th>Entreprise</th>}<th>Mode</th><th>Statut</th><th>Date (Kinshasa)</th><th>Taille</th></tr></thead><tbody>
 {data.rows.filter((r:any)=>!statusFilter||r.status===statusFilter).map((r:any)=>{
   const evidence=platform?null:backupRecoveryReference(r);
   const pendingReview=backupNeedsReview(r);
   return <tr key={r.id}>{platform&&<td>#{r.ownerId}</td>}<td>{labels[r.mode]||r.mode}</td><td>
    <span className={'sa-pill '+(['FAILED','PARTIAL'].includes(r.status)?'sa-negative':r.status==='RUNNING'?'sa-neutral':'sa-positive')}>{pendingReview?(fr?'Résultat à vérifier':'Result needs review'):(labels[r.status]||r.status)}</span>
    {pendingReview&&<small>{fr?'Le serveur n’a pas confirmé l’issue de cette tentative.':'The server has not confirmed this attempt’s outcome.'}</small>}
    {r.failure&&<small>{failures[String(r.failure)]||r.failure}</small>}
    {evidence&&<button type="button" className="sa-button sa-secondary lumo-backup-proof-trigger" onClick={()=>setReference(evidence)}><FileCheck size={16} aria-hidden="true"/>{fr?'Référence':'Reference'}</button>}
   </td><td><time dateTime={r.createdAt}>{new Date(r.createdAt).toLocaleString(fr?'fr-FR':'en-GB',{timeZone:'Africa/Kinshasa',dateStyle:'short',timeStyle:'short'})}</time></td><td>{r.bytes==null?'—':Math.ceil(r.bytes/1024)+' Ko'}</td></tr>;
 })}
 </tbody></table>{!data.rows.some((r:any)=>!statusFilter||r.status===statusFilter)&&<div className="sa-empty">Aucune opération correspondante sur cette page.</div>}</div><footer className="sa-pager"><span>{data.total} opérations · Page {page}</span><div><button className="sa-button sa-secondary" disabled={page<=1} onClick={()=>setPage(p=>p-1)}>Précédent</button><button className="sa-button sa-secondary" disabled={page*20>=data.total} onClick={()=>setPage(p=>p+1)}>Suivant</button></div></footer></>}

 </section>{preview&&<section className="sa-panel"><header className="sa-panel-head"><div><h2>Archive authentifiée</h2><p>{new Date(preview.exportedAt).toLocaleString('fr-FR')}</p></div><button className="sa-button sa-secondary" onClick={()=>setPreview(null)}>Fermer</button></header><div className="sa-facts">{Object.entries(preview.counts||{}).map(([k,v])=><div key={k}><span>{names[k]||k}</span><strong>{String(v)}</strong></div>)}</div><div className="sa-notice">Contrôle réussi. Aucune donnée modifiée ; pour une récupération, contactez le support.</div></section>}
 {reference&&!platform&&<BackupRecoveryDetails reference={reference} fr={fr} onClose={()=>setReference(null)}/>}
 <Modal isOpen={email} onClose={()=>{if(!busy)setEmail(false)}} title="Envoyer une archive chiffrée" icon={Mail}><div className="sa-form"><p>L’archive sera transmise à l’adresse vérifiée de votre compte. La réception effective dépend du service email.</p><button className="sa-button sa-primary" disabled={busy} onClick={send}>Confirmer l’envoi</button></div></Modal></div>
}
