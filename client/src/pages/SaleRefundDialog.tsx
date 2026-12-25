import {useRef,useState,type FormEvent} from 'react';
import {AlertCircle, Loader2, RotateCcw} from 'lucide-react';
import Modal from '../components/common/Modal';
import {useTranslation} from '../hooks/useTranslation';
import api from '../api/axios';

export default function SaleRefundDialog({id,amount,currency,owner,barServed=false,onClose,onSuccess}:{
 id:number;amount:number;currency:string;owner:boolean;barServed?:boolean;onClose:()=>void;onSuccess:()=>void;
}){
 const {language}=useTranslation(),fr=language!=='en';
 const [reason,setReason]=useState(''),[confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false);
 const [failure,setFailure]=useState<string|null>(null),[uncertain,setUncertain]=useState(false);
 const pending=useRef<string|null>(null),sending=useRef(false);
 async function submit(event:FormEvent){
  event.preventDefault();
  if(sending.current||!confirmed||!reason.trim())return;
  sending.current=true;setBusy(true);setFailure(null);
  try{
   if(!pending.current)pending.current=crypto.randomUUID();
   await api.post('/sales/'+id+'/refund',{reason:reason.trim(),confirmLateRefund:owner,...(barServed?{confirmConsumedRefund:true}:{}),operationId:pending.current});
   onSuccess();
  }catch(raw){
   const error=raw as {response?:{status:number;data?:{message?:string}}};
   if(!error.response||error.response.status>=500){
    setUncertain(true);setFailure(fr?'Résultat incertain. Ne remettez pas d’argent une deuxième fois. Réessayez la même opération ou vérifiez l’historique.':'Outcome uncertain. Do not pay again. Retry this operation or review sales history.');
   }else{
    setFailure(error.response.data?.message||(fr?'Remboursement non enregistré.':'Refund not recorded.'));
   }
  }finally{sending.current=false;setBusy(false)}
 }
 return <Modal isOpen onClose={()=>{if(!busy)onClose()}} title={(fr?'Remboursement · Vente #':'Refund · Sale #')+id} icon={RotateCcw} maxWidth="520px">
  <form className="sa-form sale-refund-form" onSubmit={submit}>
   <div className="sa-notice"><div><strong>{fr?'Montant de la vente':'Sale amount'} : {Number(amount).toLocaleString(fr?'fr-FR':'en-GB')} {currency}</strong>
    <p>{barServed?(fr?'Boisson déjà servie : remboursement sans retour en stock. LUMO ne remet pas d’argent au client.':'Already served: refund without restocking. LUMO does not pay the customer.'):fr?'LUMO enregistre le remboursement et le retour en stock. Il ne remet pas d’argent au client.':'LUMO records the refund and stock return. It does not pay the customer.'}</p></div></div>
   <p>{owner
    ?fr?'Si la caisse d’origine est clôturée, la sortie est inscrite dans la caisse ouverte de la même succursale, au taux de la vente.':'If the original register is closed, the outflow is recorded in the open register of the same branch at the original rate.'
    :fr?'Si la caisse d’origine est clôturée, le propriétaire doit enregistrer le remboursement.':'If the original register is closed, the owner must record the refund.'}</p>
   <label>{fr?'Motif du remboursement':'Refund reason'}<textarea required maxLength={250} rows={2} value={reason} disabled={busy||uncertain} onChange={e=>setReason(e.target.value)}/></label>
   <label className="sa-check"><input type="checkbox" required checked={confirmed} disabled={busy||uncertain} onChange={e=>setConfirmed(e.target.checked)}/>{barServed?(fr?'Je confirme le remboursement intégral sans recréditer le stock consommé.':'I confirm a full refund without restocking consumed items.'):fr?'Je confirme le remboursement intégral en espèces et le retour des articles.':'I confirm the full cash refund and the return of the items.'}</label>
   {failure&&<div className="lumo-action-feedback" data-tone="warning" role="alert"><AlertCircle size={18} aria-hidden="true"/><span>{failure}</span></div>}
   <button type="submit" className="btn-premium primary lumo-action-button" aria-busy={busy} disabled={busy||!confirmed||!reason.trim()}>{busy?<Loader2 className="lumo-action-spinner" size={17} aria-hidden="true"/>:<RotateCcw size={17} aria-hidden="true"/>}{busy?(fr?'Enregistrement…':'Recording…'):(fr?'Enregistrer le remboursement':'Record refund')}</button>
   <span className="lumo-action-sr" role="status">{busy?(fr?'Remboursement en cours.':'Refund in progress.'):''}</span>
  </form>
 </Modal>;
}
