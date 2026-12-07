import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, BookOpen, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import api from '../../api/axios';
import ReverseFinanceButton from './ReverseFinanceButton';
import { useAuthStore } from '../../store/useAuthStore';
import { financeKey, financeMoney, type FinanceEntry } from '../../utils/finance';

export default function CashJournal({ session, history, onChange }: { session: any; history: Array<{ id: number; status: string; openingTime: string }>; onChange: () => void }) {
  const language = useAuthStore(state => state.language);
  const fr = language !== 'en';
  const t = (a: string, b: string) => fr ? a : b;
  const [tab, setTab] = useState<'journal' | 'expenses'>('journal');
  const [selectedSession, setSelectedSession] = useState('');
  const [items, setItems] = useState<FinanceEntry[]>([]);
  const [next, setNext] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [kind, setKind] = useState('CASH_IN');
  const [currency, setCurrency] = useState('CDF');
  const [method, setMethod] = useState('CASH');
  const [amount, setAmount] = useState('');
  const [label, setLabel] = useState('');
  const [category, setCategory] = useState('');
  const [reference, setReference] = useState('');
  const savingRef = useRef(false);
  const idempotency = useRef<{ payload: string; key: string } | null>(null);
  const version = useRef(0);
  const sessionId = session?.id;
  const journalSession = selectedSession || sessionId;
  const kindLabel = (k: string) => ({
    CASH_IN: t('Entrée', 'Cash in'), CASH_OUT: t('Retrait', 'Cash out'),
    EXPENSE: t('Dépense', 'Expense'), DEBT_PAYMENT: t('Règlement client', 'Debt payment')
  }[k] || k);
  const methodLabel = (k: string) => ({ CASH: t('Espèces', 'Cash'), MOBILE: 'Mobile Money', BANK: t('Banque', 'Bank'), OTHER: t('Non précisé', 'Unspecified') }[k] || k);
  const load = useCallback(async (before?: number) => {
    const id = ++version.current;
    setLoading(true); setError('');
    try {
      const url = tab === 'expenses' ? '/expenses' : '/cash/journal';
      const { data } = await api.get(url, { params: { ...(tab === 'journal' && journalSession ? { sessionId: journalSession } : {}), limit: 25, before } });
      if (id !== version.current) return;
      setItems(prior => before ? [...prior, ...(data.data?.entries || [])] : (data.data?.entries || []));
      setNext(data.data?.nextBefore || null);
    } catch {
      if (id === version.current) setError(fr ? 'Journal indisponible. Réessayez.' : 'Could not load journal. Try again.');
    } finally { if (id === version.current) setLoading(false); }
  }, [tab, journalSession, fr]);
  useEffect(() => {
    setItems([]); setNext(null);
    void load();
    return () => { version.current++; };
  }, [load]);
  useEffect(() => { if (session?.currency) setCurrency(session.currency); }, [session?.currency]);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (savingRef.current) return;
    const actualMethod = kind === 'EXPENSE' ? method : 'CASH';
    if (actualMethod === 'CASH' && !sessionId) {
      toast.error(t('Ouvrez la caisse avant de saisir des espèces.', 'Open the register before posting cash.'));
      return;
    }
    const payload = { amount: Number(amount), currency, method: actualMethod, label: label.trim(),
      reference: reference.trim(), ...(kind === 'EXPENSE' ? { category: category.trim() } : { kind }) };
    const fingerprint = JSON.stringify(payload);
    if (idempotency.current?.payload !== fingerprint) idempotency.current = { payload: fingerprint, key: financeKey() };
    savingRef.current = true; setSaving(true);
    try {
      await api.post(kind === 'EXPENSE' ? '/expenses' : '/cash/movements', { ...payload, requestKey: idempotency.current.key });
      idempotency.current = null;
      setAmount(''); setLabel(''); setCategory(''); setReference('');
      toast.success(t('Mouvement enregistré.', 'Entry recorded.'));
      if (kind === 'EXPENSE' && actualMethod !== 'CASH') setTab('expenses');
      else { setTab('journal'); setSelectedSession(''); }
      onChange(); void load();
    } catch (err: any) {
      toast.error(err.response?.data?.message || t('Impossible d’enregistrer. Réessayez avec la même saisie.', 'Could not save. Retry with the same details.'));
    } finally { savingRef.current = false; setSaving(false); }
  }
  const paidCash = kind !== 'EXPENSE' || method === 'CASH';

  return <section className="premium-card" aria-labelledby="cash-journal-title" style={{ padding: 24, borderRadius: 24, marginTop: 20 }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <BookOpen size={20} aria-hidden />
      <h2 id="cash-journal-title">{t('Journal de caisse et dépenses', 'Cash journal and expenses')}</h2>
    </div>
    <p>{t('Les ventes restent dans le chiffre d’affaires. Les règlements et sorties sont tracés séparément.', 'Sales remain in revenue. Debt payments and withdrawals are tracked separately.')}</p>
    <style>{`.lumo-finance-form label{display:grid;gap:5px;font-weight:700}.lumo-finance-form input,.lumo-finance-form select{width:100%;min-height:42px;padding:8px 10px;border:1px solid var(--border);border-radius:9px;background:var(--bg-card);color:var(--text-main)}`}</style>
    <form className="lumo-finance-form" onSubmit={save} style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', alignItems: 'end' }}>
      <label>{t('Type', 'Type')} <select value={kind} onChange={e => setKind(e.target.value)}><option value="CASH_IN">{t('Apport en caisse','Cash deposit')}</option><option value="CASH_OUT">{t('Retrait de caisse','Cash withdrawal')}</option><option value="EXPENSE">{t('Dépense','Expense')}</option></select></label>
      {kind === 'EXPENSE' && <>
        <label>{t('Mode', 'Payment method')} <select value={method} onChange={e => setMethod(e.target.value)}><option value="CASH">{t('Espèces','Cash')}</option><option value="MOBILE">Mobile Money</option><option value="BANK">{t('Banque','Bank')}</option></select></label>
        <label>{t('Catégorie','Category')} <input required maxLength={60} value={category} onChange={e => setCategory(e.target.value)} placeholder={t('Transport, loyer…','Transport, rent…')} /></label>
      </>}
      <label>{t('Devise','Currency')} <select value={currency} onChange={e => { setCurrency(e.target.value); setAmount(''); }}><option>USD</option><option>CDF</option></select></label>
      <label>{t('Montant','Amount')} <input type="number" required min={currency === 'USD' ? 0.01 : 1} step={currency === 'USD' ? 0.01 : 1} value={amount} onChange={e => setAmount(e.target.value)} /></label>
      <label>{t('Motif','Reason')} <input required maxLength={160} value={label} onChange={e => setLabel(e.target.value)} /></label>
      <label>{t('Réf. justificatif','Document reference')} <input maxLength={160} value={reference} onChange={e => setReference(e.target.value)} /></label>
      <button className="btn-premium primary" type="submit" disabled={saving || (paidCash && !sessionId)}>{saving ? t('Enregistrement…','Saving…') : t('Enregistrer','Record')}</button>
    </form>
    {!sessionId && <p>{t('Caisse fermée : seuls les paiements hors espèces peuvent être saisis.', 'Register closed: only non-cash expenses can be recorded.')}</p>}
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBlock: 20 }}>
      <button className="btn-premium secondary" aria-pressed={tab === 'journal'} onClick={() => setTab('journal')}>{t('Mouvements de caisse','Cash entries')}</button>
      <button className="btn-premium secondary" aria-pressed={tab === 'expenses'} onClick={() => setTab('expenses')}>{t('Toutes les dépenses','All expenses')}</button>
      <button className="btn-premium secondary" aria-label={t('Actualiser','Refresh')} disabled={loading} onClick={() => void load()}><RefreshCw size={17}/></button>
    </div>
    {tab === 'journal' && <label>{t('Session à consulter', 'Register session')} <select value={selectedSession} onChange={e => setSelectedSession(e.target.value)}>
      <option value="">{t('Session ouverte', 'Open session')}</option>
      {history.filter(row => row.status === 'CLOSED').map(row => <option key={row.id} value={row.id}>#{row.id} · {new Date(row.openingTime).toLocaleString(fr ? 'fr-CD' : 'en-GB')}</option>)}
    </select></label>}
    {error && <p role="alert">{error}</p>}
    {!error && !loading && !items.length && <p>{t('Aucun mouvement enregistré.', 'No entries yet.')}</p>}
    <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
      {items.map(row => {
        const outgoing = ['EXPENSE','CASH_OUT'].includes(row.kind) !== Boolean(row.reversalForId);
        return <li key={row.id} style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 10, paddingBlock: 12, borderBottom: '1px solid var(--border)' }}>
          <span>{outgoing ? <ArrowUpRight size={15}/> : <ArrowDownLeft size={15}/>} <strong>{row.label}</strong><br/><small>#{row.id} · {kindLabel(row.kind)} · {methodLabel(row.method)}{row.category && ' · ' + row.category}{row.reference && ' · ' + row.reference}</small></span>
          <span>{outgoing ? '−' : '+'}{financeMoney(row.amount, row.currency)}<br/><small>{new Date(row.createdAt).toLocaleString(fr ? 'fr-CD' : 'en-GB')}</small></span>
          <ReverseFinanceButton row={row} onSuccess={() => { onChange(); void load(); }} />
        </li>;
      })}
    </ul>
    {next && <button className="btn-premium secondary" disabled={loading} onClick={() => void load(next)}>{t('Voir plus','Show more')}</button>}
  </section>;
}
