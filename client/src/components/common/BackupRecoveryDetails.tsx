import {useRef,useState} from 'react';
import {ClipboardCopy,FileCheck} from 'lucide-react';
import {recoveryCommand,type BackupRecoveryReference} from '../../utils/backupRecoveryReference';
import Modal from './Modal';

export default function BackupRecoveryDetails({reference,fr,onClose}:{reference:BackupRecoveryReference;fr:boolean;onClose:()=>void}){
 const command=recoveryCommand(reference);
 const field=useRef<HTMLTextAreaElement>(null);
 const [notice,setNotice]=useState('');
 if(!command)return null;
 const copy=async()=>{
  try{
   if(!navigator.clipboard?.writeText)throw new Error('Clipboard unavailable');
   await navigator.clipboard.writeText(command);
   setNotice(fr?'Commande copiée.':'Command copied.');
  }catch{
   field.current?.focus();field.current?.select();
   setNotice(fr?'Copie automatique indisponible. Le texte est sélectionné : copiez-le manuellement.':'Automatic copy unavailable. The text is selected: copy it manually.');
  }
 };
 return <Modal isOpen onClose={onClose} title={fr?'Référence de vérification':'Verification reference'} icon={FileCheck}
  subtitle={fr?'Utilisez cette référence sur le poste de reprise autorisé.':'Use this reference on the authorized recovery workstation.'}>
  <div className="lumo-backup-proof">
   <dl>
    <div><dt>{fr?'Entreprise':'Workspace'}</dt><dd>{reference.ownerId}</dd></div>
    <div><dt>{fr?'Identifiant de l’archive':'Archive ID'}</dt><dd><code>{reference.archiveId}</code></dd></div>
    <div><dt>{fr?'Empreinte enregistrée (SHA-256)':'Recorded fingerprint (SHA-256)'}</dt><dd><code>{reference.sha256}</code></dd></div>
   </dl>
   <p>{fr?'Cette référence ne prouve pas que l’archive est disponible. La commande vérifie sa copie R2 sans restaurer de données.':'This reference does not prove the archive is available. The command verifies its R2 copy without restoring any data.'}</p>
   <label>{fr?'Commande de vérification en lecture seule':'Read-only verification command'}
    <textarea ref={field} readOnly rows={4} value={command}/>
   </label>
   <button type="button" className="sa-button sa-secondary" onClick={copy}><ClipboardCopy aria-hidden="true" size={16}/>{fr?'Copier la commande':'Copy command'}</button>
   <span role="status">{notice}</span>
  </div>
 </Modal>;
}
