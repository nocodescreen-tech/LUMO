const crypto=require('node:crypto');
const {mkdtemp,rm,writeFile,link}=require('node:fs/promises');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const {spawnSync}=require('node:child_process');
const archive=require('../utils/backupArchive');
const {verifyArchiveCopies}=require('../scripts/verify-archive-copies.cjs');
const ownerId=73, archiveId=crypto.randomUUID(), exportedAt='2026-12-08T12:00:00.000Z';
const key=crypto.randomBytes(32).toString('hex');
let dir,r2,firebase,raw,sha256;
const args=()=>({r2,firebase,ownerId,sha256});
beforeEach(async()=>{
 jest.replaceProperty(process,'env',{LUMO_BACKUP_KEY_HEX:key,PATH:process.env.PATH});
 dir=await mkdtemp(join(tmpdir(),'lumo-archive-copies-'));
 r2=join(dir,'r2.json');firebase=join(dir,'firebase.json');
 raw=Buffer.from(JSON.stringify(archive.seal({ownerId,archiveId,exportedAt,version:2,owner:{email:'fixture@example.invalid'},data:{products:[{nom:'Fictif'}],sales:[]}})));
 sha256=archive.digest(raw);
 await Promise.all([writeFile(r2,raw),writeFile(firebase,raw)]);
});
afterEach(async()=>{jest.restoreAllMocks();await rm(dir,{recursive:true,force:true});});
test('verifies both encrypted copies offline and only outputs counts and archive provenance',async()=>{
 expect(await verifyArchiveCopies(args())).toEqual({
  ok:true,code:'BOTH_ARCHIVES_VERIFIED',databaseRestored:false,archiveId,exportedAt,
  counts:{products:1,sales:0},copies:{r2:{status:'VERIFIED',bytes:raw.length},firebase:{status:'VERIFIED',bytes:raw.length}},
 });
 const run=spawnSync(process.execPath,[join(__dirname,'../scripts/verify-archive-copies.cjs'),'--r2',r2,'--firebase',firebase,'--owner-id',String(ownerId),'--sha256',sha256],{env:process.env,encoding:'utf8'});
 expect(run.status).toBe(0);expect(run.stderr).toBe('');
 expect(run.stdout).not.toMatch(/fixture@example|Fictif|ciphertext/);
 expect(JSON.parse(run.stdout).counts).toEqual({products:1,sales:0});
 expect(require.cache[require.resolve('../models')]).toBeUndefined();
});
test('one corrupted copy prevents declaring recovery evidence complete',async()=>{
 await writeFile(firebase,Buffer.from('truncated copy'));
 const result=await verifyArchiveCopies(args());
 expect(result).toMatchObject({ok:false,code:'COPY_NOT_VERIFIED',copies:{r2:{status:'VERIFIED'},firebase:{status:'HASH_MISMATCH'}}});
 expect(result).not.toHaveProperty('counts');
});
test('ciphertext with a matching external hash still requires the key and the right tenant',async()=>{
 expect((await verifyArchiveCopies({...args(),ownerId:ownerId+1})).copies.r2.status).toBe('AUTHENTICATION_FAILED');
 process.env.LUMO_BACKUP_KEY_HEX=crypto.randomBytes(32).toString('hex');
 expect((await verifyArchiveCopies(args())).copies.firebase.status).toBe('AUTHENTICATION_FAILED');
 delete process.env.LUMO_BACKUP_KEY_HEX;
 expect((await verifyArchiveCopies(args())).code).toBe('ARCHIVE_KEY_UNAVAILABLE');
});
test('missing, over-sized, and same-inode inputs are not independent valid copies',async()=>{
 await rm(firebase);
 expect((await verifyArchiveCopies(args())).copies.firebase.status).toBe('FILE_UNREADABLE');
 await writeFile(firebase,Buffer.alloc(8*1024*1024+1));
 expect((await verifyArchiveCopies(args())).copies.firebase.status).toBe('FILE_INVALID');
 await rm(firebase);await link(r2,firebase);
 expect(await verifyArchiveCopies(args())).toMatchObject({ok:false,code:'SAME_LOCAL_FILE'});
});
