const {createHash}=require('node:crypto');
const {User}=require('../models');
const {sequelize}=require('../config/database');
const {fail}=require('./transactionSafety');

const reference=id=>createHash('sha256').update('lumo-account-session:'+id).digest('hex');
const entries=user=>Array.isArray(user.activeSessions)?user.activeSessions.filter(s=>typeof s?.sessionId==='string'&&s.sessionId.length>0):[];
function classify(agent){
 const a=typeof agent==='string'?agent.slice(0,500):'';
 const device=/Android/i.test(a)?'Android':/iPad/i.test(a)?'iPad':/iPhone|iPod/i.test(a)?'iPhone':/Windows/i.test(a)?'Windows':/Macintosh|Mac OS X/i.test(a)?'macOS':/Linux/i.test(a)?'Linux':null;
 const browser=/Edg[eiA]?\//i.test(a)?'Edge':/OPR\/|Opera/i.test(a)?'Opera':/Firefox\/|FxiOS\//i.test(a)?'Firefox':/Chrome\/|CriOS\//i.test(a)?'Chrome':/Safari\//i.test(a)?'Safari':null;
 return {device,browser};
}
function view(user,activeId){
 return entries(user).slice().reverse().map(session=>{
  const date=session.createdAt?new Date(session.createdAt):null;
  return {id:reference(session.sessionId),current:activeId===session.sessionId,createdAt:date&&Number.isFinite(date.getTime())?date.toISOString():null,...classify(session.userAgent)};
 }).sort((a,b)=>Number(b.current)-Number(a.current));
}
async function revoke(userId,currentId,target){
 if(target!=='others'&&!/^[a-f0-9]{64}$/.test(target))throw fail('Session introuvable',404);
 return sequelize.transaction(async transaction=>{
  const user=await User.findByPk(userId,{transaction,lock:transaction.LOCK.UPDATE});
  if(!user||user.isSuspended||!entries(user).some(s=>s.sessionId===currentId))throw fail('Session invalide',401);
  if(target===reference(currentId))throw fail('Utilisez la déconnexion pour fermer la session actuelle',409);
  const before=entries(user),after=before.filter(s=>s.sessionId===currentId||(target!=='others'&&reference(s.sessionId)!==target));
  const revoked=before.length-after.length;
  if(!revoked&&target!=='others')throw fail('Session introuvable',404);
  if(revoked){user.activeSessions=after;await user.save({hooks:false,fields:['activeSessions'],transaction});}
  return {sessions:view(user,currentId),revoked};
 });
}
module.exports={view,revoke};
