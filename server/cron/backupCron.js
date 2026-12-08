const cron=require('node-cron');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {Op}=require('sequelize');
const {User,BackupRun}=require('../models');
const archive=require('../utils/backupArchive');
const storage=require('../services/backupStorage');
const logger=require('../utils/logger');

const TZ='Africa/Kinshasa';
const OWNER_BATCH=100;
const localClock=new Intl.DateTimeFormat('en-GB',{
 timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23',
});
const scheduledTime=/^(?:[01]\d|2[0-3]):[0-5]\d$/;
let running=false,task;

function localSlot(now){
 const parts=Object.fromEntries(localClock.formatToParts(now).map(({type,value})=>[type,value]));
 return {day:parts.year+'-'+parts.month+'-'+parts.day,clock:parts.hour+':'+parts.minute};
}

function enabled(){
 return process.env.LUMO_AUTO_BACKUP==='true'&&archive.ready();
}

async function runForOwner(ownerId,day){
 let row;
 try{
  row=await BackupRun.create({ownerId,mode:'SCHEDULED',scheduleKey:day,status:'RUNNING'});
 }catch(error){
  // The database uniqueness constraint remains authoritative when replicas race.
  if(error.name!=='SequelizeUniqueConstraintError')logger.warn('Backup claim failed');
  return;
 }
 let dir;
 try{
  const output=await archive.create(ownerId);
  dir=await fs.mkdtemp(path.join(os.tmpdir(),'lumo-backup-'));
  const filename='lumo-'+output.archive.archiveId+'.json', file=path.join(dir,filename);
  await fs.writeFile(file,output.buffer,{mode:0o600});
  // Keep an independent reference before any network write, even if the process exits mid-upload.
  await row.update({archiveId:output.archive.archiveId,bytes:output.buffer.length,digest:output.digest});
  const outcome=await storage.save(file,filename,ownerId,output.digest);
  if(outcome.status!=='STORED')logger.warn('Scheduled encrypted backup did not reach all destinations: '+outcome.failure);
  await row.update({...outcome,finishedAt:new Date()});
 }catch{
  try{await row.update({status:'FAILED',failure:'BACKUP_FAILED',finishedAt:new Date()});}
  catch{logger.warn('Scheduled backup run status could not be recorded');}
  logger.warn('Scheduled encrypted backup failed');
 }finally{
  if(dir)await fs.rm(dir,{recursive:true,force:true}).catch(()=>logger.warn('Backup temporary file could not be removed'));
 }
}

async function executeDailyBackup({now=()=>new Date()}={}){
 if(running||!enabled())return;
 running=true;
 try{
  const {day}=localSlot(now());
  let after=0;
  for(;;){
   if(localSlot(now()).day!==day)break;
   const owners=await User.findAll({
    where:{id:{[Op.gt]:after},role:'admin',parentId:null,isSuspended:false,isVerified:true,isAdminValidated:true,preferences:{[Op.contains]:{autoBackupEnabled:true}}},
    attributes:['id','preferences'],order:[['id','ASC']],limit:OWNER_BATCH,
   });
   if(!owners.length)break;
   const slot=localSlot(now());
   if(slot.day!==day)break;
   const {clock}=slot;
   const due=owners.filter(owner=>{
    const time=owner.preferences?.backupTime??'00:00';
    return typeof time==='string'&&scheduledTime.test(time)&&time<=clock;
   });
   if(due.length){
    // Skip existing claims in one read per batch, not a failed INSERT every minute per owner.
    const registered=await BackupRun.findAll({
     where:{ownerId:{[Op.in]:due.map(owner=>owner.id)},scheduleKey:day},attributes:['ownerId'],
    });
    const registeredIds=new Set(registered.map(row=>row.ownerId));
    for(const owner of due){
     if(localSlot(now()).day!==day)return;
     if(!registeredIds.has(owner.id))await runForOwner(owner.id,day);
    }
   }
   after=owners[owners.length-1].id;
   if(owners.length<OWNER_BATCH)break;
  }
 }catch{logger.error('Backup scheduler failed');}
 finally{running=false;}
}

function initBackupCron(){
 if(task)return task;
 if(!enabled()){logger.warn('Encrypted automatic backup disabled: configuration required');return;}
 task=cron.schedule('* * * *',()=>void executeDailyBackup(),{timezone:TZ});
 // Recover an unclaimed backup for today even when startup did not fall on the configured minute.
 void executeDailyBackup();
 return task;
}
module.exports={initBackupCron,executeDailyBackup};
