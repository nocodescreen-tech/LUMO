import './stats-responsive.css';
import { LoadFailure } from '../design-system/LoadFailure';
import React, { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
    Activity,
    TrendingUp,
    Download,
    Package,
    Loader2,
    BarChart3
} from 'lucide-react';
import { useAuthStore } from '../store/useAuthStore';
import { useTranslation } from '../hooks/useTranslation';
import api from '../api/axios';
import DashboardCharts from '../components/dashboard/DashboardCharts';
import { exportToPDF } from '../utils/reportPDF';
import { generateMonthlyReport } from '../utils/printHelpers';
import { useCurrency, getDisplayAmount } from '../utils/currencyHelpers';
import { toast } from 'sonner';

const COLORS = ['#155E58', '#A84420', 'var(--success)', 'var(--warning)', 'var(--danger)', '#06b6d4', '#C98A1B'];

const Stats = () => {
    const { user } = useAuthStore();
    const { t, language } = useTranslation();
    const { displayCurrency, exchangeRate, convert, format } = useCurrency();
    const [data, setData] = useState<any>(null);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState(false);
    const [retry, setRetry] = useState(0);
    const reducedMotion = useReducedMotion();
    const [period, setPeriod] = useState('7d');

    useEffect(() => {
        const ctl=new AbortController();setLoading(true);setLoadError(false);setData(null);
        api.get('/stats/analytics',{params:{period},signal:ctl.signal})
            .then(res => {
                if(ctl.signal.aborted)return;
                const resData = res.data;
                const rawData = resData.success && resData.data ? resData.data : (resData.data || resData || {});

                // Ensure common array fields exist and are arrays
                if (rawData) {
                    if (!Array.isArray(rawData.periodData)) rawData.periodData = [];
                    if (!Array.isArray(rawData.stockByCategory)) rawData.stockByCategory = [];
                    if (!Array.isArray(rawData.topProducts)) rawData.topProducts = [];
                    if (!rawData.monthlyRevenue) rawData.monthlyRevenue = { labels: [], values: [] };
                    if (!Array.isArray(rawData.monthlyRevenue.labels)) rawData.monthlyRevenue.labels = [];
                    if (!Array.isArray(rawData.monthlyRevenue.values)) rawData.monthlyRevenue.values = [];
                }
                setData(rawData);
                setLoadError(false);
            })
             .catch(() => { if(!ctl.signal.aborted){setLoadError(true);toast.error(t('statsLoadError'));} })
            .finally(() => {if(!ctl.signal.aborted)setLoading(false)});
        return()=>ctl.abort();
    }, [period, retry,user?.id]);

    const monthlyLabels = data?.monthlyRevenue?.labels || [];
    const monthlyValues = data?.monthlyRevenue?.values || [];
    const monthlyAmounts = monthlyLabels.map((label: string, i: number) => ({label, value: convert(Number(monthlyValues[i]) || 0, 'CDF')}));
    const maxMonthly = Math.max(1, ...monthlyAmounts.map(({value}: {value: number}) => Math.abs(value)));

    const stockData: { id: number; label: string; value: number }[] = data?.stockByCategory || [];
    const totalStock = stockData.reduce((s: number, c: { value: number }) => s + c.value, 0) || 1;

    if (!loading && loadError) return <LoadFailure onRetry={() => setRetry(n => n + 1)} />;
    return (
        <motion.div
            className="lumo-stats"
            initial={reducedMotion ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
        >
            {/* Header */}
            <header className="lumo-stats-header">
                <div>
                    <h1 className="title-xl"><span className="text-gradient">{t('statsTitle')}</span></h1>
                    <p>{t('statsSubtitle')}</p>
                </div>
                <div className="lumo-stats-actions">
                    <select
                        value={period}
                        onChange={(e) => setPeriod(e.target.value)}
                        aria-label={language === 'en' ? 'Statistics period' : 'Période des statistiques'}
                    >
                        <option value="today">{t('today')}</option>
                        <option value="7d">{t('last7Days')}</option>
                        <option value="30d">{t('last30Days')}</option>
                        <option value="1y">{t('last12Months')}</option>
                    </select>
                    <button
                        onClick={() => {
                       if (!data) return;
                        const isEn = language === 'en';
                        const exportData = [
                          { Section: isEn ? `Sales (${displayCurrency})` : `Ventes (${displayCurrency})` },
                          ...(data.periodData || []).map((s: any) => ({ Date: new Date(s.date).toLocaleDateString(), [isEn ? 'Revenue' : 'Revenus']: s.revenue })),
                          { Section: '' },
                          { Section: isEn ? 'Stock By Category' : 'Stock Par Catégorie' },
                          ...(data.stockByCategory || []).map((s: any) => ({ [isEn ? 'Category' : 'Categorie']: s.label, [isEn ? 'Stock' : 'Stock']: s.value })),
                          { Section: '' },
                          { Section: isEn ? `Top Products (${displayCurrency})` : `Produits les plus vendus (${displayCurrency})` },
                          ...(data.topProducts || []).map((p: any) => ({ [isEn ? 'Product' : 'Produit']: p.nom, [isEn ? 'Quantity' : 'Quantite']: p.quantite, [isEn ? 'Revenue' : 'Revenu']: p.revenu })),
                          { Section: '' },
                          { Section: isEn ? `Monthly Revenue (6 months) - ${displayCurrency}` : `Revenus Mensuels (6 mois) - ${displayCurrency}` },
                          ...(data.monthlyRevenue?.labels || []).map((label: string, idx: number) => ({ [isEn ? 'Month' : 'Mois']: label, [isEn ? 'Total' : 'Total']: data.monthlyRevenue.values[idx] || 0 }))
                        ];
                        exportToPDF(exportData, isEn ? 'Advanced Statistics Report' : 'Statistiques Avancées', user);
                        }}
                        type="button"
                        disabled={loading || !data}
                        className="btn-premium secondary"
                        aria-label={language === 'en' ? 'Export statistics as PDF' : 'Exporter les statistiques en PDF'}
                    >
                        <Download size={18} aria-hidden="true" /> <span>PDF</span>
                    </button>
                    <button
                        onClick={() => {
                          if (!data) return;
                          const labelsMap: any = language === 'en'
                            ? { 'today': 'Today', '7d': 'Last 7 days', '30d': 'Last 30 days', '1y': 'Last 12 months' }
                            : { 'today': t('today'), '7d': t('last7days'), '30d': t('last30days'), '1y': t('last12months') };
                          generateMonthlyReport(data, { ...user, preferences: { ...(user?.preferences || {}), currency: displayCurrency } }, labelsMap[period]);
                        }}
                        type="button"
                        disabled={loading || !data}
                        className="btn-premium primary"
                    >
                        <BarChart3 size={18} aria-hidden="true" /> <span>{t('generateMonthlyReport')}</span>
                    </button>
                </div>
            </header>

            {loading ? (
                <div style={{ height: '300px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Loader2 size={48} className="animate-spin" style={{ color: 'var(--primary)', opacity: 0.5 }} />
                </div>
            ) : (
                <div className="lumo-stats-sections">

                    {/* Row 1 : Line chart + Donut */}
                    <div className="lumo-stats-grid lumo-stats-grid--performance">

                        {/* Ventes selon période */}
                        <div className="premium-card lumo-stats-card">
                            <div className="lumo-stats-card-heading">
                                <div>
                                    <h2>
                                        {period === 'today' ? t('performanceToday') : period === '30d' ? t('performance30d') : period === '1y' ? t('performanceYear') : t('performance7d')}
                                    </h2>
                                    <div style={{ display: 'flex', gap: '12px', marginTop: '6px' }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                                            <div style={{ width: '10px', height: '10px', borderRadius: '50%', background: 'var(--primary)' }}></div> {t('revenueLabel')}
                                        </div>

                                    </div>
                                </div>
                                <Activity size={20} color="var(--primary)" />
                            </div>
                            <div className="lumo-stats-chart">
                                {data?.periodData?.length > 0 ? (
                                    <DashboardCharts
                                        salesData={data.periodData.map((d: any) => ({
                                            ...d,
                                            convertedRevenue: convert(d.revenue || d.total || 0, 'CDF'),
                                            convertedTotal: convert(d.revenue || d.total || 0, 'CDF'),
                                            revenue: convert(d.revenue || d.total || 0, 'CDF'),
                                            total: convert(d.revenue || d.total || 0, 'CDF')
                                        }))}
                                        period={period}
                                        responsive
                                    />
                                ) : (
                                    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '12px', color: 'var(--text-muted)' }}>
                                        <BarChart3 size={48} style={{ opacity: 0.15 }} />
                                        <p style={{ fontWeight: 700 }}>{t('noDataPeriod')}</p>
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Répartition du stock par catégorie */}
                        <div className="premium-card lumo-stats-card">
                            <div className="lumo-stats-card-heading">
                                <div>
                                    <h2>{t('stockByCategory')}</h2>
                                    <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginTop: '4px' }}>{t('stockDistribution')}</p>
                                </div>
                                <Package size={20} color="var(--success)" />
                            </div>
                            {stockData.length === 0 ? (
                                <div style={{ height: '220px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '12px', color: 'var(--text-muted)' }}>
                                    <Package size={48} style={{ opacity: 0.15 }} />
                                    <p style={{ fontWeight: 700 }}>{t('noProducts')}</p>
                                </div>
                            ) : (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                                    {stockData.slice(0, 6).map((cat, i) => {
                                        const pct = Math.round((cat.value / totalStock) * 100);
                                        return (
                                            <div key={i}>
                                                <div className="lumo-stats-metric">
                                                    <span style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--text-main)' }}>{cat.label}</span>
                                                    <span style={{ fontWeight: 800, fontSize: '0.85rem', color: COLORS[i % COLORS.length] }}>{cat.value} {t('units')} · {pct}%</span>
                                                </div>
                                                <div style={{ height: '8px', borderRadius: '99px', backgroundColor: 'var(--bg-main)', overflow: 'hidden' }}>
                                                    <motion.div
                                                        initial={reducedMotion ? false : { width: 0 }}
                                                        animate={{ width: `${pct}%` }}
                                                        transition={{ duration: reducedMotion ? 0 : 0.5, delay: reducedMotion ? 0 : i * 0.06 }}
                                                        style={{ height: '100%', borderRadius: '99px', backgroundColor: COLORS[i % COLORS.length] }}
                                                    />
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Row 2 : Produits les plus vendus & Revenu mensuel */}
                    <div className="lumo-stats-grid lumo-stats-grid--revenue">

                        {/* Produits les plus vendus */}
                        <div className="premium-card lumo-stats-card">
                            <div className="lumo-stats-card-heading">
                                <div>
                                    <h2>{t('topProducts')}</h2>
                                    <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginTop: '4px' }}>{t('bestSellers')}</p>
                                </div>
                                <TrendingUp size={20} color="var(--primary)" />
                            </div>
                            {(!data?.topProducts || data.topProducts.length === 0) ? (
                                <div style={{ height: '200px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '12px', color: 'var(--text-muted)' }}>
                                    <Package size={48} style={{ opacity: 0.15 }} />
                                    <p style={{ fontWeight: 700 }}>{t('noData')}</p>
                                </div>
                            ) : (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                                    {data.topProducts.map((p: any, i: number) => (
                                        <div key={i} className="lumo-stats-ranked">
                                            <div style={{ width: '32px', height: '32px', borderRadius: '8px', background: 'var(--primary-glow)', color: 'var(--primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900, fontSize: '0.9rem' }}>
                                                {i + 1}
                                            </div>
                                            <div className="lumo-stats-ranked-label">
                                                <strong>{p.nom}</strong>
                                                <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.8rem' }}>{p.quantite} {t('unitsSold')}</p>
                                            </div>
                                            <div className="lumo-stats-ranked-amount">
                                                <div>{getDisplayAmount(p.revenu, 'CDF', displayCurrency, exchangeRate).main}</div>
                                                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 'normal' }}>
                                                    ≈ {getDisplayAmount(p.revenu, 'CDF', displayCurrency, exchangeRate).sub}
                                                </div>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>

                        {/* Revenu mensuel (barres) */}
                    <div className="premium-card lumo-stats-card">
                        <div className="lumo-stats-card-heading">
                            <div>
                                <h2>{t('monthlyRevenue')}</h2>
                                <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginTop: '4px' }}>{t('monthlyRevenueSubtitle')} {displayCurrency}</p>
                            </div>
                            <TrendingUp size={20} color="var(--warning)" />
                        </div>

                        {monthlyAmounts.every(({value}: {value: number}) => value === 0) ? (
                            <div style={{ height: '250px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '12px', color: 'var(--text-muted)' }}>
                                <BarChart3 size={48} style={{ opacity: 0.15 }} />
                                <p style={{ fontWeight: 700 }}>{t('noSalesRecorded')}</p>
                            </div>
                        ) : (
                            <ul className="lumo-stats-months">
                                {monthlyAmounts.map(({label,value}: {label: string; value: number}, i: number) => (
                                    <li key={i}>
                                        <div className="lumo-stats-metric">
                                            <span>{label}</span><strong>{format(value)}</strong>
                                        </div>
                                        <div className="lumo-stats-track" aria-hidden="true">
                                            <span className={value < 0 ? 'is-negative' : undefined} style={{width: `${Math.abs(value) / maxMonthly * 100}%`}} />
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>

                    </div>
                </div>
            )}
        </motion.div>
    );
};

export default Stats;
