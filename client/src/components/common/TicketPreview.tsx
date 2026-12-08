import { useMemo, useState } from 'react';
import { Printer } from 'lucide-react';
import { useTranslation } from '../../hooks/useTranslation';
import { buildTicketHtml, generateTicket } from '../../utils/printHelpers';
import { readTicketFormat, writeTicketFormat, type TicketFormat } from '../../utils/ticketFormat';
import Modal from './Modal';
import './ticket-preview.css';

const previewSale = {
  id: 'TEST', date: '2026-12-08T12:00:00Z', devise: 'CDF', montantTotal: 7500, montantRecu: 10000,
  methodePaiement: 'Espèces',
  items: [{ nom: 'Article de test / Sample item', prixUnitaire: 7500, quantite: 1 }],
};

export default function TicketPreview({sale, user, onClose}: {sale?: unknown;user?: unknown;onClose:()=>void}) {
  const {language}=useTranslation();
  const fr=language!=='en';
  const [width,setWidth]=useState<TicketFormat>(readTicketFormat);
  const [saveFailed,setSaveFailed]=useState(false);
  const sample=sale===undefined;
  const testUser=useMemo(()=>({preferences:{language},entreprise:{nom:fr?'TEST D’IMPRESSION / SANS VALEUR':'PRINT TEST / NOT A RECEIPT'}}),[language,fr]);
  const data=sample?previewSale:sale, profile=sample?testUser:user;
  const html=useMemo(()=>buildTicketHtml(data,profile,width),[data,profile,width]);
  const title=fr ? (sample?'Test d’impression':'Aperçu du ticket') : (sample?'Print test':'Receipt preview');
  return <Modal isOpen onClose={onClose} title={title} icon={Printer} maxWidth="480px">
    <div className="lumo-ticket-panel">
      <label><span>{fr?'Largeur du rouleau':'Roll width'}</span>
        <select value={width} onChange={e=>{
          const next=e.target.value==='58'?58:80;
          setWidth(next);setSaveFailed(!writeTicketFormat(next));
        }}>
          <option value={58}>58 mm</option><option value={80}>80 mm</option>
        </select>
      </label>
      <p>{fr?'Le format est mémorisé sur cet appareil. Choisissez l’imprimante et le papier dans la boîte d’impression.':'The width is saved on this device. Choose the printer and paper in the print dialog.'}</p>
      {saveFailed&&<p role="status">{fr?'Le format s’applique à ce ticket mais n’a pas pu être mémorisé.':'The width applies to this receipt but could not be saved.'}</p>}
      <iframe className="lumo-ticket-paper" title={title} sandbox="" srcDoc={html} style={{width:`${width}mm`}}/>
      <button type="button" className="btn-premium primary" onClick={()=>generateTicket(data,profile,width)}><Printer size={17} aria-hidden="true"/>{fr?'Ouvrir l’impression':'Open print dialog'}</button>
    </div>
  </Modal>;
}
