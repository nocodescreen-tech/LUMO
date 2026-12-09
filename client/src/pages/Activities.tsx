import './inventory-commercial.css';
import { LoadFailure } from '../design-system/LoadFailure';
import * as React from 'react';
import { useState, useEffect } from 'react';
import {
    Activity,
    Clock,
    User,
    Shield,
    Package,
    ShoppingCart,
    ArrowUpRight,
    Trash2,
    Edit,
    PlusCircle,
    Search,
    Filter,
    RefreshCw,
    AlertTriangle,
    FileText,
    CreditCard,
    Building2,
    Calendar,
    Layers,
    ChevronRight,
    Database,
    Loader2,
    X
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import api from '../api/axios';
import { useTranslation } from '../hooks';
import {JournalExportActions} from '../components/common/JournalExportActions';
import {activityJournalReport} from '../utils/journalReport';
import {journalTimestamp} from '../utils/journalDate';

const Activities = () => {
    const {t,language} = useTranslation();
    const [activities, setActivities] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState(false);
    const [searchTerm, setSearchTerm] = useState('');
    const [query, setQuery] = useState('');
    const requestRef = React.useRef<AbortController|null>(null);
    const [loadedKey, setLoadedKey] = useState('');
    const [filter, setFilter] = useState('ALL');
    const [dateFilter, setDateFilter] = useState('');

    // Pagination
    const [currentPage, setCurrentPage] = useState(1);
    const [itemsPerPage] = useState(15);
    const [totalItems, setTotalItems] = useState(0);
    const [totalPages, setTotalPages] = useState(1);

    const requestKey = JSON.stringify([currentPage,filter,query,dateFilter]);
    const pending = loading || searchTerm.trim() !== query || (!loadError && loadedKey !== requestKey);
    const fetchActivities = async () => {
        requestRef.current?.abort();
        const controller = new AbortController();
        requestRef.current = controller;
        setLoading(true);
        setLoadError(false);
        try {
            const response = await api.get('/activites',{params:{page:currentPage,limit:itemsPerPage,
                category:filter==='ALL'?undefined:filter,searchTerm:query||undefined,date:dateFilter||undefined},signal:controller.signal});
            if(controller.signal.aborted) return;
            const resData = response.data;
            
            let activityList = [];
            let total = 0;
            let pages = 1;
            
            if (resData.success && resData.data) {
                const dataObj = resData.data;
                activityList = Array.isArray(dataObj.activities) ? dataObj.activities : (Array.isArray(dataObj) ? dataObj : []);
                total = dataObj.total || 0;
                pages = dataObj.pages || 1;
            } else {
                activityList = Array.isArray(resData.activities) ? resData.activities : (Array.isArray(resData) ? resData : []);
                total = resData.total || 0;
                pages = resData.pages || 1;
            }
            
            setActivities(activityList);
            setLoadedKey(requestKey);
            if(currentPage>pages) setCurrentPage(pages);
            setTotalItems(total);
            setTotalPages(pages);
            setLoadError(false);
        } catch {
            if(!controller.signal.aborted) setLoadError(true);
        } finally {
            if(!controller.signal.aborted) setLoading(false);
        }
    };

    useEffect(() => {
        void fetchActivities();
        return () => requestRef.current?.abort();
    }, [requestKey]);

    useEffect(() => {
        const timer = setTimeout(() => {
            if(searchTerm.trim()!==query) {setCurrentPage(1);setQuery(searchTerm.trim());}
        }, 350);
        return () => clearTimeout(timer);
    }, [searchTerm,query]);

    const getIcon = (type: string) => {
        const style = { size: 20 };
        switch (type) {
            case 'VENTE': return <div style={{ background: 'rgba(15, 157, 106, 0.1)', color: 'var(--success)', border: '1px solid rgba(15, 157, 106, 0.2)', ...iconBox }}><ShoppingCart {...style} /></div>;
            case 'CREATION_PRODUIT': return <div style={{ background: 'rgba(21, 94, 88, 0.1)', color: '#155E58', border: '1px solid rgba(21, 94, 88, 0.2)', ...iconBox }}><PlusCircle {...style} /></div>;
            case 'MODIF_PRODUIT': return <div style={{ background: 'rgba(62, 110, 142, 0.1)', color: '#2E6E8E', border: '1px solid rgba(62, 110, 142, 0.2)', ...iconBox }}><Edit {...style} /></div>;
            case 'SUPPRESSION_PRODUIT': return <div style={{ background: 'rgba(214, 69, 69, 0.1)', color: 'var(--danger)', border: '1px solid rgba(214, 69, 69, 0.2)', ...iconBox }}><Trash2 {...style} /></div>;
            case 'DETTE': return <div style={{ background: 'rgba(192, 126, 18, 0.1)', color: 'var(--warning)', border: '1px solid rgba(192, 126, 18, 0.2)', ...iconBox }}><AlertTriangle {...style} /></div>;
            case 'DETTE_REGLEMENT': return <div style={{ background: 'rgba(20, 184, 166, 0.1)', color: 'var(--success)', border: '1px solid rgba(20, 184, 166, 0.2)', ...iconBox }}><CreditCard {...style} /></div>;
            case 'IMPORT_EXCEL': return <div style={{ background: 'rgba(168, 68, 32, 0.1)', color: '#A84420', border: '1px solid rgba(168, 68, 32, 0.2)', ...iconBox }}><FileText {...style} /></div>;
            default: return <div style={{ background: 'rgba(255, 255, 255, 0.05)', color: 'var(--text-muted)', border: '1px solid var(--border)', ...iconBox }}><Activity {...style} /></div>;
        }
    };

    const iconBox = {
        width: '52px',
        height: '52px',
        borderRadius: '16px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0
    };

    const currentItems = activities;

    if (!loading && loadError) return <LoadFailure onRetry={fetchActivities} />;
    return (
        <motion.div className="ic-activity-page"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            style={{ display: 'flex', flexDirection: 'column', gap: '20px', paddingBottom: '32px' }}
        >
            <div className="lumo-record-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--primary)', fontWeight: '900', fontSize: '0.75rem', marginBottom: '4px', textTransform: 'uppercase' }}>
                        <Database size={14} /> {t('activitiesAuditBadge')}
                    </div>
                    <h1 style={{ fontSize: 'clamp(1.5rem, 4vw, 2rem)', fontWeight: 700, letterSpacing: '-0.04em', margin: 0 }}>
                        {t('activitiesTitlePrefix')}<span className="text-gradient">{t('activitiesTitleSuffix')}</span>
                    </h1>
                    <p style={{ color: 'var(--text-muted)', fontSize: '0.95rem' }}>{t('activitiesSubtitle')}</p>
                </div>
                <div className="ic-directory-toolbar">
                    <JournalExportActions language={language} busy={pending||loadError} count={currentItems.length}
                      file={'LUMO-activites-page-'+currentPage}
                      report={()=>activityJournalReport(currentItems,language,{page:currentPage,date:dateFilter,total:totalItems})}/>
                    <button
                        onClick={fetchActivities}
                        className="btn-hover primary-glow"
                        style={{ padding: '16px 32px', borderRadius: '20px', border: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: '12px', color: 'var(--text-main)', fontWeight: '800', cursor: 'pointer', background: 'var(--bg-card)', fontSize: '1rem' }}
                    >
                        <RefreshCw size={22} className={loading ? 'animate-spin' : ''} /> {t('refresh')}
                    </button>
                </div>
            </div>

            {/* Controls */}
            <div className="premium-card ic-activity-filters" style={{ display: 'flex', gap: '16px', alignItems: 'center', padding: '16px', borderRadius: '24px', border: '1px solid var(--border)', background: 'var(--bg-card)' }}>
                <div className="ic-activity-search" style={{ position: 'relative', flex: 1 }}>
                    <Search size={22} style={{ position: 'absolute', left: '20px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                    <input
                        type="text"
                        placeholder={t('activitiesSearchPlaceholder')}
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        style={{ width: '100%', padding: '16px 16px 16px 60px', borderRadius: '18px', border: '1px solid var(--border)', backgroundColor: 'var(--bg-main)', color: 'var(--text-main)', fontSize: '1rem', outline: 'none', fontWeight: '700' }}
                    />
                </div>
                <div className="premium-card ic-activity-options" style={{ padding: '6px', borderRadius: '16px', border: '1px solid var(--border)', display: 'flex', gap: '6px', background: 'var(--bg-main)', overflowX: 'auto' }}>
                    {['ALL', 'VENTE', 'PRODUIT', 'DETTE', 'CONNEXION'].map(f => (
                        <button
                            key={f}
                            onClick={() => {setCurrentPage(1);setFilter(f);}}
                            style={{
                                padding: '10px 20px',
                                borderRadius: '12px',
                                border: 'none',
                                backgroundColor: filter === f ? 'var(--primary)' : 'transparent',
                                color: filter === f ? 'white' : 'var(--text-muted)',
                                fontSize: '0.85rem',
                                fontWeight: '800',
                                cursor: 'pointer',
                                transition: 'all 0.3s',
                                whiteSpace: 'nowrap',
                                boxShadow: filter === f ? '0 8px 16px -4px var(--primary-glow)' : 'none'
                            }}
                        >
                            {f === 'ALL' ? t('all') : f}
                        </button>
                    ))}
                    <div style={{ width: '1px', background: 'var(--border)', margin: '0 8px' }}></div>
                    <input 
                        type="date" 
                        value={dateFilter}
                        onChange={(e) => {setCurrentPage(1);setDateFilter(e.target.value);}}
                        style={{
                            padding: '10px 16px',
                            borderRadius: '12px',
                            border: '1px solid var(--border)',
                            backgroundColor: 'var(--bg-card)',
                            color: 'var(--text-main)',
                            fontSize: '0.85rem',
                            fontWeight: '800',
                            outline: 'none',
                            cursor: 'pointer'
                        }}
                    />
                    {dateFilter && (
                        <button onClick={() => {setCurrentPage(1);setDateFilter('');}} style={{ background: 'transparent', border: 'none', color: 'var(--danger)', cursor: 'pointer', fontWeight: '900', fontSize: '0.8rem', padding: '0 10px' }}>
                            <X size={16} />
                        </button>
                    )}
                </div>
            </div>

            <div className="premium-card ic-activity-list" style={{ padding: '28px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border)', backgroundColor: 'var(--bg-card)', boxShadow: 'var(--shadow-lg)' }}>
                {pending ? (
                    <div style={{ textAlign: 'center', padding: '120px' }}>
                        <Loader2 size={60} className="animate-spin" style={{ margin: '0 auto', color: 'var(--primary)', opacity: 0.5 }} />
                    </div>
                ) : currentItems.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: '120px' }}>
                        <Database size={100} style={{ margin: '0 auto 32px', opacity: 0.1, color: 'var(--text-muted)' }} />
                        <h2 style={{ fontSize: '1.8rem', fontWeight: '800' }}>{t('noData')}</h2>
                        <p style={{ color: 'var(--text-muted)', fontSize: '0.95rem', fontWeight: '600' }}>{t('activitiesNoMatch')}</p>
                    </div>
                ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0' }}>
                        {currentItems.map((a, index) => (
                            <motion.div
                                key={a.id} className="ic-activity-record"
                                initial={{ opacity: 0, x: -20 }}
                                animate={{ opacity: 1, x: 0 }}
                                transition={{ delay: index * 0.03 }}
                                style={{
                                    display: 'flex',
                                    gap: '28px',
                                    padding: '32px 0',
                                    borderBottom: index === currentItems.length - 1 ? 'none' : '1px solid var(--border)',
                                    alignItems: 'center'
                                }}
                            >
                                {getIcon(a.type)}
                                <div className="ic-activity-detail" style={{ flex: 1 }}>
                                    <div className="ic-activity-row-head" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                                            <p className="ic-activity-description" style={{ fontWeight: '800', fontSize: '1.2rem', margin: 0, color: 'var(--text-main)' }}>{a.description}</p>
                                            <div style={{ backgroundColor: 'rgba(255,255,255,0.03)', padding: '6px 14px', borderRadius: '10px', border: '1px solid var(--border)', fontSize: '0.7rem', fontWeight: '800', color: 'var(--primary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                                                {a.module || t('systemLabel')}
                                            </div>
                                        </div>
                                        <span className="ic-activity-date" style={{ fontSize: '0.95rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '8px', fontWeight: '800' }}>
                                            <Clock size={16} color="#155E58" /> {journalTimestamp(a.createdAt) || '—'}
                                        </span>
                                    </div>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                        <div style={{ width: '28px', height: '28px', borderRadius: '50%', backgroundColor: 'rgba(255,255,255,0.05)', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px solid var(--border)' }}>
                                            <User size={14} color="var(--text-muted)" />
                                        </div>
                                        <span style={{ fontSize: '0.95rem', color: 'var(--text-main)', fontWeight: '900' }}>{a.userNom || t('systemUserLabel')}</span>
                                        <ChevronRight size={14} style={{ opacity: 0.2 }} />
                                        <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', opacity: 0.5, fontWeight: '600' }}>{t('activitiesActionIdPrefix') || 'ID Action'}: #{a.id}</span>
                                    </div>
                                </div>
                            </motion.div>
                        ))}

                        {/* Pagination Controls */}
                        {totalPages > 1 && (
                            <div style={{ display: 'flex', justifyContent: 'center', gap: '8px', marginTop: '48px', paddingTop: '32px', borderTop: '1px solid var(--border)' }}>
                                <button 
                                    onClick={() => setCurrentPage(currentPage - 1)} 
                                    disabled={currentPage === 1}
                                    style={{ padding: '12px 24px', borderRadius: '14px', border: '1px solid var(--border)', background: 'var(--bg-card)', color: 'var(--text-main)', cursor: currentPage === 1 ? 'not-allowed' : 'pointer', opacity: currentPage === 1 ? 0.5 : 1, fontWeight: 700 }}
                                >
                                    {t('previous')}
                                </button>
                                {[...Array(totalPages)].map((_, i) => {
                                    const pageNum = i + 1;
                                    if (totalPages > 7 && Math.abs(pageNum - currentPage) > 1 && pageNum !== 1 && pageNum !== totalPages) {
                                        if (pageNum === 2 || pageNum === totalPages - 1) return <span key={pageNum} style={{ color: 'var(--text-muted)', alignSelf: 'center' }}>...</span>;
                                        return null;
                                    }
                                    return (
                                        <button 
                                            key={pageNum} 
                                            onClick={() => setCurrentPage(pageNum)}
                                            style={{ 
                                                width: '48px', height: '48px',
                                                borderRadius: '14px', 
                                                background: currentPage === pageNum ? 'var(--primary)' : 'var(--bg-card)', 
                                                color: currentPage === pageNum ? 'white' : 'var(--text-main)',
                                                fontWeight: 800,
                                                cursor: 'pointer',
                                                border: currentPage === pageNum ? 'none' : '1px solid var(--border)'
                                            }}
                                        >
                                            {pageNum}
                                        </button>
                                    );
                                })}
                                <button 
                                    onClick={() => setCurrentPage(currentPage + 1)} 
                                    disabled={currentPage === totalPages}
                                    style={{ padding: '12px 24px', borderRadius: '14px', border: '1px solid var(--border)', background: 'var(--bg-card)', color: 'var(--text-main)', cursor: currentPage === totalPages ? 'not-allowed' : 'pointer', opacity: currentPage === totalPages ? 0.5 : 1, fontWeight: 700 }}
                                >
                                    {t('next')}
                                </button>
                            </div>
                        )}
                        
                         <div style={{ marginTop: '24px', textAlign: 'center', fontSize: '0.85rem', color: 'var(--text-muted)', fontWeight: 700 }}>
                              {t('showingRangeStart')} {(currentPage - 1) * itemsPerPage + 1} {t('to')} {Math.min(currentPage * itemsPerPage, totalItems)} {t('of')} {totalItems} {t('activitiesEvents')}
                         </div>
                    </div>
                )}
            </div>
        </motion.div>
    );
};

export default Activities;

