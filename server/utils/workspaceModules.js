const {sequelize}=require('../config/database');
const {Op}=require('sequelize');
const {GlobalSetting,User,CashSession,BarTicket,BarBottle}=require('../models');

const core=Object.freeze(['products','sales','clients']);
const catalog=Object.freeze({
  pos:['products','sales'],
  barcode:['pos'],
  bar:['pos'],
  purchases:['products'],
  suppliers:[],
  documents:['clients'],
  analytics:[],
  ai:['analytics'],
  crm:['clients'],
  budgets:[],
  expenseApprovals:[],
  accounting:[],
  receivables:['clients'],
  treasury:['accounting'],
  hr:[],
  staffAssignments:['hr'],
  leave:['hr'],
  payroll:['hr'],
});
const addedInV2=['crm','budgets','expenseApprovals','accounting','receivables','treasury','hr','staffAssignments','leave','payroll'];
const defaults=['pos','purchases','documents',...addedInV2];
const keyFor=ownerId=>'workspace_modules_v1:'+ownerId;
function closeDependencies(input) {
 const enabled=new Set();
 function add(id) {
  if(!Object.hasOwn(catalog,id)||enabled.has(id))return;
  enabled.add(id);
  for(const dependency of catalog[id])add(dependency);
 }
 for(const id of input)add(id);
 return Object.keys(catalog).filter(id=>enabled.has(id));
}
function resolvePlan(current,id,on) {
 if(!Object.hasOwn(catalog,id)||typeof on!=='boolean')return {error:'INVALID_MODULE'};
 if(on){const enabled=closeDependencies([...current,id]);return {enabled,added:enabled.filter(x=>!current.includes(x))};}
 const blockers=current.filter(other=>other!==id&&closeDependencies([other]).includes(id));
 return blockers.length?{error:'MODULE_REQUIRED',blockers}:{enabled:current.filter(x=>x!==id),added:[]};
}
function legacy(prefs){
 const old=Array.isArray(prefs?.enabledModules)?prefs.enabledModules:[];
 return {revision:0,enabled:closeDependencies([...defaults,...old]),configured:false};
}
function decode(row){
 if(!row)return null;
 const plan=JSON.parse(row.value);
 if(!Number.isSafeInteger(plan?.revision)||plan.revision<1||!Array.isArray(plan.enabled))throw Error('Configuration des modules illisible.');
 return {revision:plan.revision,enabled:closeDependencies(plan.catalogVersion>=2?plan.enabled:[...plan.enabled,...addedInV2]),configured:true};
}
async function configured(ownerId,transaction) {
 if(!Number.isSafeInteger(ownerId)||ownerId<=0)return null;
 return decode(await GlobalSetting.findOne({where:{key:keyFor(ownerId)},attributes:['value'],transaction}));
}
async function initialize(ownerId,transaction){
 const value=JSON.stringify({revision:1,enabled:[],configured:true,catalogVersion:2});
 await GlobalSetting.create({key:keyFor(ownerId),value},{transaction});
}
async function read(owner) { return await configured(owner.id)||legacy(owner.preferences); }
async function change(ownerId,payload) {
 if(!payload||typeof payload.id!=='string'||typeof payload.enabled!=='boolean'||!Number.isSafeInteger(payload.revision)||payload.revision<0
     || !Object.hasOwn(catalog,payload.id))return {error:'INVALID_MODULE'};
 return sequelize.transaction(async transaction=>{
  const owner=await User.findByPk(ownerId,{transaction,lock:transaction.LOCK.UPDATE});
  if(!owner||owner.parentId||owner.role!=='admin'||owner.isSuspended) return {error:'MODULE_OWNER_ONLY'};
  const key=keyFor(ownerId);
  const row=await GlobalSetting.findOne({where:{key},transaction,lock:transaction.LOCK.UPDATE});
  const before=decode(row)||legacy(owner.preferences);
  if(before.revision!==payload.revision)return {error:'MODULE_PLAN_CHANGED',plan:before};
  const outcome=resolvePlan(before.enabled,payload.id,payload.enabled);
  if(outcome.error)return outcome;
  if(outcome.enabled.join('|')===before.enabled.join('|'))return {plan:before,added:[]};
  if(payload.id==='pos'&&!payload.enabled&&await CashSession.findOne({where:{userId:owner.id,status:'OPEN'},attributes:['id'],transaction})){
   return {error:'MODULE_OPEN_REGISTER'};
  }
  if(payload.id==='bar'&&!payload.enabled&&await BarTicket.findOne({where:{userId:owner.id,status:'OPEN'},attributes:['id'],transaction}))return {error:'MODULE_OPEN_BAR_TICKET'};
  if(payload.id==='bar'&&!payload.enabled&&await BarBottle.findOne({where:{userId:owner.id,remainingMl:{[Op.gt]:0}},attributes:['id'],transaction}))return {error:'MODULE_OPEN_BAR_BOTTLE'};
  const plan={enabled:outcome.enabled,revision:before.revision+1,configured:true};
  const value=JSON.stringify({...plan,catalogVersion:2});
  if(row)await row.update({value},{transaction});else await GlobalSetting.create({key,value},{transaction});
  return {plan,added:outcome.added};
 });
}
module.exports={catalog,core,closeDependencies,resolvePlan,legacy,configured,initialize,read,change};
