import { useEffect, useState } from 'react';
import { Monitor, RefreshCw } from 'lucide-react';
import api from '../api/axios';
import Modal from '../components/common/Modal';
import { useTranslation } from '../hooks/useTranslation';
import { LoadFailure } from '../design-system/LoadFailure';
import { PageSkeleton } from '../design-system/PageSkeleton';

type Session={id:string;current:boolean;createdAt:string|null;device:string|null;browser:string|null};
export default function AccountSessions(){
 const {language}=useTranslation(),fr=language!=='en';
 const [sessions,setSessions]=useState<Session[]>([]),[phase,setPhase]=useState<'loading'|'ready'|'error'>('loading');
 const [version,setVersion]=useState(0),[target,setTarget]=useState<string|null>(null),[busy,setBusy]=useState(false);
 const [result,setResult]=useState<number|null>(null),[failure,setFailure]=useState(false);
 const refresh=()=>setVersion(v=>v+1);
 useEffect(()=>{
  const ctl=new AbortController();setPhase('loading');
  api.get('/auth/sessions',{signal:ctl.signal}).then(r=>{if(!ctl.signal.aborted){setSessions(r.data.data.sessions);setPhase('ready')}})
   .catch(()=>{if(!ctl.signal.aborted)setPhase('error')});
  return()=>ctl.abort();
 },[version]);
 const revoke=async()=>{
  if(!target||busy)return;
  setBusy(true);setFailure(false);setResult(null);
  try{
   const {data}=await api.delete('/auth/sessions/'+target);
   setSessions(data.data.sessions);setResult(data.data.revoked);setTarget(null);
  }catch(e){
   if((e as {response?:{status:number}}).response?.status===404){setTarget(null);refresh();}
   else setFailure(true);
  }finally{setBusy(false);}
 };
 const other=sessions.filter(s=>!s.current);
 return <section className="settings-account-sessions" aria-label={fr?'Sessions actives':'Active sessions'}>
   <div className="settings-sessions-head"><div><h3>{fr?'Sessions actives':'Active sessions'}</h3>
    <p>{fr?'Consultez les connexions à votre compte et fermez celles que vous ne reconnaissez pas.':'Review sign-ins to your account and close any you do not recognise.'}</p></div>
    {phase==='ready'&&<button type="button" className="sa-button sa-secondary" onClick={refresh}><RefreshCw size={16} aria-hidden="true"/>{fr?'Actualiser':'Refresh'}</button>}
   </div>
   {phase==='loading'?<PageSkeleton/>:phase==='error'?<LoadFailure compact onRetry={refresh}/>:<>
    <ul>{sessions.map(s=><li key={s.id}>
     <Monitor size={19} aria-hidden="true"/>
     <div><strong>{[s.device,s.browser].filter(Boolean).join(' · ')||(fr?'Appareil non identifié':'Unknown device')}</strong>
      <small>{s.createdAt?(fr?'Ouverte le ':'Opened ')+new Date(s.createdAt).toLocaleString(fr?'fr-FR':'en-GB'):(fr?'Date inconnue':'Unknown date')}</small>
     </div>
     {s.current?<span className="settings-current-session">{fr?'Session actuelle':'Current session'}</span>:
      <button type="button" className="sa-button sa-secondary" onClick={()=>{setFailure(false);setTarget(s.id)}}>{fr?'Fermer':'Close'}</button>}
    </li>)}</ul>
    {other.length>1&&<button type="button" className="sa-button sa-secondary" onClick={()=>{setFailure(false);setTarget('others')}}>{fr?'Fermer les autres sessions':'Close other sessions'}</button>}
   </>}
   {result!==null&&<p role="status">{fr?'Sessions fermées : ':'Sessions closed: '}{result}</p>}
   <Modal isOpen={target!==null} onClose={()=>{if(!busy)setTarget(null)}} title={target==='others'?(fr?'Fermer les autres sessions ?':'Close other sessions?'):(fr?'Fermer cette session ?':'Close this session?')} icon={Monitor} maxWidth="440px">
    <p>{fr?'Les appareils concernés devront se reconnecter. Cet appareil reste connecté.':'Those devices will need to sign in again. This device stays signed in.'}</p>
    {failure&&<p role="alert">{fr?'Impossible de fermer la session. Réessayez.':'Unable to close the session. Try again.'}</p>}
    <button type="button" className="sa-button sa-primary" disabled={busy} onClick={revoke}>{fr?'Confirmer la fermeture':'Confirm closure'}</button>
   </Modal>
 </section>;
}
