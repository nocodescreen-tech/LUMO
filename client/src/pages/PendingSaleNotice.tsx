import { AlertCircle, CheckCircle2, Loader2, Search } from 'lucide-react';
import { useRef, useState } from 'react';
import { verifyPendingSale } from '../api/financialOperation';

export default function PendingSaleNotice({ language }: { language: string }) {
  const fr = language === 'fr';
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState('');
  const [tone,setTone]=useState<'success'|'warning'|'neutral'>('neutral');
  const inFlight=useRef(false);
  async function verify() {
    if(inFlight.current)return;
    inFlight.current=true;
    setChecking(true);
    setMessage('');
    setTone('neutral');
    try {
      const result = await verifyPendingSale();
      setTone(result.state==='committed'?'success':result.state==='none'?'neutral':'warning');
      switch (result.state) {
        case 'committed': {
          const ref = result.resourceId == null ? '' : ' (#' + result.resourceId + ')';
          setMessage(fr ? 'Vente enregistrée' + ref + '. Consultez l’historique. N’encaissez pas cette vente une seconde fois.' : 'Sale recorded' + ref + '. Check the sales history. Do not collect payment twice.');
          break;
        }
        case 'unconfirmed':
          setMessage(fr ? 'Aucune confirmation pour le moment. Vérifiez de nouveau avant de recréer la vente.' : 'No confirmation yet. Check again before creating the sale again.');
          break;
        case 'offline':
          setMessage(fr ? 'Reconnectez-vous pour vérifier la vente.' : 'Reconnect to check the sale.');
          break;
        default:
          setMessage(fr ? 'Aucune vente en attente dans cet onglet.' : 'No pending sale in this tab.');
      }
    } catch {
      setTone('warning');
      setMessage(fr ? 'Vérification indisponible. Réessayez après reconnexion.' : 'Could not check. Try again after reconnecting.');
    } finally {
      inFlight.current=false;
      setChecking(false);
    }
  }
  return (
    <aside className="pc-pending-sale" aria-label={fr ? 'Dernière vente non confirmée' : 'Last unconfirmed sale'}>
      <div>
        <strong>{fr ? 'Dernière vente non confirmée' : 'Last unconfirmed sale'}</strong>
        <div role="status"><div className="lumo-action-feedback" data-tone={tone} key={tone}>{tone==='success'?<CheckCircle2 size={18} aria-hidden="true"/>:tone==='warning'?<AlertCircle size={18} aria-hidden="true"/>:null}<span>{checking?(fr?'Recherche de la vente en cours.':'Looking up the sale.'):message || (fr ? 'Vérifiez son état avant de recommencer. Ce bouton ne relance aucun encaissement.' : 'Check its status before trying again. This button does not submit a payment.')}</span></div></div>
      </div>
      <button type="button" className="btn-premium secondary lumo-action-button" onClick={verify} disabled={checking} aria-busy={checking}>
        {checking?<Loader2 className="lumo-action-spinner" size={17} aria-hidden="true"/>:<Search size={17} aria-hidden="true"/>}
        {checking ? (fr ? 'Vérification…' : 'Checking…') : (fr ? 'Vérifier la dernière vente' : 'Check the last sale')}
      </button>
    </aside>
  );
}
