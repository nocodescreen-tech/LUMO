import { useState } from 'react';
import { verifyPendingSale } from '../api/financialOperation';

export default function PendingSaleNotice({ language }: { language: string }) {
  const fr = language === 'fr';
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState('');
  async function verify() {
    setChecking(true);
    try {
      const result = await verifyPendingSale();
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
      setMessage(fr ? 'Vérification indisponible. Réessayez après reconnexion.' : 'Could not check. Try again after reconnecting.');
    } finally {
      setChecking(false);
    }
  }
  return (
    <aside className="pc-pending-sale" aria-label={fr ? 'Dernière vente non confirmée' : 'Last unconfirmed sale'}>
      <div>
        <strong>{fr ? 'Dernière vente non confirmée' : 'Last unconfirmed sale'}</strong>
        <div role="status">{message || (fr ? 'Vérifiez son état avant de recommencer. Ce bouton ne relance aucun encaissement.' : 'Check its status before trying again. This button does not submit a payment.')}</div>
      </div>
      <button type="button" className="btn-premium secondary" onClick={verify} disabled={checking}>
        {checking ? (fr ? 'Vérification…' : 'Checking…') : (fr ? 'Vérifier la dernière vente' : 'Check the last sale')}
      </button>
    </aside>
  );
}
