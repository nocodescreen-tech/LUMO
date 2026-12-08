const EXPIRY_NOTICE_DAYS=30;
const SUPPORTED_EXPIRY_NOTICE_DAYS=Object.freeze([7,14,30]);
const validExpiryNoticeDays=value=>SUPPORTED_EXPIRY_NOTICE_DAYS.includes(value);
const plus=(day,days)=>new Date(Date.parse(day)+days*86400000).toISOString().slice(0,10);
function expiryWindow(today,requested){
 const days=validExpiryNoticeDays(requested)?requested:EXPIRY_NOTICE_DAYS;
 return {today,tomorrow:plus(today,1),limit:plus(today,days),days};
}
function expiryAlertPath(stage,days){
 if(!['near','expired','today'].includes(stage))return '/inventory?tab=lots';
 return '/inventory?tab=lots&expiry='+stage+
  (stage==='near'&&validExpiryNoticeDays(days)&&days!==EXPIRY_NOTICE_DAYS?'&days='+days:'');
}
module.exports={expiryWindow,expiryAlertPath,validExpiryNoticeDays,EXPIRY_NOTICE_DAYS,SUPPORTED_EXPIRY_NOTICE_DAYS};
