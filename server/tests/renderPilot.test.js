const {mkdtempSync, writeFileSync, rmSync} = require('node:fs');
const {tmpdir} = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const request = require('supertest');
const {readConfig, webPilot, initialize, verifyNeonTarget} = require('../scripts/start-render-pilot.cjs');

const env = {
  NODE_ENV:'production', LUMO_DEPLOY_ENV:'staging', LUMO_STAGING_DATABASE:'lumo_staging_neon_pilot',
  LUMO_STAGING_CONFIRM:'lumo_staging_neon_pilot', RENDER_EXTERNAL_URL:'https://lumo-test.onrender.com',
  DATABASE_URL:'postgresql://fixture:unused@ep-demo.aws.neon.tech/lumo_staging_neon_pilot',
  JWT_SECRET:crypto.randomBytes(32).toString('hex'),
  LUMO_PILOT_GATE_PASSWORD:crypto.randomBytes(32).toString('hex'),
  LUMO_PILOT_ACCOUNT_PASSWORD:crypto.randomBytes(32).toString('hex')
};
const cfg = readConfig(env);
const root = mkdtempSync(path.join(tmpdir(), 'lumo-render-test-'));
const api=jest.fn((_req,res)=>res.json({synthetic:true}));
writeFileSync(path.join(root,'index.html'),'Pilot fixture');
afterAll(()=>rmSync(root,{force:true,recursive:true}));

test.each([
  {DATABASE_URL:'postgresql://fixture:unused@ep-demo.aws.neon.tech/neondb'},
  {DATABASE_URL:'postgresql://fixture:unused@db.railway.internal/lumo_staging_neon_pilot'},
  {RENDER_EXTERNAL_URL:'https://production.example.invalid'}, {FIREBASE_SERVICE_ACCOUNT:'fixture'},
  {LUMO_STAGING_CONFIRM:'wrong'}, {LUMO_PILOT_ACCOUNT_PASSWORD:env.JWT_SECRET}
])('refuses a non-dedicated target or unsafe configuration (%#)', changes=>{
  expect(()=>readConfig({...env,...changes})).toThrow();
});

test('normalizes a copied Neon psql snippet and pooled hostname without executing it',()=>{
  const databaseUrl='postgresql://fixture:unused@ep-demo.aws.neon.tech/lumo_staging_neon_pilot?sslmode=require';
  const pooled=databaseUrl.replace('ep-demo.', 'ep-demo-pooler.');
  expect(readConfig({...env,DATABASE_URL:pooled}).databaseUrl).toBe(databaseUrl);
  expect(readConfig({...env,DATABASE_URL:"psql '" + pooled + "'"}).databaseUrl).toBe(databaseUrl);
  expect(()=>readConfig({...env,DATABASE_URL:"psql '" + pooled + "'; echo injected"})).toThrow();
});

test.each([
  [{DATABASE_URL:'not-a-url'},'PILOT_CONFIG_DB_URI'],
  [{DATABASE_URL:env.DATABASE_URL.replace('lumo_staging_neon_pilot','other')},'PILOT_CONFIG_DB_NAME'],
  [{RENDER_EXTERNAL_URL:''},'PILOT_CONFIG_RENDER_URL'],
  [{JWT_SECRET:''},'PILOT_CONFIG_SECRETS'],
  [{CLOUDINARY_API_SECRET:'fixture'},'PILOT_CONFIG_PROVIDER'],
  [{LUMO_DEPLOY_ENV:'production'},'PILOT_CONFIG_MODE']
])('gives a field-level error code without exposing the value (%#)',(change,code)=>{
  try { readConfig({...env,...change}); throw new Error('configuration should have failed'); }
  catch(error) { expect(error.pilotCode).toBe(code); }
});

