const fs=require('node:fs/promises');
const {Op}=require('sequelize');
jest.mock('node-cron',()=>({schedule:jest.fn()}));
jest.mock('../models',()=>({User:{findAll:jest.fn()},BackupRun:{findAll:jest.fn(),create:jest.fn()}}));
jest.mock('../utils/backupArchive',()=>({ready:jest.fn(),create:jest.fn()}));
jest.mock('../services/backupStorage',()=>({save:jest.fn()}));
jest.mock('../utils/logger',()=>({warn:jest.fn(),error:jest.fn()}));
const cron=require('node-cron');
const {User,BackupRun}=require('../models');
const archive=require('../utils/backupArchive');
const storage=require('../services/backupStorage');
const {executeDailyBackup,initBackupCron}=require('../cron/backupCron');
const archiveId='12345678-1234-1234-1234-123456789abc';
const buffer=Buffer.from('synthetic fixture only'),digest='a'.repeat(64);
const owner=(id,backupTime)=>({id,preferences:{autoBackupEnabled:true,backupTime}});
const at=when=>({now:()=>new Date(when)});
let owners,runs;

beforeEach(()=>{
 jest.resetAllMocks();
 jest.replaceProperty(process,'env',{...process.env,LUMO_AUTO_BACKUP:'true'});
 owners=[];runs=new Map();
 archive.ready.mockReturnValue(true);
 archive.create.mockResolvedValue({archive:{archiveId},buffer,digest});
 User.findAll.mockImplementation(async ({where,limit})=>owners.filter(x=>x.id>where.id[Op.gt]).slice(0,limit));
 BackupRun.findAll.mockImplementation(async ({where})=>where.ownerId[Op.in].filter(id=>runs.has(id+':'+where.scheduleKey)).map(ownerId=>({ownerId})));
 BackupRun.create.mockImplementation(async input=>{
  const key=input.ownerId+':'+input.scheduleKey;
  if(runs.has(key))throw Object.assign(new Error('already claimed'),{name:'SequelizeUniqueConstraintError'});
  const row={...input,update:jest.fn(async fields=>Object.assign(row,fields))};
  runs.set(key,row);return row;
 });
 storage.save.mockResolvedValue({status:'STORED',failure:null});
});
afterEach(()=>jest.restoreAllMocks());

test('starts an unclaimed overdue snapshot on the same Kinshasa date, not before schedule',async()=>{
 owners=[owner(1,'20:00'),owner(2,'20:45'),owner(3,'09:99')];
 await executeDailyBackup(at('2026-12-08T19:40:00Z'));
 expect(BackupRun.create).toHaveBeenCalledTimes(1);
 expect(BackupRun.create).toHaveBeenCalledWith({ownerId:1,mode:'SCHEDULED',scheduleKey:'2026-12-08',status:'RUNNING'});
 expect(runs.get('1:2026-12-08')).toMatchObject({archiveId,digest,bytes:buffer.length,status:'STORED',finishedAt:expect.any(Date)});
 const file=storage.save.mock.calls[0][0];
 await expect(fs.stat(file)).rejects.toMatchObject({code:'ENOENT'});
 await executeDailyBackup(at('2026-12-08T19:46:00Z'));
 expect(archive.create.mock.calls).toEqual([[1],[2]]);
});

test('does not replay a partially uploaded or interrupted attempt, even after restart',async()=>{
 owners=[owner(1,'06:00'),owner(2,'06:00'),owner(3,'06:00')];
 runs.set('1:2026-12-08',{status:'RUNNING'});
 runs.set('2:2026-12-08',{status:'PARTIAL'});
 storage.save.mockImplementation(async()=>{
  expect(runs.get('3:2026-12-08')).toMatchObject({status:'RUNNING',archiveId,digest});
  return {status:'PARTIAL',failure:'R2_COPY_FAILED'};
 });
 await executeDailyBackup(at('2026-12-08T12:00:00Z'));
 await executeDailyBackup(at('2026-12-08T13:00:00Z'));
 expect(archive.create.mock.calls).toEqual([[3]]);
 expect(runs.get('3:2026-12-08')).toMatchObject({status:'PARTIAL',failure:'R2_COPY_FAILED',digest});
});
test('never contacts cloud storage if persisting the archive reference fails',async()=>{
 owners=[owner(1,'00:00')];
 const update=jest.fn().mockRejectedValueOnce(new Error('db unavailable')).mockResolvedValue(null);
 BackupRun.create.mockResolvedValueOnce({update});
 await executeDailyBackup(at('2026-12-08T05:30:00Z'));
 expect(update).toHaveBeenNthCalledWith(1,{archiveId,digest,bytes:buffer.length});
 expect(update).toHaveBeenNthCalledWith(2,expect.objectContaining({status:'FAILED'}));
 expect(storage.save).not.toHaveBeenCalled();
});
test('steps through owner batches, but cannot double upload after a concurrent claim',async()=>{
 owners=Array.from({length:101},(_,i)=>owner(i+1,i<100?'23:58':'00:01'));
 BackupRun.create.mockRejectedValueOnce(Object.assign(new Error('other replica won'),{name:'SequelizeUniqueConstraintError'}));
 await executeDailyBackup(at('2026-12-08T13:00:00Z'));
 expect(User.findAll).toHaveBeenCalledTimes(2);
 expect(BackupRun.create).toHaveBeenCalledWith(expect.objectContaining({ownerId:101,scheduleKey:'2026-12-08'}));
 expect(archive.create).not.toHaveBeenCalled();
});
test('does not backfill yesterday, and accepts midnight in the next Kinshasa day',async()=>{
 owners=[owner(1,'00:00')];
 await executeDailyBackup(at('2026-12-08T23:01:00Z'));
 expect([...runs.keys()]).toEqual(['1:2026-12-09']);
});
test('unchanged safety gate blocks database and storage when disabled',async()=>{
 process.env.LUMO_AUTO_BACKUP='false';
 await executeDailyBackup();
 expect(User.findAll).not.toHaveBeenCalled();
 expect(BackupRun.create).not.toHaveBeenCalled();
 expect(storage.save).not.toHaveBeenCalled();
});
test('starts catch-up immediately and registers the scheduler once',async()=>{
 cron.schedule.mockReturnValue({stop:jest.fn()});
 const first=initBackupCron(),second=initBackupCron();
 expect(first).toBe(second);
 expect(cron.schedule).toHaveBeenCalledTimes(1);
 expect(cron.schedule).toHaveBeenCalledWith('* * * *',expect.any(Function),{timezone:'Africa/Kinshasa'});
 expect(User.findAll).toHaveBeenCalledTimes(1);
 await new Promise(resolve=>setImmediate(resolve));
});
