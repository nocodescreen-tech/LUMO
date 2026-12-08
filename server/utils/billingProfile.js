const {sequelize}=require('../config/database');
const {GlobalSetting,User}=require('../models');
const {fail}=require('./transactionSafety');

const limits={name:120,address:240,phone:48,email:160,registration:100,taxId:100,footer:360};
const empty=()=>Object.fromEntries(Object.keys(limits).map(key=>[key,'']));
const keyFor=id=>'document_issuer_v1:'+id;

function normalizeFields(source){
 if(!source||typeof source!=='object'||Array.isArray(source)||Object.keys(source).some(k=>!Object.hasOwn(limits,k)))throw fail('Profil de facturation invalide');
 const result=empty();
 for(const [key,limit] of Object.entries(limits)){
  if(!Object.hasOwn(source,key))continue;
  const value=source[key];
  if(typeof value!=='string'||value.length>limit||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value)||(!['address','footer'].includes(key)&&/[\r\n\t]/.test(value)))throw fail('Champ de facturation invalide : '+key);
  result[key]=value.trim();
 }
 if(result.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result.email))throw fail('Adresse e-mail de facturation invalide');
 return result;
}
function base(owner){
 return {name:owner.entreprise?.nom||owner.nom,address:owner.entreprise?.adresse||'',phone:owner.entreprise?.telephone||owner.telephone||''};
}
function readRow(row){
 if(!row)return {revision:0,fields:empty()};
 const parsed=JSON.parse(row.value);
 if(!Number.isSafeInteger(parsed.revision)||parsed.revision<1)throw Error('Profil de facturation illisible.');
 return {revision:parsed.revision,fields:normalizeFields(parsed.fields)};
}
function snapshot(owner,fields){
 return {...base(owner),...Object.fromEntries(Object.entries(fields).filter(([,v])=>v!==''))};
}
async function profile(owner,transaction){
 const current=readRow(await GlobalSetting.findOne({where:{key:keyFor(owner.id)},transaction}));
 return {...current,issuer:snapshot(owner,current.fields)};
}
async function update(ownerId,input){
 if(!input||!Number.isSafeInteger(input.revision)||input.revision<0)throw fail('Version du profil de facturation invalide');
 const fields=normalizeFields(input.fields);
 return sequelize.transaction(async transaction=>{
  const owner=await User.findByPk(ownerId,{transaction,lock:transaction.LOCK.UPDATE});
  if(!owner||owner.parentId||owner.role!=='admin'||owner.isSuspended)throw fail('Modification réservée au propriétaire',403);
  const key=keyFor(owner.id);
  const row=await GlobalSetting.findOne({where:{key},transaction,lock:transaction.LOCK.UPDATE});
  const before=readRow(row);
  if(before.revision!==input.revision)throw fail('Profil modifié sur un autre appareil. Rechargez avant d’enregistrer.',409);
  if(JSON.stringify(before.fields)===JSON.stringify(fields))return {...before,issuer:snapshot(owner,fields)};
  const next={revision:before.revision+1,fields};
  const value=JSON.stringify(next);
  if(row)await row.update({value},{transaction});else await GlobalSetting.create({key,value},{transaction});
  return {...next,issuer:snapshot(owner,fields)};
 });
}
module.exports={normalizeFields,snapshot,profile,update};
