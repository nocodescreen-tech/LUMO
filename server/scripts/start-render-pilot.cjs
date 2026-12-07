// Render demo only. Keep production startup in server.js unchanged.
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const express = require('express');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const headers = require('../middleware/backendHeaders');

const DB = 'lumo_staging_neon_pilot';
const EMAIL = 'demo@lumo.example.invalid';
const COOKIE = '__Host-lumo-pilot';
const TTL = 8 * 60 * 60;

function readConfig(env) {
  const invalid = () => { throw new Error('Le pilote exige une base Neon vide et dédiée, son URL Render HTTPS et trois secrets distincts.'); };
  let db, host;
  try { db = new URL(env.DATABASE_URL); host = new URL(env.RENDER_EXTERNAL_URL); } catch { return invalid(); }
  const secrets = [env.JWT_SECRET, env.LUMO_PILOT_GATE_PASSWORD, env.LUMO_PILOT_ACCOUNT_PASSWORD];
  const forbidden = /^(?:FIREBASE_|CLOUDINARY_|SMTP_|TWILIO_|RESEND_API_KEY$|OPENAI_API_KEY$|DEEPSEEK_API_KEY$|NVIDIA_API_KEY$|SENTRY_DSN$|REDIS_URL$)/;
  if (env.NODE_ENV !== 'production' || env.LUMO_DEPLOY_ENV !== 'staging'
      || env.LUMO_STAGING_DATABASE !== DB || env.LUMO_STAGING_CONFIRM !== DB
      || !['postgres:', 'postgresql:'].includes(db.protocol) || !db.hostname.endsWith('.neon.tech')
      || db.hostname.split('.')[0].endsWith('-pooler') || (db.port && db.port !== '5432')
      || !db.username || !db.password || db.pathname !== '/' + DB
      || host.protocol !== 'https:' || !host.hostname.endsWith('.onrender.com') || host.username || host.password
      || host.port || host.pathname !== '/' || host.search || host.hash
      || secrets.some(v => typeof v !== 'string' || Buffer.byteLength(v) < 32 || Buffer.byteLength(v) > 72)
      || new Set(secrets).size !== 3 || Object.keys(env).some(k => forbidden.test(k) && !!env[k])) return invalid();
  return { origin: host.origin, jwt: secrets[0], gate: secrets[1], password: secrets[2] };
}

const digest = value => crypto.createHash('sha256').update(value).digest();
const same = (a, b) => crypto.timingSafeEqual(digest(a), digest(b));
const signature = (jwt, timestamp) => crypto.createHmac('sha256', jwt).update('lumo-render-pilot:' + timestamp).digest('base64url');

