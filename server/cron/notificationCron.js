const cron=require('node-cron');
const {User}=require('../models');
const {Op}=require('sequelize');
const svc=require('../utils/notificationService');
const logger=require('../utils/logger');
let running=false,cursor=0;

function scheduleMode(env=process.env){
 if(env.LUMO_ALERT_CRON==='false')return null;
 if(env.LUMO_ALERT_CRON==='true')return 'all';
 return env.NODE_ENV==='production'?'expiry':null;
}
async function run(mode='all'){
 if(running)return;
 running=true;
 try{
  const scope=mode==='expiry'?{role:'admin',parentId:null,isVerified:true,isAdminValidated:true}:{role:{[Op.ne]:'superadmin'}};
  const users=await User.findAll({where:{...scope,id:{[Op.gt]:cursor},isSuspended:false},attributes:['id'],order:[['id','ASC']],limit:100});
  for(const u of users){
   try{if(mode==='expiry')await svc.scanExpiry(u.id);else await svc.scan(u.id);}
   catch{logger.warn('Personal alert scan failed');}
   cursor=u.id;
  }
  if(users.length<100)cursor=0;
 }catch{logger.warn('Alert scheduler failed');}finally{running=false;}
}
function initNotificationCron(){
 const mode=scheduleMode();
 if(!mode)return;
 return cron.schedule('*/15 * * * *',()=>void run(mode),{timezone:'Africa/Kinshasa'});
}
module.exports={initNotificationCron,run,scheduleMode};
