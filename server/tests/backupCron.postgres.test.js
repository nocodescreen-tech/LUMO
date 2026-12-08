const {randomBytes,randomUUID}=require('node:crypto');
const {readFile}=require('node:fs/promises');
const path=require('node:path');

jest.mock('../services/backupStorage',()=>({save:jest.fn()}));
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
});