function webPilot(cfg, { api, build, ready }) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(headers);
  app.use(cookieParser());
  app.use((_req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    res.set('X-Robots-Tag', 'noindex, nofollow');
    res.set('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: blob:; font-src 'self' data: https://fonts.gstatic.com; connect-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'");
    next();
  });
  app.get('/pilot-health', async (_req, res) => {
    try { await ready(); res.json({ ok: true, environment: 'pilot-fictif' }); }
    catch { res.status(503).json({ ok: false }); }
  });
  const form = (res, rejected = false) => res.status(rejected ? 401 : 200).type('html').send(
    '<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
    + '<title>LUMO · Pilote privé</title><body style="margin:10vh auto;padding:22px;max-width:480px;font:1rem system-ui;background:#f7f5f0;color:#231e1a">'
    + '<main><h1>LUMO · Pilote privé</h1><p>Espace de test. Données fictives uniquement.</p>'
    + (rejected ? '<p role="alert">Accès refusé.</p>' : '')
    + '<form method="post" action="/pilot-access"><label>Code du pilote <input required type="password" name="code" autocomplete="current-password" maxlength="80"></label> <button>Ouvrir</button></form></main></body></html>');
  app.get('/pilot-access', (_req, res) => form(res));
  app.post('/pilot-access', rateLimit({windowMs: 15 * 60 * 1000, max: 10}), express.urlencoded({extended:false, limit:'1kb', parameterLimit:2}), (req, res) => {
    if (req.get('origin') !== cfg.origin || typeof req.body?.code !== 'string' || !same(req.body.code, cfg.gate)) return form(res, true);
    const expires = String(Math.floor(Date.now()/1000) + TTL);
    return res.cookie(COOKIE, expires + '.' + signature(cfg.jwt, expires), {
      secure:true, httpOnly:true, sameSite:'strict', path:'/', maxAge:TTL*1000
    }).redirect(303, '/login');
  });
  app.use((req, res, next) => {
    const cookie = req.cookies[COOKIE];
    const match = typeof cookie === 'string' && /^(\d{10})\.([\w-]{43})$/.exec(cookie);
    if (match && Number(match[1]) > Math.floor(Date.now()/1000) && same(match[2], signature(cfg.jwt, match[1]))) return next();
    if (/^\/(api|socket\.io)(\/|$)/i.test(req.path) || !['GET','HEAD'].includes(req.method)) return res.status(401).json({message:'Pilote privé'});
    return res.redirect(303, '/pilot-access');
  });
  // Account provisioning and external integrations are outside the pilot.
  app.use((req, res, next) => {
    const pathname = req.path.toLowerCase().replace(/^\/api\/v1\//, '/api/').replace(/\/+$/, '');
    if (pathname.startsWith('/api/auth/') && !/^\/api\/auth\/(login|logout|refresh|profile)\/?$/.test(pathname)
        || /^\/api\/(contact|newsletter|ai|backup)(\/|$)/.test(pathname)
        || pathname === '/api/auth/profile' && !['GET','HEAD'].includes(req.method)) {
      return res.status(403).json({message:'Fonction désactivée dans le pilote de démonstration'});
    }
    if (/^\/(api|public)(\/|$)/i.test(req.path)) return api(req, res, next);
    next();
  });
  app.use(express.static(build, {index:false, redirect:false, dotfiles:'deny', etag:false}));
  app.get('*', (req, res) => req.accepts('html') && !path.extname(req.path)
    ? res.sendFile(path.join(build, 'index.html')) : res.sendStatus(404));
  return app;
}

async function initialize(cfg, {sequelize, models, bootstrap}) {
  await sequelize.authenticate();
  const [[{ name, tls, users, migrated }]] = await sequelize.query(`SELECT current_database() AS name,
      (SELECT ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid()) AS tls,
      to_regclass('public."Users"') IS NOT NULL AS users,
      to_regclass('public."LumoSchemaMigrations"') IS NOT NULL AS migrated`);
  if (name !== DB || !tls) throw new Error('Cible ou TLS incorrect : aucune initialisation.');
  if (!users && !migrated) {
    await bootstrap({apply:true});
    await sequelize.transaction(async transaction => {
      const owner = await models.User.create({ nom:'Démo LUMO', email:EMAIL, motDePasse:cfg.password, role:'admin',
        isVerified:true, isAdminValidated:true, entreprise:{nom:'Commerce Démo — données fictives',devise:'CDF',exchangeRate:2500},
        preferences:{pilotPreview:true,theme:'light',language:'fr',currency:'CDF',exchangeRate:2500,
          enabledModules:['products','pos','sales','cash','clients'],autoBackupEnabled:false} },{transaction});
      await models.Product.bulkCreate([
        {nom:'Cahier A5 (démo)',prix:7500,prixAchat:4000,devise:'CDF',stock:25,categorie:'Papeterie',userId:owner.id},
        {nom:'Gourde inox (démo)',prix:16,prixAchat:8,devise:'USD',stock:12,categorie:'Accessoires',userId:owner.id}
      ],{transaction});
    });
  }
  const owner = await models.User.findOne({where:{email:EMAIL,role:'admin',parentId:null}});
  if (owner?.preferences?.pilotPreview !== true) throw new Error('La base existante n’est pas reconnue comme pilote ; aucune modification.');
  if (!await owner.matchMotDePasse(cfg.password)) throw new Error('Le mot de passe du compte démo doit rester celui du premier démarrage.');
}

async function start() {
  const cfg = readConfig(process.env);
  const build = path.resolve(__dirname, '../../client/build');
  if (!fs.existsSync(path.join(build, 'index.html'))) throw new Error('Interface du pilote non construite.');
  Object.assign(process.env, {CLIENT_URL:cfg.origin,BACKEND_URL:cfg.origin,LUMO_ALLOWED_ORIGINS:cfg.origin,
    LUMO_AUTO_BACKUP:'false',LUMO_ALERT_CRON:'false',LUMO_PUBLIC_AI_ENABLED:'false',LUMO_PUBLIC_API_DOCS:'false'});
  const {sequelize} = require('../config/database');
  const models = require('../models');
  const {bootstrap} = require('../migrations/bootstrap-staging');
  await initialize(cfg, {sequelize, models, bootstrap});
  // Importing the API does not run the ordinary entrypoint or start cron jobs.
  const api = require('../server');
  webPilot(cfg, {api, build, ready:()=>sequelize.query('SELECT 1')}).listen(process.env.PORT || 10000, '0.0.0.0', () => {
    console.log('Pilote LUMO prêt : compte et catalogue fictifs, TLS PostgreSQL vérifié.');
  });
}

if (require.main === module) start().catch(() => {
  console.error('Démarrage du pilote refusé. Vérifier la configuration dédiée, la base et les secrets dans le tableau de bord.');
  process.exit(1);
});
module.exports = {readConfig, webPilot, initialize};
