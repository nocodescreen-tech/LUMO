import {useState} from 'react';
import {MessageSquare} from 'lucide-react';
import {Link} from 'react-router-dom';
import Modal from '../common/Modal';
import {useTranslation} from '../../hooks/useTranslation';
import AIChat from './AIChat';

export default function AssistantAccess({enabled,pilot=import.meta.env.VITE_LUMO_PILOT==='1'}:{enabled:boolean;pilot?:boolean}){
 const [open,setOpen]=useState(false);
 const {language}=useTranslation(),fr=language==='fr';
 if(enabled)return <AIChat registerOnly={pilot}/>;
 return <div className="lumo-ai-launcher" style={{position:'fixed',bottom:24,right:24,zIndex:1100}}>
  <button type="button" className="lumo-ai-access" aria-label={fr?'Assistant LUMO':'LUMO assistant'} aria-expanded={open} onClick={()=>setOpen(true)}><MessageSquare size={25} aria-hidden="true"/></button>
  <Modal isOpen={open} onClose={()=>setOpen(false)} title={fr?'Assistant LUMO':'LUMO assistant'} icon={MessageSquare} maxWidth="480px">
   <div className="lumo-ai-access-copy">
    {pilot?<><h3>{fr?'L’assistant du pilote est désactivé':'The pilot assistant is off'}</h3>
     <p>{fr?'Le pilote n’envoie pas de questions à un fournisseur IA. Vous pouvez consulter vos indicateurs de gestion dans LUMO.':'The pilot does not send questions to an AI provider. You can review your business metrics in LUMO.'}</p>
     <Link className="btn-premium secondary" to="/settings#modules" onClick={()=>setOpen(false)}>{fr?'Activer la lecture des registres':'Enable register reading'}</Link></>
    :<><h3>{fr?'Le module Assistant IA est désactivé':'The AI assistant module is off'}</h3>
     <p>{fr?'Activez-le dans les paramètres de l’entreprise. Cela ne configure pas un fournisseur IA ni un abonnement.':'Enable the module in workspace settings. This does not configure an AI provider or a subscription.'}</p>
     <Link className="btn-premium secondary" to="/settings#modules" onClick={()=>setOpen(false)}>{fr?'Gérer les modules':'Manage modules'}</Link></>}
   </div>
  </Modal>
 </div>;
}
