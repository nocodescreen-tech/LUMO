import { posCashTender } from '../utils/posCashTender';
import SetupGuide from '../components/setup/SetupGuide';
import '../design-system/warehouse.css';
import './checkout-commercial.css';
import * as React from 'react';
import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { PageSkeleton } from '../design-system/PageSkeleton';
import { motion, AnimatePresence } from 'framer-motion';
import { 
    Search, 
    ShoppingCart, 
    Plus, 
    Minus, 
    CreditCard, 
    X, 
    ChevronRight,
    Package,
    Loader2,
    CheckCircle2,
    HelpCircle,
    Zap,
    Download,
    Layers,
    ScanLine,
    Pencil
} from 'lucide-react';
import { useTranslation } from '../hooks/useTranslation';
const BarcodeScanner=React.lazy(()=>import('../components/common/BarcodeScanner'));
import api from '../api/axios';
import { loadPosCatalog } from '../api/posCatalog';
import { hasPendingSale, postFinancial } from '../api/financialOperation';
import TicketPreview from '../components/common/TicketPreview';
import ProductVariantPicker from '../components/common/ProductVariantPicker';
import PosFamilyPicker from '../components/common/PosFamilyPicker';
import {availableUnits,groupPosCatalog} from '../utils/posFamilies';
import { variantRows } from '../utils/productVariants';
import { indexPosCatalog, searchPosCatalog } from '../utils/posCatalogSearch';
import { resolvePosBarcode } from '../utils/posBarcode';
import PendingSaleNotice from './PendingSaleNotice';
import { useCartStore } from '../store/useCartStore';
import { useAuthStore } from '../store/useAuthStore';
import {useWarehouseOptions} from '../hooks/useWarehouseOptions';
import { toast } from 'sonner';
import { normalizeAmount, getEffectiveRate } from '../utils/currencyHelpers';
import { generateInvoice } from '../utils/printHelpers';

