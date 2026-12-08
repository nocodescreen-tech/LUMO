const {mkdtemp,rm,writeFile}=require('node:fs/promises');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const crypto=require('node:crypto');
jest.mock('../services/firebaseService',()=>({uploadBackup:async()=>false,storageReady:()=>false}));
const {r2Options,save}=require('../services/backupStorage');
const env={LUMO_BACKUP_STORAGE:'dual',LUMO_R2_ENDPOINT:'https://'+'a'.repeat(32)+'.r2.cloudflarestorage.com',LUMO_R2_BUCKET:'lumo-staging-fixtures',LUMO_R2_ACCESS_KEY_ID:'fixture',LUMO_R2_SECRET_ACCESS_KEY:'fixture'};
const filename='lumo-12345678-1234-1234-1234-123456789abc.json',archive=Buffer.from('synthetic encrypted archive fixture');
const digest=crypto.createHash('sha256').update(archive).digest('hex');
let dir,file;
beforeAll(async()=>{dir=await mkdtemp(join(tmpdir(),'lumo-dual-test-'));file=join(dir,filename);await writeFile(file,archive);});
afterAll(async()=>rm(dir,{recursive:true,force:true}));
test.each([
 [true,true,'STORED',null],
 [true,false,'PARTIAL','FIREBASE_COPY_FAILED'],
 [false,true,'PARTIAL','R2_COPY_FAILED'],
 [false,false,'FAILED','BOTH_COPIES_FAILED'],
])('reports both destinations (R2=%s Firebase=%s)',async(r2,fb,status,failure)=>{
 const uploadR2=jest.fn(async()=>r2),uploadFirebase=jest.fn(async()=>fb);
 expect(await save(file,filename,42,digest,{env,uploadR2,uploadFirebase,firebaseReady:()=>true})).toEqual({status,failure});
 expect(uploadR2).toHaveBeenCalledWith(expect.objectContaining({bucket:env.LUMO_R2_BUCKET}),'backups/42/'+filename,archive,digest);
 expect(uploadFirebase).toHaveBeenCalledWith(file,filename,42);
});
test('invalid config, tenant, object name and digest stop before uploads',async()=>{
 const uploads=jest.fn(),options={env,uploadR2:uploads,uploadFirebase:uploads,firebaseReady:()=>true};
 expect(r2Options({...env,LUMO_R2_ENDPOINT:'https://example.invalid'})).toBeNull();
 expect(await save(file,filename,42,digest,{...options,env:{...env,LUMO_R2_BUCKET:''}})).toMatchObject({status:'FAILED',failure:'BACKUP_STORAGE_CONFIG'});
 expect(await save(file,filename,42,digest,{...options,firebaseReady:()=>false})).toMatchObject({status:'FAILED',failure:'BACKUP_STORAGE_CONFIG'});
 for(const [name,owner,sum] of [['../escape',42,digest],[filename,0,digest],[filename,42,'0'.repeat(64)]])
  expect(await save(file,name,owner,sum,options)).toMatchObject({status:'FAILED',failure:'BACKUP_INVALID'});
 expect(uploads).not.toHaveBeenCalled();
});
test('keeps existing Firebase-only behavior without opting into the new destination',async()=>{
 const uploadR2=jest.fn();
 expect(await save(file,filename,42,digest,{env:{},uploadR2,uploadFirebase:async()=>true})).toEqual({status:'STORED',failure:null});
 expect(uploadR2).not.toHaveBeenCalled();
});

test('R2 adapter uses a create-only put and rereads the exact bytes',async()=>{
 const http=require('node:http');
 const {uploadR2}=require('../services/backupStorage');
 let stored,condition,metadata,corrupt=false;
 const server=http.createServer(async(req,res)=>{
  if(req.method==='PUT'){
   condition=req.headers['if-none-match'];metadata=req.headers['x-amz-meta-sha256'];
   const data=[];for await(const chunk of req)data.push(chunk);stored=Buffer.concat(data);
   res.statusCode=200;res.end();return;
  }
  res.setHeader('Content-Length',stored.length);res.end(corrupt?Buffer.alloc(stored.length):stored);
 });
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 try{
  const options={...r2Options(env),endpoint:'http://127.0.0.1:'+server.address().port};
  expect(await uploadR2(options,'backups/42/'+filename,archive,digest)).toBe(true);
  expect(condition).toBe('*');expect(metadata).toBe(digest);expect(stored.equals(archive)).toBe(true);
  corrupt=true;expect(await uploadR2(options,'backups/42/'+filename,archive,digest)).toBe(false);
 }finally{await new Promise(resolve=>server.close(resolve));}
});
