const {randomBytes,randomUUID}=require('node:crypto');
const {readFile}=require('node:fs/promises');
const path=require('node:path');

jest.mock('../services/backupStorage',()=>({...jest.requireActual('../services/backupStorage'),save:jest.fn(),configured:jest.fn()}));
const suite=process.env.LUMO_RUN_INTEGRATION==='1'?describe:describe.skip;
suite('Daily backup scheduler on isolated PostgreSQL',()=>{
 jest.setTimeout(20000);
 let sequelize,User,BackupRun;
 const owners=[];
 const day='2026-12-08';
 const now=()=>new Date('2026-12-08T20:05:00Z');

 beforeAll(async()=>{
  if(process.env.NODE_ENV!=='test'||process.env.DB_NAME_TEST!=='lumo_commercial_test'||process.env.DB_HOST!=='127.0.0.1'||process.env.DATABASE_URL)
   throw new Error('Dedicated local test DB required');
  ({sequelize}=require('../config/database'));
  const [[target]]=await sequelize.query('SELECT current_database() AS name');
  if(target.name!=='lumo_commercial_test')throw new Error('Unexpected test database');
  ({User,BackupRun}=require('../models'));
  await sequelize.sync();
  await sequelize.query(await readFile(path.join(__dirname,'../migrations/006-backup-runs.sql'),'utf8'));
 });

 afterAll(async()=>{
  if(sequelize){
   if(owners.length){
    await BackupRun.destroy({where:{ownerId:owners}});
    await User.destroy({where:{id:owners,parentId:{[require('sequelize').Op.ne]:null}}});
    await User.destroy({where:{id:owners}});
   }
   await sequelize.close();
  }
 });

 async function addOwner(backupTime){
  const owner=await User.create({nom:'LUMO synthetic shop',email:'backup-'+randomUUID()+'@example.invalid',
   motDePasse:randomBytes(16).toString('hex'),role:'admin',isVerified:true,isAdminValidated:true,
   preferences:{backupTime,autoBackupEnabled:true},entreprise:{nom:'Fictitious shop',devise:'CDF'}});
  owners.push(owner.id);return owner;
 }

 test('catches up the due tenant once, records hash before upload, and enforces the database claim',async()=>{
  const due=await addOwner('20:30'),later=await addOwner('21:30');
  const storage=require('../services/backupStorage');
  const {verifyArchiveBytes}=require('../scripts/verify-archive-copies.cjs');
  jest.replaceProperty(process,'env',{...process.env,LUMO_AUTO_BACKUP:'true',LUMO_BACKUP_KEY_HEX:randomBytes(32).toString('hex'),
   LUMO_BACKUP_KEYS_JSON:'',LUMO_BACKUP_ACTIVE_KEY_ID:''});
  try{
   let verified=false;
   storage.save.mockImplementation(async(file,name,ownerId,digest)=>{
    const row=await BackupRun.findOne({where:{ownerId,scheduleKey:day}});
    expect(row.status).toBe('RUNNING');
    expect(row.digest).toBe(digest);
    expect(name).toBe('lumo-'+row.archiveId+'.json');
    const bytes=await readFile(file);
    expect(row.bytes).toBe(bytes.length);
    expect(verifyArchiveBytes(bytes,ownerId,Buffer.from(digest,'hex'),row.archiveId).result.status).toBe('VERIFIED');
    verified=true;
    return {status:'STORED',failure:null};
   });
   const {executeDailyBackup}=require('../cron/backupCron');
   await executeDailyBackup({now});
   await executeDailyBackup({now});
   expect(verified).toBe(true);
   expect(storage.save).toHaveBeenCalledTimes(1);
   expect(storage.save.mock.calls[0][2]).toBe(due.id);
   const rows=await BackupRun.findAll({where:{ownerId:[due.id,later.id],scheduleKey:day}});
   expect(rows.map(r=>[r.ownerId,r.status])).toEqual([[due.id,'STORED']]);
   await expect(BackupRun.create({ownerId:due.id,mode:'SCHEDULED',scheduleKey:day})).rejects.toMatchObject({name:'SequelizeUniqueConstraintError'});
  }finally{jest.restoreAllMocks();}
 });
 test('stores only a verified S3 readback through the real SDK and isolates tenant failures',async()=>{
  const {createServer}=require('node:http');
  const {save,uploadR2}=jest.requireActual('../services/backupStorage');
  const {verifyRemoteArchive,readR2}=require('../scripts/verify-remote-archive.cjs');
  const storage=require('../services/backupStorage');
  const good=await addOwner('20:35'),bad=await addOwner('20:36');
  const bucket='lumo-r2-fixtures';
  const received=new Map(),writes=[];
  const server=createServer(async(req,res)=>{
   const route=req.url.split('?')[0];
   if(!req.headers.authorization?.startsWith('AWS4-HMAC-SHA256') || !route.startsWith('/'+bucket+'/backups/')){
    res.writeHead(403).end();return;
   }
   if(req.method==='PUT'){
    const chunks=[];
    for await(const chunk of req)chunks.push(chunk);
    if(req.headers['if-none-match']!=='*'||received.has(route)){
     res.writeHead(412).end();return;
    }
    const body=Buffer.concat(chunks);
    if(require('../utils/backupArchive').digest(body)!==req.headers['x-amz-meta-sha256']){
     res.writeHead(400).end();return;
    }
    received.set(route,body);writes.push(route);
    res.writeHead(200).end();return;
   }
   if(req.method==='GET'&&received.has(route)){
    const body=Buffer.from(received.get(route));
    if(route.startsWith('/'+bucket+'/backups/'+bad.id+'/'))body[0]^=1;
    res.writeHead(200,{'Content-Length':body.length}).end(body);return;
   }
   res.writeHead(404).end();
  });
  const env={LUMO_R2_BUCKET:bucket,LUMO_R2_ENDPOINT:'https://'+'a'.repeat(32)+'.r2.cloudflarestorage.com',
   LUMO_R2_ACCESS_KEY_ID:'fixture-only',LUMO_R2_SECRET_ACCESS_KEY:'fixture-only',
   LUMO_BACKUP_STORAGE:'r2',LUMO_VERIFY_REMOTE_ARCHIVE:'true'};
  jest.replaceProperty(process,'env',{...process.env,LUMO_AUTO_BACKUP:'true',
   LUMO_BACKUP_KEY_HEX:randomBytes(32).toString('hex'),LUMO_BACKUP_KEYS_JSON:'',LUMO_BACKUP_ACTIVE_KEY_ID:''});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  try{
   const endpoint='http://127.0.0.1:'+server.address().port;
   storage.save.mockImplementation((file,name,ownerId,digest)=>save(file,name,ownerId,digest,{
    env,uploadR2:(opts,...rest)=>uploadR2({...opts,endpoint},...rest),
   }));
   const {executeDailyBackup}=require('../cron/backupCron');
   await executeDailyBackup({now});await executeDailyBackup({now});
   const records=await BackupRun.findAll({where:{ownerId:[good.id,bad.id],scheduleKey:day},order:[['ownerId','ASC']]});
   expect(records.map(r=>[r.ownerId,r.status,r.failure])).toEqual([
    [good.id,'STORED',null],[bad.id,'FAILED','R2_BACKUP_UNVERIFIED'],
   ]);
   expect(writes).toEqual(records.map(r=>'/'+bucket+'/backups/'+r.ownerId+'/lumo-'+r.archiveId+'.json'));
   const [verified,corrupt]=await Promise.all(records.map(r=>verifyRemoteArchive(
    {ownerId:r.ownerId,archiveId:r.archiveId,sha256:r.digest},
    {env,r2:(opts,...rest)=>readR2({...opts,endpoint},...rest)},
   )));
   expect(verified).toMatchObject({ok:true,code:'R2_ARCHIVE_VERIFIED',databaseRestored:false});
   expect(corrupt).toMatchObject({ok:false,copy:{status:'HASH_MISMATCH'}});
  }finally{
   storage.save.mockReset();jest.restoreAllMocks();
   await new Promise(resolve=>server.close(resolve));
  }
 });

 test('the owner can save and disable a schedule; routine profile updates cannot change it',async()=>{
  const express=require('express'),request=require('supertest'),token=require('../utils/generateToken');
  const storage=require('../services/backupStorage');
  const {protect}=require('../middleware/authMiddleware');
  const app=express();app.use(express.json());
  app.put('/profile',protect,require('../controllers/authController').updateProfile);
  app.use('/backup',require('../routes/backupRoutes'));
  app.use(require('../middleware/errorHandler'));
  const actor=await addOwner('00:00'),other=await addOwner('06:00');
  const staff=await User.create({nom:'Fictitious cashier',email:'staff-'+randomUUID()+'@example.invalid',motDePasse:randomBytes(16).toString('hex'),
   role:'caissier',isVerified:true,isAdminValidated:true,parentId:actor.id});
  owners.push(staff.id);
  for(const row of [actor,staff])await row.update({activeSessions:[{sessionId:'schedule-qa'}]});
  const bearer=row=>'Bearer '+token(row.id,'schedule-qa').accessToken;
  const put=(url,body,row=actor)=>request(app).put(url).set('Authorization',bearer(row)).send(body);
  const get=()=>request(app).get('/backup/history').set('Authorization',bearer(actor));
  jest.replaceProperty(process,'env',{...process.env,LUMO_AUTO_BACKUP:'true',LUMO_BACKUP_KEY_HEX:randomBytes(32).toString('hex'),
   LUMO_BACKUP_KEYS_JSON:'',LUMO_BACKUP_ACTIVE_KEY_ID:''});
  try{
   storage.configured.mockReturnValue(true);
   storage.save.mockClear();
   expect((await put('/backup/schedule',{enabled:true,time:'99:00'})).status).toBe(400);
   expect((await put('/backup/schedule',{enabled:true,time:'20:45',ownerId:other.id})).status).toBe(400);
   expect((await put('/backup/schedule',{enabled:true,time:'20:45'},staff)).status).toBe(403);
   const updated=await put('/backup/schedule',{enabled:true,time:'20:45'});
   expect(updated.status).toBe(200);
   expect(updated.body.data).toEqual({available:true,enabled:true,time:'20:45',timezone:'Africa/Kinshasa'});
   const profile=await put('/profile',{preferences:{theme:'dark',backupTime:'18:00',autoBackupEnabled:false}});
   expect(profile.status).toBe(200);
   expect(profile.body.preferences).toMatchObject({theme:'dark',backupTime:'20:45',autoBackupEnabled:true});
   expect((await other.reload()).preferences.backupTime).toBe('06:00');
   storage.configured.mockReturnValue(false);
   expect((await put('/backup/schedule',{enabled:true,time:'21:00'})).status).toBe(503);
   const disabled=await put('/backup/schedule',{enabled:false,time:'20:45'});
   expect(disabled.status).toBe(200);
   expect((await get()).body.data.schedule).toEqual({available:false,enabled:false,time:'20:45',timezone:'Africa/Kinshasa'});
   const archiveId=randomUUID(),digest='c'.repeat(64);
   await BackupRun.create({ownerId:actor.id,mode:'SCHEDULED',scheduleKey:'2026-12-31',status:'PARTIAL',archiveId,digest});
   await BackupRun.create({ownerId:other.id,mode:'SCHEDULED',scheduleKey:'2026-12-31',status:'STORED',archiveId:randomUUID(),digest:'d'.repeat(64)});
   const history=await get();
   expect(history.status).toBe(200);
   expect(history.body.data.rows).toEqual([expect.objectContaining({ownerId:actor.id,archiveId,digest,status:'PARTIAL'})]);
   expect(storage.save).not.toHaveBeenCalled();
  }finally{jest.restoreAllMocks();}
 });

});
