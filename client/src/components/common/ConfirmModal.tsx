import { useRef, useState } from 'react';
import { AlertTriangle, Check } from 'lucide-react';
import { useTranslation } from '../../hooks/useTranslation';
import Modal from './Modal';

interface ConfirmModalProps {
    isOpen: boolean;
    onClose: () => void;
    onConfirm: () => void | Promise<void>;
    title: string;
    message: string;
    confirmText?: string;
    cancelText?: string;
    type?: 'danger' | 'warning' | 'info';
}

export default function ConfirmModal({
    isOpen,onClose,onConfirm,title,message,confirmText,cancelText,type='danger'
}:ConfirmModalProps){
    const {t,language}=useTranslation(),fr=language==='fr';
    const guard=useRef(false);
    const [pending,setPending]=useState(false),[failed,setFailed]=useState(false);
    const close=()=>{if(!guard.current){setFailed(false);onClose();}};
    async function confirm(){
       if(guard.current)return;
       guard.current=true;setPending(true);setFailed(false);
       try{await onConfirm();onClose();}
       catch{setFailed(true);}
       finally{guard.current=false;setPending(false);}
    }
    return <Modal isOpen={isOpen} onClose={close} title={title} icon={type==='danger'?AlertTriangle:Check} maxWidth="500px">
      <div className="lumo-shared-confirm">
        <p>{message}</p>
        {failed&&<p role="alert">{fr?'L’action n’a pas abouti. Réessayez.':'The action did not complete. Try again.'}</p>}
        <div className="lumo-shared-confirm-actions">
          <button type="button" className="btn-premium secondary" onClick={close} disabled={pending}>{cancelText||t('cancelBtn')}</button>
          <button type="button" className="btn-premium primary" data-destructive={type==='danger'} disabled={pending} onClick={()=>void confirm()}>
            {pending?(fr?'En cours…':'Working…'):(confirmText||t('confirmBtn'))}
          </button>
        </div>
      </div>
    </Modal>;
}
