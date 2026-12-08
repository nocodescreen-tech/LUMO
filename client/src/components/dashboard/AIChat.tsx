import React, { useState, useRef, useEffect } from 'react';
import { Send, Bot, Loader2, Sparkles, X, MessageSquare, Maximize2, Minimize2, Trash2, Database, ShieldCheck } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import api from '../../api/axios';
import Modal from '../common/Modal';
import ProductThresholdDialog from './ProductThresholdDialog';
import { useAuthStore } from '../../store/useAuthStore';
import { useTranslation } from '../../hooks/useTranslation';

type Register={id:string;label:string;path:string};
const AIChat = ({registerOnly=false}:{registerOnly?:boolean}) => {
    const {language}=useTranslation();
    const fr=language==='fr';
    const [messages, setMessages] = useState<{ role: 'user' | 'ai', content: string, path?:string }[]>([]);
    const [input, setInput] = useState('');
    const [loading, setLoading] = useState(false);
    const [isOpen, setIsOpen] = useState(false);
    const [isExpanded, setIsExpanded] = useState(false);
    const [confirmClear,setConfirmClear]=useState(false),[clearing,setClearing]=useState(false),[historyFeedback,setHistoryFeedback]=useState<'success'|'error'|null>(null);
    const [showThreshold,setShowThreshold]=useState(false);
    const [registerOpen,setRegisterOpen]=useState(false),[registers,setRegisters]=useState<Register[]>([]);
    const [registerId,setRegisterId]=useState(''),[filter,setFilter]=useState(''),[registerError,setRegisterError]=useState(false);
    useEffect(()=>{
        if(!registerOpen)return;
        const abort=new AbortController();
        setRegisterError(false);
        api.get('/ai/registers',{signal:abort.signal}).then(({data})=>{
            if(!abort.signal.aborted)setRegisters(Array.isArray(data)?data:[]);
        }).catch(()=>{if(!abort.signal.aborted)setRegisterError(true);});
        return()=>abort.abort();
    },[registerOpen]);
    const [hasUnread, setHasUnread] = useState(false);
    const scrollRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (scrollRef.current) {
            scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }
    }, [messages]);

    const loadedHistory=useRef(false);
    useEffect(() => {
        if(registerOnly||!isOpen||loadedHistory.current)return;
        const abort=new AbortController();
        api.get('/ai/chat/history',{signal:abort.signal}).then(({data})=>{
            if(abort.signal.aborted)return;
            loadedHistory.current=true;
            if(Array.isArray(data)&&data.length>0)setMessages(current=>current.length?current:data.map((m:any)=>({role:m.role==='user'?'user':'ai',content:String(m.content||'')})));
        }).catch(()=>{});
        return()=>abort.abort();
    }, [isOpen,registerOnly]);

    const clearHistory=async()=>{
        if(clearing||loading)return;
        setClearing(true);setHistoryFeedback(null);
        try{
            await api.delete('/ai/chat/history');
            loadedHistory.current=true;setMessages([]);setConfirmClear(false);setHistoryFeedback('success');
        }catch{setHistoryFeedback('error')}
        finally{setClearing(false)}
    };

    const send = async (message:string,label?:string) => {
        if (!message.trim() || loading || clearing || confirmClear) return;
        const userMsg = { role: 'user' as const, content: label||message };
        setMessages(prev => [...prev, userMsg, { role: 'ai', content: '' }]);
        if(!label)setInput('');
        setLoading(true);

        try {
            const token = useAuthStore.getState().token || '';

            const response = await fetch(`${(import.meta as any).env.VITE_API_BASE_URL || '/api'}/ai/chat`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-Lumo-Client': '1',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ message })
            });

            if (!response.ok) {
                const errData = await response.json().catch(() => ({}));
                const err: any = new Error(errData.message || `Erreur HTTP ${response.status}`);
                err.status = response.status;
                err.data = errData;
                throw err;
            }

            const reader = response.body?.getReader();
            const decoder = new TextDecoder('utf-8');
            let aiText = '';

            if (reader) {
                let buffer = '';
                while (true) {
                    const { done, value } = await reader.read();
                    if (done) break;
                    
                    buffer += decoder.decode(value, { stream: true });
                    const lines = buffer.split('\n');
                    
                    // keep the last line in the buffer because it might be incomplete
                    buffer = lines.pop() || '';

                    for (const line of lines) {
                        if (line.trim() === '') continue;
                        if (line.startsWith('data: ')) {
                            const dataStr = line.slice(6).trim();
                            if (dataStr === '[DONE]') {
                                break;
                            }
                            try {
                                const parsed = JSON.parse(dataStr);
                                if (parsed.error) {
                                    aiText += " " + parsed.error;
                                } else if (parsed.text) {
                                    aiText += parsed.text;
                                }
                                setMessages(prev => {
                                    const newMsgs = [...prev];
                                    newMsgs[newMsgs.length - 1] = { role: 'ai', content: aiText, path:parsed.source==='live-register'&&typeof parsed.path==='string'&&/^\/[a-z-]+(?:\?tab=[a-z-]+)?$/.test(parsed.path)?parsed.path:undefined };
                                    return newMsgs;
                                });
                            } catch (e) {
                                console.error("Invalid AI stream frame");
                            }
                        }
                    }
                }
            }
        } catch (error: any) {
            console.error("AI request failed",error?.status||"network");

            const status = error?.status;
            const serverMessage = error?.data?.message;
            const rawMessage = error?.message || '';

            let msg: string;

            if (rawMessage.includes('Clé') || rawMessage.toUpperCase().includes('DEEPSEEK_API_KEY')) {
                msg = "L'IA n'est pas configurée sur le serveur.";
            } else if (status === 429) {
                msg = fr?'Quota ou limite de requêtes atteint. Consultez Mon abonnement.':'Request limit or quota reached. Check My subscription.';
            } else if (status === 403) {
                msg = fr?'Accès refusé. Vérifiez votre licence et vos permissions.':'Access denied. Check your subscription and permissions.';
            } else if (status === 401) {
                msg = "Authentification requise. Reconnectez-vous.";
            } else if (status === 400) {
                msg = "Requête invalide. Vérifiez votre message.";
            } else if (status >= 500) {
                msg = fr ? "Erreur serveur. Réessayez ou contactez le support." : "Server error. Try again or contact support.";
            } else if (error?.name === 'TypeError' || rawMessage.toLowerCase().includes('fetch') || rawMessage.toLowerCase().includes('network') || rawMessage.toLowerCase().includes('timeout')) {
                msg = "Erreur réseau. Vérifiez votre connexion.";
            } else {
                msg = "Je rencontre une petite difficulté. Réessayez ou contactez le support.";
            }

            if (serverMessage) {
                msg = `${msg} (${serverMessage})`;
            }

            setMessages(prev => {
                const newMsgs = [...prev];
                newMsgs[newMsgs.length - 1] = { role: 'ai', content: msg };
                return newMsgs;
            });
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="lumo-ai-launcher" style={{ position: 'fixed', bottom: '24px', right: '24px', zIndex: 1100 }}>
            <AnimatePresence>
                {isOpen && (
                    <motion.div
                        initial={{ opacity: 0, scale: 0.9, y: 20 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.9, y: 20 }}
                        className="shadow-2xl lumo-ai-panel" role="region" aria-label="LUMO AI"
                        style={{
                            width: isExpanded ? 'min(90vw, 600px)' : 'min(90vw, 380px)',
                            height: isExpanded ? 'min(90vh, 700px)' : 'min(90vh, 520px)',
                            borderRadius: '28px',
                            border: '1px solid var(--border)',
                            backgroundColor: 'var(--bg-card)',
                            display: 'flex',
                            flexDirection: 'column',
                            overflow: 'hidden',
                            marginBottom: '16px',
                            boxShadow: '0 25px 50px -12px rgba(0,0,0,0.15)',
                            transition: 'width 0.3s, height 0.3s'
                        }}
                    >
                        {/* Header */}
                        <div style={{ padding: '20px', background: 'var(--grad-primary)', color: 'white', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                <div style={{ background: 'rgba(255,255,255,0.2)', padding: '6px', borderRadius: '10px', color: 'white' }}>
                                    <Sparkles size={20} />
                                </div>
                                <div>
                                    <h4 style={{ margin: 0, fontWeight: '800', fontSize: '1.1rem', letterSpacing: '-0.02em' }}>LUMO Assistant</h4>
                                    <span style={{ fontSize: '0.75rem', opacity: 0.8, fontWeight: '700' }}>{fr?'Analyse en lecture seule':'Read-only analysis'}</span>
                                </div>
                            </div>
                            <div style={{ display: 'flex', gap: '8px' }}>
                                {!registerOnly&&messages.length>0&&<button type="button" className="lumo-ai-history-trigger" disabled={loading||clearing} aria-label={fr?'Effacer l’historique':'Clear history'} onClick={()=>{setHistoryFeedback(null);setConfirmClear(true);}}><Trash2 size={17} aria-hidden="true"/></button>}
                                <button type="button" aria-label={isExpanded?(fr?'Réduire':'Minimize'):(fr?'Agrandir':'Expand')} onClick={() => setIsExpanded(!isExpanded)} style={{ background: 'rgba(255,255,255,0.15)', border: 'none', color: 'white', cursor: 'pointer', padding: '6px', borderRadius: '8px' }}>
                                    {isExpanded ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
                                </button>
                                <button type="button" aria-label={fr?'Fermer':'Close'} onClick={() => setIsOpen(false)} style={{ background: 'rgba(255,255,255,0.15)', border: 'none', color: 'white', cursor: 'pointer', padding: '6px', borderRadius: '8px' }}>
                                    <X size={18} />
                                </button>
                            </div>
                        </div>

                        {/* Messages Area */}
                        {historyFeedback==='success'&&<p className="lumo-ai-history-status" role="status">{fr?'Historique effacé.':'History cleared.'}</p>}
                        <div ref={scrollRef} role="log" aria-live="polite" style={{ flex: 1, padding: '20px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '16px', backgroundColor: 'var(--bg-main)' }}>
                            {messages.length === 0 && (
                                <div style={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', color: 'var(--text-muted)', padding: '20px' }}>
                                    <Bot size={48} color="var(--primary)" opacity={0.3} style={{ marginBottom: '16px' }} />
                                    <p style={{ fontSize: '0.9rem', lineHeight: '1.6', color: 'var(--text-muted)', fontWeight: 600 }}>{registerOnly?(fr?'Consultez les registres du pilote. Aucun fournisseur IA n’est contacté.':'Browse the pilot registers. No AI provider is contacted.'):(fr?'Posez une question sur vos ventes ou consultez directement un registre.':'Ask about sales or open a live register.')}</p>
                                </div>
                            )}
                            {messages.map((m, i) => (
                                <div key={i} style={{
                                    alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
                                    maxWidth: '85%',
                                    padding: '14px 18px',
                                    borderRadius: m.role === 'user' ? '20px 20px 4px 20px' : '20px 20px 20px 4px',
                                    backgroundColor: m.role === 'user' ? 'var(--primary)' : 'var(--bg-card)',
                                    color: m.role === 'user' ? 'white' : 'var(--text-main)',
                                    border: m.role === 'user' ? 'none' : '1px solid rgba(255,255,255,0.06)',
                                    fontSize: '0.9rem',
                                    lineHeight: '1.6',
                                    fontWeight: 500,
                                    boxShadow: m.role === 'user' ? '0 10px 15px -3px rgba(21, 94, 88, 0.3)' : '0 2px 8px rgba(0,0,0,0.3)'
                                }}>
                                    {m.content.split(/(\*\*.*?\*\*|\n)/g).map((part, idx) => {
                                        if (part === '\n') {
                                            return <br key={idx} />;
                                        }
                                        if (part.startsWith('**') && part.endsWith('**')) {
                                            return <strong key={idx}>{part.slice(2, -2)}</strong>;
                                        }
                                        return <span key={idx}>{part}</span>;
                                    })}
                                    {m.path&&<div><a href={m.path}>{fr?'Ouvrir le registre':'Open register'}</a></div>}
                                    {m.role==='user'&&<button className="lumo-ai-draft" type="button" disabled={!!input.trim()||loading||clearing} onClick={()=>setInput(m.content)}>
                                      {fr?'Reprendre dans le brouillon':'Reuse in draft'}
                                    </button>}
                                </div>
                            ))}
                            {loading && !messages[messages.length - 1]?.content && (
                                <div style={{ alignSelf: 'flex-start', background: 'var(--bg-card)', border: '1px solid rgba(255,255,255,0.06)', padding: '12px 20px', borderRadius: '20px', display: 'flex', gap: '8px', alignItems: 'center' }}>
                                    <Loader2 size={16} className="animate-spin" color="#155E58" />
                                    <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 600 }}>Analyse en cours...</span>
                                </div>
                            )}
                        </div>

                        {!registerOnly&&<div style={{padding:'8px 16px',fontSize:'.72rem',color:'var(--text-muted)'}}>{fr?'Votre question et les agrégats de gestion peuvent être transmis au fournisseur IA configuré. Ne saisissez pas de données sensibles. Aucun ordre n’est exécuté.':'Your question and aggregate business data may be sent to the configured AI provider. Do not enter sensitive data. No actions are executed.'}</div>}
                        <div style={{padding:'4px 16px'}}>
                            <button type="button" className="lumo-ai-draft" aria-expanded={registerOpen} onClick={()=>setRegisterOpen(v=>!v)}><Database size={14} aria-hidden="true"/> {fr?'Registres en direct':'Live registers'}</button>
                            <button type="button" className="lumo-ai-draft" onClick={()=>setShowThreshold(true)} disabled={loading||clearing}><ShieldCheck size={14} aria-hidden="true"/> {fr?'Seuil d’alerte':'Alert threshold'}</button>
                        </div>
                        {registerOpen&&<form style={{padding:'6px 16px',display:'grid',gap:6}} onSubmit={e=>{
                            e.preventDefault();
                            const register=registers.find(r=>r.id===registerId);
                            if(register){setRegisterOpen(false);void send('/registre '+register.id+(filter.trim()?' '+filter.trim():''),register.label+(filter.trim()?' · '+filter.trim():''));}
                        }}>
                            {registerError?<span role="alert">{fr?'Registres indisponibles. Fermez puis ouvrez à nouveau.':'Registers unavailable. Close and reopen to retry.'}</span>:<>
                              <select className="premium-input" aria-label={fr?'Registre':'Register'} value={registerId} onChange={e=>{setRegisterId(e.target.value);setFilter('');}}>
                                  <option value="">{fr?'Choisir un registre':'Choose a register'}</option>
                                  {registers.map(r=><option key={r.id} value={r.id}>{r.label}</option>)}
                              </select>
                              <input className="premium-input" maxLength={80} type="text" value={filter} onChange={e=>setFilter(e.target.value)} aria-label={fr?'Filtre du registre':'Register filter'} placeholder={fr?'Nom ou #identifiant (facultatif)':'Name or #ID (optional)'}/>
                              <button className="btn-premium primary" type="submit" disabled={!registerId||loading||clearing||confirmClear}>{fr?'Consulter maintenant':'Read now'}</button>
                              <small>{fr?'Lecture directe de LUMO, sans envoi au fournisseur IA.':'Read directly from LUMO, without sending records to the AI provider.'}</small>
                            </>}
                        </form>}
                        {/* Input Area */}
                        {!registerOnly&&<form onSubmit={e=>{e.preventDefault();void send(input);}} style={{ padding: '16px', borderTop: '1px solid rgba(255,255,255,0.06)', display: 'flex', gap: '12px', backgroundColor: 'var(--bg-card)', flexShrink: 0 }}>
                            <input
                                type="text" maxLength={2000}
                                aria-label={fr?"Votre question":"Your question"} placeholder={fr?"Posez votre question...":"Ask a question..."}
                                value={input}
                                onChange={(e) => setInput(e.target.value)}
                                style={{ flex: 1, padding: '12px 16px', borderRadius: '14px', border: '1px solid rgba(255,255,255,0.1)', backgroundColor: 'var(--bg-card)', color: 'var(--text-main)', outline: 'none', fontSize: '0.9rem', fontWeight: 500 }}
                            />
                            <button
                                type="submit"
                                aria-label={fr?"Envoyer":"Send"}
                                disabled={loading || clearing || confirmClear || !input.trim()}
                                style={{ width: '44px', height: '44px', borderRadius: '14px', border: 'none', background: 'var(--grad-primary)', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: loading || !input.trim() ? 'not-allowed' : 'pointer', opacity: loading || !input.trim() ? 0.5 : 1, transition: 'all 0.2s', flexShrink: 0 }}
                            >
                                <Send size={18} />
                            </button>
                        </form>}
                    </motion.div>
                )}
            </AnimatePresence>

            <motion.button
                type="button"
                aria-label={fr?'Assistant LUMO':'LUMO assistant'}
                aria-expanded={isOpen}
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.9 }}
                onClick={() => {
                    setIsOpen(!isOpen);
                    if (!isOpen) setHasUnread(false);
                }}
                style={{
                    width: '64px', height: '64px', borderRadius: '22px',
                    background: 'var(--grad-primary)', color: 'white',
                    border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center',
                    cursor: 'pointer', boxShadow: '0 15px 30px -10px rgba(21, 94, 88, 0.6)',
                    position: 'relative'
                }}
            >
                {hasUnread && !isOpen && (
                    <div style={{
                        position: 'absolute', top: '-4px', right: '-4px',
                        width: '20px', height: '20px', backgroundColor: 'var(--danger)',
                        border: '3px solid white', borderRadius: '50%',
                        boxShadow: '0 0 10px rgba(239, 68, 68, 0.5)'
                    }}></div>
                )}
                {isOpen ? <X size={28} /> : <MessageSquare size={28} />}
            </motion.button>
            {showThreshold&&<ProductThresholdDialog close={()=>setShowThreshold(false)} fr={fr}/>}
            <Modal isOpen={confirmClear} onClose={()=>{if(!clearing)setConfirmClear(false)}} title={fr?'Effacer l’historique du chat ?':'Clear chat history?'} icon={Trash2} maxWidth="440px">
              <div className="lumo-ai-access-copy">
                <p>{fr?'Les questions et réponses enregistrées dans LUMO seront effacées. Les ventes, le stock et les autres données ne seront pas modifiés.':'Questions and replies stored in LUMO will be removed. Sales, stock and other records will not change.'}</p>
                {historyFeedback==='error'&&<p role="alert">{fr?'L’historique n’a pas été effacé. Réessayez.':'History was not cleared. Try again.'}</p>}
                <button type="button" className="btn-premium primary" disabled={clearing} onClick={()=>void clearHistory()}>{clearing?(fr?'Effacement…':'Clearing…'):(fr?'Effacer l’historique':'Clear history')}</button>
              </div>
            </Modal>
        </div>
    );
};

export default AIChat;