async function getForm(app) {
  const r=await request(app).get('/pilot-access');
  return { proof:r.text.match(/name="proof" value="([^"]+)"/)[1], cookie:r.headers['set-cookie'][0].split(';')[0], headers:r.headers };
}
test('only health is public; real form route keeps API headers intact',async()=>{
  const app=webPilot(cfg,{api,build:root,ready:async()=>{}});
  expect((await request(app).get('/pilot-health')).body.environment).toBe('pilot-fictif');
  expect((await request(app).get('/pos')).headers.location).toBe('/pilot-access');
  expect((await request(app).get('/api/sales')).status).toBe(401);
  const {proof,cookie,headers}=await getForm(app);
  expect(headers['referrer-policy']).toBe('same-origin');
  const submit=(origin,securedFormProof=proof,formCookie=cookie,code=cfg.gate)=>request(app)
    .post('/pilot-access').set('Origin',origin).set('Cookie',formCookie).type('form').send({proof:securedFormProof,code});
  expect((await submit('https://other.example.invalid')).text).toContain('Formulaire expiré');
  expect((await submit('null','invalid')).status).toBe(401);
  expect((await submit('null',proof,cookie+'x')).status).toBe(401);
  expect((await submit('null',proof,cookie,'mot-de-passe-fictif-invalide')).text).toContain('Code du pilote incorrect');
  const r=await submit('null',proof,cookie,' '+cfg.gate+' ');
  expect(r.status).toBe(303);
  expect(r.headers.location).toBe('/login?pilot=opened');
  const session=r.headers['set-cookie'].find(v=>v.startsWith('__Host-lumo-pilot='));
  expect(session).toMatch(/HttpOnly; Secure; SameSite=Lax/);
  const loginCookie=session.split(';')[0];
  expect((await request(app).get('/pos').set('Cookie',loginCookie)).text).toBe('Pilot fixture');
  expect((await request(app).get('/api/sales').set('Cookie',loginCookie).set('Authorization','Bearer fixture')).body.synthetic).toBe(true);
  expect(api.mock.calls[0][0].get('Authorization')).toBe('Bearer fixture');
  expect((await request(app).post('/api/v1/auth/register').set('Cookie',loginCookie)).status).toBe(403);
  expect((await request(app).post('/api/auth/profile/').set('Cookie',loginCookie)).status).toBe(403);
  expect((await request(app).get('/api/auth/sessions')).status).toBe(401);
  expect((await request(app).get('/api/auth/sessions').set('Cookie',loginCookie)).body.synthetic).toBe(true);
  expect((await request(app).delete('/api/auth/sessions/others').set('Cookie',loginCookie)).body.synthetic).toBe(true);
  expect((await request(app).post('/api/auth/sessions').set('Cookie',loginCookie)).status).toBe(403);
  const backups=await request(app).get('/api/backup/history').set('Cookie',loginCookie);
  expect(backups.status).toBe(403);
  expect(backups.body.code).toBe('PILOT_FEATURE_DISABLED');
  for(const route of ['/api/backup/schedule','/api/v1/backup/schedule']){
   const response=await request(app).put(route).set('Cookie',loginCookie).send({enabled:true,time:'20:00'});
   expect(response.status).toBe(403);
   expect(response.body.code).toBe('PILOT_FEATURE_DISABLED');
  }

  expect((await request(app).get('/api/sales').set('Cookie',loginCookie+'x')).status).toBe(401);
});

