// Read-only verification of two downloaded copies. Does not open a DB or contact storage.
const crypto=require('node:crypto');
const {constants}=require('node:fs');
const fs=require('node:fs/promises');
const {parseArgs}=require('node:util');
const archive=require('../utils/backupArchive');
const LIMIT=8*1024*1024;

function verifyArchiveBytes(bytes,ownerId,expectedSha256,archiveId){
 if(!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>LIMIT)return {result:{status:'FILE_INVALID'}};
 const actual=crypto.createHash('sha256').update(bytes).digest();
 if(!crypto.timingSafeEqual(actual,expectedSha256))return {result:{status:'HASH_MISMATCH'}};
 let payload;
 try{payload=archive.open(JSON.parse(bytes.toString('utf8')),ownerId);}
 catch{return {result:{status:'AUTHENTICATION_FAILED'}};}
 if(archiveId!==undefined&&payload.archiveId!==archiveId)return {result:{status:'ARCHIVE_ID_MISMATCH'}};
 if(Array.isArray(payload.data)||!Number.isFinite(Date.parse(payload.exportedAt))||Object.values(payload.data).some(rows=>!Array.isArray(rows)))return {result:{status:'ARCHIVE_DATA_INVALID'}};
 return {
  result:{status:'VERIFIED',bytes:bytes.length},
  summary:{archiveId:payload.archiveId,exportedAt:payload.exportedAt,counts:Object.fromEntries(Object.entries(payload.data).map(([name,rows])=>[name,rows.length]))},
 };
}

async function verifyCopy(path,ownerId,expectedSha256){
 let file;
 try {
  file=await fs.open(path,constants.O_RDONLY|(constants.O_NOFOLLOW||0)|(constants.O_NONBLOCK||0));
  const stat=await file.stat({bigint:true});
  if(!stat.isFile()||stat.size<1n||stat.size>BigInt(LIMIT))return {result:{status:'FILE_INVALID'}};
  const bytes=Buffer.alloc(Number(stat.size)+1);
  let offset=0;
  while(offset<bytes.length){
   const {bytesRead}=await file.read(bytes,offset,bytes.length-offset,offset);
   if(bytesRead===0)break;
   offset+=bytesRead;
  }
  if(offset!==Number(stat.size))return {result:{status:'FILE_CHANGED'}};
  const proof=verifyArchiveBytes(bytes.subarray(0,offset),ownerId,expectedSha256);
  return proof.result.status==='VERIFIED'?{identity:stat.dev+':'+stat.ino,...proof}:proof;
 } catch {return {result:{status:'FILE_UNREADABLE'}};}
 finally {if(file)await file.close().catch(()=>{});}
}

async function verifyArchiveCopies({r2,firebase,ownerId,sha256}){
 if(typeof r2!=='string'||!r2||typeof firebase!=='string'||!firebase||!Number.isSafeInteger(ownerId)||ownerId<1||typeof sha256!=='string'||!/^[a-f0-9]{64}$/i.test(sha256)){
  return {ok:false,code:'INVALID_ARGUMENTS',databaseRestored:false};
 }
 if(!archive.ready())return {ok:false,code:'ARCHIVE_KEY_UNAVAILABLE',databaseRestored:false};
 const expected=Buffer.from(sha256,'hex');
 const [r2Copy,firebaseCopy]=await Promise.all([verifyCopy(r2,ownerId,expected),verifyCopy(firebase,ownerId,expected)]);
 const sameFile=r2Copy.identity&&r2Copy.identity===firebaseCopy.identity;
 const ok=!sameFile&&r2Copy.result.status==='VERIFIED'&&firebaseCopy.result.status==='VERIFIED';
 return {
  ok,code:ok?'BOTH_ARCHIVES_VERIFIED':sameFile?'SAME_LOCAL_FILE':'COPY_NOT_VERIFIED',
  copies:{r2:r2Copy.result,firebase:firebaseCopy.result},
  ...(ok?r2Copy.summary:{}),
  databaseRestored:false,
 };
}

async function main(){
 let values;
 try{({values}=parseArgs({options:{r2:{type:'string'},firebase:{type:'string'},'owner-id':{type:'string'},sha256:{type:'string'},help:{type:'boolean'}}}));}
 catch {console.log(JSON.stringify({ok:false,code:'INVALID_ARGUMENTS',databaseRestored:false}));process.exitCode=2;return;}
 if(values.help){console.log('Usage : node scripts/verify-archive-copies.cjs --r2 fichier.json --firebase fichier.json --owner-id ID --sha256 EMPREINTE_ENREGISTRÉE');return;}
 const owner=/^[1-9]\d*$/.test(values['owner-id']||'')?Number(values['owner-id']):NaN;
 const result=await verifyArchiveCopies({...values,ownerId:owner});
 console.log(JSON.stringify(result));
 process.exitCode=result.ok?0:2;
}
if(require.main===module){void main().catch(()=>{console.log(JSON.stringify({ok:false,code:'VERIFICATION_FAILED',databaseRestored:false}));process.exitCode=2;});}
module.exports={verifyArchiveCopies,verifyArchiveBytes,LIMIT};
