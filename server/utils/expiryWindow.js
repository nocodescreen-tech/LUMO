const EXPIRY_NOTICE_DAYS=30;
const plus=(day,days)=>new Date(Date.parse(day)+days*86400000).toISOString().slice(0,10);
function expiryWindow(today){
 return {today,tomorrow:plus(today,1),limit:plus(today,EXPIRY_NOTICE_DAYS)};
}
module.exports={expiryWindow,EXPIRY_NOTICE_DAYS};