test('accepts a fresh signed same-origin form without a form cookie, and diagnoses a missing session',async()=>{
  const app=webPilot(cfg,{api,build:root,ready:async()=>{}});
  const {proof}=await getForm(app);
  const submit=(origin,site,form=proof)=>request(app).post('/pilot-access').set('Origin',origin)
    .set('Sec-Fetch-Site',site).type('form').send({proof:form,code:cfg.gate});
  expect((await submit(cfg.origin,'same-origin')).status).toBe(303);
  expect((await submit('null','same-origin')).status).toBe(303);
  expect((await submit('null','cross-site')).status).toBe(401);
  expect((await submit('https://other.example.invalid','same-origin')).status).toBe(401);
  expect((await submit(cfg.origin,'same-origin',proof.slice(0,-1)+(proof.endsWith('a')?'b':'a'))).status).toBe(401);
  const missed=await request(app).get('/login?pilot=opened');
  expect(missed.headers.location).toBe('/pilot-access?session=required');
  expect((await request(app).get(missed.headers.location)).text).toContain('Autorisez les cookies de ce site');
});
function fixtureSocket(overrides={}, name='lumo_staging_neon_pilot') {
  const client={connection:{stream:{encrypted:true,authorized:true,getProtocol:()=> 'TLSv1.3',...overrides}},
    query:jest.fn().mockResolvedValue({rows:[{name,users:false,migrated:false}]})};
  const releaseConnection=jest.fn().mockResolvedValue(undefined);
  const sequelize={connectionManager:{getConnection:jest.fn().mockResolvedValue(client),releaseConnection}};
  return {client,sequelize,releaseConnection};
}

test('verifies the real client socket rather than the internal proxy hop',async()=>{
  const {client,sequelize,releaseConnection}=fixtureSocket();
  await expect(verifyNeonTarget(sequelize)).resolves.toEqual({name:'lumo_staging_neon_pilot',users:false,migrated:false});
  expect(client.query.mock.calls[0][0]).not.toContain('pg_stat_ssl');
  expect(releaseConnection).toHaveBeenCalledWith(client);
});

test.each([{encrypted:false},{authorized:false},{getProtocol:()=> 'TLSv1.1'}])(
  'never initializes on an insecure client socket (%#)',async overrides=>{
  const bootstrap=jest.fn();
  const {client,sequelize,releaseConnection}=fixtureSocket(overrides);
  await expect(initialize(cfg,{sequelize,models:{},bootstrap})).rejects.toThrow('TLS');
  expect(client.query).not.toHaveBeenCalled();
  expect(bootstrap).not.toHaveBeenCalled();
  expect(releaseConnection).toHaveBeenCalledWith(client);
});

test('never initializes the wrong database even over authenticated TLS',async()=>{
  const {sequelize}=fixtureSocket({},'wrong-database');
  const bootstrap=jest.fn();
  await expect(initialize(cfg,{sequelize,models:{},bootstrap})).rejects.toThrow('Cible');
  expect(bootstrap).not.toHaveBeenCalled();
});

test('demo address passes the unchanged login validator, while the old address did not',()=>{
  const {validateLogin}=require('../middleware/validators');
  expect(validateLogin({email:'demo@lumo.example.com',motDePasse:'synthetic'}).error).toBeUndefined();
  expect(validateLogin({email:'demo@lumo.example.invalid',motDePasse:'synthetic'}).error).toBeDefined();
});

test('migrates only the synthetic owner and keeps the original password and identifier',async()=>{
  const {ensureDemoIdentity}=require('../scripts/start-render-pilot.cjs');
  const transaction={LOCK:{UPDATE:'UPDATE'}};
  const sequelize={transaction:fn=>fn(transaction)};
  const owner={id:27,email:'demo@lumo.example.invalid',preferences:{pilotPreview:true},
    matchMotDePasse:jest.fn().mockResolvedValue(true),update:jest.fn()};
  const User={findOne:jest.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(owner)};
  await expect(ensureDemoIdentity(sequelize,User,'synthetic')).resolves.toBe(27);
  expect(owner.update).toHaveBeenCalledWith({email:'demo@lumo.example.com'},{transaction,fields:['email']});
  owner.update.mockClear();owner.preferences={};
  User.findOne.mockResolvedValue(owner);
  await expect(ensureDemoIdentity(sequelize,User,'synthetic')).rejects.toThrow('pas reconnue');
  expect(owner.update).not.toHaveBeenCalled();
});

