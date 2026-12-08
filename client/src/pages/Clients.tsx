import {workspaceRouteEnabled} from '../design-system/workspaceModulePreferences';
import './inventory-commercial.css';
import './customer-commercial.css';
import {Link} from 'react-router-dom';
import { PageSkeleton } from '../design-system/PageSkeleton';
import { LoadFailure } from '../design-system/LoadFailure';
import React, { useState, useEffect } from 'react';
import {
  Users,
  Search,
  Plus,
  Phone,
  Mail,
  MapPin,
  History,
  Edit,
  Trash2,
  UserPlus,
  RefreshCw,
  ChevronRight,
  UserCheck,
  Calendar,
  AlertCircle,
  Clock,
  ArrowDownCircle,
  Download,
  CreditCard,
  X,
  Filter,
  ShoppingBag,
  Loader2
} from 'lucide-react';
import api from '../api/axios';
import { motion, AnimatePresence } from 'framer-motion';
import { toast } from 'sonner';
import Modal from '../components/common/Modal';
import ConfirmModal from '../components/common/ConfirmModal';
import { exportToPDF } from '../utils/reportPDF';
import { useAuthStore } from '../store/useAuthStore';
import { useTranslation } from '../hooks/useTranslation';
import { normalizeAmount, getEffectiveRate } from '../utils/currencyHelpers';

