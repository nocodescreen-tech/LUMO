import { useRef, useState } from 'react';
import api from '../../api/axios';
import { toast } from 'sonner';
import { useAuthStore } from '../../store/useAuthStore';
import { financeKey, type FinanceEntry } from '../../utils/finance';

export default function ReverseFinanceButton({ row, onSuccess }: { row: FinanceEntry; onSuccess: () => void }) {
  const user = useAuthStore(state => state.user);
  const language = useAuthStore(state => state.language);
  const fr = language !== 'en';
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const key = useRef<{ reason: string; id: string } | null>(null);
  const pending = useRef(false);
  if (row.reversalForId || !['admin', 'superadmin'].includes(user?.role || '')) return null;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending.current || reason.trim().length < 3) return;
    const note = reason.trim();
    if (key.current?.reason !== note) key.current = { reason: note, id: financeKey() };
    pending.current = true; setBusy(true);
    try {
      await api.post(`/cash/journal/${row.id}/reverse`, { reason: note, requestKey: key.current.id });
      toast.success(fr ? 'Contre-écriture enregistrée.' : 'Reversal recorded.');
      setOpen(false); onSuccess();
    } catch (error: any) {
      toast.error(error.response?.data?.message || (fr ? 'Annulation non confirmée. Réessayez avec le même motif.' : 'Reversal not confirmed. Retry with the same reason.'));
    } finally { pending.current = false; setBusy(false); }
  }

  return open ? <form onSubmit={submit} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBlock: 8 }}>
    <label>{fr ? 'Motif de l’annulation' : 'Reason for reversal'} <input value={reason} onChange={e => setReason(e.target.value)} required minLength={3} maxLength={130} /></label>
    <button className="btn-premium danger" type="submit" disabled={busy}>{fr ? 'Confirmer la contre-écriture' : 'Confirm reversal'}</button>
    <button className="btn-premium secondary" type="button" disabled={busy} onClick={() => setOpen(false)}>{fr ? 'Retour' : 'Back'}</button>
  </form> : <button type="button" className="btn-premium secondary" onClick={() => setOpen(true)}>{fr ? 'Contrepasser' : 'Reverse entry'}</button>;
}