test('health returns a safe deployment revision only; R2 and backup keys remain forbidden',async()=>{
  const get=revision=>request(webPilot(cfg,{api,build:root,revision,ready:async()=>{}})).get('/pilot-health');
  const commit='a'.repeat(40);
  expect((await get(commit)).body).toEqual({ok:true,environment:'pilot-fictif',commit});
  expect((await get('secret-fixture')).body).toEqual({ok:true,environment:'pilot-fictif'});
  expect(()=>readConfig({...env,LUMO_R2_SECRET_ACCESS_KEY:'fixture'})).toThrow();
  expect(()=>readConfig({...env,LUMO_BACKUP_KEY_HEX:'fixture'})).toThrow();
});

// The hosted pilot must fail closed if a build is deployed ahead of its schema.
const {verifyPilotSchema,expectedPilotMigrations}=require('../scripts/start-render-pilot.cjs');
const tableNames=['BarTables','BarTickets','BarEvents','BarBottles','BarLiquidMovements','BarRecipes','BarRecipeRevisions'];
const triggerMap={bar_bottle_guard:'BarBottles',bar_event_immutable:'BarEvents',bar_liquid_movement_immutable:'BarLiquidMovements',bar_recipe_guard:'BarRecipes',bar_recipe_revision_immutable:'BarRecipeRevisions',bar_ticket_guard:'BarTickets',bar_virtual_product_guard:'Products',lumo_business_type_immutable:'Users'};
const triggerNames=Object.keys(triggerMap);
function schemaFixture({rows=expectedPilotMigrations(), tables=tableNames, triggers=triggerNames,wrongRelation=false}={}){
  return {query:jest.fn().mockResolvedValueOnce([rows])
    .mockResolvedValueOnce([tables.map(name=>({name}))])
    .mockResolvedValueOnce([triggers.map(name=>({name,relation:wrongRelation?'WrongTable':triggerMap[name]}))])};
}
test('accepts the exact ledger and active Bar schema without writing',async()=>{
  const sequelize=schemaFixture();
  expect(expectedPilotMigrations().map(x=>x.name)).toEqual(expect.arrayContaining(['034-bar-service.sql','035-bar-physical-service.sql','036-bar-liquid-stock.sql','037-bar-recipes.sql','038-business-type-immutable.sql']));
  await expect(verifyPilotSchema(sequelize)).resolves.toBeUndefined();
  expect(sequelize.query).toHaveBeenCalledTimes(3);
  expect(sequelize.query.mock.calls.every(([sql])=>sql.trim().startsWith('SELECT'))).toBe(true);
});
test.each([
  ['old ledger',()=>({rows:expectedPilotMigrations().slice(0,33)})],
  ['tampered checksum',()=>({rows:expectedPilotMigrations().map((r,i)=>i===0?{...r,checksum:'bad'}:r)})],
  ['newer ledger',()=>({rows:[...expectedPilotMigrations(),{name:'038-extra.sql',checksum:'unknown'}]})],
  ['missing table',()=>({tables:tableNames.slice(1)})],
  ['missing or disabled guard',()=>({triggers:triggerNames.slice(1)})],
  ['guards attached to wrong tables',()=>({wrongRelation:true})]
])('refuses a %s without automatic migration',async(_name,overrides)=>{
  await expect(verifyPilotSchema(schemaFixture(overrides()))).rejects.toMatchObject({pilotCode:'PILOT_DB_SCHEMA'});
});
test.each([{users:true,migrated:false},{users:false,migrated:true}])('rejects a partially initialized database before bootstrap or identity write (%#)',async state=>{
  const {sequelize,client}=fixtureSocket();
  client.query.mockResolvedValue({rows:[{name:'lumo_staging_neon_pilot',...state}]});
  const bootstrap=jest.fn(), User={findOne:jest.fn()};
  await expect(initialize(cfg,{sequelize,models:{User},bootstrap})).rejects.toMatchObject({pilotCode:'PILOT_DB_SCHEMA'});
  expect(bootstrap).not.toHaveBeenCalled();
  expect(User.findOne).not.toHaveBeenCalled();
});
test('existing stale schema is rejected before pilot identity is touched',async()=>{
  const {sequelize,client}=fixtureSocket();
  client.query.mockResolvedValue({rows:[{name:'lumo_staging_neon_pilot',users:true,migrated:true}]});
  sequelize.query=schemaFixture({rows:expectedPilotMigrations().slice(0,33)}).query;
  const bootstrap=jest.fn(), User={findOne:jest.fn()};
  await expect(initialize(cfg,{sequelize,models:{User},bootstrap})).rejects.toMatchObject({pilotCode:'PILOT_DB_SCHEMA'});
  expect(bootstrap).not.toHaveBeenCalled();expect(User.findOne).not.toHaveBeenCalled();
});
test('health does not misrepresent a rejected schema as operational',async()=>{
  const app=webPilot(cfg,{api,build:root,ready:()=>verifyPilotSchema(schemaFixture({rows:[]}))});
  const r=await request(app).get('/pilot-health');
  expect(r.status).toBe(503);expect(r.body).toEqual({ok:false});
});

