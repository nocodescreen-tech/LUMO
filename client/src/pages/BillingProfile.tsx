import { useEffect, useState, type FormEvent } from 'react';
import { FileText } from 'lucide-react';
import Modal from '../components/common/Modal';
import api from '../api/axios';
import { LoadFailure } from '../design-system/LoadFailure';
import { PageSkeleton } from '../design-system/PageSkeleton';
import { useTranslation } from '../hooks/useTranslation';

const endpoint='/documents/billing-profile';
const controls=[
 ['name','Nom de facturation','Billing name',120],['address','Adresse de facturation','Billing address',240],
 ['phone','Téléphone','Phone',48],['email','E-mail de facturation','Billing email',160],
 ['registration','Référence d’immatriculation','Registration reference',100],['taxId','Identifiant fiscal','Tax identifier',100],
 ['footer','Mention en bas du document','Document footer',360],
] as const;
type Fields=Record<typeof controls[number][0],string>;
type Profile={revision:number;fields:Fields;issuer:Partial<Fields>};

export default function BillingProfile({onClose}:{onClose:()=>void}){
 const {language}=useTranslation();
 const fr=language!=='en';
 const [profile,setProfile]=useState<Profile|null>(null),[revision,setRevision]=useState(0);
 const [draft,setDraft]=useState<Fields|null>(null),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[failed,setFailed]=useState(false);
 const [feedback,setFeedback]=useState<'saved'|'conflict'|'error'|null>(null);
 useEffect(()=>{
  const cancel=new AbortController();setLoading(true);setFailed(false);setFeedback(null);
  api.get(endpoint,{signal:cancel.signal}).then(({data})=>{if(!cancel.signal.aborted){setProfile(data.data);setDraft(data.data.fields)}})
   .catch(()=>{if(!cancel.signal.aborted)setFailed(true)})
   .finally(()=>{if(!cancel.signal.aborted)setLoading(false)});
  return()=>cancel.abort();
 },[revision]);
 async function save(event:FormEvent){
  event.preventDefault();
  if(!profile||!draft||busy)return;
  setBusy(true);setFeedback(null);
  try{const {data}=await api.put(endpoint,{revision:profile.revision,fields:draft});setProfile(data.data);setDraft(data.data.fields);setFeedback('saved')}
  catch(error){setFeedback((error as {response?:{status:number}}).response?.status===409?'conflict':'error')}
  finally{setBusy(false)}
 }
 const dirty=!!draft&&!!profile&&controls.some(([key])=>draft[key]!==profile.fields[key]);
 return <Modal isOpen onClose={()=>{if(!busy)onClose()}} title={fr?'Profil de facturation':'Billing profile'} icon={FileText}>
  {loading?<PageSkeleton/>:failed?<LoadFailure compact onRetry={()=>setRevision(n=>n+1)}/>:draft&&profile&&<form className="sa-form" onSubmit={save}>
   <p>{fr?'Ces informations s’appliquent aux nouveaux documents uniquement. Les trois premiers champs reprennent les coordonnées de l’entreprise s’ils sont laissés vides.':'These details apply to new documents only. Leave the first three fields empty to use the business details.'}</p>
   {controls.map(([key,label,en,max])=><label key={key}>{fr?label:en}
     {key==='footer'||key==='address'?<textarea rows={2} maxLength={max} readOnly={busy||feedback==='conflict'} value={draft[key]} placeholder={profile.fields[key]?'':profile.issuer[key]} onChange={e=>{setDraft({...draft,[key]:e.target.value});setFeedback(null)}}/>:
     <input type={key==='email'?'email':key==='phone'?'tel':'text'} maxLength={max} readOnly={busy||feedback==='conflict'} value={draft[key]} placeholder={profile.fields[key]?'':profile.issuer[key]} onChange={e=>{setDraft({...draft,[key]:e.target.value});setFeedback(null)}}/>}
   </label>)}
   {feedback==='conflict'&&<div className="sa-notice" role="alert">{fr?'Ce profil a été modifié ailleurs. Recharger annule les changements non enregistrés.':'This profile changed elsewhere. Reloading discards unsaved edits.'} <button type="button" className="sa-button sa-secondary" onClick={()=>setRevision(n=>n+1)}>{fr?'Recharger':'Reload'}</button></div>}
   {feedback==='error'&&<p role="alert">{fr?'Profil non enregistré. Vérifiez les champs puis réessayez.':'Profile not saved. Check your details and try again.'}</p>}
   {feedback==='saved'&&<p role="status">{fr?'Profil de facturation enregistré.':'Billing profile saved.'}</p>}
   <button className="sa-button sa-primary" disabled={!dirty||busy||feedback==='conflict'}>{fr?'Enregistrer le profil':'Save profile'}</button>
  </form>}
 </Modal>;
}
