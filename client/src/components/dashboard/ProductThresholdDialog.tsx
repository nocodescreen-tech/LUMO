import {useRef,useState} from 'react';
import type {FormEvent} from 'react';
import {ArrowRight,ShieldCheck} from 'lucide-react';
import {isAxiosError} from 'axios';
import api from '../../api/axios';
import Modal from '../common/Modal';

type Review={review:string;product:{id:number;name:string};before:number|null;after:number;authentication:'password'|'password+totp'};
export default function ProductThresholdDialog({close,fr}:{close:()=>void;fr:boolean}){
 const t=(a:string,b:string)=>fr?a:b;
 const [product,setProduct]=useState(''),[threshold,setThreshold]=useState('');
 const [review,setReview]=useState<Review|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[completed,setCompleted]=useState(false);
 const password=useRef<HTMLInputElement>(null),code=useRef<HTMLInputElement>(null);
 const pending=useRef(false);
 const submit=async(e:FormEvent)=>{
  e.preventDefault();
  if(pending.current||completed)return;
  if(!review&&(!/^[1-9]\d{0,9}$/.test(product)||Number(product)>2147483647||!/^(0|[1-9]\d{0,6})$/.test(threshold)||Number(threshold)>1000000)){
   setError(t('Saisissez un identifiant produit et un seuil entier de 0 à 1 000 000.','Enter a product ID and an integer threshold from 0 to 1,000,000.'));return;
  }
  pending.current=true;setBusy(true);setError('');
  try{
   if(!review){
    const r=await api.post<Review>('/ai/actions/product-threshold/preview',{productId:Number(product),threshold:Number(threshold)});
    setReview(r.data);
   }else{
    const secret=password.current?.value||'',otp=code.current?.value;
    if(password.current)password.current.value='';
    if(code.current)code.current.value='';
    await api.post('/ai/actions/product-threshold/confirm',{review:review.review,password:secret,...(otp?{code:otp}:{})});
    setCompleted(true);
   }
  }catch(e){
   const response=isAxiosError(e)?e.response:undefined;
   const fallback=t('Action non confirmée. Vérifiez votre connexion, puis réessayez.','Action could not be confirmed. Check your connection and try again.');
   setError(typeof response?.data?.message==='string'?response.data.message:fallback);
   if(response?.status===409)setReview(null);
  }finally{pending.current=false;setBusy(false);}
 };
 const labelStyle={display:'grid',gap:5,fontWeight:600} as const;
 return <Modal isOpen onClose={()=>{if(!pending.current)close();}} title={t('Modifier le seuil d’alerte','Change stock alert threshold')} icon={ShieldCheck} maxWidth="460px">
  <div className="lumo-ai-access-copy">
   {completed?<><p role="status">{t('Seuil enregistré. La quantité en stock n’a pas changé.','Threshold saved. Stock quantity was not changed.')}</p><button className="btn-premium primary" onClick={close}>{t('Terminer','Done')}</button></>:
   <form onSubmit={submit} style={{display:'grid',gap:12}}>
    <p>{t('Cette action change uniquement le seuil qui déclenche une alerte, pas le stock disponible.','This changes only the threshold that triggers an alert, not available stock.')}</p>
    {!review?<>
     <label style={labelStyle}>{t('Identifiant du produit','Product ID')}<input type="text" inputMode="numeric" required maxLength={10} className="sa-input" value={product} onChange={e=>setProduct(e.target.value)} placeholder="142"/></label>
     <small>{t('Retrouvez le numéro # dans le registre Produits de l’assistant.','Find the # number in the assistant’s Products register.')}</small>
     <label style={labelStyle}>{t('Nouveau seuil','New threshold')}<input type="text" inputMode="numeric" required maxLength={7} className="sa-input" value={threshold} onChange={e=>setThreshold(e.target.value)} placeholder="5"/></label>
    </>:<>
     <div style={{border:'1px solid var(--border)',borderRadius:10,padding:'12px 16px'}}>
      <strong>{review.product.name} · #{review.product.id}</strong>
      <div style={{display:'flex',alignItems:'center',gap:9}}>
       <span>{review.before??t('Non défini','Unset')}</span><ArrowRight size={16} aria-hidden/><strong>{review.after}</strong>
      </div>
     </div>
     <p>{t('Confirmez votre identité dans les cinq minutes. Ce formulaire est séparé du chat.','Verify your identity within five minutes. This form is separate from chat.')}</p>
     <label style={labelStyle}>{t('Mot de passe LUMO','LUMO password')}<input name="password" ref={password} type="password" required maxLength={256} autoComplete="current-password" className="sa-input"/></label>
     {review.authentication==='password+totp'&&<label style={labelStyle}>{t('Code de l’application d’authentification','Authenticator code')}<input name="code" ref={code} type="text" inputMode="numeric" required autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} className="sa-input"/></label>}
    </>}
    {error&&<p role="alert" style={{color:'var(--danger)'}}>{error}</p>}
    <button type="submit" className="btn-premium primary" disabled={busy}>{busy?t('Vérification…','Checking…'):review?t('Confirmer et enregistrer','Confirm and save'):t('Vérifier la modification','Review change')}</button>
   </form>}
  </div>
 </Modal>;
}
