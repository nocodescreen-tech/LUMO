import './inventory-commercial.css';
import '../design-system/warehouse.css';
import { PageSkeleton } from '../design-system/PageSkeleton';
import { LoadFailure } from '../design-system/LoadFailure';
import * as React from 'react';
import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  Package, 
  Search, 
  Plus, 
  Truck, 
  Calendar, 
  ArrowRight,
  Filter,
  MoreHorizontal,
  Download,
  X,
  Loader2,
  FileText,
  Edit,
  Trash2
} from 'lucide-react';
import { useAuthStore } from '../store/useAuthStore';
import { formatCurrencyAmount } from '../utils/currencyHelpers';
import { invoiceCurrency, purchaseAmount, validPurchaseRate, type InvoiceCurrency } from '../utils/purchaseCurrency';
import api from '../api/axios';
import { postFinancial } from '../api/financialOperation';
import {useWarehouseOptions} from '../hooks/useWarehouseOptions';
import { toast } from 'sonner';
import { generateReportPDF,type ReportColumn } from '../utils/reportPDF';
import { exportStyledWorkbook } from '../utils/exportUtils';
import { reportNumber } from '../utils/styledWorkbook';
import Modal from '../components/common/Modal';
import { useTranslation } from '../hooks/useTranslation';

const Purchases = () => {
    const { t,language } = useTranslation();
    const fr=language!=='en';
    const L=(f:string,e:string)=>fr?f:e;
    const { user } = useAuthStore();
    const [warehouseId,setWarehouseId]=useState('');
    const warehouseOptions=useWarehouseOptions(user?.role==='admin',user?.id);
    const [purchases, setPurchases] = useState<any[]>([]);
    const [fournisseurs, setFournisseurs] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState(false);
    const [searchTerm, setSearchTerm] = useState('');
    const [approvalFilter,setApprovalFilter]=useState('ALL'),[purchaseStatus,setPurchaseStatus]=useState('ALL');
    const [showModal, setShowModal] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [allProducts, setAllProducts] = useState<any[]>([]);
    const [items, setItems] = useState<any[]>([]);
    const [productSearch, setProductSearch] = useState('');
    const [showProductSuggestions, setShowProductSuggestions] = useState(false);
    const purchaseProductSearchId = React.useId();
    const matchingPurchaseProducts = productSearch.trim()
        ? allProducts.filter(p => String(p.nom ?? '').toLowerCase().includes(productSearch.trim().toLowerCase()))
        : [];
    const [selectedPurchase, setSelectedPurchase] = useState<any>(null);
    const [showDetailModal, setShowDetailModal] = useState(false);
    const [decisionReason,setDecisionReason]=useState('');
    const [decisionConfirm,setDecisionConfirm]=useState(false);
    const [decisionBusy,setDecisionBusy]=useState(false);
    const owner=user?.role==='admin';
    const approvalLabels:Record<string,string>={PENDING:'À approuver',APPROVED:'Approuvé',REJECTED:'Refusé'};
    const openPurchase=(purchase:any)=>{setSelectedPurchase(purchase);setDecisionReason('');setDecisionConfirm(false);setShowDetailModal(true);};
    const decidePurchase=async(action:'APPROVE'|'REJECT')=>{
        if(!selectedPurchase||decisionBusy||!decisionReason.trim()||!decisionConfirm)return;
        setDecisionBusy(true);
        try{
            const r=await postFinancial('/purchases/'+selectedPurchase.id,{approvalAction:action,expectedApprovalState:'PENDING',reason:decisionReason.trim(),confirm:true},'purchase.approval','put');
            setSelectedPurchase(r.data.data);setDecisionReason('');setDecisionConfirm(false);toast.success('Décision enregistrée');await fetchData();
        }catch(e:any){toast.error(e.response?.data?.message||e.message||'Décision impossible');}finally{setDecisionBusy(false);}
    };
    const advancePurchase=async(statut:string)=>{
        if(!selectedPurchase||decisionBusy||!decisionConfirm)return;
        setDecisionBusy(true);
        try{
            const r=await api.put('/purchases/'+selectedPurchase.id,{statut});
            setSelectedPurchase(r.data.data);setDecisionConfirm(false);toast.success('Achat mis à jour');await fetchData();
        }catch(e:any){toast.error(e.response?.data?.message||e.message||'Opération impossible');}finally{setDecisionBusy(false);}
    };

    const [formData, setFormData] = useState({
        fournisseurId: null,
        fournisseurNom: '',
        numeroFacture: '',
        description: '',
        montantTotal: '',
        statut: 'En attente',
        devise: 'USD' as InvoiceCurrency
    });
    const [exchangeRate, setExchangeRate] = useState<number | null>(null);
    const lineCost = (item: any) => purchaseAmount(item.manualPrice?.value ?? item.prixAchat, item.manualPrice?.currency ?? item.sourceDevise, formData.devise, exchangeRate);
    const totalAmount = items.reduce((total, item) => total + item.quantite * (lineCost(item) ?? 0), 0);
    const totalBase = Number(totalAmount.toFixed(formData.devise === 'USD' ? 2 : 0));
    const invalidLines = items.some(item => lineCost(item) === null);
    const showMoney = (amount: number, currency: InvoiceCurrency) => formatCurrencyAmount(amount, currency, fr ? 'fr-CD' : 'en-US');
    const purchaseDisplay = (row: any) => {
        const original = invoiceCurrency(row.devise);
        if (!original) return { main: '—', sub: null };
        const other = original === 'CDF' ? 'USD' : 'CDF';
        const native = purchaseAmount(row.montantTotal, original, original, null);
        const converted = purchaseAmount(row.montantTotal, original, other, validPurchaseRate(row.tauxChange));
        return {main: native === null ? '—' : showMoney(native, original), sub: converted === null ? null : showMoney(converted, other)};
    };
    const [showFournisseurSuggestions, setShowFournisseurSuggestions] = useState(false);


    useEffect(() => {
        fetchData();
    }, []);

    const fetchData = async () => {
        setLoading(true);
        try {
            const [purRes, fourRes, prodRes] = await Promise.all([
                api.get(`/purchases?_t=${Date.now()}`),
                api.get(`/fournisseurs?_t=${Date.now()}`).catch(() => ({ data: { data: [] } })),
                api.get(`/products?_t=${Date.now()}`).catch(() => ({ data: { data: [] } }))
            ]);
            
            const processData = (res: any) => {
                const resData = res.data;
                
                // Structure standard: { success, data: { data: [] } }
                if (resData.success && resData.data) {
                    if (Array.isArray(resData.data.data)) return resData.data.data;
                    if (Array.isArray(resData.data)) return resData.data;
                }

                // Fallback for older/direct structures
                const data = resData;
                if (Array.isArray(data)) return data;
                if (data && Array.isArray(data.data)) return data.data;
                if (data && Array.isArray(data.purchases)) return data.purchases;
                if (data && Array.isArray(data.fournisseurs)) return data.fournisseurs;
                if (data && Array.isArray(data.products)) return data.products;
                return [];
            };

            setPurchases(processData(purRes));
            setExchangeRate(validPurchaseRate(purRes.data?.data?.purchaseExchangeRate));
            setFournisseurs(processData(fourRes));
            setAllProducts(processData(prodRes));
            setLoadError(false);
        } catch (error) {
            setLoadError(true); toast.error(t('dataLoadError'));
        } finally {
            setLoading(false);
        }
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        
        // BUG3 Fix: Validate that at least one article is added before submitting
        if (items.length === 0) {
            toast.error(t('purchaseAddItemRequired'));
            setSubmitting(false);
            return;
        }
        
        if (exchangeRate === null || invalidLines || !formData.montantTotal || Number(formData.montantTotal) !== totalBase) {
            toast.error(L('Vérifiez le taux et le total des lignes avant l’enregistrement.', 'Check the exchange rate and line total before saving.'));
            return;
        }
        setSubmitting(true);
        try {
            let finalFournisseurId = formData.fournisseurId;

            // If a name is typed but no ID is selected, try to find a match or create if needed
            // For now, let's check if there's an exact match in the existing list
            if (!finalFournisseurId && formData.fournisseurNom) {
                const match = fournisseurs.find(f => f.nom?.toLowerCase() === formData.fournisseurNom.toLowerCase());
                if (match) {
                    finalFournisseurId = match.id;
                } else {
                    // Create new supplier if it doesn't exist
                    const newFour = await api.post('/fournisseurs', { 
                        nom: formData.fournisseurNom,
                        entreprise: formData.fournisseurNom, // default same
                        categorie: 'Importé via Achat'
                    });
                    finalFournisseurId = newFour.data.data.id;
                }
            }

            await postFinancial('/purchases', {
                ...formData,
                statut:owner?formData.statut:'En attente',
                warehouseId:warehouseId?Number(warehouseId):null,
                fournisseurId: finalFournisseurId ? Number(finalFournisseurId) : null,
                montantTotal: Number(formData.montantTotal),
                expectedExchangeRate: exchangeRate,
                articles: items.map(item => ({
                    id: item.id,
                    nom: item.nom,
                    quantite: item.quantite,
                    prixAchat: lineCost(item)
                }))
            },'purchase.create');
            toast.success(owner?t('purchaseRecorded'):'Demande transmise pour approbation');
            setShowModal(false);
            fetchData();
            setFormData({
                fournisseurId: null,
                fournisseurNom: '',
                numeroFacture: '',
                description: '',
                montantTotal: '',
                statut: 'En attente',
                devise: 'USD'
            });
            setItems([]);
            setWarehouseId('');
        } catch (error: any) {
            toast.error(error.response?.data?.message || error.message || t('purchaseSaveError'));
        } finally {
            setSubmitting(false);
        }
    };

    const filteredPurchases=purchases.filter(p=>{
        const q=searchTerm.trim().toLowerCase(),supplier=fournisseurs.find(f=>f.id===p.fournisseurId)?.nom;
        return [p.numeroFacture,p.description,p.id,supplier].some(v=>String(v??'').toLowerCase().includes(q))&&(approvalFilter==='ALL'||p.approvalState===approvalFilter)&&(purchaseStatus==='ALL'||p.statut===purchaseStatus);
    });

    const getStatusStyle = (status: string) => {
        const s = status?.toLowerCase() || '';
        if (s.includes('reçu') || s.includes('payé')) return { bg: 'rgba(15, 157, 106, 0.1)', color: 'var(--success)' };
        if (s.includes('attente') || s.includes('cours')) return { bg: 'rgba(192, 126, 18, 0.1)', color: 'var(--warning)' };
        return { bg: 'rgba(148, 163, 184, 0.1)', color: 'var(--text-muted)' };
    };

    const [currentPage, setCurrentPage] = useState(1);
    const [itemsPerPage] = useState(10);

    const indexOfLastItem = currentPage * itemsPerPage;
    const indexOfFirstItem = indexOfLastItem - itemsPerPage;
    const currentItems = filteredPurchases.slice(indexOfFirstItem, indexOfLastItem);
    const totalPages = Math.max(1,Math.ceil(filteredPurchases.length / itemsPerPage));
    useEffect(()=>{if(currentPage>totalPages)setCurrentPage(totalPages)},[currentPage,totalPages]);

    const [exportOpen,setExportOpen]=useState(false);
    const [exportFormat,setExportFormat]=useState<'xlsx'|'pdf'>('xlsx');
    const [exportBusy,setExportBusy]=useState(false);
    const [exportError,setExportError]=useState('');
    const exportLock=React.useRef(false);
    const exportPurchases=async()=>{
        if(exportLock.current||loading||loadError)return;
        const actor=user?.id;
        exportLock.current=true;setExportBusy(true);setExportError('');
        try{
            const response=await api.get('/purchases/export',{params:{search:searchTerm.trim(),approval:approvalFilter,status:purchaseStatus}});
            const report=response.data?.data;
            if(report?.allRows!==true||!Array.isArray(report.rows)||report.total!==report.rows.length||
                !['all','assigned'].includes(report.locationScope))throw Error(L('Réponse incomplète. Aucun fichier partiel créé.','Incomplete response. No partial file created.'));
            if(useAuthStore.getState().user?.id!==actor)return;
            if(!report.rows.length)throw Error(L('Aucun achat ne correspond à ces filtres.','No purchases match these filters.'));
            const title=L('Rapport des achats fournisseurs','Supplier purchases report');
            const location=report.locationScope==='all'?L('Tous les emplacements','All locations'):
                (report.warehouseName||L('Stock central','Central stock'));
            const approvalText=approvalFilter==='ALL'?L('Toutes les approbations','All approval states'):fr?approvalLabels[approvalFilter]:approvalFilter;
            const statusText=purchaseStatus==='ALL'?L('Tous les statuts','All statuses'):purchaseStatus;
            const scope=[L('Tous les achats filtrés','All matching purchases'),location,approvalText,statusText,searchTerm.trim()].filter(Boolean).join(' · ');
            const note=L('Montants dans leur devise d’origine, sans conversion. Taux absent si non enregistré.','Amounts use original currencies, without conversion. Missing historical rates remain blank.');
            const columns:ReportColumn[]=[
                {key:'id',label:L('Réf.','Ref.')},{key:'numeroFacture',label:L('Facture','Invoice')},
                {key:'supplierName',label:L('Fournisseur','Supplier')},{key:'createdAt',label:L('Date UTC','UTC date')},
                {key:'statut',label:L('Statut','Status')},{key:'approvalState',label:L('Approbation','Approval')},
                {key:'montantTotal',label:L('Montant','Amount'),align:'right'},{key:'devise',label:L('Devise','Currency')},
                {key:'tauxChange',label:L('CDF / USD enregistré','Recorded CDF / USD'),align:'right'}
            ];
            const formatted=report.rows.map((row:any)=>({...row,
                createdAt:String(row.createdAt||'').replace('T',' ').replace(/\.\d{3}Z$/,'Z'),
                approvalState:fr?approvalLabels[row.approvalState]||row.approvalState:row.approvalState,
                devise:row.devise==='FC'?'CDF':row.devise
            }));
            if(exportFormat==='xlsx'){
                await exportStyledWorkbook([{name:L('Achats','Purchases'),title,scope,headers:columns.map(c=>c.label),
                    rows:formatted.map((r:any)=>columns.map(c=>c.align==='right'?reportNumber(r[c.key]):r[c.key]))},
                    {name:L('Périmètre','Scope'),headers:[L('Repère','Field'),L('Valeur','Value')],
                        rows:[[L('Emplacement','Location'),location],[L('Approbation','Approval'),approvalText],[L('Statut','Status'),statusText],
                            [L('Recherche','Search'),searchTerm.trim()],[L('Achats','Purchases'),formatted.length],[L('Note','Note'),note]]}],
                    'LUMO-achats-'+new Date().toISOString().slice(0,10));
            }else{
                generateReportPDF(formatted,{title,subtitle:scope,user:{...user,preferences:{...user?.preferences,language}},columns,footerNote:note});
            }
            setExportOpen(false);
        }catch(error:any){
            setExportError(error.response?.status===422?L('Plus de 5 000 achats. Affinez les filtres. Aucun fichier partiel créé.','More than 5,000 purchases. Narrow the filters. No partial file created.'):
                error.response?L('Export impossible. Vérifiez vos droits et réessayez.','Export failed. Check your permissions and retry.'):
                error.message||L('Export indisponible.','Export unavailable.'));
        }finally{exportLock.current=false;setExportBusy(false);}
    };

    if (!loading && loadError) return <LoadFailure onRetry={fetchData} />;
    if (loading) return <PageSkeleton />;

    return (
        <div className="ic-page ic-purchases" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            <Modal isOpen={exportOpen} onClose={()=>{if(!exportBusy)setExportOpen(false);}} title={L('Exporter les achats','Export purchases')}>
                <form className="ic-export" aria-busy={exportBusy} onSubmit={e=>{e.preventDefault();void exportPurchases();}}>
                    <label>Format<select disabled={exportBusy} value={exportFormat} onChange={e=>setExportFormat(e.target.value==='pdf'?'pdf':'xlsx')}>
                        <option value="xlsx">Excel (.xlsx)</option><option value="pdf">{L('PDF / Impression','PDF / Print')}</option>
                    </select></label>
                    <p>{L('Tous les achats correspondant aux filtres dans les emplacements autorisés. Maximum 5 000 lignes.','All matching purchases in authorized locations. Up to 5,000 rows.')}</p>
                    {exportError&&<p className="ic-export-error" role="alert">{exportError}</p>}
                    <button data-purchases-export-confirm className="btn-premium primary" type="submit" disabled={exportBusy}>
                        <Download size={16}/>{exportBusy?L('Préparation…','Preparing…'):L('Exporter','Export')}
                    </button>
                </form>
            </Modal>
            <div className="lumo-record-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                    <h1 className="title-xl">{t('purchasesMgmtPrefix')} <span className="text-gradient">{t('purchases')}</span></h1>
                    <p style={{ color: 'var(--text-muted)', fontSize: '0.95rem' }}>{t('purchasesSubtitle')}</p>
                </div>
                <div style={{ display: 'flex', gap: '16px' }}>
                  <button 
                    type="button" data-purchases-export onClick={()=>{setExportError('');setExportOpen(true);}}
                    className="btn-hover"
                    style={{ padding: '14px 24px', borderRadius: '16px', display: 'flex', alignItems: 'center', gap: '8px', border: '1px solid var(--border)', background: 'var(--bg-main)', color: 'var(--text-main)', fontWeight: 800, cursor: 'pointer' }}
                  >
                      <Download size={18} /> {L('Exporter','Export')}
                  </button>
                  <button 
                    onClick={() => setShowModal(true)} 
                    className="btn-premium primary"
                    style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '14px 24px', borderRadius: '16px', fontWeight: 800 }}
                  >
                      <Plus size={18} /> {t('registerPurchase')}
                  </button>
                </div>
            </div>

            <div className="ic-metrics">{[{label:'Dossiers chargés',n:purchases.length},{label:'À approuver',n:purchases.filter(p=>p.approvalState==='PENDING').length},{label:'Reçus',n:purchases.filter(p=>p.statut==='Reçu').length},{label:'Payés',n:purchases.filter(p=>p.statut==='Payé').length}].map(v=><article key={v.label}><small>{v.label}</small><strong>{v.n}</strong></article>)}</div>
            <div className="premium-card glass" style={{ padding: '20px', borderRadius: '12px', border: '1px solid var(--border)', background: 'var(--bg-card)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '32px' }}>
                    <div style={{ position: 'relative', width: '400px', maxWidth: '100%' }}>
                        <Search size={18} style={{ position: 'absolute', left: '16px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                        <input 
                          type="text" 
                          placeholder={t('searchPurchase')} 
                          value={searchTerm}
                          onChange={(e) => {
                              setSearchTerm(e.target.value);
                              setCurrentPage(1);
                          }}
                          style={{ width: '100%', padding: '14px 14px 14px 48px', borderRadius: '16px', border: '1px solid var(--border)', backgroundColor: 'var(--bg-main)', color: 'var(--text-main)', outline: 'none', fontWeight: 600 }} 
                        />
                    </div>
                </div>

                <div className="ic-filters"><label>Approbation<select value={approvalFilter} onChange={e=>{setApprovalFilter(e.target.value);setCurrentPage(1)}}><option value="ALL">Toutes</option>{Object.entries(approvalLabels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label><label>Statut logistique<select value={purchaseStatus} onChange={e=>{setPurchaseStatus(e.target.value);setCurrentPage(1)}}><option value="ALL">Tous</option>{Array.from(new Set(purchases.map(p=>p.statut).filter(Boolean))).map(v=><option key={String(v)} value={String(v)}>{String(v)}</option>)}</select></label><button onClick={()=>{setSearchTerm('');setApprovalFilter('ALL');setPurchaseStatus('ALL');setCurrentPage(1)}}>Réinitialiser</button></div>
                <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                        <thead>
                            <tr style={{ textAlign: 'left', borderBottom: '2px solid var(--border)' }}>
                                <th style={{ padding: '16px', color: 'var(--text-muted)', fontSize: '0.85rem' }}>{t('invoiceSupplierHeader')}</th>
                                <th style={{ padding: '16px', color: 'var(--text-muted)', fontSize: '0.85rem' }}>{t('description')}</th>
                                <th style={{ padding: '16px', color: 'var(--text-muted)', fontSize: '0.85rem' }}>{t('date')}</th>
                                <th style={{ padding: '16px', color: 'var(--text-muted)', fontSize: '0.85rem' }}>{t('items')}</th>
                                <th style={{ padding: '16px', color: 'var(--text-muted)', fontSize: '0.85rem' }}>{t('status')}</th>
                                <th style={{ padding: '16px', color: 'var(--text-muted)', fontSize: '0.85rem', textAlign: 'right' }}>{t('totalAmount')}</th>
                                <th style={{ padding: '16px', color: 'var(--text-muted)', fontSize: '0.85rem', textAlign: 'center' }}>Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            {currentItems.length === 0 ? (
                                <tr>
                                    <td colSpan={6} style={{ padding: '32px', textAlign: 'center', color: 'var(--text-muted)' }}>
                                        {t('noPurchasesFoundMsg')}
                                    </td>
                                </tr>
                            ) : currentItems.map((purchase) => {
                                const fourName = fournisseurs.find(f => f.id === purchase.fournisseurId)?.nom || t('unknownSupplier');
                                const st = getStatusStyle(purchase.statut);
                                const localizedStatus = purchase.statut === 'En attente' ? (t('statusPending') || 'En attente') :
                                                        purchase.statut === 'Expédié' ? (t('statusShipping') || 'En livraison') :
                                                        purchase.statut === 'Reçu' ? (t('statusReceived') || 'Reçu en stock') :
                                                        purchase.statut || t('unknown');
                                return (
                                    <motion.tr 
                                        key={purchase.id} 
                                        initial={{ opacity: 0 }}
                                        animate={{ opacity: 1 }}
                                        onClick={() => {
                                            openPurchase(purchase);
                                        }}
                                        style={{ borderBottom: '1px solid var(--border)', transition: 'background-color 0.2s', cursor: 'pointer' }}
                                        onMouseEnter={e => e.currentTarget.style.backgroundColor = 'var(--bg-main)'}
                                        onMouseLeave={e => e.currentTarget.style.backgroundColor = 'transparent'}
                                    >
                                        <td style={{ padding: '16px' }}>
                                            <div style={{ fontWeight: 800 }}>{purchase.numeroFacture || `Achat #${purchase.id}`}</div>
                                            <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '4px' }}><Truck size={12}/> {fourName}</div>
                                        </td>
                                        <td style={{ padding: '16px', color: 'var(--text-muted)' }}>{purchase.description || '-'}</td>
                                        <td style={{ padding: '16px', fontSize: '0.9rem', fontWeight: 600 }}>{new Date(purchase.createdAt).toLocaleDateString('fr-FR')}</td>
                                        <td style={{ padding: '16px' }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 700 }}>
                                                <Package size={14} color="var(--primary)" /> {purchase.articles?.length || 0}
                                            </div>
                                        </td>
                                        <td style={{ padding: '16px' }}>
                                            <span style={{ padding: '6px 12px', borderRadius: '10px', fontSize: '0.75rem', fontWeight: 800, textTransform: 'uppercase', backgroundColor: st.bg, color: st.color }}>
                                                {localizedStatus}
                                            </span>
                                            {purchase.approvalState&&<div style={{fontSize:'.75rem',marginTop:6,color:purchase.approvalState==='REJECTED'?'var(--danger)':'var(--text-muted)'}}>{approvalLabels[purchase.approvalState]}</div>}
                                        </td>
                                        <td style={{ padding: '16px', textAlign: 'right' }}>
                                            {(() => {
                                                const result = purchaseDisplay(purchase);
                                                return (
                                                    <>
                                                        <div style={{ fontWeight: 900, color: 'var(--text-main)', fontSize: '0.95rem' }}>{result.main}</div>
                                                        {result.sub && <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 600 }}>≙ {result.sub}</div>}
                                                    </>
                                                );
                                            })()}
                                        </td>
                                        <td style={{ padding: '16px', textAlign: 'center' }}>
                                            <div style={{ display: 'flex', gap: '8px', justifyContent: 'center' }}>
                                                <button
                                                    onClick={e => {e.stopPropagation();openPurchase(purchase);}}
                                                    className="glass btn-hover"
                                                    style={{ width: '36px', height: '36px', borderRadius: '10px', border: '1px solid var(--border)', background: 'var(--bg-card)', color: 'var(--primary)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                                                    title="Ouvrir le dossier" aria-label="Ouvrir le dossier"
                                                >
                                                    <Edit size={16} />
                                                </button>

                                            </div>
                                        </td>
                                    </motion.tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>

                {/* Pagination Controls */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '32px' }}>
                    <div style={{ color: 'var(--text-muted)', fontSize: '0.9rem', fontWeight: 600 }}>
                        {t('showingPurchases')
                          .replace('{start}', (filteredPurchases.length?indexOfFirstItem+1:0).toString())
                          .replace('{end}', Math.min(indexOfLastItem, filteredPurchases.length).toString())
                          .replace('{total}', filteredPurchases.length.toString())}
                    </div>
                    <div style={{ display: 'flex', gap: '8px' }}>
                        <button 
                            onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                            disabled={currentPage === 1}
                            style={{ padding: '10px 16px', borderRadius: '12px', border: '1px solid var(--border)', background: 'var(--bg-card)', color: 'var(--text-main)', cursor: currentPage === 1 ? 'not-allowed' : 'pointer', opacity: currentPage === 1 ? 0.5 : 1, fontWeight: 700 }}
                        >
                            {t('previous')}
                        </button>
                        {[...Array(totalPages)].map((_, i) => {
                            const pageNum = i + 1;
                            if (totalPages > 5 && Math.abs(pageNum - currentPage) > 1 && pageNum !== 1 && pageNum !== totalPages) {
                                if (pageNum === 2 || pageNum === totalPages - 1) return <span key={pageNum} style={{ color: 'var(--text-muted)' }}>...</span>;
                                return null;
                            }
                            return (
                                <button
                                    key={pageNum}
                                    onClick={() => setCurrentPage(pageNum)}
                                    style={{ 
                                        width: '40px', height: '40px', borderRadius: '12px', 
                                        background: currentPage === pageNum ? 'var(--primary)' : 'var(--bg-card)', 
                                        color: currentPage === pageNum ? 'white' : 'var(--text-main)', 
                                        fontWeight: 800, cursor: 'pointer', border: currentPage === pageNum ? 'none' : '1px solid var(--border)' 
                                    }}
                                >
                                    {pageNum}
                                </button>
                            );
                        })}
                        <button 
                            onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                            disabled={currentPage === totalPages}
                            style={{ padding: '10px 16px', borderRadius: '12px', border: '1px solid var(--border)', background: 'var(--bg-card)', color: 'var(--text-main)', cursor: currentPage === totalPages ? 'not-allowed' : 'pointer', opacity: currentPage === totalPages ? 0.5 : 1, fontWeight: 700 }}
                        >
                            {t('next')}
                        </button>
                    </div>
                </div>
            </div>

            {/* Modal de création d'achat */}
            <AnimatePresence>
                {showModal && (
                    <div
                        onClick={() => setShowModal(false)}
                        style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '24px' }}
                    >
                        <motion.div
                            onClick={e => e.stopPropagation()}
                            initial={{ opacity: 0, scale: 0.95, y: 20 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.95, y: 20 }}
                            className="premium-card"
                            style={{
                                width: '100%', maxWidth: '560px',
                                background: 'var(--bg-card)',
                                borderRadius: '24px',
                                display: 'flex', flexDirection: 'column',
                                maxHeight: '90vh', overflow: 'hidden'
                            }}
                        >
                            {/* ── Sticky Header ── */}
                            <div style={{ padding: '24px 28px 16px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0 }}>
                                <h2 style={{ fontSize: '1.4rem', fontWeight: 900, margin: 0, display: 'flex', alignItems: 'center', gap: '10px' }}>
                                    <Package size={22} color="var(--primary)" /> {t('registerPurchaseTitle')}
                                </h2>
                                <button onClick={() => setShowModal(false)} style={{ background: 'rgba(239,68,68,0.1)', border: 'none', color: 'var(--danger)', cursor: 'pointer', width: '36px', height: '36px', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><X size={18} /></button>
                            </div>

                            {/* ── Scrollable Body ── */}
                            <div style={{ overflowY: 'auto', flex: 1, padding: '20px 28px' }}>
                            <form id="purchase-form" onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>

                                {/* Fournisseur */}
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', position: 'relative' }}>
                                    <label style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{t('supplierHouseLabel')}</label>
                                    <div style={{ position: 'relative' }}>
                                        <Truck size={16} style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                                        <input
                                            type="text" value={formData.fournisseurNom} autoComplete="off"
                                            onFocus={() => setShowFournisseurSuggestions(true)}
                                            onBlur={() => setTimeout(() => setShowFournisseurSuggestions(false), 200)}
                                            onChange={e => {
                                                const val = e.target.value;
                                                const match = fournisseurs.find(f => f.nom === val);
                                                setFormData({ ...formData, fournisseurNom: val, fournisseurId: match ? match.id : null });
                                            }}
                                            placeholder={t('typeOrSelectPlaceholder')}
                                            style={{ width: '100%', padding: '12px 12px 12px 40px', borderRadius: '12px', border: '1px solid var(--border)', background: 'var(--bg-main)', color: 'var(--text-main)', outline: 'none', fontWeight: 600, boxSizing: 'border-box' }}
                                        />
                                    </div>
                                    {showFournisseurSuggestions && (
                                        <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: '12px', marginTop: '4px', maxHeight: '180px', overflowY: 'auto', zIndex: 20, boxShadow: '0 8px 24px rgba(0,0,0,0.2)' }}>
                                            {fournisseurs.filter(f => f.nom?.toLowerCase().includes(formData.fournisseurNom.toLowerCase())).length === 0 ? (
                                                <div style={{ padding: '12px', fontSize: '0.85rem', color: 'var(--text-muted)' }}>"{ formData.fournisseurNom }" — {t('newSupplierSuffix')}</div>
                                            ) : fournisseurs.filter(f => f.nom?.toLowerCase().includes(formData.fournisseurNom.toLowerCase())).map(f => (
                                                <div key={f.id} onClick={() => { setFormData({ ...formData, fournisseurNom: f.nom, fournisseurId: f.id }); setShowFournisseurSuggestions(false); }}
                                                    style={{ padding: '10px 16px', cursor: 'pointer', borderBottom: '1px solid var(--border)', fontWeight: 600 }}
                                                    onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-main)'}
                                                    onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                                                >{f.nom}</div>
                                            ))}
                                        </div>
                                    )}
                                </div>

                                {user?.role==='admin'&&<div className="lumo-pos-location"><label>Entrepôt de réception<select value={warehouseId} disabled={submitting||warehouseOptions.loading} onChange={e=>setWarehouseId(e.target.value)}><option value="">Stock non affecté</option>{warehouseOptions.options.map(w=><option key={w.id} value={w.id}>{w.name} · {w.code}</option>)}</select></label>{warehouseOptions.failed&&<button type="button" onClick={warehouseOptions.retry}>Réessayer les entrepôts</button>}<small>La réception ultérieure conserve cet emplacement.</small></div>}
                                {/* Facture + Statut */}
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                        <label style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{t('invoiceNumberLabel')}</label>
                                        <div style={{ position: 'relative' }}>
                                            <FileText size={14} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                                            <input required type="text" value={formData.numeroFacture} onChange={e => setFormData({ ...formData, numeroFacture: e.target.value })} placeholder="FAC-001" style={{ width: '100%', padding: '12px 12px 12px 36px', borderRadius: '12px', border: '1px solid var(--border)', background: 'var(--bg-main)', color: 'var(--text-main)', outline: 'none', fontWeight: 600, boxSizing: 'border-box' }} />
                                        </div>
                                    </div>
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                        <label style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{t('status')}</label>
                                        <select disabled={!owner} value={owner?formData.statut:'En attente'} onChange={e => setFormData({ ...formData, statut: e.target.value })} style={{ width: '100%', padding: '12px', borderRadius: '12px', border: '1px solid var(--border)', background: 'var(--bg-main)', color: 'var(--text-main)', outline: 'none', fontWeight: 600, appearance: 'none' }}>
                                            <option value="En attente">{t('statusPending') || 'En attente'}</option>
                                            <option value="Expédié">{t('statusShipping') || 'En livraison'}</option>
                                            <option value="Reçu">{t('statusReceived') || 'Reçu en stock'}</option>
                                        </select>
                                    </div>
                                </div>

                                {/* Devise + Taux de change */}
                                <div style={{ background: 'var(--primary-glow)', borderRadius: '14px', padding: '14px 16px', border: '1px solid rgba(21,94,88,0.2)' }}>
                                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', alignItems: 'end' }}>
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                            <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--primary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{t('invoiceCurrencyLabel')}</label>
                                            <select value={formData.devise} aria-label={t('invoiceCurrencyLabel')} onChange={e => setFormData({ ...formData, devise: e.target.value as InvoiceCurrency, montantTotal: '' })} style={{ width: '100%', padding: '10px 12px', borderRadius: '10px', border: '1px solid rgba(21,94,88,0.3)', background: 'var(--bg-main)', color: 'var(--text-main)', outline: 'none', fontWeight: 700, appearance: 'none' }}>
                                                <option value="USD">🇺🇸 USD — Dollar</option>
                                                <option value="CDF">🇨🇩 CDF — Franc Congolais</option>
                                            </select>
                                        </div>
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                            <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--primary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{t('exchangeRateShortLabel')}</label>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                                <input
                                                    type="text" readOnly aria-label={L("Taux de l’entreprise", "Shop exchange rate")} value={exchangeRate ?? L("Non configuré", "Not configured")}
                                                    style={{ flex: 1, padding: '10px 12px', borderRadius: '10px', border: '1px solid rgba(21,94,88,0.3)', background: 'var(--bg-main)', color: 'var(--text-main)', outline: 'none', fontWeight: 700 }}
                                                />
                                                <span style={{ fontWeight: 800, color: 'var(--primary)', whiteSpace: 'nowrap' }}>CDF</span>
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                {/* Recherche produit */}
                                <div
                                    onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setShowProductSuggestions(false); }}
                                    onKeyDown={e => {
                                        if (e.key === 'Escape' && showProductSuggestions) {
                                            e.stopPropagation();
                                            document.getElementById(purchaseProductSearchId)?.focus();
                                            setShowProductSuggestions(false);
                                        }
                                    }}
                                    style={{ display: 'flex', flexDirection: 'column', gap: '6px', position: 'relative' }}>
                                    <label htmlFor={purchaseProductSearchId} style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{t('addItemsLabel')}</label>
                                    <div style={{ position: 'relative' }}>
                                        <Search size={16} style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                                        <input
                                            id={purchaseProductSearchId}
                                            type="text" value={productSearch}
                                            onFocus={() => setShowProductSuggestions(true)}
                                            onChange={e => { setProductSearch(e.target.value); setShowProductSuggestions(true); }}
                                            placeholder={t('searchProductPlaceholder')}
                                            style={{ width: '100%', padding: '12px 12px 12px 40px', borderRadius: '12px', border: '1px solid var(--border)', background: 'var(--bg-main)', color: 'var(--text-main)', outline: 'none', fontWeight: 600, boxSizing: 'border-box' }}
                                        />
                                    </div>
                                    {showProductSuggestions && productSearch.trim() && (
                                        <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: '12px', marginTop: '4px', maxHeight: '180px', overflowY: 'auto', zIndex: 21, boxShadow: '0 8px 24px rgba(0,0,0,0.2)' }}>
                                            {!matchingPurchaseProducts.length && <p role="status" style={{padding:'10px 16px',margin:0}}>{L('Aucun produit trouvé.','No matching product.')}</p>}
                                            {matchingPurchaseProducts.map(p => {
                                                // Show price converted to selected invoice currency
                                                const sourceDevise = invoiceCurrency(p.devise);
                                                const displayPrice = purchaseAmount(p.prixAchat, sourceDevise, formData.devise, exchangeRate);
                                                return (
                                                    <button key={p.id} type="button" disabled={displayPrice === null}
                                                        onClick={() => {
                                                            const existing = items.find((i: any) => i.id === p.id);
                                                            if (displayPrice === null) return;
                                                            if (existing) {
                                                                setItems(items.map((i: any) => i.id === p.id ? { ...i, quantite: i.quantite + 1 } : i));
                                                            } else {
                                                                setItems([...items, { id: p.id, nom: p.nom, quantite: 1, prixAchat: p.prixAchat, sourceDevise }]);
                                                            }
                                                            setProductSearch('');
                                                            document.getElementById(purchaseProductSearchId)?.focus();
                                                            setShowProductSuggestions(false);
                                                        }}
                                                        style={{ width:'100%', minHeight:44, padding:'10px 16px', cursor:displayPrice === null?'not-allowed':'pointer', border:0, borderBottom:'1px solid var(--border)', background:'var(--bg-card)', color:'var(--text-main)', textAlign:'start', gap:8, fontWeight:600, display:'flex', justifyContent:'space-between' }}
                                                        onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-main)'}
                                                        onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                                                    >
                                                        <span>{p.nom}</span>
                                                        <span style={{ color: 'var(--primary)', fontWeight: 800 }}>{displayPrice === null ? '—' : showMoney(displayPrice, formData.devise)}</span>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    )}
                                </div>

                                {/* Liste des articles */}
                                {items.length > 0 && (
                                    <div style={{ background: 'var(--bg-main)', borderRadius: '12px', overflow: 'hidden', border: '1px solid var(--border)' }}>
                                        <div style={{ padding: '10px 14px', borderBottom: '1px solid var(--border)', display: 'grid', gridTemplateColumns: '1fr 70px 130px 32px', gap: '8px' }}>
                                            <span style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase' }}>{t('product')}</span>
                                            <span style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', textAlign: 'center' }}>{t('qty')}</span>
                                            <span style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', textAlign: 'right' }}>{t('subtotal')}</span>
                                            <span></span>
                                        </div>
                                        {items.map((item: any, idx: number) => (
                                            <div key={idx} style={{ padding: '10px 14px', display: 'grid', gridTemplateColumns: '1fr 70px 130px 32px', gap: '8px', alignItems: 'center', borderBottom: '1px solid var(--border)' }}>
                                                <span style={{ fontWeight: 700, fontSize: '0.9rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.nom}</span>
                                                <input
                                                    type="number" min={1} value={item.quantite}
                                                    onChange={e => setItems(items.map((it: any, i: number) => i === idx ? { ...it, quantite: parseInt(e.target.value) || 1 } : it))}
                                                    style={{ padding: '6px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--bg-card)', color: 'var(--text-main)', textAlign: 'center', fontWeight: 700, width: '100%' }}
                                                />
                                                <div style={{ textAlign: 'right', fontWeight: 800, fontSize: '0.9rem' }}>
                                                    <input type="number" min={0} step={formData.devise === 'USD' ? '0.01' : '1'}
                                                        aria-label={L("Prix unitaire ", "Unit cost ") + item.nom + " (" + formData.devise + ")"}
                                                        value={item.manualPrice?.currency === formData.devise ? item.manualPrice.value : lineCost(item) ?? ''}
                                                        onChange={e => {
                                                            const value = e.target.value;
                                                            setItems(items.map((line, i) => i === idx ? {...line, manualPrice: {value, currency: formData.devise}} : line));
                                                            setFormData({...formData, montantTotal: ''});
                                                        }}
                                                        style={{width: '100%', marginBottom: '4px', padding: '5px', border: '1px solid var(--border)', borderRadius: '6px', background: 'var(--bg-card)'}}
                                                    />
                                                    {lineCost(item) === null ? '—' : showMoney(item.quantite * (lineCost(item) ?? 0), formData.devise)}
                                                </div>
                                                <button type="button" onClick={() => setItems(items.filter((_: any, i: number) => i !== idx))} style={{ background: 'none', border: 'none', color: 'var(--danger)', cursor: 'pointer', display: 'flex', justifyContent: 'center' }}><X size={15} /></button>
                                            </div>
                                        ))}
                                        {/* Totals row */}
                                        {(() => {
                                            const otherDevise = formData.devise === 'USD' ? 'CDF' : 'USD';
                                            const totalConverted = invalidLines ? null : purchaseAmount(totalBase, formData.devise, otherDevise, exchangeRate);
                                            return (
                                                <div style={{ padding: '12px 14px', background: 'var(--primary-glow)', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                                    <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 900, color: 'var(--primary)', fontSize: '1rem' }}>
                                                        <span>{t('totalAutoLabel')}</span>
                                                        <span>{invalidLines ? '—' : showMoney(totalBase, formData.devise)}</span>
                                                    </div>
                                                    <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600, color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                                                        <span>{t('approxEquivalentLabel')} {otherDevise} :</span>
                                                        <span>{totalConverted === null ? '—' : showMoney(totalConverted, otherDevise)}</span>
                                                    </div>
                                                </div>
                                            );
                                        })()}
                                    </div>
                                )}

                                {/* Montant final */}
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                    <label style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{t('finalAmountLabel')} ({formData.devise})</label>
                                    <input
                                        required type="number" min={0} step={formData.devise === 'USD' ? '0.01' : '1'} value={formData.montantTotal}
                                        onChange={e => setFormData({ ...formData, montantTotal: e.target.value })}
                                        placeholder={t('totalAmountPlaceholder')}
                                        style={{ width: '100%', padding: '14px', borderRadius: '12px', border: '2px solid var(--primary)', background: 'var(--bg-main)', color: 'var(--text-main)', outline: 'none', fontSize: '1.2rem', fontWeight: 800, boxSizing: 'border-box' }}
                                    />
                                    {items.length > 0 && (
                                        <button type="button"
                                            disabled={invalidLines} onClick={() => setFormData({ ...formData, montantTotal: String(totalBase) })}
                                            style={{ background: 'none', border: 'none', color: 'var(--primary)', fontSize: '0.82rem', fontWeight: 800, cursor: 'pointer', textAlign: 'left', padding: 0 }}
                                        >{t('useCalculatedTotalBtn')}</button>
                                    )}
                                </div>

                                {/* Description */}
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                    <label style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{t('descriptionNoteLabel')}</label>
                                    <input required type="text" value={formData.description} onChange={e => setFormData({ ...formData, description: e.target.value })} placeholder="Ex: Achat mensuel..." style={{ width: '100%', padding: '12px', borderRadius: '12px', border: '1px solid var(--border)', background: 'var(--bg-main)', color: 'var(--text-main)', outline: 'none', fontWeight: 600, boxSizing: 'border-box' }} />
                                </div>

                            </form>
                            </div>

                            {/* ── Sticky Footer ── */}
                            {/* ── Sticky Footer ── */}
                            <div style={{ padding: '16px 28px 24px', borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'flex-end', gap: '12px', flexShrink: 0, background: 'var(--bg-card)' }}>
                                <button type="button" onClick={() => setShowModal(false)} className="btn-premium secondary" style={{ padding: '12px 24px', borderRadius: '12px' }}>{t('cancel')}</button>
                                <button form="purchase-form" type="submit" disabled={submitting} className="btn-premium primary" style={{ padding: '12px 28px', borderRadius: '12px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                                    {submitting ? <Loader2 size={18} className="animate-spin" /> : <Plus size={18} />} {owner?t('registerPurchaseBtn'):'Soumettre pour approbation'}
                                </button>
                            </div>

                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* Modal de détails d'achat */}
            <AnimatePresence>
                {showDetailModal && selectedPurchase && (
                    <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(5px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
                        <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} className="premium-card" style={{ width: '100%', maxWidth: '600px', maxHeight:'90dvh', overflowY:'auto', background: 'var(--bg-card)', padding: '20px', borderRadius: '12px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
                                <h2 style={{ fontSize: '1.5rem', fontWeight: 900, margin: 0, display: 'flex', alignItems: 'center', gap: '10px' }}>
                                  <FileText size={24} color="var(--primary)" /> {t('purchaseDetailsTitle')}
                                </h2>
                                <button disabled={decisionBusy} onClick={() => setShowDetailModal(false)} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}><X size={24} /></button>
                            </div>

                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px', marginBottom: '32px' }}>
                                <div>
                                    <label style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>{t('invoice') || 'Facture'}</label>
                                    <div style={{ fontSize: '0.95rem', fontWeight: 800 }}>{selectedPurchase.numeroFacture || `Achat #${selectedPurchase.id}`}</div>
                                </div>
                                <div>
                                    <label style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>{t('supplier') || 'Fournisseur'}</label>
                                    <div style={{ fontSize: '0.95rem', fontWeight: 800 }}>{fournisseurs.find(f => f.id === selectedPurchase.fournisseurId)?.nom || t('unknownSupplier')}</div>
                                </div>
                                <div>
                                    <label style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>{t('date') || 'Date'}</label>
                                    <div style={{ fontSize: '1rem', fontWeight: 600 }}>{new Date(selectedPurchase.createdAt).toLocaleString('fr-FR', { hour12: false })}</div>
                                </div>
                                <div>
                                    <label style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>{t('status') || 'Statut'}</label>
                                    <div>
                                        <span style={{ padding: '4px 10px', borderRadius: '8px', fontSize: '0.75rem', fontWeight: 800, backgroundColor: getStatusStyle(selectedPurchase.statut).bg, color: getStatusStyle(selectedPurchase.statut).color }}>
                                            {selectedPurchase.statut === 'En attente' ? (t('statusPending') || 'En attente') :
                                             selectedPurchase.statut === 'Expédié' ? (t('statusShipping') || 'En livraison') :
                                             selectedPurchase.statut === 'Reçu' ? (t('statusReceived') || 'Reçu en stock') :
                                             selectedPurchase.statut}
                                        </span>
                                    </div>
                                </div>
                            </div>

                            {selectedPurchase.approvalState&&<section style={{padding:16,border:'1px solid var(--border)',borderRadius:12,marginBottom:20,display:'grid',gap:12}}>
                                <strong>Contrôle d’achat · {approvalLabels[selectedPurchase.approvalState]}</strong>
                                <span>Demandeur #{selectedPurchase.requestedBy}</span>
                                {selectedPurchase.decidedBy&&<div style={{color:'var(--text-muted)'}}>Décision par #{selectedPurchase.decidedBy} · {new Date(selectedPurchase.decidedAt).toLocaleString('fr-FR')}<p>{selectedPurchase.decisionReason}</p></div>}
                                {selectedPurchase.approvalState==='PENDING'&&<p>Aucun stock ni paiement ne peut être enregistré avant validation.</p>}
                                {owner&&selectedPurchase.approvalState==='PENDING'&&<>
                                    <label htmlFor="purchase-approval-reason">Motif de la décision</label>
                                    <textarea id="purchase-approval-reason" maxLength={250} rows={3} value={decisionReason} onChange={e=>setDecisionReason(e.target.value)} disabled={decisionBusy} style={{padding:10,border:'1px solid var(--border)',borderRadius:8,background:'var(--bg-main)',color:'var(--text-main)'}}/>
                                    <label><input type="checkbox" checked={decisionConfirm} onChange={e=>setDecisionConfirm(e.target.checked)} disabled={decisionBusy}/> Je confirme avoir contrôlé les articles et le montant.</label>
                                    <div style={{display:'flex',flexWrap:'wrap',gap:8}}><button className="btn-premium primary" disabled={decisionBusy||!decisionConfirm||!decisionReason.trim()} onClick={()=>decidePurchase('APPROVE')}>Approuver</button><button className="btn-premium secondary" disabled={decisionBusy||!decisionConfirm||!decisionReason.trim()} onClick={()=>decidePurchase('REJECT')}>Refuser</button></div>
                                </>}
                            </section>}
                            {owner&&(!selectedPurchase.approvalState||selectedPurchase.approvalState==='APPROVED')&&selectedPurchase.statut!=='Payé'&&<section style={{padding:16,border:'1px solid var(--border)',borderRadius:12,marginBottom:20,display:'grid',gap:10}}>
                                <strong>Exécution de l’achat</strong>
                                <p>La réception ajoute le stock. Le paiement débite la caisse ; confirmez uniquement après l’opération physique correspondante.</p>
                                <label><input type="checkbox" checked={decisionConfirm} onChange={e=>setDecisionConfirm(e.target.checked)} disabled={decisionBusy}/> Je confirme l’opération physique sélectionnée.</label>
                                <div style={{display:'flex',flexWrap:'wrap',gap:8}}>
                                    {selectedPurchase.statut==='En attente'&&<button className="btn-premium secondary" disabled={!decisionConfirm||decisionBusy} onClick={()=>advancePurchase('Expédié')}>Expédié</button>}
                                    {['En attente','Expédié'].includes(selectedPurchase.statut)&&<button className="btn-premium primary" disabled={!decisionConfirm||decisionBusy} onClick={()=>advancePurchase('Reçu')}>Enregistrer la réception</button>}
                                    {selectedPurchase.statut==='Reçu'&&<button className="btn-premium primary" disabled={!decisionConfirm||decisionBusy} onClick={()=>advancePurchase('Payé')}>Enregistrer le paiement</button>}
                                </div>
                            </section>}
                            <div style={{ marginBottom: '24px' }}>
                                <h3 style={{ fontSize: '1rem', fontWeight: 800, marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                                    <Package size={18} /> {t('orderedItemsTitle')}
                                </h3>
                                <div style={{ background: 'var(--bg-main)', borderRadius: '16px', overflow: 'hidden' }}>
                                    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                                        <thead>
                                            <tr style={{ textAlign: 'left', borderBottom: '1px solid var(--border)' }}>
                                                <th style={{ padding: '12px', fontSize: '0.75rem', color: 'var(--text-muted)' }}>{t('product')}</th>
                                                <th style={{ padding: '12px', fontSize: '0.75rem', color: 'var(--text-muted)', textAlign: 'center' }}>{t('qty')}</th>
                                                <th style={{ padding: '12px', fontSize: '0.75rem', color: 'var(--text-muted)', textAlign: 'right' }}>{t('unitPriceShort')}</th>
                                                <th style={{ padding: '12px', fontSize: '0.75rem', color: 'var(--text-muted)', textAlign: 'right' }}>{t('total')}</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {selectedPurchase.articles && selectedPurchase.articles.length > 0 ? (
                                                selectedPurchase.articles.map((art: any, idx: number) => (
                                                    <tr key={idx} style={{ borderBottom: '1px solid var(--border)' }}>
                                                        <td style={{ padding: '12px', fontWeight: 700, fontSize: '0.9rem' }}>{art.nom}</td>
                                                        <td style={{ padding: '12px', textAlign: 'center', fontWeight: 600 }}>{art.quantite}</td>
                                                        <td style={{ padding: '12px', textAlign: 'right', fontWeight: 600 }}>{art.prixAchat?.toLocaleString()}</td>
                                                        <td style={{ padding: '12px', textAlign: 'right', fontWeight: 800 }}>{(art.quantite * (art.prixAchat || 0)).toLocaleString()}</td>
                                                    </tr>
                                                ))
                                            ) : (
                                                <tr>
                                                    <td colSpan={4} style={{ padding: '20px', textAlign: 'center', color: 'var(--text-muted)' }}>{t('noDetailedItemsMsg')}</td>
                                                </tr>
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            </div>

                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '20px', background: 'rgba(21, 94, 88, 0.05)', borderRadius: '16px', border: '1px solid rgba(21, 94, 88, 0.1)' }}>
                                <div style={{ fontSize: '1rem', fontWeight: 800, color: 'var(--text-muted)' }}>{t('totalAmount')}</div>
                                <div style={{ fontSize: '1.5rem', fontWeight: 900, color: 'var(--primary)' }}>
                                    {(() => {
                                        const result = purchaseDisplay(selectedPurchase);
                                        return <>{result.main}</>;
                                    })()}
                                </div>
                                <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                                    {purchaseDisplay(selectedPurchase).sub && '≙ ' + purchaseDisplay(selectedPurchase).sub}
                                </div>
                            </div>

                            <div style={{ marginTop: '32px', display: 'flex', justifyContent: 'flex-end' }}>
                                <button disabled={decisionBusy} onClick={() => setShowDetailModal(false)} className="btn-premium primary" style={{ padding: '12px 32px', borderRadius: '12px' }}>{t('close')}</button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </div>
    );
};

export default Purchases;