test('Bar provisioning is disabled unless configured with a distinct strong password',()=>{
  const secret=crypto.randomBytes(32).toString('hex');
  expect(readConfig({...env,LUMO_PILOT_BAR_ACCOUNT_PASSWORD:secret}).barPassword).toBeUndefined();
  expect(readConfig({...env,LUMO_PILOT_CREATE_BAR_DEMO:'0',LUMO_PILOT_BAR_ACCOUNT_PASSWORD:secret}).barPassword).toBeUndefined();
  for(const invalid of [undefined,'short',env.JWT_SECRET,env.LUMO_PILOT_GATE_PASSWORD,env.LUMO_PILOT_ACCOUNT_PASSWORD,'$2b$'+'a'.repeat(56)]){
    expect(()=>readConfig({...env,LUMO_PILOT_CREATE_BAR_DEMO:'1',LUMO_PILOT_BAR_ACCOUNT_PASSWORD:invalid})).toThrow();
  }
  expect(()=>readConfig({...env,LUMO_PILOT_CREATE_BAR_DEMO:'yes'})).toThrow();
  expect(readConfig({...env,LUMO_PILOT_CREATE_BAR_DEMO:'1',LUMO_PILOT_BAR_ACCOUNT_PASSWORD:secret}).barPassword).toBe(secret);
});
test('Bar demo verifies exact opt-in identity and never writes on restart or collision',async()=>{
  const {ensureBarDemoIdentity}=require('../scripts/start-render-pilot.cjs');
  const transaction={LOCK:{UPDATE:'UPDATE'}}, sequelize={transaction:fn=>fn(transaction),query:jest.fn()};
  const owner={id:33,role:'admin',parentId:null,typeActivite:'bar',preferences:{pilotPreview:true,pilotBarDemo:true},
    isVerified:true,isAdminValidated:true,isSuspended:false,matchMotDePasse:jest.fn().mockResolvedValue(true)};
  const User={findOne:jest.fn().mockResolvedValue(owner),create:jest.fn(),update:jest.fn()};
  const init=jest.fn();
  await expect(ensureBarDemoIdentity(sequelize,User,'fixture',init)).resolves.toBe(33);
  expect(User.findOne).toHaveBeenCalledWith({where:{email:'demo-bar@lumo.example.com'},transaction,lock:'UPDATE'});
  for(const bad of [{typeActivite:'Boutique'},{parentId:1},{role:'vendeur'},{preferences:{pilotPreview:true}}, {isSuspended:true}]){
    User.findOne.mockResolvedValue({...owner,...bad});
    await expect(ensureBarDemoIdentity(sequelize,User,'fixture',init)).rejects.toMatchObject({pilotCode:'PILOT_BAR_IDENTITY'});
  }
  User.findOne.mockResolvedValue({...owner,matchMotDePasse:jest.fn().mockResolvedValue(false)});
  await expect(ensureBarDemoIdentity(sequelize,User,'wrong',init)).rejects.toMatchObject({pilotCode:'PILOT_BAR_IDENTITY'});
  expect(User.create).not.toHaveBeenCalled();expect(User.update).not.toHaveBeenCalled();expect(init).not.toHaveBeenCalled();
});
