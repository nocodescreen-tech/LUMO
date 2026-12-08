const {BackupRun,User}=require('../models');
const {sequelize}=require('../config/database');
const storage=require('../services/backupStorage');
const {validTime,ownerCanSchedule,scheduleFromPreferences}=require('../utils/backupSchedule');
const {Op}=require('sequelize');
const archive=require('../utils/backupArchive');
const {sendEmail}=require('../utils/emailService');
const {fail}=require('../utils/transactionSafety');
const {sendResponse}=require('../utils/response');
const available=()=>process.env.LUMO_AUTO_BACKUP==='true'&&archive.ready()&&storage.configured();
async function run(req,mode,deliver){
 if(!archive.ready())throw fail('Clé de sauvegarde serveur non configurée',503);
 const row=await BackupRun.create({ownerId:req.user.id,mode,status:'RUNNING'});
 try{const output=await archive.create(req.user.id);await deliver(output);
 await row.update({status:mode==='DOWNLOAD'?'GENERATED':'DELIVERED',archiveId:output.archive.archiveId,bytes:output.buffer.length,digest:output.digest,finishedAt:new Date()});return output;
 }catch(e){await row.update({status:'FAILED',failure:e.statusCode===413?'SIZE_LIMIT':'BACKUP_FAILED',finishedAt:new Date()});throw e;}
}
exports.exportBackup=async(req,res,next)=>{try{
 const output=await run(req,'DOWNLOAD',async()=>{});res.set('Cache-Control','no-store');res.attachment('lumo-archive-'+output.archive.archiveId+'.json');res.type('application/json').send(output.buffer);
}catch(e){next(e)}};
exports.exportEmailBackup=async(req,res,next)=>{try{
 if(req.user.isVerified!==true)throw fail('Adresse email non vérifiée',403);
 if(req.body.confirm!==true)throw fail('Confirmation de l’envoi requise');
 await run(req,'EMAIL',async output=>{const result=await sendEmail({email:req.user.email,subject:'Archive chiffrée LUMO',html:'<p>Votre archive chiffrée est jointe. Conservez-la dans un espace sécurisé.</p>',attachments:[{filename:'lumo-archive-'+output.archive.archiveId+'.json',content:output.buffer}]});if(result!==true)throw fail('Envoi indisponible',503)});
 return res.json({message:'Archive transmise au service email'});
}catch(e){next(e)}};
exports.previewBackup=async(req,res,next)=>{try{const payload=archive.open(req.body,req.user.id);return res.json({version:2,archiveId:payload.archiveId,exportedAt:payload.exportedAt,counts:Object.fromEntries(Object.entries(payload.data).map(([k,v])=>[k,v.length])),authenticated:true,restoreAvailable:false});}catch(e){next(e)}};
exports.importBackup=async(req,res)=>res.status(409).json({message:'Restauration de production non disponible. Vérifiez l’archive et contactez le support pour une procédure isolée.'});
exports.history=async(req,res,next)=>{
 try{
  const ownerId=req.user.id,page=Math.max(1,Math.min(100000,parseInt(req.query.page)||1)),limit=Math.max(1,Math.min(50,parseInt(req.query.limit)||20));
  const [result,lastSuccess]=await Promise.all([
   BackupRun.findAndCountAll({where:{ownerId},attributes:['id','ownerId','mode','scheduleKey','status','archiveId','bytes','digest','failure','createdAt','finishedAt'],order:[['id','DESC']],limit,offset:(page-1)*limit}),
   BackupRun.findOne({where:{ownerId,status:{[Op.in]:['GENERATED','DELIVERED','STORED']},finishedAt:{[Op.ne]:null}},order:[['finishedAt','DESC'],['id','DESC']],attributes:['mode','status','finishedAt']}),
  ]);
  res.set('Cache-Control','no-store');
  const schedule=ownerCanSchedule(req.user)?scheduleFromPreferences(req.user.preferences,available()):null;
  return sendResponse(res,200,{ready:archive.ready(),rows:result.rows,total:result.count,page,limit,lastSuccess,schedule},'Historique des sauvegardes');
 }catch(e){next(e)}
};
exports.updateSchedule=async(req,res,next)=>{
 try{
  if(!ownerCanSchedule(req.user))throw fail('Réservé au propriétaire vérifié de l’entreprise.',403);
  const {enabled,time}=req.body||{};
  if(typeof enabled!=='boolean'||!validTime(time)||Object.keys(req.body).length!==2)
   throw fail('Choisissez une heure valide au format HH:mm et un état de sauvegarde.',400);
  const serverReady=available();
  if(enabled&&!serverReady)throw fail('Les sauvegardes automatiques ne sont pas configurées sur le serveur.',503);
  const schedule=await sequelize.transaction(async transaction=>{
   const owner=await User.findByPk(req.user.id,{transaction,lock:transaction.LOCK.UPDATE});
   if(!ownerCanSchedule(owner))throw fail('Réservé au propriétaire vérifié de l’entreprise.',403);
   owner.preferences={...owner.preferences,autoBackupEnabled:enabled,backupTime:time};
   await owner.save({fields:['preferences'],transaction});
   return scheduleFromPreferences(owner.preferences,serverReady);
  });
  res.set('Cache-Control','no-store');
  return sendResponse(res,200,schedule,'Planification enregistrée');
 }catch(error){next(error);}
};
