// Render demo only. Keep production startup in server.js unchanged.
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const express = require('express');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const headers = require('../middleware/backendHeaders');

const DB = 'lumo_staging_neon_pilot';
const EMAIL = 'demo@lumo.example.com';
const LEGACY_EMAIL = 'demo@lumo.example.invalid';
const BAR_EMAIL = 'demo-bar@lumo.example.com';
const COOKIE = '__Host-lumo-pilot';
const FORM_COOKIE = '__Host-lumo-pilot-form';
const FORM_TTL = 30 * 60;
const cookieOptions = {secure:true,httpOnly:true,sameSite:'strict',path:'/'};
const TTL = 8 * 60 * 60;

function readConfig(env) {
  const invalid = pilotCode => { throw Object.assign(new Error('Configuration du pilote refusée.'),{pilotCode}); };
  if (env.NODE_ENV !== 'production' || env.LUMO_DEPLOY_ENV !== 'staging'
      || env.LUMO_STAGING_DATABASE !== DB || env.LUMO_STAGING_CONFIRM !== DB) invalid('PILOT_CONFIG_MODE');
  const rawDb = String(env.DATABASE_URL || '').trim();
  // Neon may copy a psql snippet, not the bare URI. Only extract a single
  // quoted PostgreSQL URI; never execute or interpolate the shell command.
  const wrapped = /^(?:psql[ 	]+)?(['"])(postgres(?:ql)?:\/\/[^\r\n]+)\1$/.exec(rawDb);
  let db, host;
  try { db = new URL(wrapped ? wrapped[2] : rawDb); } catch { return invalid('PILOT_CONFIG_DB_URI'); }
  if (!['postgres:', 'postgresql:'].includes(db.protocol) || !db.hostname.endsWith('.neon.tech')
      || (db.port && db.port !== '5432') || !db.username || !db.password || db.hash) invalid('PILOT_CONFIG_DB_URI');
  if (db.pathname !== '/' + DB) invalid('PILOT_CONFIG_DB_NAME');
  // Keep bootstrap on the direct server, even when the default Neon modal
  // provided the corresponding pooled hostname. No database/role is changed.
  const direct = db.hostname.replace(/^([^.]+)-pooler(?=\.)/, '$1');
  if (direct !== db.hostname) db.hostname = direct;
  try { host = new URL(env.RENDER_EXTERNAL_URL); } catch { return invalid('PILOT_CONFIG_RENDER_URL'); }
  if (host.protocol !== 'https:' || !host.hostname.endsWith('.onrender.com') || host.username || host.password
      || host.port || host.pathname !== '/' || host.search || host.hash) invalid('PILOT_CONFIG_RENDER_URL');
  const secrets = [env.JWT_SECRET, env.LUMO_PILOT_GATE_PASSWORD, env.LUMO_PILOT_ACCOUNT_PASSWORD];
  if (secrets.some(v => typeof v !== 'string' || Buffer.byteLength(v) < 32 || Buffer.byteLength(v) > 72)
      || new Set(secrets).size !== 3) invalid('PILOT_CONFIG_SECRETS');
  const barFlag=env.LUMO_PILOT_CREATE_BAR_DEMO;
  if (barFlag !== undefined && !['0','1'].includes(barFlag)) invalid('PILOT_CONFIG_BAR_DEMO');
  const barPassword=barFlag==='1' ? env.LUMO_PILOT_BAR_ACCOUNT_PASSWORD : undefined;
  if (barFlag==='1' && (typeof barPassword!=='string' || Buffer.byteLength(barPassword)<32
    || Buffer.byteLength(barPassword)>72 || secrets.includes(barPassword) || /^\$2[ab]\$/.test(barPassword))) invalid('PILOT_CONFIG_BAR_DEMO');
  const forbidden = /^(?:FIREBASE_|LUMO_R2_|LUMO_BACKUP_|CLOUDINARY_|SMTP_|TWILIO_|RESEND_API_KEY$|OPENAI_API_KEY$|DEEPSEEK_API_KEY$|NVIDIA_API_KEY$|SENTRY_DSN$|REDIS_URL$)/;
  if (Object.keys(env).some(k => forbidden.test(k) && !!env[k])) invalid('PILOT_CONFIG_PROVIDER');
  return { origin: host.origin, databaseUrl: db.toString(), jwt: secrets[0], gate: secrets[1], password: secrets[2], ...(barPassword?{barPassword}:{}) };
}

const digest = value => crypto.createHash('sha256').update(value).digest();
const same = (a, b) => crypto.timingSafeEqual(digest(a), digest(b));
const signature = (jwt, timestamp) => crypto.createHmac('sha256', jwt).update('lumo-render-pilot:' + timestamp).digest('base64url');

function webPilot(cfg, { api, build, ready, revision }) {
  const commit=typeof revision==='string'&&/^[a-f0-9]{40}$/.test(revision)?revision:null;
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
    try { await ready(); res.json({ ok: true, environment: 'pilot-fictif',...(commit?{commit}:{}) }); }
    catch { res.status(503).json({ ok: false }); }
  });
  const formSign = payload => crypto.createHmac('sha256', cfg.jwt).update('lumo-pilot-form:' + payload).digest('base64url');
  const form = (res, reason = '') => {
    const payload = String(Math.floor(Date.now()/1000) + FORM_TTL) + '.' + crypto.randomBytes(18).toString('base64url');
    const proof = payload + '.' + formSign(payload);
    const message = reason === 'code' ? 'Code du pilote incorrect.' :
      reason === 'form' ? 'Formulaire expiré. Réessayez sur cette page.' :
      reason === 'cookies' ? 'Le navigateur n’a pas conservé la session. Autorisez les cookies de ce site et ouvrez-le directement dans Chrome.' : '';
    return res.set('Referrer-Policy','same-origin').cookie(FORM_COOKIE,proof,{...cookieOptions,maxAge:FORM_TTL*1000})
      .status(reason && reason!=='cookies' ? 401 : 200).type('html').send(
        '<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'
        + '<title>LUMO · Pilote privé</title><body style="margin:10vh auto;padding:22px;max-width:480px;font:1rem system-ui;background:#f7f5f0;color:#231e1a">'
        + '<main><h1>LUMO · Pilote privé</h1><p>Espace de test. Données fictives uniquement.</p>'
        + (message ? '<p role="alert">' + message + '</p>' : '')
        + '<form method="post" action="/pilot-access"><input type="hidden" name="proof" value="' + proof
        + '"><label>Code du pilote <input required type="password" name="code" autocomplete="current-password" maxlength="80"></label> <button>Ouvrir</button></form></main></body></html>');
  };
  app.get('/pilot-access', (req, res) => form(res,req.query.session==='required'?'cookies':''));
  app.post('/pilot-access', rateLimit({windowMs: 15 * 60 * 1000, max: 10}), express.urlencoded({extended:false, limit:'1kb', parameterLimit:2}), (req, res) => {
    const origin=req.get('origin'), fetchSite=req.get('sec-fetch-site');
    const {proof,code}=req.body || {};
    const match=typeof proof==='string' && /^(\d{10}\.[\w-]{24})\.([\w-]{43})$/.exec(proof);
    const returned=req.cookies[FORM_COOKIE];
    // The signed form is always required. Trust browser-enforced same-origin
    // signals when the short-lived form cookie was lost; only use the cookie
    // as a fallback for clients with neither usable origin nor Fetch Metadata.
    const sameOrigin = origin===cfg.origin || fetchSite==='same-origin';
    const cookieMatches = !!match && typeof returned==='string' && same(returned,proof);
    if ((origin && origin!=='null' && origin!==cfg.origin) || fetchSite==='cross-site'
        || !match || Number(match[1].split('.')[0])<=Math.floor(Date.now()/1000)
        || (!sameOrigin && !cookieMatches) || !same(match[2],formSign(match[1]))) return form(res,'form');
    if (typeof code!=='string' || !same(code.trim(),cfg.gate)) return form(res,'code');
    const expires = String(Math.floor(Date.now()/1000) + TTL);
    return res.clearCookie(FORM_COOKIE,cookieOptions)
      .cookie(COOKIE, expires + '.' + signature(cfg.jwt, expires), {...cookieOptions,sameSite:'lax',maxAge:TTL*1000})
      .redirect(303, '/login?pilot=opened');
  });
  app.use((req, res, next) => {
    const cookie = req.cookies[COOKIE];
    const match = typeof cookie === 'string' && /^(\d{10})\.([\w-]{43})$/.exec(cookie);
    if (match && Number(match[1]) > Math.floor(Date.now()/1000) && same(match[2], signature(cfg.jwt, match[1]))) return next();
    if (/^\/(api|socket\.io)(\/|$)/i.test(req.path) || !['GET','HEAD'].includes(req.method)) return res.status(401).json({message:'Pilote privé'});
    return res.redirect(303, req.path==='/login'&&req.query.pilot==='opened' ? '/pilot-access?session=required' : '/pilot-access');
  });
  // Account provisioning and external integrations are outside the pilot.
  app.use((req, res, next) => {
    const pathname = req.path.toLowerCase().replace(/^\/api\/v1\//, '/api/').replace(/\/+$/, '');
    if (pathname.startsWith('/api/auth/') && !/^\/api\/auth\/(login|logout|refresh|profile)\/?$/.test(pathname) && !(req.method==='GET'&&pathname==='/api/auth/sessions') && !(req.method==='DELETE'&&/^\/api\/auth\/sessions\/(others|[a-f0-9]{64})$/.test(pathname))
        || /^\/api\/(contact|newsletter|ai|backup)(\/|$)/.test(pathname)
        || pathname === '/api/auth/profile' && !['GET','HEAD'].includes(req.method)) {
      return res.status(403).json({code:'PILOT_FEATURE_DISABLED',message:'Fonction désactivée dans le pilote de démonstration'});
    }
    if (/^\/(api|public)(\/|$)/i.test(req.path)) return api(req, res, next);
    next();
  });
  app.use(express.static(build, {index:false, redirect:false, dotfiles:'deny', etag:false}));
  app.get('*', (req, res) => req.accepts('html') && !path.extname(req.path)
    ? res.sendFile(path.join(build, 'index.html')) : res.sendStatus(404));
  return app;
}

async function verifyNeonTarget(sequelize) {
  const connection = await sequelize.connectionManager.getConnection({type:'SELECT',useMaster:true});
  try {
    // Neon terminates client TLS at its proxy. pg_stat_ssl can describe only the
    // internal proxy-to-worker hop; inspect the actual Node PostgreSQL socket.
    const socket = connection.connection?.stream;
    if (socket?.encrypted !== true || socket.authorized !== true || !['TLSv1.2','TLSv1.3'].includes(socket.getProtocol?.())) {
      throw Object.assign(new Error('Connexion TLS PostgreSQL non authentifiée.'),{pilotCode:'PILOT_DB_TLS'});
    }
    const {rows:[target]} = await connection.query(`SELECT current_database() AS name,
      to_regclass('public."Users"') IS NOT NULL AS users,
      to_regclass('public."LumoSchemaMigrations"') IS NOT NULL AS migrated`);
    if (target?.name !== DB) throw Object.assign(new Error('Cible PostgreSQL incorrecte.'),{pilotCode:'PILOT_DB_NAME'});
    return target;
  } finally {
    await sequelize.connectionManager.releaseConnection(connection);
  }
}

// Existing databases are never upgraded at startup. Reject a stale, partial or
// mismatched schema before any business request is served. The migration runner
// remains a separate operation after a verified backup and maintenance window.
function expectedPilotMigrations() {
  const dir=path.resolve(__dirname,'../migrations');
  return fs.readdirSync(dir).filter(name=>/^\d+.*\.sql$/.test(name)).sort().map(name=>({
    name,checksum:crypto.createHash('sha256').update(fs.readFileSync(path.join(dir,name))).digest('hex')
  }));
}
const barTables=['BarTables','BarTickets','BarEvents','BarBottles','BarLiquidMovements','BarRecipes','BarRecipeRevisions'];
const barTriggers={bar_bottle_guard:'BarBottles',bar_event_immutable:'BarEvents',bar_liquid_movement_immutable:'BarLiquidMovements',bar_recipe_guard:'BarRecipes',bar_recipe_revision_immutable:'BarRecipeRevisions',bar_ticket_guard:'BarTickets',bar_virtual_product_guard:'Products',lumo_business_type_immutable:'Users'};
function migrationMismatch() {
  return Object.assign(new Error('Schéma du pilote non conforme. Migration séparée et sauvegarde vérifiée requises.'),{pilotCode:'PILOT_DB_SCHEMA'});
}
async function verifyPilotSchema(sequelize, expected=expectedPilotMigrations()) {
  const [rows]=await sequelize.query('SELECT name,checksum FROM public."LumoSchemaMigrations" ORDER BY name');
  if(rows.length!==expected.length||expected.some((item,index)=>item.name!==rows[index]?.name||item.checksum!==rows[index]?.checksum))throw migrationMismatch();
  const [relations]=await sequelize.query(`SELECT c.relname AS name FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relkind='r' AND c.relname IN (:tables)`,{replacements:{tables:barTables}});
  const [guards]=await sequelize.query(`SELECT t.tgname AS name,c.relname AS relation FROM pg_catalog.pg_trigger t
    JOIN pg_catalog.pg_class c ON c.oid=t.tgrelid
    JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND NOT t.tgisinternal
      AND t.tgenabled IN ('O','A') AND t.tgname IN (:triggers)`,{replacements:{triggers:Object.keys(barTriggers)}});
  if(barTables.some(name=>!relations.some(row=>row.name===name))||Object.entries(barTriggers).some(([name,relation])=>!guards.some(row=>row.name===name&&row.relation===relation)))throw migrationMismatch();
}
async function initialize(cfg, {sequelize, models, bootstrap, initializeWorkspace}) {
  const {users,migrated} = await verifyNeonTarget(sequelize);
  if (users!==migrated) throw migrationMismatch();
  if (!users && !migrated) {
    await bootstrap({apply:true});
    await verifyPilotSchema(sequelize);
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
  } else {
    await verifyPilotSchema(sequelize);
  }
  await ensureDemoIdentity(sequelize, models.User, cfg.password);
  // Explicit, separate provisioning; never convert an existing merchant.
  if (cfg.barPassword) await ensureBarDemoIdentity(sequelize, models.User, cfg.barPassword, initializeWorkspace);

}

async function ensureDemoIdentity(sequelize, User, password) {
  return sequelize.transaction(async transaction=>{
    const select = (email)=>User.findOne({where:{email,role:'admin',parentId:null},transaction,lock:transaction.LOCK.UPDATE});
    const owner=await select(EMAIL) || await select(LEGACY_EMAIL);
    if (owner?.preferences?.pilotPreview !== true) throw new Error('La base existante n’est pas reconnue comme pilote ; aucune modification.');
    if (!await owner.matchMotDePasse(password)) throw new Error('Le mot de passe du compte démo doit rester celui du premier démarrage.');
    // Upgrade only the dedicated synthetic owner. All linked records keep the same owner ID.
    if (owner.email===LEGACY_EMAIL) await owner.update({email:EMAIL},{transaction,fields:['email']});
    return owner.id;
  });
}

async function ensureBarDemoIdentity(sequelize, User, password, initializeWorkspace) {
  if (typeof initializeWorkspace !== 'function') throw new Error('Initialisation de l’espace Bar indisponible.');
  const mismatch = () => Object.assign(new Error('Identité du compte Bar incompatible ; aucune conversion ni réinitialisation.'),{pilotCode:'PILOT_BAR_IDENTITY'});
  return sequelize.transaction(async transaction=>{
    // Serialize concurrent startup attempts within the isolated pilot DB.
    await sequelize.query("SELECT pg_advisory_xact_lock(783106381)",{transaction});
    const owner=await User.findOne({where:{email:BAR_EMAIL},transaction,lock:transaction.LOCK.UPDATE});
    if (owner) {
      if (owner.role!=='admin' || owner.parentId!==null || owner.typeActivite!=='bar'
          || owner.preferences?.pilotPreview!==true || owner.preferences?.pilotBarDemo!==true
          || owner.isVerified!==true || owner.isAdminValidated!==true || owner.isSuspended
          || !await owner.matchMotDePasse(password)) throw mismatch();
      return owner.id;
    }
    const created=await User.create({
      nom:'Démo Bar LUMO',email:BAR_EMAIL,motDePasse:password,role:'admin',parentId:null,typeActivite:'bar',
      isVerified:true,isAdminValidated:true,entreprise:{nom:'Bar Démo — données fictives',devise:'CDF',exchangeRate:2500},
      preferences:{pilotPreview:true,pilotBarDemo:true,theme:'light',language:'fr',currency:'CDF',exchangeRate:2500,autoBackupEnabled:false}
    },{transaction});
    await initializeWorkspace(created.id,transaction,'bar');
    return created.id;
  });
}

async function start() {
  const cfg = readConfig(process.env);
  const build = path.resolve(__dirname, '../../client/build');
  if (!fs.existsSync(path.join(build, 'index.html'))) throw new Error('Interface du pilote non construite.');
  Object.assign(process.env, {DATABASE_URL:cfg.databaseUrl,CLIENT_URL:cfg.origin,BACKEND_URL:cfg.origin,LUMO_ALLOWED_ORIGINS:cfg.origin,
    LUMO_AUTO_BACKUP:'false',LUMO_ALERT_CRON:'false',LUMO_PUBLIC_AI_ENABLED:'false',LUMO_PUBLIC_API_DOCS:'false'});
  const {sequelize} = require('../config/database');
  const models = require('../models');
  const {bootstrap} = require('../migrations/bootstrap-staging');
  await initialize(cfg, {sequelize, models, bootstrap, initializeWorkspace:require('../utils/workspaceModules').initialize});
  // Importing the API does not run the ordinary entrypoint or start cron jobs.
  const api = require('../server');
  webPilot(cfg, {api, build, ready:()=>verifyPilotSchema(sequelize),revision:process.env.RENDER_GIT_COMMIT}).listen(process.env.PORT || 10000, '0.0.0.0', () => {
    console.log('Pilote LUMO prêt : compte et catalogue fictifs, TLS PostgreSQL vérifié.');
  });
}

if (require.main === module) start().catch(error => {
  const known = new Set(['PILOT_CONFIG_MODE','PILOT_CONFIG_DB_URI','PILOT_CONFIG_DB_NAME','PILOT_CONFIG_RENDER_URL',
    'PILOT_CONFIG_SECRETS','PILOT_CONFIG_BAR_DEMO','PILOT_BAR_IDENTITY','PILOT_CONFIG_PROVIDER','PILOT_DB_TLS','PILOT_DB_NAME','PILOT_DB_SCHEMA','ENOTFOUND','EAI_AGAIN','ETIMEDOUT',
    'ECONNREFUSED','28P01','3D000','ERR_TLS_CERT_ALTNAME_INVALID','UNABLE_TO_VERIFY_LEAF_SIGNATURE']);
  const code = [error?.pilotCode,error?.code,error?.parent?.code,error?.original?.code].find(value=>known.has(value));
  console.error('Démarrage du pilote refusé ['+(code || 'PILOT_STARTUP')+']. Vérifier la configuration dédiée dans Render.');
  process.exit(1);
});
module.exports = {readConfig, webPilot, initialize, verifyNeonTarget, ensureDemoIdentity, ensureBarDemoIdentity, verifyPilotSchema, expectedPilotMigrations};
