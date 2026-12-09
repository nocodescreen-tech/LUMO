const {mkdtemp,rm,writeFile}=require('node:fs/promises');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const crypto=require('node:crypto');
const {r2Options,save,configured}=require('../services/backupStorage');
const env={LUMO_BACKUP_STORAGE:'r2',LUMO_R2_ENDPOINT:'https://'+'a'.repeat(32)+'.r2.cloudflarestorage.com',LUMO_R2_BUCKET:'lumo-staging-fixtures',LUMO_R2_ACCESS_KEY_ID:'fixture',LUMO_R2_SECRET_ACCESS_KEY:'fixture'};
const filename='lumo-12345678-1234-1234-1234-123456789abc.json',archive=Buffer.from('synthetic encrypted archive fixture');
const digest=crypto.createHash('sha256').update(archive).digest('hex');
let dir,file;
beforeAll(async()=>{dir=await mkdtemp(join(tmpdir(),'lumo-r2-test-'));file=join(dir,filename);await writeFile(file,archive);});
afterAll(async()=>rm(dir,{recursive:true,force:true}));
test.each([true,false])('marks cloud storage complete only if R2 has confirmed the exact copy (%s)',async(ok)=>{
 const uploadR2=jest.fn(async()=>ok);
 expect(await save(file,filename,42,digest,{env,uploadR2})).toEqual(ok?{status:'STORED',failure:null}:{status:'FAILED',failure:'R2_BACKUP_UNVERIFIED'});
 expect(uploadR2).toHaveBeenCalledWith(expect.objectContaining({bucket:env.LUMO_R2_BUCKET}),'backups/42/'+filename,archive,digest);
});
test('missing configuration and old modes do not write to cloud',async()=>{
 const uploadR2=jest.fn();
 expect(configured(env)).toBe(true);
 expect(configured({...env,LUMO_BACKUP_STORAGE:undefined})).toBe(true);
 for(const mode of ['dual','firebase','other']){
  const old={...env,LUMO_BACKUP_STORAGE:mode};
  expect(configured(old)).toBe(false);
  expect(await save(file,filename,42,digest,{env:old,uploadR2})).toEqual({status:'FAILED',failure:'BACKUP_STORAGE_MODE'});
 }
 expect(r2Options({...env,LUMO_R2_ENDPOINT:'https://example.invalid'})).toBeNull();
 expect(await save(file,filename,42,digest,{env:{},uploadR2})).toMatchObject({status:'FAILED',failure:'BACKUP_STORAGE_CONFIG'});
 for(const [name,owner,sum] of [['../escape',42,digest],[undefined,42,digest],[filename,0,digest],[filename,42,'0'.repeat(64)]])
  expect(await save(file,name,owner,sum,{env,uploadR2})).toMatchObject({status:'FAILED',failure:'BACKUP_INVALID'});
 expect(uploadR2).not.toHaveBeenCalled();
});
test('R2 errors are sanitized and never mark a backup successful',async()=>{
 const uploadR2=jest.fn(async()=>{throw Error('local-provider-fixture');});
 expect(await save(file,filename,42,digest,{env,uploadR2})).toEqual({status:'FAILED',failure:'R2_BACKUP_UNVERIFIED'});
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