const Clients = () => {
  const { t,language } = useTranslation();
  const [view,setView]=useState<'table'|'grid'>('table'),[debt,setDebt]=useState(''),[query,setQuery]=useState(''),[total,setTotal]=useState(0);
  const [historyError,setHistoryError]=useState(false),historyRef=React.useRef<AbortController|null>(null),listRef=React.useRef<AbortController|null>(null);
  const [clients, setClients] = useState<any[]>([]);
  const [allClients, setAllClients] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const itemsPerPage = 8;
  const user=useAuthStore(state=>state.user),currency=useAuthStore(state=>state.currency);
  const exchangeRate = getEffectiveRate();
  const displayCurrency = currency || user?.entreprise?.devise || 'CDF';

  // Normalize any amount to the user's display currency
  const toDisplayCurrency = (amount: number, saleCurrency: string): number => {
    const normalized = (saleCurrency === 'FC' ? 'CDF' : saleCurrency) || displayCurrency;
    if (normalized === displayCurrency) return amount;
    return normalizeAmount(amount, normalized, displayCurrency, exchangeRate);
  };

  const canDo = (permission: string): boolean => {
    if (!user) return false;
    if (user.role === 'admin' || user.role === 'superadmin') return true;
    return (user.permissions || []).includes(permission);
  };

  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showDetailsModal, setShowDetailsModal] = useState(false);
  const [selectedClient, setSelectedClient] = useState<any>(null);

  const [clientHistory, setClientHistory] = useState<any[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [confirmModal, setConfirmModal] = useState({ isOpen: false, title: '', message: '', onConfirm: () => { } });

  const [newClient, setNewClient] = useState({
    nom: '',
    email: '',
    telephone: '',
    adresse: ''
  });

  const fetchClients = async () => {
    listRef.current?.abort();const ctl=new AbortController();listRef.current=ctl;
    try {
      setLoading(true);
      const response = await api.get('/clients',{params:{page:currentPage,limit:itemsPerPage,q:query,debt},signal:ctl.signal});
      if(ctl.signal.aborted)return;
      const resData = response.data;

      let clientsList = [];
      let pages = 1;

      if (resData.success && resData.data) {
        if (Array.isArray(resData.data.data)) {
          clientsList = resData.data.data;
          pages = resData.data.pagination?.pages || 1;
        } else if (Array.isArray(resData.data)) {
          clientsList = resData.data;
        }
      }
      else {
        if (Array.isArray(resData)) clientsList = resData;
        else if (resData && Array.isArray(resData.data)) clientsList = resData.data;
        else if (resData && Array.isArray(resData.clients)) clientsList = resData.clients;
      }

      setClients(clientsList);
      setAllClients(clientsList);
      const meta=resData.pagination||resData.data?.pagination;pages=meta?.pages??pages;setTotal(meta?.total??clientsList.length);
      setTotalPages(Math.max(1,pages));if(currentPage>Math.max(1,pages))setCurrentPage(Math.max(1,pages));
            setLoadError(false);
    } catch (error) {
      if(!ctl.signal.aborted){setLoadError(true);toast.error(t('clientsLoadError'));}
    } finally {
      if(!ctl.signal.aborted)setLoading(false);
    }
  };

  useEffect(() => {fetchClients();return()=>listRef.current?.abort()}, [currentPage,query,debt]);

  useEffect(()=>{const timer=setTimeout(()=>{setQuery(searchTerm.trim());setCurrentPage(1)},300);return()=>clearTimeout(timer)},[searchTerm]);
  useEffect(()=>()=>historyRef.current?.abort(),[]);
  const openClient=(c:any)=>{historyRef.current?.abort();const ctl=new AbortController();historyRef.current=ctl;setSelectedClient(c);setShowDetailsModal(true);setClientHistory([]);setHistoryError(false);setHistoryLoading(true);api.get('/clients/'+c.id+'/sales',{params:{page:1,limit:10},signal:ctl.signal}).then(res=>{if(!ctl.signal.aborted){const d=res.data,list=Array.isArray(d)?d:d.data?.data||d.data||[];setClientHistory(Array.isArray(list)?list:[])}}).catch(()=>{if(!ctl.signal.aborted)setHistoryError(true)}).finally(()=>{if(!ctl.signal.aborted)setHistoryLoading(false)})};
  const currentItems = clients;

  const handleAddClient = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/clients', newClient);
      toast.success(t('clientAddedNamed').replace('{name}', newClient.nom));
      setShowAddModal(false);
      setNewClient({ nom: '', email: '', telephone: '', adresse: '' });
      fetchClients();
    } catch (error) {
      toast.error(t('clientAddError'));
    }
  };

  const handleUpdateClient = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.put(`/clients/${selectedClient.id}`, selectedClient);
      toast.success(t('clientUpdated'));
      setShowEditModal(false);
      fetchClients();
    } catch (error) {
      toast.error(t('clientUpdateError'));
    }
  };

  const handleDeleteClient = async (id: number, name: string) => {
    setConfirmModal({
      isOpen: true,
      title: t('deleteClientTitle'),
      message: t('deleteClientConfirmMsg').replace('{name}', name),
      onConfirm: async () => {
        try {
          await api.delete(`/clients/${id}`);
          toast.success(t('clientDeleted'));
          fetchClients();
        } catch (error) {
          toast.error(t('clientDeleteFailed'));
        }
      }
    });
  };

  const handleAllDelete = async () => {
    setConfirmModal({
      isOpen: true,
      title: t('bulkDeleteTitle'),
      message: t('bulkDeleteConfirmMsg'),
      onConfirm: async () => {
        try {
          await api.delete('/clients/all');
          toast.success(t('clientBulkDeleted'));
          fetchClients();
        } catch (error) {
          toast.error(t('clientBulkDeleteError'));
        }
      }
    });
  };

  const totalClients = total;
  const clientsWithDebt = allClients.filter(c => (c.detteTotale || 0) > 0).length;

  if (!loading && loadError) return <LoadFailure onRetry={fetchClients} />;
    return (
    <motion.div className="ic-page cc-page"
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      style={{ display: 'flex', flexDirection: 'column', gap: '20px', paddingBottom: '32px' }}
    >
      <div className="lumo-record-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--primary)', fontWeight: '900', fontSize: '0.75rem', marginBottom: '4px', textTransform: 'uppercase' }}>
            <Users size={14} /> {t('crmDirectory')}
          </div>
          <h1 style={{ fontSize: 'clamp(1.5rem, 4vw, 2rem)', fontWeight: 700, letterSpacing: '-0.04em', margin: 0 }}>
            {t('clientsMgmtPrefix')} <span className="text-gradient">{t('clientsGradient')}</span>
          </h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.95rem' }}>{t('clientsDesc')}</p>
        </div>
        
        <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          <div className="glass" style={{ padding: '16px 20px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: '12px', background: 'var(--bg-card)', minWidth: '180px' }}>
            <div style={{ width: '40px', height: '40px', borderRadius: 'var(--radius-sm)', background: 'rgba(79, 70, 229, 0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--primary)' }}>
              <Users size={20} />
            </div>
            <div>
              <span style={{ fontSize: '0.65rem', fontWeight: '800', color: 'var(--text-muted)', textTransform: 'uppercase', display: 'block' }}>{language==='en'?'Matching clients':'Clients correspondants'}</span>
              <div style={{ fontSize: '0.95rem', fontWeight: '800', color: 'var(--text-main)' }}>{totalClients}</div>
            </div>
          </div>
          
          <div className="glass" style={{ padding: '16px 20px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: '12px', background: 'var(--bg-card)', minWidth: '180px' }}>
            <div style={{ width: '40px', height: '40px', borderRadius: 'var(--radius-sm)', background: 'rgba(214, 69, 69, 0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--danger)' }}>
              <AlertCircle size={20} />
            </div>
            <div>
              <span style={{ fontSize: '0.65rem', fontWeight: '800', color: 'var(--text-muted)', textTransform: 'uppercase', display: 'block' }}>{language==='en'?'Positive balances on page':'Soldes positifs sur la page'}</span>
              <div style={{ fontSize: '0.95rem', fontWeight: '800', color: 'var(--danger)' }}>{clientsWithDebt}</div>
            </div>
          </div>
        </div>
      </div>

      <div className="glass lumo-record-toolbar" style={{ padding: '12px', borderRadius: 'var(--radius-md)', display: 'flex', gap: '12px', alignItems: 'center', border: '1px solid var(--border)', background: 'var(--bg-card)' }}>
        <div style={{ position: 'relative', flex: 1 }}>
          <Search size={22} style={{ position: 'absolute', left: '20px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
          <input
            type="text"
            placeholder={t('searchClientPlaceholder')}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            style={{ 
              width: '100%', 
              padding: '16px 16px 16px 60px', 
              borderRadius: 'var(--radius-sm)', 
              border: '1px solid var(--border)', 
              backgroundColor: 'var(--bg-main)', 
              color: 'var(--text-main)', 
              fontWeight: '600', 
              outline: 'none',
              fontSize: '1rem' 
            }}
          />
        </div>
        <div style={{ display: 'flex', gap: '12px' }}>
          <button onClick={() => exportToPDF(clients, user?.preferences?.language === 'en' ? 'Clients Report' : 'Rapport des Clients', user)} className="glass btn-hover" style={{ padding: '0 24px', height: '48px', borderRadius: 'var(--radius-sm)', color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', border: '1px solid var(--border)', fontWeight: '600' }}>
            <Download size={18} /> {t('report')}
          </button>
          
          <button onClick={fetchClients} className="glass btn-hover" style={{ width: '48px', height: '48px', borderRadius: 'var(--radius-sm)', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', border: '1px solid var(--border)' }}>
            <RefreshCw size={18} />
          </button>
          
          {canDo('clients.add') && (
            <button
              onClick={() => setShowAddModal(true)}
              style={{
                display: 'flex', alignItems: 'center', gap: '10px',
                padding: '0 32px', height: '48px', borderRadius: 'var(--radius-sm)',
                backgroundColor: 'var(--primary)', color: 'white',
                border: 'none', fontWeight: '600', cursor: 'pointer',
                boxShadow: 'var(--shadow-sm)',
                fontSize: '0.95rem'
              }}
            >
              <UserPlus size={20} /> {t('newClient')}
            </button>
          )}
        </div>
      </div>

      <div className="ic-filters"><label>{language==='en'?'Legacy balance':'Solde historique'}<select value={debt} onChange={e=>{setDebt(e.target.value);setCurrentPage(1)}}><option value="">Tous</option><option value="open">Positif</option><option value="none">Nul ou négatif</option></select></label><span>{total} résultats · {clientsWithDebt} soldes positifs sur cette page</span><div className="ic-view-switch"><button aria-pressed={view==='table'} onClick={()=>setView('table')}>Tableau</button><button aria-pressed={view==='grid'} onClick={()=>setView('grid')}>Grille</button></div></div><div className="cc-disclosure">Les soldes historiques ne sont pas des créances certifiées par devise. {user?.role==='admin'&&<Link to="/receivables">Consulter les créances suivies</Link>}</div><div className="glass" style={{ borderRadius: 'var(--radius-md)', overflow: 'hidden', border: '1px solid var(--border)', backgroundColor: 'var(--bg-card)', boxShadow: 'var(--shadow-sm)' }}>
        {view==='grid'?<div className="ic-grid">{loading?<PageSkeleton/>:!currentItems.length?<p className="ic-empty">Aucun client correspondant.</p>:currentItems.map(c=><article key={c.id} className="ic-card"><div className="ic-card-body"><span className="ic-supplier-icon">{String(c.nom||'?').slice(0,2).toUpperCase()}</span><small>CLIENT #{c.id}</small><h3>{c.nom}</h3><div className="ic-contact-line"><Phone size={15}/><span>{c.telephone||'—'}</span></div><div className="ic-contact-line"><Mail size={15}/><span>{c.email||'—'}</span></div><div className="ic-contact-line"><MapPin size={15}/><span>{c.adresse||'—'}</span></div><small>Solde historique : {Number(c.detteTotale||0).toLocaleString('fr-FR')} (devise non vérifiée)</small><div className="ic-card-actions"><button aria-label="Fiche client" onClick={()=>openClient(c)}><History size={17}/></button>{canDo('clients.edit')&&<button aria-label="Modifier" onClick={()=>{setSelectedClient(c);setShowEditModal(true)}}><Edit size={17}/></button>}{user?.role==='admin'&&<Link to={'/receivables?clientId='+c.id}>Créances</Link>}</div></div></article>)}</div>:<div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
            <thead>
              <tr style={{ backgroundColor: 'rgba(255,255,255,0.02)', color: 'var(--text-muted)', fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.12em' }}>
                <th style={{ padding: '16px 24px' }}>Client</th>
                <th style={{ padding: '16px 24px' }}>Contact</th>
                <th style={{ padding: '16px 24px' }}>Dette Actuelle</th>
                <th style={{ padding: '16px 24px' }}>Date d'inscription</th>
                <th style={{ padding: '16px 24px', textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={5} style={{ padding: '60px', textAlign: 'center' }}>
                  <Loader2 size={40} className="animate-spin" style={{ color: 'var(--primary)', margin: '0 auto', opacity: 0.5 }} />
                </td></tr>
              ) : currentItems.length === 0 ? (
                <tr><td colSpan={5} style={{ padding: '60px', textAlign: 'center' }}>
                  <Users size={60} style={{ opacity: 0.1, marginBottom: '24px', margin: '0 auto', color: 'var(--text-muted)' }} />
                  <h3 style={{ fontSize: '1.2rem', fontWeight: '700', color: 'var(--text-muted)' }}>{t('emptyCrmTitle')}</h3>
                  <p style={{ color: 'var(--text-muted)', fontWeight: '500', marginTop: '8px' }}>{t('emptyCrmDesc')}</p>
                </td></tr>
              ) : currentItems.map((c: any) => (
                <motion.tr
                  key={c.id}
                  layout
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  style={{ borderBottom: '1px solid var(--border)', transition: 'background-color 0.3s' }}
                  className="hover-row"
                >
                  <td style={{ padding: '16px 24px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                      <div style={{ width: '48px', height: '48px', borderRadius: 'var(--radius-sm)', background: 'var(--primary-glow)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: '700', color: 'var(--primary)', fontSize: '1.2rem', boxShadow: 'var(--shadow-sm)' }}>
                        {c.nom.charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <div style={{ fontWeight: '700', color: 'var(--text-main)', fontSize: '1rem' }}>{c.nom}</div>
                        {c.adresse && (
                          <div style={{ display: 'flex', gap: '4px', alignItems: 'center', marginTop: '4px', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                            <MapPin size={12} /> <span style={{ maxWidth: '200px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.adresse}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </td>
                  <td style={{ padding: '16px 24px' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      {c.telephone && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-main)', fontWeight: '600', fontSize: '0.85rem' }}>
                          <Phone size={14} color="var(--primary)" /> {c.telephone}
                        </div>
                      )}
                      {c.email && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-muted)', fontWeight: '500', fontSize: '0.85rem' }}>
                          <Mail size={14} /> {c.email}
                        </div>
                      )}
                      {!c.telephone && !c.email && (
                         <span style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>{t('notSpecified')}</span>
                      )}
                    </div>
                  </td>
                  <td style={{ padding: '16px 24px' }}>
                    <div style={{ fontSize: '1rem', fontWeight: '700', color: c.detteTotale > 0 ? 'var(--danger)' : 'var(--success)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      {Number(c.detteTotale||0).toLocaleString('fr-FR')} <span style={{fontSize:'.7rem'}}>historique</span>
                      {c.detteTotale > 0 && <AlertCircle size={14} />}
                    </div>
                  </td>
                  <td style={{ padding: '16px 24px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-muted)', fontWeight: '600', fontSize: '0.9rem' }}>
                      <Calendar size={14} /> {new Date(c.createdAt).toLocaleDateString()}
                    </div>
                  </td>
                  <td style={{ padding: '16px 24px', textAlign: 'right' }}>
                    <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                      <button
                        onClick={()=>openClient(c)}
                        className="glass btn-hover"
                        style={{ padding: '0 12px', height: '40px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', background: 'var(--bg-main)', color: 'var(--primary)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px', fontWeight: '600', fontSize: '0.85rem' }}
                        title={t('fullFile')}
                      >
                         <History size={16} /> Fiche
                      </button>
                      {canDo('clients.edit') && (
                        <button
                          onClick={() => { setSelectedClient(c); setShowEditModal(true); }}
                          className="glass btn-hover"
                          style={{ width: '40px', height: '40px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', background: 'var(--bg-main)', color: 'var(--text-main)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                        >
                          <Edit size={16} />
                        </button>
                      )}
                      {user?.role==='admin'&&workspaceRouteEnabled(user?.workspaceModules,'/receivables')&&<Link className="cc-link" to={'/receivables?clientId='+c.id}>Créances</Link>}
                    </div>
                  </td>
                </motion.tr>
              ))}
            </tbody>
          </table>
        </div>}

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px 24px', borderTop: '1px solid var(--border)' }}>
          <div style={{ color: 'var(--text-muted)', fontSize: '0.9rem', fontWeight: 600 }}>
            {t('showingClients')
              .replace('{start}', (clients.length === 0 ? 0 : ((currentPage - 1) * itemsPerPage) + 1).toString())
              .replace('{end}', Math.min((currentPage-1)*itemsPerPage+clients.length,total).toString())
              .replace('{total}', total.toString())}
          </div>
          
          {totalPages > 1 && (
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                className="btn-hover"
                style={{ padding: '8px 16px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', background: 'var(--bg-card)', color: 'var(--text-main)', cursor: currentPage === 1 ? 'not-allowed' : 'pointer', opacity: currentPage === 1 ? 0.5 : 1, fontWeight: 600, fontSize: '0.85rem' }}
              >
                {t('previous')}
              </button>
              {[...Array(totalPages)].map((_, i) => {
                const pageNum = i + 1;
                if (totalPages > 5 && Math.abs(pageNum - currentPage) > 1 && pageNum !== 1 && pageNum !== totalPages) {
                  if (pageNum === 2 || pageNum === totalPages - 1) return <span key={pageNum} style={{ color: 'var(--text-muted)', padding: '0 4px', display: 'flex', alignItems: 'center' }}>...</span>;
                  return null;
                }
                return (
                  <button
                    key={pageNum}
                    onClick={() => setCurrentPage(pageNum)}
                    style={{
                      width: '36px', height: '36px', borderRadius: 'var(--radius-sm)',
                      background: currentPage === pageNum ? 'var(--primary)' : 'var(--bg-card)',
                      color: currentPage === pageNum ? 'white' : 'var(--text-main)',
                      fontWeight: 700, cursor: 'pointer', border: currentPage === pageNum ? 'none' : '1px solid var(--border)',
                      fontSize: '0.9rem'
                    }}
                  >
                    {pageNum}
                  </button>
                );
              })}
              <button
                onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
                className="btn-hover"
                style={{ padding: '8px 16px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', background: 'var(--bg-card)', color: 'var(--text-main)', cursor: currentPage === totalPages ? 'not-allowed' : 'pointer', opacity: currentPage === totalPages ? 0.5 : 1, fontWeight: 600, fontSize: '0.85rem' }}
              >
                {t('next')}
              </button>
            </div>
          )}
        </div>
      </div>

      <Modal
        isOpen={showAddModal}
        onClose={() => setShowAddModal(false)}
        title={t('clientAddTitle')}
        subtitle={t('clientAddSubtitle')}
        maxWidth="650px"
        icon={UserPlus}
      >
        <form onSubmit={handleAddClient} style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div>
            <label style={{ fontSize: '0.75rem', fontWeight: '800', color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '8px', display: 'block', marginLeft: '4px' }}>{t('nameAndLastName')}</label>
            <div style={{ position: 'relative' }}>
              <Users style={{ position: 'absolute', left: '16px', top: '50%', transform: 'translateY(-50%)', color: 'var(--primary)', opacity: 0.5 }} size={20} />
              <input required type="text" placeholder="ex: Marc Tshilombo" value={newClient.nom} onChange={(e) => setNewClient({ ...newClient, nom: e.target.value })} style={{ width: '100%', padding: '14px 16px 14px 48px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', backgroundColor: 'var(--bg-main)', color: 'var(--text-main)', fontWeight: '600', fontSize: '0.95rem', outline: 'none' }} />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
            <div>
              <label style={{ fontSize: '0.75rem', fontWeight: '800', color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '8px', display: 'block', marginLeft: '4px' }}>{t('phoneOptional')}</label>
              <div style={{ position: 'relative' }}>
                <Phone style={{ position: 'absolute', left: '16px', top: '50%', transform: 'translateY(-50%)', color: 'var(--primary)', opacity: 0.5 }} size={20} />
                <input type="text" placeholder="+243..." value={newClient.telephone} onChange={(e) => setNewClient({ ...newClient, telephone: e.target.value })} style={{ width: '100%', padding: '14px 16px 14px 48px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', backgroundColor: 'var(--bg-main)', color: 'var(--text-main)', fontWeight: '600', fontSize: '0.95rem', outline: 'none' }} />
              </div>
            </div>
            <div>
              <label style={{ fontSize: '0.75rem', fontWeight: '800', color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '8px', display: 'block', marginLeft: '4px' }}>{t('email')}</label>
              <div style={{ position: 'relative' }}>
                <Mail style={{ position: 'absolute', left: '16px', top: '50%', transform: 'translateY(-50%)', color: 'var(--primary)', opacity: 0.5 }} size={20} />
                <input type="email" placeholder="client@lumo.com" value={newClient.email} onChange={(e) => setNewClient({ ...newClient, email: e.target.value })} style={{ width: '100%', padding: '14px 16px 14px 48px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', backgroundColor: 'var(--bg-main)', color: 'var(--text-main)', fontWeight: '600', fontSize: '0.95rem', outline: 'none' }} />
              </div>
            </div>
          </div>

          <div>
            <label style={{ fontSize: '0.75rem', fontWeight: '800', color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '8px', display: 'block', marginLeft: '4px' }}>{t('addressOptional')}</label>
            <div style={{ position: 'relative' }}>
              <MapPin style={{ position: 'absolute', left: '16px', top: '50%', transform: 'translateY(-50%)', color: 'var(--primary)', opacity: 0.5 }} size={20} />
              <input type="text" placeholder="ex: 12 Rue de la Gombe, Kinshasa" value={newClient.adresse} onChange={(e) => setNewClient({ ...newClient, adresse: e.target.value })} style={{ width: '100%', padding: '14px 16px 14px 48px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', backgroundColor: 'var(--bg-main)', color: 'var(--text-main)', fontWeight: '600', fontSize: '0.95rem', outline: 'none' }} />
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '16px', marginTop: '16px' }}>
            <button type="button" onClick={() => setShowAddModal(false)} className="btn-hover" style={{ padding: '12px 24px', border: '1px solid var(--border)', background: 'var(--bg-main)', color: 'var(--text-main)', fontWeight: '600', cursor: 'pointer', fontSize: '0.95rem', borderRadius: 'var(--radius-sm)' }}>{t('close') || 'Fermer'}</button>
            <button type="submit" className="btn-hover" style={{ padding: '12px 32px', borderRadius: 'var(--radius-sm)', backgroundColor: 'var(--primary)', color: 'white', border: 'none', fontWeight: '600', fontSize: '0.95rem', cursor: 'pointer', boxShadow: 'var(--shadow-sm)', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <UserCheck size={18} /> {t('validateRegistration')}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={showEditModal}
        onClose={() => setShowEditModal(false)}
        title={t('editProfileTitle')}
        subtitle={t('editProfileSubtitle')}
        maxWidth="650px"
        icon={Edit}
      >
        {selectedClient && (
          <form onSubmit={handleUpdateClient} style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            <div>
              <label style={{ fontSize: '0.75rem', fontWeight: '800', color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '8px', display: 'block', marginLeft: '4px' }}>{t('fullName')}</label>
              <div style={{ position: 'relative' }}>
                <Users style={{ position: 'absolute', left: '16px', top: '50%', transform: 'translateY(-50%)', color: 'var(--primary)', opacity: 0.5 }} size={20} />
                <input required type="text" value={selectedClient.nom || ''} onChange={(e) => setSelectedClient({ ...selectedClient, nom: e.target.value })} style={{ width: '100%', padding: '14px 16px 14px 48px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', backgroundColor: 'var(--bg-main)', color: 'var(--text-main)', fontWeight: '600', fontSize: '0.95rem', outline: 'none' }} />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
              <div>
                <label style={{ fontSize: '0.75rem', fontWeight: '800', color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '8px', display: 'block', marginLeft: '4px' }}>{t('phoneOptional')}</label>
                <div style={{ position: 'relative' }}>
                  <Phone style={{ position: 'absolute', left: '16px', top: '50%', transform: 'translateY(-50%)', color: 'var(--primary)', opacity: 0.5 }} size={20} />
                  <input type="text" value={selectedClient.telephone || ''} onChange={(e) => setSelectedClient({ ...selectedClient, telephone: e.target.value })} style={{ width: '100%', padding: '14px 16px 14px 48px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', backgroundColor: 'var(--bg-main)', color: 'var(--text-main)', fontWeight: '600', fontSize: '0.95rem', outline: 'none' }} />
                </div>
              </div>
              <div>
                <label style={{ fontSize: '0.75rem', fontWeight: '800', color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '8px', display: 'block', marginLeft: '4px' }}>{t('email')}</label>
                <div style={{ position: 'relative' }}>
                  <Mail style={{ position: 'absolute', left: '16px', top: '50%', transform: 'translateY(-50%)', color: 'var(--primary)', opacity: 0.5 }} size={20} />
                  <input type="email" value={selectedClient.email || ''} onChange={(e) => setSelectedClient({ ...selectedClient, email: e.target.value })} style={{ width: '100%', padding: '14px 16px 14px 48px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', backgroundColor: 'var(--bg-main)', color: 'var(--text-main)', fontWeight: '600', fontSize: '0.95rem', outline: 'none' }} />
                </div>
              </div>
            </div>

            <div>
              <label style={{ fontSize: '0.75rem', fontWeight: '800', color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '8px', display: 'block', marginLeft: '4px' }}>{t('addressOptional')}</label>
              <div style={{ position: 'relative' }}>
                <MapPin style={{ position: 'absolute', left: '16px', top: '50%', transform: 'translateY(-50%)', color: 'var(--primary)', opacity: 0.5 }} size={20} />
                <input type="text" value={selectedClient.adresse || ''} onChange={(e) => setSelectedClient({ ...selectedClient, adresse: e.target.value })} style={{ width: '100%', padding: '14px 16px 14px 48px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', backgroundColor: 'var(--bg-main)', color: 'var(--text-main)', fontWeight: '600', fontSize: '0.95rem', outline: 'none' }} />
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '16px', marginTop: '16px' }}>
              <button type="button" onClick={() => setShowEditModal(false)} className="btn-hover" style={{ padding: '12px 24px', border: '1px solid var(--border)', background: 'var(--bg-main)', color: 'var(--text-main)', fontWeight: '600', cursor: 'pointer', fontSize: '0.95rem', borderRadius: 'var(--radius-sm)' }}>{t('cancel')}</button>
              <button type="submit" className="btn-hover" style={{ padding: '12px 32px', borderRadius: 'var(--radius-sm)', backgroundColor: 'var(--primary)', color: 'white', border: 'none', fontWeight: '600', fontSize: '0.95rem', cursor: 'pointer', boxShadow: 'var(--shadow-sm)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <UserCheck size={18} /> {t('save')}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <Modal
        isOpen={showDetailsModal}
        onClose={() => { historyRef.current?.abort();setShowDetailsModal(false);setClientHistory([]); }}
        title={t('clientDetailsTitle').replace('{name}', selectedClient?.nom || '')}
        icon={History}
        maxWidth="700px"
      >
        {selectedClient && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '16px' }}>
              <div className="glass" style={{ padding: '20px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border)', background: 'var(--bg-main)' }}>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 800, textTransform: 'uppercase' }}>Achats affichés (10 max, indicatif)</span>
                <div style={{ fontSize: '1.4rem', fontWeight: 800, color: 'var(--primary)', marginTop: '4px' }}>
                  {(Array.isArray(clientHistory) ? clientHistory : [])
                    .reduce((acc, curr) => acc + toDisplayCurrency(parseFloat(curr.montantTotal) || 0, curr.devise || displayCurrency), 0)
                    .toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  {' '}<span style={{ fontSize: '0.8rem', opacity: 0.6 }}>{displayCurrency}</span>
                </div>
              </div>
              <div className="glass" style={{ padding: '20px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border)', background: 'var(--bg-main)' }}>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 800, textTransform: 'uppercase' }}>{t('remainingDebt')}</span>
                <div style={{ fontSize: '1.4rem', fontWeight: 800, color: selectedClient.detteTotale > 0 ? 'var(--danger)' : 'var(--success)', marginTop: '4px' }}>
                  {Number(selectedClient.detteTotale||0).toLocaleString('fr-FR')} <small>historique, devise non vérifiée</small>
                </div>
              </div>
              <div className="glass" style={{ padding: '20px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border)', background: 'var(--bg-main)' }}>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 800, textTransform: 'uppercase' }}>Transactions affichées (10 max)</span>
                <div style={{ fontSize: '1.4rem', fontWeight: 800, color: 'var(--text-main)', marginTop: '4px' }}>
                  {t('visitsCount')
                    .replace('{count}', clientHistory.length.toString())
                    .replace('{s}', clientHistory.length > 1 ? 's' : '')}
                </div>
              </div>
            </div>

            <div>
              <h4 style={{ fontSize: '0.95rem', fontWeight: 700, marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <ShoppingBag size={18} color="var(--primary)" /> {t('purchaseHistory')}
              </h4>
              {historyLoading ? (
                <div style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)' }}><Loader2 size={32} className="animate-spin" style={{ margin: '0 auto', color: 'var(--primary)' }} /></div>
              ) : historyError?<div role="alert" className="cc-disclosure">Historique indisponible. <button onClick={()=>openClient(selectedClient)}>Réessayer</button></div>: clientHistory.length === 0 ? (
                <div className="glass" style={{ padding: '40px', textAlign: 'center', borderRadius: 'var(--radius-md)', border: '1px dashed var(--border)', color: 'var(--text-muted)' }}>
                  {t('noPurchasesFound')}
                </div>
              ) : (
                <div className="custom-scrollbar" style={{ maxHeight: '350px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '12px', paddingRight: '10px' }}>
                  {clientHistory.map(sale => (
                    <div key={sale.id} className="glass" style={{ padding: '16px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '12px', background: 'var(--bg-card)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700, color: 'var(--text-main)', fontSize: '0.9rem' }}>
                          <Clock size={16} color="var(--primary)" /> {new Date(sale.createdAt).toLocaleString()}
                        </div>
                        <span style={{ background: sale.methodePaiement === 'Dette' ? 'rgba(214, 69, 69, 0.1)' : 'rgba(15, 157, 106, 0.1)', color: sale.methodePaiement === 'Dette' ? 'var(--danger)' : 'var(--success)', padding: '4px 12px', borderRadius: '8px', fontSize: '0.8rem', fontWeight: 700 }}>
                          {sale.methodePaiement === 'Dette' ? (t('debt') || 'Dette') : sale.methodePaiement === 'Espèces' ? (t('cash') || 'Espèces') : sale.methodePaiement}
                        </span>
                      </div>

                      {sale.articles && sale.articles.length > 0 && (
                        <div style={{ background: 'var(--bg-main)', padding: '12px', borderRadius: '8px', border: '1px solid var(--border)' }}>
                          {sale.articles.map((art: any, i: number) => (
                            <div key={i} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', marginBottom: i !== sale.articles.length - 1 ? '8px' : '0', color: 'var(--text-main)', borderBottom: i !== sale.articles.length - 1 ? '1px dashed var(--border)' : 'none', paddingBottom: i !== sale.articles.length - 1 ? '8px' : '0' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <ArrowDownCircle size={14} opacity={0.5} /> <span style={{ fontWeight: 600 }}>{art.nom}</span> <span style={{ color: 'var(--text-muted)' }}>x{art.quantite}</span>
                              </div>
                              <span style={{ fontWeight: 700 }}>
                                {toDisplayCurrency(art.prixUnitaire * art.quantite, sale.devise || displayCurrency)
                                  .toLocaleString('fr-FR', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
                                {' '}{displayCurrency}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                      <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: '8px', fontWeight: 800, fontSize: '0.95rem', color: 'var(--primary)', borderTop: '1px solid var(--border)' }}>
                        Total : {toDisplayCurrency(parseFloat(sale.montantTotal) || 0, sale.devise || displayCurrency)
                          .toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {displayCurrency}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      <ConfirmModal
        isOpen={confirmModal.isOpen}
        onClose={() => setConfirmModal({ ...confirmModal, isOpen: false })}
        onConfirm={confirmModal.onConfirm}
        title={confirmModal.title}
        message={confirmModal.message}
      />
    </motion.div>
  );
};

export default Clients;
