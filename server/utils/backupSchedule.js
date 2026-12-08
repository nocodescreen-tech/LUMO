const TZ='Africa/Kinshasa';
const DEFAULT_TIME='00:00';
const validTime=value=>typeof value==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
const ownerCanSchedule=user=>user?.role==='admin'&&user.parentId==null&&user.isVerified===true&&user.isAdminValidated===true&&!user.isSuspended;
const scheduleFromPreferences=(preferences,available)=>({
 enabled:preferences?.autoBackupEnabled===true,
 time:validTime(preferences?.backupTime)?preferences.backupTime:DEFAULT_TIME,
 timezone:TZ,
 available,
});
// Old clients echo these keys when saving general preferences; the dedicated endpoint owns them.
function profilePreferences(input){
 if(!input||typeof input!=='object'||Array.isArray(input))return null;
 const {autoBackupEnabled,backupTime,...safe}=input;
 return Object.keys(safe).length?safe:null;
}
module.exports={TZ,DEFAULT_TIME,validTime,ownerCanSchedule,scheduleFromPreferences,profilePreferences};
