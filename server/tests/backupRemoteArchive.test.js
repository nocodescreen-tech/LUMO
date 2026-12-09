const {randomBytes,randomUUID}=require('node:crypto');
const {spawnSync}=require('node:child_process');
const {createServer}=require('node:http');
const {Readable}=require('node:stream');
const archive=require('../utils/backupArchive');
const {verifyRemoteArchive,readBounded,readR2}=require('../scripts/verify-remote-archive.cjs');

const ownerId=42,archiveId=randomUUID();
const env={
 LUMO_VERIFY_REMOTE_ARCHIVE:'true',
 LUMO_R2_ENDPOINT:'https://'+'a'.repeat(32)+'.r2.cloudflarestorage.com',
 LUMO_R2_BUCKET:'lumo-recovery-test',
 LUMO_R2_ACCESS_KEY_ID:'local-fake-account',
 LUMO_R2_SECRET_ACCESS_KEY:'local-fake-secret',
};
let encrypted,args;
beforeEach(()=>{
 jest.replaceProperty(process,'env',{...process.env,LUMO_BACKUP_KEY_HEX:randomBytes(32).toString('hex')});
 delete process.env.LUMO_BACKUP_KEYS_JSON;
 delete process.env.LUMO_BACKUP_ACTIVE_KEY_ID;
 encrypted=Buffer.from(JSON.stringify(archive.seal({ownerId,archiveId,exportedAt:'2026-12-08T12:00:00Z',version:2,data:{products:[{name:'Fictitious store item'}],sales:[]}})));
 args={ownerId,archiveId,sha256:archive.digest(encrypted)};
});
afterEach(()=>{jest.restoreAllMocks();jest.clearAllMocks();});
const dependencies=(r2=async()=>encrypted,override={})=>({r2,env:{...env,...override}});
test('reads exactly the recorded R2 object, checks the content and reports counts only',async()=>{
 const r2=jest.fn(async()=>encrypted);
 const report=await verifyRemoteArchive(args,dependencies(r2));
 expect(report).toMatchObject({ok:true,code:'R2_ARCHIVE_VERIFIED',provider:'r2',copy:{status:'VERIFIED'},archiveId,counts:{products:1,sales:0},databaseRestored:false});
 expect(r2).toHaveBeenCalledWith(expect.objectContaining({bucket:env.LUMO_R2_BUCKET}),'backups/42/lumo-'+archiveId+'.json',expect.any(AbortSignal));
 expect(JSON.stringify(report)).not.toMatch(/Fictitious|ciphertext|local-fake/);
 expect(require.cache[require.resolve('../models')]).toBeUndefined();
});
test('corruption and provider failure never generate a positive recovery report',async()=>{
 for(const [read,status] of [[async()=>Buffer.from('corrupt'),'HASH_MISMATCH'],[async()=>{throw Error('private detail');},'OBJECT_READ_FAILED']]){
  const reply=await verifyRemoteArchive(args,dependencies(read));
  expect(reply).toMatchObject({ok:false,code:'R2_ARCHIVE_NOT_VERIFIED',copy:{status},databaseRestored:false});
  expect(JSON.stringify(reply)).not.toContain('private detail');
  expect(reply).not.toHaveProperty('counts');
 }
});
test('requested tenant, archive UUID and independent digest must all match',async()=>{
 for(const [change,expected] of [[{ownerId:43},'AUTHENTICATION_FAILED'],[{archiveId:randomUUID()},'ARCHIVE_ID_MISMATCH'],[{sha256:'0'.repeat(64)},'HASH_MISMATCH']]){
  const report=await verifyRemoteArchive({...args,...change},dependencies());
  expect(report).toMatchObject({ok:false,code:'R2_ARCHIVE_NOT_VERIFIED',copy:{status:expected}});
 }
});
test('does not read missing config or run within Render',async()=>{
 const deny=jest.fn();
 for(const [change,code] of [[{LUMO_VERIFY_REMOTE_ARCHIVE:''},'REMOTE_VERIFICATION_DISABLED'],[{RENDER:'true'},'REMOTE_VERIFICATION_DISABLED'],[{LUMO_PILOT_GATE_PASSWORD:'configured'},'REMOTE_VERIFICATION_DISABLED'],[{LUMO_R2_BUCKET:''},'REMOTE_CONFIG_MISSING']]){
  expect((await verifyRemoteArchive(args,dependencies(deny,change))).code).toBe(code);
 }
 expect(deny).not.toHaveBeenCalled();
});
test('CLI fails closed, emits one JSON report and does not echo environment values',()=>{
 const run=spawnSync(process.execPath,[require.resolve('../scripts/verify-remote-archive.cjs'),'--owner-id',String(ownerId),'--archive-id',archiveId,'--sha256',args.sha256],{
  encoding:'utf8',env:{RENDER:'true',LUMO_VERIFY_REMOTE_ARCHIVE:'true',LUMO_R2_SECRET_ACCESS_KEY:'not-printed'},
 });
 expect(run.status).toBe(2);expect(run.stderr).toBe('');
 expect(JSON.parse(run.stdout)).toEqual({ok:false,code:'REMOTE_VERIFICATION_DISABLED',databaseRestored:false});
});
test('bounds response size, rejects a truncated response, and destroys a cancelled stream',async()=>{
 const limit=8*1024*1024;
 for(const [body,length] of [[Readable.from([Buffer.alloc(limit),Buffer.from([42])]),undefined],[Readable.from([Buffer.from('abc')]),4]]){
  await expect(readBounded(body,new AbortController().signal,length)).rejects.toMatchObject({code:'ARCHIVE_SIZE_INVALID'});
  expect(body.destroyed).toBe(true);
 }
 const controller=new AbortController(),body=new Readable({read(){}});
 const wait=readBounded(body,controller.signal);controller.abort();
 await expect(wait).rejects.toMatchObject({name:'AbortError'});
 expect(body.destroyed).toBe(true);
});
test('R2 SDK uses one GET over the exact object path, without listing or upload',async()=>{
 const observed=[];
 const s=createServer((req,res)=>{
  observed.push([req.method,req.url.split('?')[0]]);
  res.setHeader('Content-Length',encrypted.length);res.end(encrypted);
 });
 await new Promise(resolve=>s.listen(0,'127.0.0.1',resolve));
 try{
  const key='backups/42/lumo-'+archiveId+'.json';
  const bytes=await readR2({endpoint:'http://127.0.0.1:'+s.address().port,bucket:env.LUMO_R2_BUCKET,credentials:{accessKeyId:'local',secretAccessKey:'local'}},key,new AbortController().signal);
  expect(bytes).toEqual(encrypted);
  expect(observed).toEqual([['GET','/'+env.LUMO_R2_BUCKET+'/'+key]]);
 }finally{await new Promise(resolve=>s.close(resolve));}
});
