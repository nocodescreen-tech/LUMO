import AuthFrame, { PasswordField, CodeField } from './AuthFrame';
import React, { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuthStore } from '../../store/useAuthStore';
import { ArrowRight, AlertCircle, FlaskConical, Lock } from 'lucide-react';
import api from '../../api/axios';
import { useTranslation } from '../../hooks/useTranslation';

const pilot = import.meta.env.VITE_LUMO_PILOT === '1';
type Issue = 'email' | 'password' | 'credentials' | 'unavailable' | 'rate' | 'expired' | 'code';

const Login = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { language, setAuth } = useAuthStore();
  const { t } = useTranslation();
  const fr = language !== 'en';
  const tr = (a: string, b: string) => fr ? a : b;
  const [loading, setLoading] = useState(false);
  const [email, setEmail] = useState(pilot ? 'demo@lumo.example.com' : '');
  const [password, setPassword] = useState('');
  const [issue, setIssue] = useState<Issue | null>(null);
  const [step, setStep] = useState<'credentials' | '2fa'>('credentials');
  const [twoFAUserId, setTwoFAUserId] = useState<number | null>(null);
  const [twoFACode, setTwoFACode] = useState('');
  const [challenge, setChallenge] = useState('');

  React.useEffect(() => {
    if (new URLSearchParams(location.search).get('expired') === 'true') setIssue('expired');
  }, [location.search]);

  const message: Record<Issue, [string, string]> = {
    email: [tr('Vérifiez l’adresse e-mail', 'Check your email address'),
      tr('Saisissez une adresse e-mail complète, par exemple nom@exemple.com.', 'Enter a complete email address, such as name@example.com.')],
    password: [tr('Mot de passe manquant', 'Password required'), tr('Saisissez votre mot de passe.', 'Enter your password.')],
    credentials: [tr('Connexion refusée', 'Sign-in denied'), pilot
      ? tr('Vérifiez l’adresse démo et le mot de passe du compte, pas le code d’accès au pilote.', 'Check the demo email and account password, not the pilot access code.')
      : tr('Vérifiez votre adresse e-mail et votre mot de passe.', 'Check your email address and password.')],
    unavailable: [tr('Connexion indisponible', 'Unable to connect'), tr('Vérifiez votre connexion et réessayez dans un instant.', 'Check your connection and try again shortly.')],
    rate: [tr('Trop de tentatives', 'Too many attempts'), tr('Attendez quelques minutes avant de réessayer.', 'Wait a few minutes before trying again.')],
    expired: [tr('Session terminée', 'Session ended'), tr('Reconnectez-vous pour retrouver votre espace.', 'Sign in again to return to your workspace.')],
    code: [tr('Code non accepté', 'Code not accepted'), tr('Vérifiez le code à six chiffres ou générez un nouveau code dans votre application.', 'Check the six-digit code or generate a fresh code in your app.')],
  };

  const complete = (data: any) => {
    setAuth({
      id:data.id, nom:data.nom, email:data.email, role:data.role, avatar:data.avatar,
      telephone:data.telephone, typeActivite:data.typeActivite, entreprise:data.entreprise,
      preferences:data.preferences, twoFactorEnabled:data.twoFactorEnabled, permissions:data.permissions,
    } as any, data.token, data.refreshToken);
    navigate('/');
  };

  const fail = (error: unknown, fallback: Issue) => {
    const status = (error as { response?: {status?: number} } | null)?.response?.status;
    setIssue(status === 429 ? 'rate' : status && status >= 400 && status < 500 ? fallback : 'unavailable');
  };

  const handleLogin = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (loading) return;
    const field = e.currentTarget.elements.namedItem('email') as HTMLInputElement | null;
    if (!email.trim() || field?.validity.typeMismatch) { setIssue('email'); field?.focus(); return; }
    if (!password) { setIssue('password'); e.currentTarget.querySelector<HTMLInputElement>('.ac-password input')?.focus(); return; }
    setIssue(null);
    setLoading(true);
    try {
      const { data } = await api.post('/auth/login', { email:email.trim(), motDePasse:password });
      if (data.requires2FA) {
        setTwoFAUserId(data.userId);
        setChallenge(data.challenge);
        setStep('2fa');
      } else {
        complete(data);
      }
    } catch (error) { fail(error,'credentials'); }
    finally { setLoading(false); }
  };

  const handle2FA = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading || twoFACode.length !== 6) return;
    setIssue(null);
    setLoading(true);
    try {
      const { data } = await api.post('/auth/2fa/verify', { userId:twoFAUserId, code:twoFACode, challenge });
      complete(data);
    } catch (error) { fail(error,'code'); }
    finally { setLoading(false); }
  };

  const alert = issue && <div className="ac-login-alert lumo-feedback-enter" id="login-feedback" role={issue==='expired'?'status':'alert'}>
    <div className="ac-login-alert-title"><AlertCircle size={17} aria-hidden="true"/><strong>{message[issue][0]}</strong></div><p>{message[issue][1]}</p>
  </div>;

  return <AuthFrame login title={step==='2fa'?tr('Vérifiez votre identité','Verify your identity'):tr('Connexion à LUMO','Sign in to LUMO')}
    description={step==='2fa'?t('code2FASent'):tr('Retrouvez vos ventes, votre stock et votre caisse.','Access your sales, inventory and checkout.')} back="/">
    {pilot && <div className="ac-pilot-hint"><FlaskConical size={17} aria-hidden="true"/><span><strong>{tr('Espace de démonstration','Demo workspace')}</strong>{tr('Données fictives uniquement.','Synthetic data only.')}</span></div>}
    {step==='credentials'?<form onSubmit={handleLogin} className="ac-form ac-login-form" noValidate>
      {alert}
      <label htmlFor="login-email">{tr('Adresse e-mail','Email address')}<input id="login-email" name="email" type="email" autoComplete="username"
        autoCapitalize="none" spellCheck={false} required maxLength={254} value={email}
        aria-invalid={issue==='email'||undefined} aria-describedby={issue==='email'?'login-feedback':undefined}
        onChange={e=>{setEmail(e.target.value);setIssue(null)}}/></label>
      <PasswordField label={tr('Mot de passe','Password')} value={password} onChange={v=>{setPassword(v);setIssue(null)}}
        autoComplete="current-password" invalid={issue==='password'} describedBy={issue==='password'?'login-feedback':undefined}/>
      {!pilot && <Link className="ac-link" to="/forgot-password">{tr('Mot de passe oublié ?','Forgot password?')}</Link>}
      <button type="submit" className="ac-primary" disabled={loading} aria-busy={loading}>{loading?t('loginLoading'):tr('Se connecter','Sign in')}<ArrowRight size={18} aria-hidden="true"/></button>
      {pilot?<p className="ac-login-help"><Lock size={15} aria-hidden="true"/>{tr('Utilisez le mot de passe du compte démo.','Use the demo account password.')}</p>
        :<p className="ac-foot">{tr('Nouveau sur LUMO ?','New to LUMO?')} <Link to="/register">{tr('Créer un compte','Create an account')}</Link></p>}
    </form>:<form className="ac-form ac-login-form" onSubmit={handle2FA}>
      {alert}
      <CodeField value={twoFACode} onChange={v=>{setTwoFACode(v);setIssue(null)}}/>
      <button className="ac-primary" disabled={loading||twoFACode.length!==6}>{loading?t('verifyLoading'):tr('Vérifier le code','Verify code')}<ArrowRight size={18} aria-hidden="true"/></button>
      <button type="button" className="ac-secondary" disabled={loading}
        onClick={()=>{setStep('credentials');setTwoFACode('');setChallenge('');setTwoFAUserId(null);setIssue(null)}}>{tr('Retour à la connexion','Back to sign in')}</button>
    </form>}
  </AuthFrame>;
};
export default Login;
