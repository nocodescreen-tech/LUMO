// Read-only disaster-recovery drill: read the exact recorded object from Cloudflare R2.
const {addAbortSignal}=require('node:stream');
const {parseArgs}=require('node:util');
const {r2Options}=require('../services/backupStorage');
const archive=require('../utils/backupArchive');
const {verifyArchiveBytes,LIMIT}=require('./verify-archive-copies.cjs');

const TIMEOUT_MS=30000;
const archiveIdPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const result=(code,extra={})=>({ok:code==='R2_ARCHIVE_VERIFIED',code,...extra,databaseRestored:false});
const invalidStream=()=>Object.assign(new Error('Invalid archive object size'),{code:'ARCHIVE_SIZE_INVALID'});

async function readBounded(body,signal,length){
 if(!body)throw new Error('Empty object stream');
 try{
  if(length!==undefined&&(!Number.isSafeInteger(length)||length<1||length>LIMIT))throw invalidStream();
  if(typeof body.destroy==='function')addAbortSignal(signal,body);
  let size=0;
  const chunks=[];
  for await(const chunk of body){
   signal.throwIfAborted();
   if(!Buffer.isBuffer(chunk)&&!(chunk instanceof Uint8Array))throw invalidStream();
   size+=chunk.byteLength;
   if(size>LIMIT)throw invalidStream();
   chunks.push(chunk);
  }
  if(!size||(length!==undefined&&size!==length))throw invalidStream();
  return Buffer.concat(chunks,size);
 }finally{if(body.destroy&&!body.destroyed)body.destroy();}
}

async function readR2(options,key,signal){
 const {S3Client,GetObjectCommand}=require('@aws-sdk/client-s3');
 const client=new S3Client({
  endpoint:options.endpoint,region:'auto',forcePathStyle:true,credentials:options.credentials,maxAttempts:2,
  requestChecksumCalculation:'WHEN_REQUIRED',responseChecksumValidation:'WHEN_REQUIRED',
 });
 try{
  const response=await client.send(new GetObjectCommand({Bucket:options.bucket,Key:key}),{abortSignal:signal});
  return await readBounded(response.Body,signal,response.ContentLength);
 }finally{client.destroy();}
}

async function verifyRemoteArchive(args,{env=process.env,r2=readR2}={}){
 const {ownerId,archiveId,sha256}=args;
 if(!Number.isSafeInteger(ownerId)||ownerId<1||!archiveIdPattern.test(archiveId||'')||typeof sha256!=='string'||!/^[0-9a-f]{64}$/i.test(sha256))
  return result('INVALID_ARGUMENTS');
 // An explicit opt-in is required on the authorized recovery host, never in Render's fictitious pilot.
 if(env.LUMO_VERIFY_REMOTE_ARCHIVE!=='true'||env.RENDER==='true'||env.LUMO_PILOT_MODE||env.LUMO_PILOT_GATE_PASSWORD)
  return result('REMOTE_VERIFICATION_DISABLED');
 const r2Config=r2Options(env);
 if(!r2Config)return result('REMOTE_CONFIG_MISSING');
 if(!archive.ready())return result('ARCHIVE_KEY_UNAVAILABLE');
 const expected=Buffer.from(sha256,'hex'),key='backups/'+ownerId+'/lumo-'+archiveId+'.json';
 const signal=AbortSignal.timeout(TIMEOUT_MS);
 let checked;
 try {
  const bytes=await r2(r2Config,key,signal);
  signal.throwIfAborted();
  checked=verifyArchiveBytes(bytes,ownerId,expected,archiveId);
 }catch(error){
  checked={result:{status:signal.aborted?'READ_TIMEOUT':error?.code==='ARCHIVE_SIZE_INVALID'?'ARCHIVE_SIZE_INVALID':'OBJECT_READ_FAILED'}};
 }
 const ok=checked.result.status==='VERIFIED';
 return result(ok?'R2_ARCHIVE_VERIFIED':'R2_ARCHIVE_NOT_VERIFIED',{archiveId,provider:'r2',copy:checked.result,...(ok?checked.summary:{})});
}

async function main(){
 let values;
 try{({values}=parseArgs({options:{'owner-id':{type:'string'},'archive-id':{type:'string'},sha256:{type:'string'},help:{type:'boolean'}}}));}
 catch{console.log(JSON.stringify(result('INVALID_ARGUMENTS')));process.exitCode=2;return;}
 if(values.help){console.log('Usage: node scripts/verify-remote-archive.cjs --owner-id ID --archive-id UUID --sha256 REGISTERED_SHA256');return;}
 const report=await verifyRemoteArchive({
  ownerId:/^[1-9]\d*$/.test(values['owner-id']||'')?Number(values['owner-id']):NaN,
  archiveId:values['archive-id'],sha256:values.sha256,
 });
 console.log(JSON.stringify(report));
 process.exitCode=report.ok?0:2;
}
if(require.main===module)void main().catch(()=>{console.log(JSON.stringify(result('VERIFICATION_FAILED')));process.exitCode=2;});
module.exports={verifyRemoteArchive,readR2,readBounded};
