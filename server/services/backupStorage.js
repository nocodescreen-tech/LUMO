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
const supported=env=>!env.LUMO_BACKUP_STORAGE||env.LUMO_BACKUP_STORAGE==='r2';
async function save(file,filename,ownerId,digest,settings={}){
 const env=settings.env||process.env;
 if(!supported(env))return failed('BACKUP_STORAGE_MODE');
 const opts=r2Options(env);
 if(!opts)return failed('BACKUP_STORAGE_CONFIG');
 if(typeof filename!=='string'||!filePattern.test(filename)||!Number.isSafeInteger(ownerId)||ownerId<=0||typeof digest!=='string'||!/^[0-9a-f]{64}$/.test(digest))return failed('BACKUP_INVALID');
 let buffer;
 try{
  const stat=await fs.stat(file);
  if(!stat.isFile()||stat.size<1||stat.size>MAX)return failed('BACKUP_INVALID');
  buffer=await fs.readFile(file);
  if(buffer.length!==stat.size||hash(buffer)!==digest)return failed('BACKUP_INVALID');
 }catch{return failed('BACKUP_INVALID');}
 try{
  const ok=await (settings.uploadR2||uploadR2)(opts,'backups/'+ownerId+'/'+filename,buffer,digest);
  if(ok===true)return {status:'STORED',failure:null};
 }catch{/* A provider exception never marks the archive as stored. */}
 return failed('R2_BACKUP_UNVERIFIED');
}
function configured(env=process.env){return supported(env)&&Boolean(r2Options(env));}
module.exports={save,r2Options,uploadR2,configured};
