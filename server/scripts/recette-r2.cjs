'use strict';
// Synthetic smoke test only. No database, production host, or existing archive is used.
const assert = require('node:assert/strict');
const { randomBytes, randomUUID, randomInt } = require('node:crypto');
const { mkdtemp, writeFile, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { createServer } = require('node:http');
const archive = require('../utils/backupArchive');
const storage = require('../services/backupStorage');
const { verifyRemoteArchive, readR2 } = require('./verify-remote-archive.cjs');

async function main() {
 const mode = process.argv[2];
 if (process.argv.length !== 3 || !['--local', '--cloud'].includes(mode)) throw Error('MODE_REQUIRED');
 const local = mode === '--local';
 if (process.env.RENDER || process.env.LUMO_PILOT_MODE || process.env.LUMO_PILOT_GATE_PASSWORD ||
     process.env.DATABASE_URL || /^(prod|production)$/i.test(process.env.LUMO_DEPLOY_ENV ?? ''))
   throw Error('ISOLATED_HOST_REQUIRED');
 const env = {
   LUMO_VERIFY_REMOTE_ARCHIVE: 'true',
   LUMO_BACKUP_STORAGE: 'r2',
   LUMO_R2_ENDPOINT: local ? 'https://'+'a'.repeat(32)+'.r2.cloudflarestorage.com' : process.env.LUMO_R2_ENDPOINT,
   LUMO_R2_BUCKET: local ? 'lumo-recette-local' : process.env.LUMO_R2_BUCKET,
   LUMO_R2_ACCESS_KEY_ID: local ? 'fictitious' : process.env.LUMO_R2_ACCESS_KEY_ID,
   LUMO_R2_SECRET_ACCESS_KEY: local ? 'fictitious' : process.env.LUMO_R2_SECRET_ACCESS_KEY,
 };
 if (!local && (process.env.LUMO_R2_SYNTHETIC_SMOKE !== 'true' || env.LUMO_R2_BUCKET !== 'lumo'))
   throw Error('LUMO_TEST_BUCKET_REQUIRED');
 if (!storage.configured(env)) throw Error('R2_CONFIGURATION_REQUIRED');
 // A one-off synthetic archive never uses a real LUMO encryption key.
 delete process.env.LUMO_BACKUP_KEY_HEX;
 process.env.LUMO_BACKUP_ACTIVE_KEY_ID = 'recette-r2';
 process.env.LUMO_BACKUP_KEYS_JSON = JSON.stringify({'recette-r2': randomBytes(32).toString('hex')});
 const ownerId = randomInt(2_000_000_000, 2_100_000_000);
 const archiveId = randomUUID();
 const filename = 'lumo-'+archiveId+'.json';
 const objectKey = 'backups/'+ownerId+'/'+filename;
 const directory = await mkdtemp(join(tmpdir(),'lumo-r2-smoke-'));
 const file = join(directory,filename);
 let server;
 let failure = 'INITIALIZATION_FAILED';
 try {
   const fixture = {version:2, ownerId, archiveId, exportedAt:new Date().toISOString(),
      data:{products:[{name:'Article 100 % fictif'}], sales:[]}};
   const encrypted = Buffer.from(JSON.stringify(archive.seal(fixture)));
   const sha256 = archive.digest(encrypted);
   await writeFile(file, encrypted, {mode:0o600, flag:'wx'});
   let write = {env}, read = {env};
   if (local) {
     let stored;
     const expected = '/'+env.LUMO_R2_BUCKET+'/'+objectKey;
     server = createServer(async (req,res) => {
       if (req.url.split('?')[0] !== expected || !req.headers.authorization?.startsWith('AWS4-HMAC-SHA256')) {
         res.writeHead(403).end(); return;
       }
       if (req.method === 'PUT') {
         const chunks = [];
         for await (const chunk of req) chunks.push(chunk);
         if (req.headers['if-none-match'] !== '*' || req.headers['x-amz-meta-sha256'] !== sha256) {
           res.writeHead(400).end(); return;
         }
         if (stored) {res.writeHead(412).end(); return;}
         stored = Buffer.concat(chunks); res.writeHead(200).end(); return;
       }
       if (req.method === 'GET' && stored) {
         res.writeHead(200, {'content-length':stored.length}).end(stored); return;
       }
       res.writeHead(404).end();
     });
     await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
     const endpoint = 'http://127.0.0.1:'+server.address().port;
     write = {env,uploadR2:(opts,...rest)=>storage.uploadR2({...opts,endpoint},...rest)};
     read = {env,r2:(opts,...rest)=>readR2({...opts,endpoint},...rest)};
   } else {
     // Separate bucket-scoped, read-only identity, not the writer's key.
     if (!process.env.LUMO_R2_READ_ONLY_ACCESS_KEY_ID || !process.env.LUMO_R2_READ_ONLY_SECRET_ACCESS_KEY ||
         process.env.LUMO_R2_READ_ONLY_ACCESS_KEY_ID === env.LUMO_R2_ACCESS_KEY_ID)
       throw Error('SEPARATE_READ_ONLY_IDENTITY_REQUIRED');
     read = {env:{...env, LUMO_R2_ACCESS_KEY_ID:process.env.LUMO_R2_READ_ONLY_ACCESS_KEY_ID,
       LUMO_R2_SECRET_ACCESS_KEY:process.env.LUMO_R2_READ_ONLY_SECRET_ACCESS_KEY}};
   }
   failure = 'WRITE_OR_READBACK_FAILED';
   assert.equal((await storage.save(file,filename,ownerId,sha256,write)).status,'STORED');
   if (local) {
     failure = 'OVERWRITE_NOT_BLOCKED';
     assert.equal((await storage.save(file,filename,ownerId,sha256,write)).status,'FAILED');
   }
   failure = 'INDEPENDENT_VERIFICATION_FAILED';
   const report = await verifyRemoteArchive({ownerId,archiveId,sha256},read);
   assert.equal(report.ok,true);
   assert.deepEqual(report.counts,{products:1,sales:0});
   console.log(JSON.stringify({ok:true, mode:local?'s3-local-simule':'cloudflare-r2',
     bucket:env.LUMO_R2_BUCKET, objectKey, sha256, counts:report.counts,
     overwriteProbe:local?'refused':'not-run', databaseRestored:false}));
 } catch (e) {
   if (e.message === 'SEPARATE_READ_ONLY_IDENTITY_REQUIRED') throw e;
   process.exitCode = 2;
   console.log(JSON.stringify({ok:false, code:failure, ...(local?{}:{objectKey})}));
 } finally {
   if (server) await new Promise(resolve=>server.close(resolve));
   await rm(directory,{recursive:true,force:true});
 }
}
void main().catch(e=>{
 const code=/^[A-Z_]+$/.test(e.message)?e.message:'RECETTE_FAILED';
 console.log(JSON.stringify({ok:false,code}));
 process.exitCode=2;
});
