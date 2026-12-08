const fs=require('node:fs/promises');
const crypto=require('node:crypto');
const MAX=8*1024*1024;
const filePattern=/^lumo-[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.json$/i;
function r2Options(env){
 const {LUMO_R2_ENDPOINT:endpoint,LUMO_R2_BUCKET:bucket,LUMO_R2_ACCESS_KEY_ID:accessKeyId,LUMO_R2_SECRET_ACCESS_KEY:secretAccessKey}=env;
 if(!/^https:\/\/[a-f0-9]{32}(?:\.(?:eu|fedramp))?\.r2\.cloudflarestorage\.com\/?$/i.test(endpoint)||
    !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket)||!accessKeyId||!secretAccessKey)return null;
 return {endpoint:endpoint.replace(/\/$/,''),bucket,credentials:{accessKeyId,secretAccessKey}};
}
const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
async function uploadR2(options,key,buffer,digest){
 const {S3Client,PutObjectCommand,GetObjectCommand}=require('@aws-sdk/client-s3');
 const client=new S3Client({endpoint:options.endpoint,region:'auto',credentials:options.credentials,forcePathStyle:true,maxAttempts:2,
  requestChecksumCalculation:'WHEN_REQUIRED',responseChecksumValidation:'WHEN_REQUIRED'});
 const target={Bucket:options.bucket,Key:key};
 try{
  await client.send(new PutObjectCommand({...target,Body:buffer,ContentType:'application/octet-stream',
    CacheControl:'private, no-store',Metadata:{sha256:digest},IfNoneMatch:'*'}),{abortSignal:AbortSignal.timeout(30000)});
  const response=await client.send(new GetObjectCommand(target),{abortSignal:AbortSignal.timeout(30000)});
  if(+response.ContentLength!==buffer.length||!response.Body){response.Body?.destroy?.();return false;}
  const checksum=crypto.createHash('sha256');let size=0;
  for await(const chunk of response.Body){size+=chunk.length;if(size>buffer.length)return false;checksum.update(chunk);}
  return size===buffer.length&&checksum.digest('hex')===digest;
 }finally{client.destroy();}
}
const failed=why=>({status:'FAILED',failure:why});
async function save(file,filename,ownerId,digest,settings={}){
 const mode=(settings.env||process.env).LUMO_BACKUP_STORAGE||'firebase';
 if(!['firebase','dual'].includes(mode))return failed('BACKUP_STORAGE_MODE');
 if(!filePattern.test(filename)||!Number.isSafeInteger(ownerId)||ownerId<=0||!/^[0-9a-f]{64}$/.test(digest))return failed('BACKUP_INVALID');
 const f=await fs.stat(file);
 if(!f.isFile()||f.size<1||f.size>MAX)return failed('BACKUP_INVALID');
 const buffer=await fs.readFile(file);if(buffer.length!==f.size||hash(buffer)!==digest)return failed('BACKUP_INVALID');
 const fb=settings.uploadFirebase||((...args)=>require('./firebaseService').uploadBackup(...args));
 const attempt=async f=>{try{return await f()===true;}catch{return false;}};
 if(mode==='firebase')return (await attempt(()=>fb(file,filename,ownerId)))?{status:'STORED',failure:null}:failed('FIREBASE_UNAVAILABLE');
 const opts=r2Options(settings.env||process.env);
 // Opt-in dual is strict: a malformed setup should not copy data to only one destination silently.
 if(!opts||!(settings.firebaseReady||(()=>require('./firebaseService').storageReady()))())return failed('BACKUP_STORAGE_CONFIG');
 const [r2,copy]=await Promise.all([
   attempt(()=>(settings.uploadR2||uploadR2)(opts,'backups/'+ownerId+'/'+filename,buffer,digest)),
   attempt(()=>fb(file,filename,ownerId))
 ]);
 if(r2&&copy)return {status:'STORED',failure:null};
 if(r2||copy)return {status:'PARTIAL',failure:r2?'FIREBASE_COPY_FAILED':'R2_COPY_FAILED'};
 return failed('BOTH_COPIES_FAILED');
}
function configured(env=process.env){
 const mode=env.LUMO_BACKUP_STORAGE||'firebase';
 if(!['firebase','dual'].includes(mode)||!env.FIREBASE_STORAGE_BUCKET||mode==='dual'&&!r2Options(env))return false;
 return require('./firebaseService').storageReady();
}
module.exports={save,r2Options,uploadR2,configured};