const POS = () => {
    const { t } = useTranslation();
    const language = useAuthStore(state => state.language);
    const navigate = useNavigate();
    const [products, setProducts] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [recordingSale,setRecordingSale]=useState(false);
    const saleSubmitLock=React.useRef(false);
    const [offline, setOffline] = useState(() => !navigator.onLine);
    const [recheckingConnection, setRecheckingConnection] = useState(false);
    // A browser online event only permits reads. Wait for the server before taking a payment.
    const networkBlocked = offline || recheckingConnection;
    const offlineMessage = language === 'fr'
        ? 'Connexion requise pour encaisser. Le panier reste disponible sur cette page.'
        : 'Connection required to take payment. Your basket remains available on this page.';
    const [searchTerm, setSearchTerm] = useState('');
    const [amountReceived, setAmountReceived] = useState('');
    const [clientName, setClientName] = useState('');
    const [clientPhone, setClientPhone] = useState('');
    const [clientEmail, setClientEmail] = useState('');
    const [paymentMethod, setPaymentMethod] = useState('Espèces');
    const [deposit,setDeposit]=useState('');
    const [dueOn,setDueOn]=useState('');
    const isCreditPayment=/crédit|credit|dette/i.test(paymentMethod);
    const { cart, addToCart, removeFromCart, updateQuantity, clearCart, getTotal,setSerialInput, editConfiguration } = useCartStore();
    const { currency, user, exchangeRate: storeRate, enabledModules, checkAuth } = useAuthStore();
    const [warehouseId,setWarehouseId]=useState('');
    const staffMode=!!user&&!['admin','superadmin'].includes(user.role);
    const [staffLocation,setStaffLocation]=useState<{actor:number;id:number|null;name:string|null}|null>(null);
    const staffLocationRef=React.useRef<{actor:number;id:number|null;name:string|null}|null>(null);
    const warehouseOptions=useWarehouseOptions(user?.role==='admin',user?.id);
    const catalogRequest=React.useRef<AbortController | null>(null);
    const [catalogError,setCatalogError]=useState(false);
    // Taux vivant : sync avec le store + fallback + rechargement au focus
    const [liveRate, setLiveRate] = useState(Number(storeRate) || 2250);

    // Resync le taux depuis le store à chaque changement
    useEffect(() => {
        if (Number(storeRate) > 0) setLiveRate(Number(storeRate));
    }, [storeRate]);

    // Recharger le taux depuis le serveur au montage et au focus (si subuser)
    useEffect(() => {
        const refreshRate = async () => {
            try {
                const { data } = await api.get(`/auth/profile?t=${Date.now()}`);
                const prefs = data.user?.preferences || data.preferences || {};
                if (prefs.exchangeRate && Number(prefs.exchangeRate) > 0) {
                    setLiveRate(Number(prefs.exchangeRate));
                }
            } catch (_) { /* silencieux */ }
        };
        refreshRate();
        const onFocus = () => refreshRate();
        window.addEventListener('focus', onFocus);
        return () => window.removeEventListener('focus', onFocus);
    }, []);

    const canPrint = (): boolean => {
        if (!user) return false;
        if (user.role === 'admin' || user.role === 'superadmin') return true;
        const perms = user.permissions || [];
        return perms.includes('pos.print') || perms.includes('pos');
    };
    
    const [cashSession, setCashSession] = useState<any>(null);
    const [cashBranch,setCashBranch]=useState<number|null>(null);
    const cashBranchRef=React.useRef<number|null>(null);
    const cashRequest=React.useRef(0);
    const [showCashModal, setShowCashModal] = useState(false);
    const [openingBalance, setOpeningBalance] = useState('0');
    // Variant state
    const [selectedProductForVariants, setSelectedProductForVariants] = useState<any>(null);
    const [selectedFamilyKey,setSelectedFamilyKey]=useState<string | null>(null);
    const [editingCartId, setEditingCartId] = useState<string | null>(null);
    const editingLine = cart.find(item => item.cartId === editingCartId);
    const editingProduct = editingLine ? products.find(product => product.id === editingLine.id) : null;
    const [showCameraModal, setShowCameraModal] = useState(false);
    const [openingCash, setOpeningCash] = useState(false);
    const [cashCheckFailed,setCashCheckFailed]=useState(false);
    const [checkingSession, setCheckingSession] = useState(true);

    const altCurrency = currency === 'CDF' ? 'USD' : 'CDF';

    const scanRef = React.useRef<(code: string) => void>(() => {});

    useEffect(() => {
        const init = async () => {
            setCheckingSession(true);
            // M5 Fix: Force fresh auth state to avoid stale localStorage issues
            try { await useAuthStore.getState().checkAuth(false); } catch(e) {}
            // Catalogue load resolves the authoritative cash branch.
        };
        init();
    }, []);

    useEffect(()=>{clearCart();setAmountReceived('');setSelectedProductForVariants(null);setSelectedFamilyKey(null);setEditingCartId(null);setWarehouseId('');setStaffLocation(null);staffLocationRef.current=null;cashBranchRef.current=null;setCashBranch(null);setCashSession(null);},[user?.id]);
    useEffect(() => {
        void fetchProducts(warehouseId);
        return () => {
            catalogRequest.current?.abort();
            catalogRequest.current = null;
        };
    }, [warehouseId, user?.id]);
    const [showClientModal, setShowClientModal] = useState(false);
    const [allClients, setAllClients] = useState<any[]>([]);
    const [filteredClients, setFilteredClients] = useState<any[]>([]);
    const [clientSearch, setClientSearch] = useState('');

    useEffect(() => {
        const fetchClients = async () => {
            try {
                const { data } = await api.get(`/clients?_t=${Date.now()}`);
                // Support both direct array and {success, data}
                const list = Array.isArray(data) ? data : (data.data?.data || data.data || []);
                setAllClients(list);
            } catch (err) {}
        };
        fetchClients();
    }, []);

    useEffect(() => {
        if (!clientSearch.trim()) {
            setFilteredClients([]);
            return;
        }
        const filtered = allClients.filter(c => 
            c.nom.toLowerCase().includes(clientSearch.toLowerCase()) ||
            c.telephone?.includes(clientSearch) ||
            c.email?.toLowerCase().includes(clientSearch.toLowerCase())
        );
        setFilteredClients(filtered);
    }, [clientSearch, allClients]);

    useEffect(() => {
        // ── Hardware USB/HID Barcode Scanner Listener ────────────────────────────
        // USB HID scanners send keystrokes very fast (<30ms/char), terminated by Enter.
        // This distinguishes them from human typing (>100ms between keystrokes).
        if (!enabledModules.includes('barcode') || editingCartId || selectedProductForVariants || selectedFamilyKey || showCameraModal || showCashModal || showClientModal || loading) return;

        let barcodeBuffer = '';
        let lastKeyTime = Date.now();
        let bufferTimer: ReturnType<typeof setTimeout> | null = null;

        const handleKeyDown = (e: KeyboardEvent) => {
            const target = e.target as HTMLElement;
            // Never consume ordinary keyboard input, modifiers, or modal keystrokes.
            if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.altKey || e.metaKey ||
                target?.closest?.('input,textarea,select,[contenteditable], [role="dialog"]')) return;

            const now = Date.now();
            const gap = now - lastKeyTime;

            // Gap > 100ms means human typing — discard buffer and start fresh
            if (gap > 100 && barcodeBuffer.length > 0) {
                barcodeBuffer = '';
            }
            lastKeyTime = now;

            // Clear auto-flush timer
            if (bufferTimer) clearTimeout(bufferTimer);

            if (e.key === 'Enter') {
                if (barcodeBuffer.length >= 3) {
                    scanRef.current(barcodeBuffer);
                }
                barcodeBuffer = '';
            } else if (e.key === 'Tab') {
                // Some scanners use Tab as terminator instead of Enter
                if (barcodeBuffer.length >= 3) {
                    e.preventDefault();
                    scanRef.current(barcodeBuffer);
                    barcodeBuffer = '';
                }
            } else if (e.key.length === 1) {
                barcodeBuffer += e.key;
                // Auto-flush after 300ms if no Enter (some scanners omit it)
                bufferTimer = setTimeout(() => {
                    if (barcodeBuffer.length >= 3) {
                        scanRef.current(barcodeBuffer);
                    }
                    barcodeBuffer = '';
                }, 300);
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => {
            window.removeEventListener('keydown', handleKeyDown);
            if (bufferTimer) clearTimeout(bufferTimer);
        };
    }, [enabledModules, editingCartId, selectedProductForVariants, selectedFamilyKey, showCameraModal, showCashModal, showClientModal, loading]);

    const checkCashSession = async (branch=cashBranchRef.current) => {
        const run=++cashRequest.current;
        setCashCheckFailed(false);
        if(branch===null){setCashSession(null);setCheckingSession(true);return;}
        setCheckingSession(true);
        try{const {data}=await api.get('/cash/current',{params:{branchKey:branch,_t:Date.now()}});if(run===cashRequest.current&&branch===cashBranchRef.current)setCashSession(data||null);}
        catch{if(run===cashRequest.current&&branch===cashBranchRef.current){setCashSession(null);setCashCheckFailed(true);}}
        finally{if(run===cashRequest.current&&branch===cashBranchRef.current)setCheckingSession(false);}
    };

    const fetchProducts = async (location=warehouseId) => {
        if (!navigator.onLine) { setOffline(true); setLoading(false); return; }
        catalogRequest.current?.abort();
        const request = new AbortController();
        catalogRequest.current = request;
        setLoading(true);setSelectedFamilyKey(null);setCatalogError(false);cashBranchRef.current=null;setCashBranch(null);setCashSession(null);setCheckingSession(true);setShowCashModal(false);
        const stamp = Date.now();
        try {
            const { products: list, branchKey, warehouseId: assignedId, warehouseName } = await loadPosCatalog<any>(
                async (page, limit, signal) => {
                    const { data } = await api.get('/products', {
                        signal, params: { page, limit, ...(location ? { warehouseId: Number(location) } : {}), _t: stamp },
                    });
                    return data?.data;
                },
                request,
                staffMode ? undefined : location ? Number(location) : null,
            );
            if (catalogRequest.current !== request) return;
            if (staffMode && user) {
                const assigned = { actor: user.id, id: assignedId, name: warehouseName };
                if (staffLocationRef.current && staffLocationRef.current.id !== assigned.id) {
                    clearCart();setAmountReceived('');
                    setSelectedProductForVariants(null);
                    setSelectedFamilyKey(null);
                    setEditingCartId(null);
                    toast.error('Affectation modifiée : panier réinitialisé.');
                }
                staffLocationRef.current = assigned;
                setStaffLocation(assigned);
            }
            setProducts(list);
            cashBranchRef.current = branchKey;
            setCashBranch(branchKey);
            await checkCashSession(branchKey);
        } catch {
            if (catalogRequest.current === request) {
                if (navigator.onLine) setProducts([]);
                setCatalogError(true);
                setCheckingSession(false);
                toast.error(t('errorLoadingProducts'));
            }
        } finally {
            if (catalogRequest.current === request) setLoading(false);
        }
    };

    const reconnectRef = React.useRef(fetchProducts);
    reconnectRef.current = fetchProducts;
    useEffect(() => {
        let generation = 0;
        const disconnect = () => {
            generation++;
            setOffline(true);
            setRecheckingConnection(false);
        };
        const reconnect = async () => {
            const run = ++generation;
            setRecheckingConnection(true);
            setOffline(false);
            try { await reconnectRef.current(); }
            finally { if (generation === run) setRecheckingConnection(false); }
        };
        window.addEventListener('offline', disconnect);
        window.addEventListener('online', reconnect);
        return () => {
            generation++;
            window.removeEventListener('offline', disconnect);
            window.removeEventListener('online', reconnect);
        };
    }, []);

    const catalogIndex = React.useMemo(() => indexPosCatalog(products), [products]);
    const filteredProducts = React.useMemo(() => searchPosCatalog(catalogIndex, searchTerm), [catalogIndex, searchTerm]);

    const catalogCards = React.useMemo(() => groupPosCatalog(products,filteredProducts),[products,filteredProducts]);
    const activeFamily = catalogCards.find(card=>card.kind==='family' && card.key===selectedFamilyKey);
    const productsById = React.useMemo(()=>new Map<number,any>(products.map(product=>[product.id,product])),[products]);
    const remainingFor = (product: any) => availableUnits(product,cart);
    const insufficientStock = () => toast.error(language === 'en' ? 'Insufficient available stock' : 'Stock disponible insuffisant');

    const handleProductClick = (product: any): 'added' | 'configuration' | 'blocked' => {
        if (editingCartId || selectedProductForVariants || loading || catalogError) return 'blocked';
        if (availableUnits(product,useCartStore.getState().cart) <= 0) {
            insufficientStock();
            return 'blocked';
        }
        if (variantRows(product).length) {
            setSelectedProductForVariants(product);
            return 'configuration';
        }
        if (addToCart(product,currency,liveRate)) return 'added';
        insufficientStock();
        return 'blocked';
    };

    const processBarcode = (raw: string) => {
        const {code,product,ambiguous} = resolvePosBarcode(products,raw);
        if (!code) return;
        if (ambiguous) {
            toast.error(language === 'en'
                ? 'Code shared by multiple products. Choose one from the catalog.'
                : 'Code partagé par plusieurs articles. Choisis le bon dans le catalogue.');
            return;
        }
        if (!product) {
            toast.error(t('posBarcodeUnknown').replace('{code}',code));
            return;
        }
        const result = handleProductClick(product);
        if (result === 'added') toast.success(t('posProductAdded').replace('{name}',product.nom));
        if (result === 'configuration') toast.info(language === 'en'
            ? 'Product found. Choose its configuration before adding it.'
            : 'Article trouvé. Choisis sa configuration avant de l’ajouter.');
    };
    React.useLayoutEffect(() => { scanRef.current = processBarcode; });
    const onScannerDetected = React.useCallback((code: string) => {
        setShowCameraModal(false);
        scanRef.current(code);
    }, []);

        // Dédoublonne les variantes sélectionnées (par nom) pour l'affichage panier / payload
        const dedupeSelectedVariantes = (variants: { nom: string; valeur: string }[] = []): { nom: string; valeur: string }[] => {
            const seen = new Set<string>();
            const out: { nom: string; valeur: string }[] = [];
            (Array.isArray(variants) ? variants : []).forEach((v) => {
                if (!v || !v.nom) return;
                const key = String(v.nom).trim().toLowerCase();
                if (!seen.has(key)) { seen.add(key); out.push({ nom: v.nom, valeur: v.valeur }); }
            });
            return out;
        };

    const displayPrice = (product: any) => {
        const rawPrice = product.prixVente ?? product.prix ?? 0;
        const productDevise = product.devise || currency;
        const rate = liveRate;
        if (productDevise === currency) {
            return `${Number(rawPrice).toLocaleString()} ${currency}`;
        }
        let converted: number;
        if (productDevise !== currency) converted = normalizeAmount(rawPrice, productDevise, currency, rate);
        else converted = rawPrice;
        return `${Number(converted).toLocaleString()} ${currency}`;
    };

    const displayOriginalPrice = (product: any) => {
        const rawPrice = product.prixVente ?? product.prix ?? 0;
        const productDevise = product.devise || currency;
        if (productDevise === currency) return null;
        return `${Number(rawPrice).toLocaleString()} ${productDevise}`;
    };

    const [showSuccess, setShowSuccess] = useState(false);
    const [lastSale, setLastSale] = useState<any>(null);
    const [ticketPreview,setTicketPreview]=useState(false);
    useEffect(() => { if (cart.length === 0) setAmountReceived(''); }, [cart.length]);
    const [saleCurrency, setSaleCurrency] = useState(currency || 'USD');

    useEffect(() => {
        if (currency) setSaleCurrency(currency);
    }, [currency]);

    const handleOpenSession = async () => {
        if (!navigator.onLine||networkBlocked||openingCash||cashBranchRef.current===null||checkingSession) return;
        const branch=cashBranchRef.current;
        setOpeningCash(true);
        try {
            const { data } = await api.post('/cash/open', { openingBalance: Number(openingBalance),branchKey:branch });
            if(cashBranchRef.current===branch)setCashSession(data?.data??data);
            setShowCashModal(false);
            toast.success(t('cashOpened'));
        } catch (error: any) {
            // Idempotent: si déjà ouvert, le serveur renvoie 200 maintenant
            // mais on garde une sécurité si le serveur renvoyait encore 400
            if (error.response?.status === 400 && error.response?.data?.message?.includes("déjà ouverte")) {
                setShowCashModal(false);
                checkCashSession();
            } else {
                toast.error(error.response?.data?.message || t('cashOpenError'));
            }
        } finally {
            setOpeningCash(false);
        }
    };

    const handleCloseSession = () => {
        if(cashBranchRef.current!==null)navigate('/cash?branchKey='+cashBranchRef.current);
    };

    const getCartItemPriceInSaleCurrency = (item: any) => {
        const rawPrice = item.prixOriginal || item.prix || 0;
        const deviseOrigin = item.deviseOriginal || currency;
        const rate = liveRate;
        if (deviseOrigin === saleCurrency) return rawPrice;
        if (deviseOrigin !== saleCurrency) return normalizeAmount(rawPrice, deviseOrigin, saleCurrency, rate);
        return rawPrice;
    };

    const getSaleTotal = () => {
        return cart.reduce((acc, item) => acc + (getCartItemPriceInSaleCurrency(item) * item.quantite), 0);
    };

    const rawSaleTotal = getSaleTotal();
    const saleTotal = saleCurrency === 'CDF' ? Math.round(rawSaleTotal) : Math.round((rawSaleTotal + Number.EPSILON) * 100) / 100;
    const tender = posCashTender(amountReceived, saleTotal, saleCurrency);
    const tenderBlocked = paymentMethod === 'Espèces' && (tender.state === 'short' || tender.state === 'invalid');
    const fr = language === 'fr';
    const invalidTenderMessage = saleCurrency === 'USD'
        ? (fr ? 'Saisissez un montant positif ou nul avec deux décimales au maximum.' : 'Enter a non-negative amount with up to two decimal places.')
        : (fr ? 'Saisissez un montant positif ou nul en francs entiers.' : 'Enter a non-negative amount in whole francs.');
    const formatTender = (value: number) =>
        value.toLocaleString(fr ? 'fr-FR' : 'en-US', { maximumFractionDigits: saleCurrency === 'USD' ? 2 : 0 }) + ' ' + saleCurrency;

    const displayCartItemPrice = (item: any) => {
        return `${Number(getCartItemPriceInSaleCurrency(item)).toLocaleString()} ${saleCurrency}`;
    };

    const handleCheckout = () => {
        if (!navigator.onLine || networkBlocked || cart.length === 0 || tenderBlocked) return;
        setClientSearch(clientName === t('walkInClient') ? '' : clientName);
        setShowClientModal(true);
    };

    const executeSale = async (finalClientName: string, finalClientPhone: string, finalClientEmail: string = '') => {
        if(saleSubmitLock.current)return;
        if (!cart.length || tenderBlocked) { if(tenderBlocked) toast.error(tender.state === 'invalid' ? invalidTenderMessage : t('insufficientAmount')); return; }
        if(catalogError||cashCheckFailed||cashBranchRef.current===null||checkingSession||(enabledModules?.includes('cash')&&!cashSession)||(staffMode&&staffLocation?.actor!==user?.id)){toast.error('Actualisez le catalogue et l’emplacement avant de vendre.');return;}
        if(!navigator.onLine||networkBlocked){toast.error(offlineMessage);return;}
        const identifiers=cart.filter(item=>item.serialTracked).flatMap(item=>(item.serialInput||'').split(/[,\n]+/).map(s=>s.trim().toUpperCase()).filter(Boolean));
        if(cart.some(item=>item.serialTracked&&(item.serialInput||'').split(/[,\n]+/).map(s=>s.trim()).filter(Boolean).length!==item.quantite)||new Set(identifiers).size!==identifiers.length){toast.error('Indiquez un numéro de série distinct par appareil.');return;}
        if(isCreditPayment&&(!Number.isFinite(Number(deposit||0))||Number(deposit||0)<0||Number(deposit||0)>=getSaleTotal())){toast.error('Acompte inférieur au montant total requis.');return;}
        saleSubmitLock.current=true;
        setRecordingSale(true);
        setClientName(finalClientName);
        setClientPhone(finalClientPhone);
        setClientEmail(finalClientEmail);
        
                const salePayload = {
                    warehouseId:staffMode?staffLocation?.id??null:warehouseId?Number(warehouseId):null,
                    items: cart.map(item => {
                        const itemSalePrice = getCartItemPriceInSaleCurrency(item);
                        const cleanVariantes = dedupeSelectedVariantes(item.selectedVariantes || []);
                        // nomAffiche court pour la facture : "hp probook - Y7" (specs complètes dans metadata)
                        const configLabel = item.variantMode === 'configurations' ? cleanVariantes[0]?.nom : '';
                        const normalizedName = configLabel ? `${item.nom} - ${configLabel}` : item.nom;
                        return {
                            id: item.id,
                            nom: item.nom,
                            nomAffiche: normalizedName,
                            prix: itemSalePrice,
                            prixUnitaire: itemSalePrice,
                        prixAchat: item.prixAchat || 0,
                        deviseProduit: item.deviseOriginal || saleCurrency || currency || 'USD',
                        quantite: item.quantite,
                        serialNumbers:item.serialTracked?(item.serialInput||'').split(/[,\n]+/).map(s=>s.trim()).filter(Boolean):[],
                        selectedVariantes: cleanVariantes,
                        metadata: Object.fromEntries(cleanVariantes.map(({ nom, valeur }) => [nom, valeur]))
                    };
                }),
        montantTotal: saleTotal,
            devise: saleCurrency || currency || 'USD',
            tauxChange: liveRate,
            methodePaiement: paymentMethod || 'Espèces',
            ...(isCreditPayment?{acompte:Number(deposit||0),dueOn:dueOn||null}:{}),
            montantRecu: paymentMethod === 'Espèces' ? tender.received : 0,
            clientId: allClients.find(c=>c.nom.toLowerCase()===finalClientName.trim().toLowerCase() && (!finalClientPhone || c.telephone===finalClientPhone))?.id || null,
            clientInfo: {
                nom: finalClientName.trim()===t('walkInClient')?'Client de passage':(finalClientName.trim()||'Client de passage'),
                telephone: finalClientPhone.trim() || '',
                email: finalClientEmail.trim() || ''
            }
        };

        try {
            const response=await postFinancial('/sales',salePayload,'sale.create');
            const createdSale = response.data?.success ? response.data.data : response.data;
            setLastSale(createdSale);

            toast.success(t('saleCompleted'));
            setShowSuccess(true);
            setShowClientModal(false);
            setClientEmail('');
            clearCart();setAmountReceived('');
            await fetchProducts(warehouseId);
        } catch (error: any) {
            if(!error.response && (['ERR_NETWORK','ECONNABORTED','ETIMEDOUT'].includes(error.code)||!navigator.onLine)){
                setShowClientModal(false);
                toast.error(language==='fr'?'Résultat incertain. Vérifiez la dernière vente avant de réencaisser.':'Result uncertain. Check the last sale before collecting payment again.');
            } else toast.error(error.response?.data?.message || error.message || t('saleError'));
        } finally {
            saleSubmitLock.current=false;
            setRecordingSale(false);
        }
    };

    // Legacy queue has no reliable tenant identity. Never replay it automatically.
    useEffect(()=>{
        if(localStorage.getItem('pending-sales')) toast.warning(language==='fr'?'Anciennes ventes hors ligne détectées. Vérification manuelle nécessaire; aucune synchronisation automatique.':'Legacy offline sales detected. Manual reconciliation required.');
    },[language]);

    const confirmationBlocked = recordingSale || networkBlocked || loading || checkingSession || cashCheckFailed ||
        catalogError || cashBranch === null || (enabledModules?.includes('cash') && !cashSession);
    if (loading && !networkBlocked && !showClientModal) return <PageSkeleton />;

    return (
        <div className="responsive-grid lumo-pos lumo-pos-commercial" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.5fr) minmax(320px, 1fr)', gap: '16px', height: 'calc(100dvh - 120px)' }}>
            {/* Catalog */}
            <div className="pc-catalog-pane" style={{ display: 'flex', flexDirection: 'column', gap: '16px', overflow: 'hidden' }}>
                <header className="pc-heading"><div><small>LUMO / POS</small><h1>{language==='fr'?'Point de vente':'Point of sale'}</h1></div><span className={cashSession?'pc-status open':'pc-status'} role="status">{offline?(fr?'Hors ligne':'Offline'):recheckingConnection?(fr?'Reconnexion…':'Reconnecting…'):catalogError?(language==='fr'?'Catalogue indisponible':'Catalogue unavailable'):cashCheckFailed?(language==='fr'?'État inconnu':'Status unknown'):checkingSession?(language==='fr'?'Vérification…':'Checking…'):cashSession?(language==='fr'?'Caisse ouverte':'Register open'):(language==='fr'?'Caisse fermée':'Register closed')}</span></header>
                {networkBlocked&&<div className="pc-network-notice" role="status">{offline?offlineMessage:(fr?'Connexion revenue. Vérification du catalogue et de la caisse…':'Connection restored. Checking the catalogue and register…')}</div>}
                {hasPendingSale(user?.id)&&<PendingSaleNotice key={user?.id} language={language} />}
                {user?.role==='admin'&&<div className="lumo-pos-location"><label>{language==='fr'?'Emplacement de vente':'Sales location'} <select aria-label="Emplacement de vente" value={warehouseId} disabled={networkBlocked||cart.length>0||warehouseOptions.loading} onChange={e=>{if(cart.length===0){setProducts([]);cashBranchRef.current=null;setCashBranch(null);setCashSession(null);setShowCashModal(false);setWarehouseId(e.target.value)}}}><option value="">{language==='fr'?'Stock non affecté':'Unallocated stock'}</option>{warehouseOptions.options.map(w=><option key={w.id} value={w.id}>{w.name} · {w.code}</option>)}</select></label>{warehouseOptions.failed&&<button onClick={warehouseOptions.retry}>Réessayer les entrepôts</button>}{cart.length>0&&<small>Videz le panier pour changer d’emplacement.</small>}</div>}
                {staffMode&&<div className="lumo-pos-location"><strong>Emplacement de vente : {staffLocation?.actor===user?.id?(staffLocation?.name||'Stock non affecté'):'Vérification requise'}</strong><small>Défini par le responsable. Rechargez le catalogue si votre affectation change.</small><button onClick={()=>fetchProducts('')}>Actualiser l’affectation</button></div>}
                {!catalogError&&!cashCheckFailed&&!checkingSession&&cashBranch!==null&&!cashSession&&<SetupGuide id="pos-cash"
                    title={['Préparer la caisse','Prepare the register']}
                    description={user?.role==='admin'||user?.permissions?.includes('cash.open')
                      ?['Vérifiez l’emplacement sélectionné et saisissez le montant réellement présent avant d’encaisser.','Check the selected location and count the opening cash before taking payment.']
                      :['Demandez au responsable d’ouvrir la caisse de votre emplacement.','Ask the manager to open the register for your location.']}/>}
                {cashCheckFailed&&<SetupGuide id="pos-cash-unavailable"
                    title={['État de caisse indisponible','Register status unavailable']}
                    description={['Ne vous fiez pas à un état vide : la caisse n’a pas pu être vérifiée.','An empty status does not mean the register is closed.']}
                    action={{label:['Vérifier la caisse','Check the register'],run:()=>void checkCashSession()}}/>}
                {catalogError&&<button className="btn-premium" onClick={()=>fetchProducts(warehouseId)}>Recharger le catalogue</button>}
                <div className="glass lumo-pos-toolbar" style={{ padding: '12px', borderRadius: '12px', display: 'flex', gap: '10px', alignItems: 'center' }}>
                    <div style={{ position: 'relative', flex: 1 }}>
                        <Search style={{ position: 'absolute', left: '16px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} size={20} />
                        <input 
                            type="search"
                            aria-label={language === 'fr' ? 'Rechercher par nom, catégorie, caractéristique ou code-barres' : 'Search by name, category, attribute or barcode'}
                            placeholder={language === 'fr' ? 'Nom, RAM, code-barres…' : 'Name, RAM, barcode…'}
                            maxLength={150}
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            style={{ width: '100%', padding: enabledModules.includes('barcode') ? '12px 116px 12px 44px' : '12px 12px 12px 44px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--bg-card)', color: 'var(--text-main)', fontSize: '1rem', outline: 'none' }}
                        />
                        {enabledModules.includes('barcode') && (
                            <button 
                                onClick={() => setShowCameraModal(true)}
                                title={t('scanBarcode')}
                                style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)', background: 'var(--primary)', color: 'white', border: 'none', borderRadius: '10px', padding: '8px 12px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.75rem', fontWeight: 800 }}
                            >
                                <ScanLine size={18} />
                                {t('scanBarcode')}
                            </button>
                        )}
                    </div>
                    <button 
                        onClick={() => {
                            if (!navigator.onLine||networkBlocked||checkingSession) return;
                            cashSession ? handleCloseSession() : setShowCashModal(true);
                        }}
                        disabled={networkBlocked||checkingSession||cashCheckFailed||cashBranch===null}
                        className={`btn-hover ${cashSession ? 'danger' : 'primary'}`}
                        style={{ padding: '14px 24px', borderRadius: '16px', fontWeight: 800, border: 'none', background: cashSession ? 'rgba(214, 69, 69, 0.1)' : 'var(--primary)', color: cashSession ? 'var(--danger)' : 'white', cursor: checkingSession ? 'wait' : 'pointer', display: 'flex', alignItems: 'center', gap: '8px', opacity: checkingSession ? 0.6 : 1 }}
                    >
                        {checkingSession ? (
                            <Loader2 className="animate-spin" size={18} />
                        ) : (
                            <Zap size={18} fill={cashSession ? 'var(--danger)' : 'white'} />
                        )}
                        {checkingSession ? t('checking') : (cashSession ? t('closeRegister') : t('openRegister'))}
                    </button>
                </div>

                <div className="lumo-pos-catalog pc-products" style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(150px, 100%), 1fr))', gap: '12px', alignContent: 'start', overflowY: 'auto', paddingRight: '4px', paddingBottom: '12px' }}>
                    {filteredProducts.length===0&&!catalogError&&(!searchTerm.trim()&&!products.length
                      ?<SetupGuide id="pos-products" title={['Aucun article disponible ici','No items available here']}
                        description={['Vérifiez le catalogue, le stock et l’emplacement de vente.','Check the catalogue, stock and sale location.']}
                        action={user?.role==='admin'||user?.permissions?.includes('products')?{to:'/products',label:['Voir les produits','View products']}:undefined}/>
                      :<div className="lumo-pos-empty"><Package size={32}/><p>{language==='fr'?'Aucun résultat pour cette recherche':'No matching items'}</p></div>)}
                    {catalogCards.map((card) => {
                        if(card.kind==='family'){
                            const visual=card.products.find(product=>product.image)?.image;
                            const count=card.products.length;
                            return <motion.button key={card.key} type="button" className="premium-card lumo-pos-product pc-family-card"
                                onClick={()=>setSelectedFamilyKey(card.key)} whileTap={{scale:0.98}}>
                                <span className="pc-product-visual">{visual?<img src={visual} alt="" loading="lazy" decoding="async"/>:<Layers size={34} aria-hidden="true"/>}</span>
                                <span className="pc-product-name">{card.name}</span>
                                <span className="pc-family-caption">{count} {language==='en'?'references':'références'}</span>
                                <span className="pc-family-action">{language==='en'?'View prices and stock':'Voir les prix et stocks'}<ChevronRight size={16} aria-hidden="true" /></span>
                            </motion.button>;
                        }
                        const {product}=card;
                        return <motion.button
                            type="button"
                            key={product.id}
                            whileHover={{ y: -1 }}
                            whileTap={{ scale: 0.98 }}
                            onClick={() => handleProductClick(product)}
                            className="premium-card lumo-pos-product"
                            style={{ padding: '10px', textAlign: 'left', color: 'var(--text-main)', position: 'relative', cursor: 'pointer', overflow: 'hidden', display: 'flex', flexDirection: 'column', minHeight: '190px' }}
                        >
                            <div className="pc-product-visual" style={{ width: '100%', height: '92px', flexShrink: 0, borderRadius: '8px', backgroundColor: 'var(--primary-glow)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '16px', color: 'var(--primary)', border: '1px solid var(--border)' }}>
                                {product.image ? <img src={product.image} alt="" loading="lazy" decoding="async" style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '8px' }} /> : <Package size={48} opacity={0.5} />}
                            </div>
                            <span className="pc-product-name">{product.nom}</span>
                            <div className="pc-product-meta" style={{ display: 'flex', gap: '6px', alignItems: 'center', marginBottom: '12px', justifyContent: 'space-between' }}>
                                <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                                    <p style={{ color: 'var(--text-muted)', fontSize: '0.8rem', margin: 0 }}>{product.categorie}</p>
                                    {product.variantes?.length > 0 && <Layers size={12} color="var(--primary)" />}
                                </div>
                                <div style={{ fontSize: '0.75rem', fontWeight: 800, color: product.stock <= 5 ? 'var(--danger)' : 'var(--success)' }}>
                                    Stock: {product.stock}
                                </div>
                            </div>
                            <div className="pc-product-footer" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 'auto' }}>
                                <div className="pc-product-price">
                                    <span style={{ fontWeight: 800, color: 'var(--primary)', fontSize: '1.1rem' }}>{displayPrice(product)}</span>
                                    {displayOriginalPrice(product) && (
                                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 700, marginTop: '2px' }}>
                                            ≙ {displayOriginalPrice(product)}
                                        </div>
                                    )}
                                </div>
                                <div className="pc-product-add" aria-hidden="true" style={{ width: '36px', height: '36px', borderRadius: '12px', background: 'var(--primary)', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                    <Plus size={20} />
                                </div>
                            </div>
                            {product.stock <= 5 && (
                                <div style={{ position: 'absolute', top: '24px', right: '24px', backgroundColor: 'var(--danger)', color: 'white', padding: '4px 8px', borderRadius: '8px', fontSize: '0.7rem', fontWeight: 800 }}>{language==='fr'?'Stock faible':'Low stock'}</div>
                            )}
                        </motion.button>;
                    })}
                </div>
                <button type="button" className="lumo-pos-cart-jump btn-premium primary" onClick={()=>document.getElementById('lumo-pos-cart')?.scrollIntoView({block:'start',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})}><ShoppingCart size={18}/>{language==='fr'?'Voir le panier':'View cart'} <span className="pc-cart-count" key={cart.reduce((n,item)=>n+item.quantite,0)}>{cart.reduce((n,item)=>n+item.quantite,0)}</span> · {getSaleTotal().toLocaleString()} {saleCurrency}</button>
            </div>

            {/* Cart */}
            <div id="lumo-pos-cart" className="glass lumo-pos-cart pc-cart" style={{ borderRadius: 'var(--radius-md)', display: 'flex', flexDirection: 'column', overflow: 'hidden', border: '1px solid var(--border)' }}>
                <div style={{ padding: '16px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                        <div style={{ width: '56px', height: '56px', borderRadius: '18px', backgroundColor: 'var(--primary-glow)', color: 'var(--primary)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <ShoppingCart size={28} />
                        </div>
                        <div>
                            <h2 style={{ fontWeight: 800, fontSize: '1.4rem' }}>{t('customerCart')}</h2>
                            <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>{cart.length} {language === 'fr' ? 'articles sélectionnés' : 'selected items'}</p>
                        </div>
                    </div>
                    {cart.length > 0 && (
                        <button onClick={()=>{clearCart();setAmountReceived('');}} style={{ background: 'none', border: 'none', color: 'var(--danger)', fontWeight: 700, cursor: 'pointer', fontSize: '0.9rem' }}>{t('clearCart')}</button>
                    )}
                </div>

                <div style={{ flex: 1, minHeight: 100, overflowY: 'auto', padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <AnimatePresence>
                        {cart.length === 0 ? (
                            <div style={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', gap: '16px' }}>
                                <ShoppingCart size={64} opacity={0.15} />
                                <p style={{ fontWeight: 700 }}>{t('cartEmpty')}</p>
                            </div>
                        ) : (
                            cart.map((item) => (
                                <motion.div
                                    key={item.cartId}
                                    initial={{ opacity: 0, x: 20 }}
                                    animate={{ opacity: 1, x: 0 }}
                                    exit={{ opacity: 0, scale: 0.95 }}
                                    style={{ display: 'flex', gap: '16px', alignItems: 'center' }}
                                >
                                    <div style={{ width: '64px', height: '64px', borderRadius: '14px', backgroundColor: 'var(--primary-glow)', flexShrink: 0, overflow: 'hidden' }}>
                                        {item.image ? <img src={item.image} alt={item.nom} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--primary)' }}><Package size={24} /></div>}
                                    </div>
                                    <div style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
                                        <h4 style={{ fontWeight: 800, margin: '0 0 2px 0' }}>{item.nom}</h4>
                                        {item.serialTracked&&<label style={{display:'grid',gap:4,fontSize:12,margin:'8px 0'}}>Numéros de série ({item.quantite})<textarea aria-label={'Numéros de série '+item.nom} rows={Math.min(4,item.quantite)} value={item.serialInput||''} onChange={e=>setSerialInput(item.cartId,e.target.value)} placeholder="Un numéro par ligne" maxLength={101000} style={{width:'100%',minWidth:0,padding:8,border:'1px solid var(--border)',borderRadius:8,background:'var(--bg-card)',color:'var(--text-main)'}}/></label>}
                                        {item.selectedVariantes && item.selectedVariantes.length > 0 && (
                                            dedupeSelectedVariantes(item.selectedVariantes).map((v, idx) => (
                                                <div key={idx} style={{ marginBottom: '4px' }}>
                                                    <span style={{ display: 'inline-block', fontSize: '0.68rem', padding: '2px 8px', background: 'var(--primary-glow)', color: 'var(--primary)', borderRadius: '6px', fontWeight: 800 }}>{v.nom}</span>
                                                    {String(v.valeur || '').split(',').map(s => s.trim()).filter(Boolean).length > 0 && (
                                                        <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 600, marginTop: '2px' }}>
                                                            {String(v.valeur).split(',').map(s => s.trim()).filter(Boolean).join(' • ')}
                                                        </div>
                                                    )}
                                                </div>
                                            ))
                                        )}
                                        {Boolean(item.selectedVariantes?.length) && products.some(product => product.id === item.id && variantRows(product).length > 0) && (
                                            <button type="button" className="pos-cart-config-edit" disabled={loading || hasPendingSale(user?.id)}
                                                onClick={() => {
                                                    if (item.serialInput?.trim()) {
                                                        toast.error(language === 'fr' ? 'Retire d’abord les numéros de série de cette ligne, puis ressaisis ceux de la bonne configuration.' : 'Remove the serial numbers from this line first, then enter the ones for the correct configuration.');
                                                        return;
                                                    }
                                                    setEditingCartId(item.cartId);
                                                }}>
                                                <Pencil size={14} aria-hidden="true" />{language === 'fr' ? 'Modifier la configuration' : 'Edit configuration'}
                                            </button>
                                        )}
                                        <div>
                                            <p style={{ fontWeight: 800, color: 'var(--primary)', margin: 0, fontSize: '0.9rem' }}>
                                                {displayCartItemPrice(item)}
                                            </p>
                                        </div>
                                    </div>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', background: 'var(--bg-main)', padding: '6px', borderRadius: '14px', border: '1px solid var(--border)' }}>
                                        <button onClick={() => updateQuantity(item.cartId, Math.max(1, item.quantite - 1))} style={{ border: 'none', background: 'none', color: 'var(--text-main)', cursor: 'pointer' }}><Minus size={16} /></button>
                                        <span style={{ fontWeight: 800, minWidth: '24px', textAlign: 'center' }}>{item.quantite}</span>
                                        <button type="button" aria-label={language==='en'?'Increase quantity':'Augmenter la quantité'}
                                            disabled={!productsById.has(item.id)||remainingFor(productsById.get(item.id))<=0}
                                            onClick={() => {
                                                const latest=useCartStore.getState().cart;
                                                const line=latest.find(row=>row.cartId===item.cartId);
                                                const product=productsById.get(item.id);
                                                if(line&&product&&availableUnits(product,latest)>0)updateQuantity(line.cartId,line.quantite+1);
                                            }} style={{ border: 'none', background: 'none', color: 'var(--text-main)', cursor: 'pointer' }}><Plus size={16} /></button>
                                    </div>
                                    <button onClick={() => removeFromCart(item.cartId)} style={{ border: 'none', background: 'none', color: 'var(--danger)', opacity: 0.5, cursor: 'pointer' }}><X size={20} /></button>
                                </motion.div>
                            ))
                        )}
                    </AnimatePresence>
                </div>

                <div style={{ padding: '16px', backgroundColor: 'rgba(255,255,255,0.02)', borderTop: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    
                    {/* Client Info removed from here, moved to Checkout Modal */}

                    {/* Devise & Total */}
                    <div style={{ background: 'var(--bg-main)', borderRadius: '16px', border: '1px solid var(--border)', padding: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div>
                            <div style={{ color: 'var(--text-muted)', fontWeight: 700, fontSize: '0.8rem', marginBottom: '6px' }}>{t('saleCurrency')}</div>
                            <div style={{ display: 'flex', background: 'var(--bg-card)', borderRadius: '10px', padding: '4px', border: '1px solid var(--border)', gap: '4px' }}>
                                <button aria-pressed={saleCurrency==='USD'} onClick={() => {setSaleCurrency('USD');setDeposit('');setAmountReceived('');}} style={{ padding: '6px 14px', borderRadius: '8px', border: 'none', background: saleCurrency === 'USD' ? 'var(--primary)' : 'transparent', color: saleCurrency === 'USD' ? 'white' : 'var(--text-muted)', fontWeight: 800, fontSize: '0.85rem', cursor: 'pointer', transition: 'all 0.2s' }}>$ USD</button>
                                <button aria-pressed={saleCurrency==='CDF'} onClick={() => {setSaleCurrency('CDF');setDeposit('');setAmountReceived('');}} style={{ padding: '6px 14px', borderRadius: '8px', border: 'none', background: saleCurrency === 'CDF' ? 'var(--primary)' : 'transparent', color: saleCurrency === 'CDF' ? 'white' : 'var(--text-muted)', fontWeight: 800, fontSize: '0.85rem', cursor: 'pointer', transition: 'all 0.2s' }}>FC CDF</button>
                            </div>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                            <div style={{ color: 'var(--text-muted)', fontWeight: 700, fontSize: '0.75rem', marginBottom: '4px' }}>{t('totalToPay')}</div>
                            <div className="text-gradient" style={{ fontWeight: 800, fontSize: '2rem', lineHeight: '1', letterSpacing: '-0.02em' }}>{getSaleTotal().toLocaleString()} <span style={{ fontSize: '1rem' }}>{saleCurrency}</span></div>
                        </div>
                    </div>

                    {/* Méthode de paiement (Compact) */}
                    <div>
                        <div style={{ color: 'var(--text-muted)', fontWeight: 800, fontSize: '0.7rem', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '8px' }}>{t('paymentMethod')}</div>
                        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                            {[
                                { value: 'Espèces', label: `${t('cashPayment')}` },
                                { value: 'Crédit', label: `${t('creditPayment')}`, module: 'debts' },
                            ].filter(m => !m.module || enabledModules?.includes(m.module)).map(m => (
                                <button
                                    key={m.value}
                                    aria-pressed={paymentMethod===m.value}
                                    onClick={() => {setPaymentMethod(m.value);setAmountReceived('');setDeposit('');setDueOn('');}}
                                    style={{
                                        padding: '6px 12px', borderRadius: '10px', cursor: 'pointer', flex: 1,
                                        border: `1.5px solid ${paymentMethod === m.value ? 'var(--primary)' : 'var(--border)'}`,
                                        background: paymentMethod === m.value ? 'var(--primary-glow)' : 'var(--bg-main)',
                                        color: paymentMethod === m.value ? 'var(--primary)' : 'var(--text-muted)',
                                        fontWeight: 800, fontSize: '0.75rem', display: 'flex', alignItems: 'center', justifyContent: 'center',
                                        transition: 'all 0.2s'
                                    }}
                                >
                                    {m.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Calculateur de monnaie à rendre (uniquement Espèces) */}
                    {isCreditPayment&&<div className="lumo-pos-location"><label>Acompte encaissé ({saleCurrency})<input type="number" min={0} step={saleCurrency==='CDF'?1:0.01} value={deposit} onChange={e=>setDeposit(e.target.value)} placeholder="0"/></label><label>Échéance facultative<input type="date" value={dueOn} onChange={e=>setDueOn(e.target.value)}/></label><small>Solde : {Math.max(0,getSaleTotal()-Number(deposit||0)).toLocaleString('fr-FR')} {saleCurrency}. La créance est enregistrée dans la devise comptable.</small></div>}
                    {paymentMethod === 'Espèces' && (
                        <div className="pc-tender">
                            <label htmlFor="pos-cash-tender">{t('amountReceived')} ({saleCurrency})</label>
                            <input id="pos-cash-tender" type="text"
                                inputMode={saleCurrency === 'CDF' ? 'numeric' : 'decimal'}
                                value={amountReceived} onChange={e => setAmountReceived(e.target.value)}
                                aria-describedby="pos-cash-feedback" aria-invalid={tenderBlocked}
                                placeholder={formatTender(saleTotal)}
                            />
                            <div id="pos-cash-feedback" role="status" data-state={tender.state}>
                                {tender.state === 'exact' ? (fr ? 'Champ vide : paiement exact.' : 'Leave blank for exact payment.') :
                                 tender.state === 'invalid' ? invalidTenderMessage :
                                 <><span>{tender.state === 'short' ? t('insufficientAmount') : t('changeToGive')}</span><strong>{formatTender(tender.difference)}</strong></>}
                            </div>
                        </div>
                    )}

                    <button
                        onClick={handleCheckout}
                        disabled={confirmationBlocked || tenderBlocked || cart.length === 0}
                        className="btn-premium primary"
                        style={{ width: '100%', padding: '18px', borderRadius: '16px', fontSize: '1.05rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px', opacity: (tenderBlocked || (enabledModules?.includes('cash') && !cashSession) || cart.length === 0) ? 0.5 : 1 }}
                    >
                        <CreditCard size={20} /> {(enabledModules?.includes('cash') && !cashSession) ? t('openCashFirst') : t('finalizeSale')} <ChevronRight size={16} />
                    </button>
                </div>

            </div>

            {activeFamily?.kind==='family' && <PosFamilyPicker name={activeFamily.name} language={language}
                products={[...activeFamily.matches,...activeFamily.products.filter(product=>!activeFamily.matches.includes(product))]}
                price={displayPrice} remaining={remainingFor} onClose={()=>setSelectedFamilyKey(null)}
                onPick={product=>{
                    setSelectedFamilyKey(null);
                    if(handleProductClick(product)==='added')toast.success(t('posProductAdded').replace('{name}',product.nom));
                }}
            />}
            {selectedProductForVariants && <ProductVariantPicker
                key={selectedProductForVariants.id}
                product={selectedProductForVariants}
                language={language}
                price={displayPrice(selectedProductForVariants)}
                remaining={Math.max(0, Number(selectedProductForVariants.stock) - cart.filter(item => item.id === selectedProductForVariants.id).reduce((n,item) => n + item.quantite,0))}
                onClose={() => setSelectedProductForVariants(null)}
                onAdd={choices => {
                    if (addToCart(selectedProductForVariants,currency,liveRate,choices)) {
                        toast.success(t('posProductAdded').replace('{name}',selectedProductForVariants.nom));
                    } else insufficientStock();
                    setSelectedProductForVariants(null);
                }}
            />}

            {editingLine && editingProduct && <ProductVariantPicker
                key={editingLine.cartId}
                product={editingProduct}
                language={language}
                price={displayCartItemPrice(editingLine)}
                remaining={0}
                edit={{choices: editingLine.selectedVariantes ?? [], quantity: editingLine.quantite}}
                onClose={() => setEditingCartId(null)}
                onAdd={choices => {
                    if (loading || hasPendingSale(user?.id)) return;
                    const result = editConfiguration(editingLine.cartId, editingProduct, choices);
                    if (result !== 'saved') {
                        toast.error(result === 'price'
                            ? (language === 'fr' ? 'Cette configuration est déjà dans le panier avec un prix ou un suivi différent.' : 'This configuration is already in the cart with different pricing or tracking.')
                            : (language === 'fr' ? 'La configuration ne peut plus être modifiée. Vérifie la ligne et le catalogue.' : 'This configuration can no longer be edited. Check the line and catalog.'));
                        return;
                    }
                    setEditingCartId(null);
                }}
            />}

            {/* Modal Ouverture Caisse */}
            <AnimatePresence>
                {showCashModal && (
                    <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(10px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1100 }}>
                        <motion.div initial={{ scale: 0.9 }} animate={{ scale: 1 }} className="premium-card" style={{ width: '100%', maxWidth: '400px', padding: '40px', textAlign: 'center' }}>
                            <div style={{ width: '80px', height: '80px', borderRadius: '24px', background: 'var(--primary-glow)', color: 'var(--primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 24px' }}>
                                <Zap size={40} fill="var(--primary)" />
                            </div>
                            <h2 style={{ fontSize: '1.8rem', fontWeight: 800, marginBottom: '8px' }}>{t('cashRegisterOpening')}</h2>
                            <p style={{ color: 'var(--text-muted)', marginBottom: '32px' }}>{t('initialBalanceHint').replace('{currency}', user?.entreprise?.devise==='USD'?'USD':'CDF')}</p>
                            <input type="number" value={openingBalance} onChange={e => setOpeningBalance(e.target.value)} autoFocus style={{ width: '100%', padding: '20px', borderRadius: '16px', border: '2px solid var(--primary)', background: 'var(--bg-main)', color: 'var(--text-main)', fontSize: '1.5rem', fontWeight: 800, textAlign: 'center', outline: 'none', marginBottom: '32px' }} />
                            <div style={{ display: 'flex', gap: '12px' }}>
                                <button onClick={() => setShowCashModal(false)} className="btn-premium secondary" style={{ flex: 1, padding: '16px' }}>{t('cancelBtn')}</button>
                                <button onClick={handleOpenSession} disabled={networkBlocked||openingCash} className="btn-premium primary" style={{ flex: 2, padding: '16px', opacity: openingCash ? 0.6 : 1 }}>
                                    {openingCash ? t('opening') : t('openSession')}
                                </button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            {/* Success Overlay */}
            <AnimatePresence>
                {showSuccess && (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.85)', backdropFilter: 'blur(20px)', zIndex: 999, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <motion.div initial={{ scale: 0.8, y: 20 }} animate={{ scale: 1, y: 0 }} className="premium-card pc-sale-success">
                            <div style={{ width: '100px', height: '100px', borderRadius: '50%', backgroundColor: 'var(--success-glow)', color: 'var(--success)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 32px', border: '2px solid var(--success)' }}>
                                <CheckCircle2 size={60} />
                            </div>
                            <h2 role="status">{t('saleSuccessful')}</h2>
                            {canPrint() && (
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '40px' }}>
                                <button onClick={() => setTicketPreview(true)} className="btn-hover" style={{ padding: '20px', borderRadius: '20px', border: '1px solid var(--border)', background: 'var(--bg-main)', color: 'var(--text-main)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                                    <Download size={24} color="var(--primary)" />
                                    <span style={{ fontWeight: 800 }}>{language==='fr'?'Aperçu du ticket':'Receipt preview'}</span>
                                </button>
                                <button onClick={() => (generateInvoice as any)(lastSale, user)} className="btn-hover" style={{ padding: '20px', borderRadius: '20px', border: '1px solid var(--border)', background: 'var(--bg-main)', color: 'var(--text-main)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                                    <Download size={24} color="#155E58" />
                                    <span style={{ fontWeight: 800 }}>{t('invoiceA4')}</span>
                                </button>
                            </div>
                            )}
                            <button onClick={() => { setShowSuccess(false); setAmountReceived('');setDeposit('');setDueOn(''); setClientName(''); setClientPhone(''); setClientEmail(''); }} className="btn-premium primary" style={{ width: '100%', padding: '16px', borderRadius: '18px' }}>{t('newSale')}</button>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            {ticketPreview&&lastSale&&canPrint()&&<TicketPreview sale={lastSale} user={user} onClose={()=>setTicketPreview(false)}/>}

            {/* Modal Sélection Client */}
            <AnimatePresence>
                {showClientModal && (
                    <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(10px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1300 }}>
                        <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="premium-card" style={{ width: '100%', maxWidth: '450px', padding: '24px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
                                <h2 style={{ fontSize: '1.4rem', fontWeight: 800, margin: 0 }}>{t('checkoutCustomer')}</h2>
                                <button disabled={recordingSale} aria-label={fr?'Fermer':'Close'} onClick={() => setShowClientModal(false)} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}><X size={24} /></button>
                            </div>

                            <div style={{ marginBottom: '20px' }}>
                                <label style={{ fontSize: '0.8rem', fontWeight: 800, color: 'var(--text-muted)', display: 'block', marginBottom: '8px', textTransform: 'uppercase' }}>{t('customerName')}</label>
                                <div style={{ position: 'relative' }}>
                                    <input 
                                        autoFocus
                                        type="text" 
                                        value={clientSearch} 
                                        onChange={e => setClientSearch(e.target.value)} 
                                        placeholder={t('typeNameOrWalkIn')} 
                                        style={{ width: '100%', padding: '16px', borderRadius: '16px', border: '2px solid var(--primary)', background: 'var(--bg-main)', color: 'var(--text-main)', fontSize: '1.1rem', fontWeight: 700, outline: 'none' }}
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter' && !filteredClients.length) {
                                                executeSale(clientSearch || t('walkInClient'), clientPhone, clientEmail);
                                            }
                                        }}
                                    />
                                    <AnimatePresence>
                                        {filteredClients.length > 0 && (
                                            <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} style={{ position: 'absolute', top: '100%', left: 0, right: 0, background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: '16px', marginTop: '8px', boxShadow: '0 10px 30px rgba(0,0,0,0.2)', zIndex: 10, maxHeight: '200px', overflowY: 'auto' }}>
                                                {filteredClients.map(c => (
                                                    <div 
                                                        key={c.id} 
                                                        onClick={() => {
                                                            setClientSearch(c.nom);
                                                            setClientPhone(c.telephone || '');
                                                            setClientEmail(c.email || '');
                                                            executeSale(c.nom, c.telephone || '', c.email || '');
                                                        }}
                                                        className="hover-row" 
                                                        style={{ padding: '12px 16px', cursor: 'pointer', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between' }}
                                                    >
                                                        <span style={{ fontWeight: 800 }}>{c.nom}</span>
                                                        <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{c.telephone || ''}</span>
                                                    </div>
                                                ))}
                                            </motion.div>
                                        )}
                                    </AnimatePresence>
                                </div>
                            </div>

                            <div style={{ marginBottom: '24px' }}>
                                <label style={{ fontSize: '0.8rem', fontWeight: 800, color: 'var(--text-muted)', display: 'block', marginBottom: '8px', textTransform: 'uppercase' }}>{t('phoneOptional')}</label>
                                <input 
                                    type="text" 
                                    value={clientPhone} 
                                    onChange={e => setClientPhone(e.target.value)} 
                                    placeholder="Ex: +243..." 
                                    style={{ width: '100%', padding: '16px', borderRadius: '16px', border: '1px solid var(--border)', background: 'var(--bg-main)', color: 'var(--text-main)', fontSize: '1.1rem', fontWeight: 700, outline: 'none', marginBottom: '16px' }}
                                />

                                <label style={{ fontSize: '0.8rem', fontWeight: 800, color: 'var(--text-muted)', display: 'block', marginBottom: '8px', textTransform: 'uppercase' }}>{t('emailOptional')}</label>
                                <input 
                                    type="email" 
                                    value={clientEmail} 
                                    onChange={e => setClientEmail(e.target.value)} 
                                    placeholder="client@email.com" 
                                    style={{ width: '100%', padding: '16px', borderRadius: '16px', border: '1px solid var(--border)', background: 'var(--bg-main)', color: 'var(--text-main)', fontSize: '1.1rem', fontWeight: 700, outline: 'none' }}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter' && !confirmationBlocked) {
                                            executeSale(clientSearch || t('walkInClient'), clientPhone, clientEmail);
                                        }
                                    }}
                                />
                            </div>

                            <div className="pc-checkout-actions">
                                <div role="status" className="pc-checkout-progress">{recordingSale&&<><Loader2 size={18} aria-hidden="true" className="lumo-action-spinner"/>{fr?'Enregistrement de la vente…':'Recording sale…'}</>}</div>
                                {networkBlocked&&<p className="pc-network-notice" role="status">{offline?offlineMessage:(fr?'Vérification en cours…':'Checking…')}</p>}
                                {!recordingSale&&!networkBlocked&&confirmationBlocked&&!loading&&<p className="pc-network-notice" role="status">{fr?'Vente en pause : fermez cette fenêtre pour vérifier le catalogue et la caisse.':'Sale paused: close this window to check the catalogue and register.'}</p>}
                                <button disabled={confirmationBlocked || tenderBlocked} aria-busy={recordingSale} onClick={() => executeSale(t('walkInClient'), '', '')} className="btn-premium secondary" style={{ flex: 1, padding: '16px' }}>{t('walkInCustomerBtn')}</button>
                                <button disabled={confirmationBlocked || tenderBlocked} aria-busy={recordingSale} onClick={() => executeSale(clientSearch || t('walkInClient'), clientPhone, clientEmail)} className="btn-premium primary" style={{ flex: 1, padding: '16px' }}>{t('confirm')}</button>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
            {/* ── Real Barcode Scanner Modal (ZXing + USB HID) ── */}
            <AnimatePresence>
                {showCameraModal && (
                    <React.Suspense fallback={<div role="status" className="glass" style={{position:'fixed',inset:0,zIndex:1000,display:'grid',placeContent:'center',gap:12,background:'var(--bg-card)'}}><Loader2 className="animate-spin" size={24}/><span>{language==='en'?'Loading scanner…':'Chargement du scanner…'}</span><button className="btn-premium secondary" onClick={()=>setShowCameraModal(false)}>{language==='en'?'Cancel':'Annuler'}</button></div>}><BarcodeScanner
                        onDetected={onScannerDetected}
                        onClose={() => setShowCameraModal(false)}
                    /></React.Suspense>
                )}
            </AnimatePresence>
        </div>
    );
};

export default POS;
