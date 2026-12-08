const {User,Notification,NotificationSetting,ExpenseRequest,ExpensePolicy,LeaveRequest,Receivable,InventoryLot,AccessRevision}=require('../models');
const {sequelize}=require('../config/database');
const {Op}=require('sequelize');
const {fail,currency}=require('./transactionSafety');
const {today}=require('./lotService');
const {expiryWindow,expiryAlertPath,validExpiryNoticeDays,EXPIRY_NOTICE_DAYS,SUPPORTED_EXPIRY_NOTICE_DAYS}=require('./expiryWindow');
const budget=require('./budgetService');
const workspaceModules=require('./workspaceModules');
const moduleFor={EXPENSE_QUEUE:'expenseApprovals',PERSONAL_EXPENSE:'expenseApprovals',BUDGET:'budgets',RECEIVABLE:'receivables',LEAVE_QUEUE:'leave',PERSONAL_LEAVE:'leave'};
const labels={STOCK:'Stock physique faible',EXPENSE_QUEUE:'Dépenses à contrôler',BUDGET:'Budgets',RECEIVABLE:'Créances échues',LEAVE_QUEUE:'Congés à traiter',EXPIRY:'Péremption des lots',ACCESS:'Modifications des accès',PERSONAL_EXPENSE:'Mes demandes de dépenses',PERSONAL_LEAVE:'Mes congés'};
const owner=u=>u.role==='admin'&&!u.parentId;
const has=(u,p)=>Array.isArray(u.permissions)&&u.permissions.includes(p);
function categories(u){if(owner(u))return ['STOCK','EXPENSE_QUEUE','BUDGET','RECEIVABLE','LEAVE_QUEUE','EXPIRY','ACCESS'];if(!u.parentId)return [];return [...(has(u,'expenses.review')?['EXPENSE_QUEUE']:[]),...(has(u,'expenses.request')?['PERSONAL_EXPENSE']:[]),'PERSONAL_LEAVE'];}
function visibility(u){return {userId:u.id,archivedAt:null,[Op.or]:[{category:null},{category:{[Op.in]:categories(u)}}]};}
const emit=id=>{try{global.io?.to('user_'+id).emit('notification',{refresh:true})}catch(_){}};
async function expiryDrafts(userId,uid,date,transaction,noticeDays){
 const drafts=[];
 const window=expiryWindow(date,noticeDays);
   const [lots]=await sequelize.query(`
    WITH candidates AS (
     SELECT l.id,l.code,l."expiresOn"::text AS expiry,p.nom AS product,
       CASE WHEN l."expiresOn" < CAST(:date AS date) THEN 'expired'
            WHEN l."expiresOn" = CAST(:date AS date) THEN 'today' ELSE 'near' END AS stage
     FROM "InventoryLots" l JOIN "Products" p ON p.id=l."productId" AND p."userId"=l."userId"
     WHERE l."userId"=:uid AND l.quantity>0 AND p."deletedAt" IS NULL
       AND l."expiresOn"<=CAST(:limit AS date)
    ), ranked AS (
     SELECT *,count(*) OVER(PARTITION BY stage)::integer AS total,
       row_number() OVER(PARTITION BY stage ORDER BY expiry,id) AS position FROM candidates
    )
    SELECT product,code,expiry,stage,total FROM ranked WHERE position<=3 ORDER BY stage,position
   `,{replacements:{uid,date,limit:window.limit},transaction});
   const stages={
    expired:['Lots périmés','date dépassée','ERROR'],
    today:['Lots qui expirent aujourd’hui','date limite aujourd’hui','ERROR'],
    near:['Lots proches de la péremption','date limite dans les '+window.days+' jours','WARNING'],
   };
   for(const [stage,[title,detail,priority]] of Object.entries(stages)){
    const sample=lots.filter(l=>l.stage===stage);
    if(!sample.length)continue;
    const count=sample[0].total;
    const names=sample.map(l=>String(l.product).slice(0,80)+' · lot '+String(l.code).slice(0,50)+' ('+l.expiry.split('-').reverse().join('/')+')');
    const rest=count-sample.length;
    drafts.push({userId,category:'EXPIRY',dedupeKey:'EXPIRY:'+date+':'+stage,titre:title,contenu:
      count+' lot(s) avec du stock restant, '+detail+' : '+names.join(' ; ')+(rest>0?' ; + '+rest+' autre(s)':'')+'.',
      type:priority,targetPath:expiryAlertPath(stage,window.days),lu:false});
   }
 return drafts;
}
async function persist(items,transaction){
 let created=0;
 for(const notice of items){const [,fresh]=await Notification.findOrCreate({where:{userId:notice.userId,dedupeKey:notice.dedupeKey},defaults:notice,transaction});if(fresh)created++;}
 return created;
}
async function scanExpiry(userId,{date=today()}={}){
 const created=await sequelize.transaction(async transaction=>{
  await sequelize.query('SELECT pg_advisory_xact_lock(5140319, :id)',{replacements:{id:userId},transaction});
  const user=await User.findByPk(userId,{transaction,attributes:['id','parentId','role','isSuspended','isVerified','isAdminValidated','preferences']});
  if(!user||!owner(user)||user.isSuspended||!user.isVerified||!user.isAdminValidated)return 0;
  const pref=await NotificationSetting.findOne({where:{userId},transaction});
  if((pref?.muted||[]).includes('EXPIRY'))return 0;
  return persist(await expiryDrafts(userId,userId,date,transaction,user.preferences?.expiryNoticeDays),transaction);
 });
 if(created)emit(userId);
 return {created};
}
async function scan(userId,{force=false}={}){
 const result=await sequelize.transaction(async t=>{
  await sequelize.query('SELECT pg_advisory_xact_lock(5140319, :id)',{replacements:{id:userId},transaction:t});
  const u=await User.findByPk(userId,{transaction:t});if(!u||u.isSuspended)return {created:0,skipped:true};
  const uid=u.parentId||u.id,org=owner(u)?u:u.parentId?await User.findByPk(uid,{transaction:t}):null;
  if(!org||!owner(org)||org.isSuspended)return {created:0,skipped:true};
  const [pref]=await NotificationSetting.findOrCreate({where:{userId},defaults:{muted:[]},transaction:t});
  if(!force&&pref.lastScanAt&&Date.now()-new Date(pref.lastScanAt).getTime()<60000)return {created:0,skipped:true,lastScanAt:pref.lastScanAt};
  const plan=await workspaceModules.configured(uid,t);
  const date=today(),available=new Set(categories(u).filter(k=>!(pref.muted||[]).includes(k)&&(!plan||!moduleFor[k]||plan.enabled.includes(moduleFor[k])))),items=[];
  function add(category,key,title,body,type,path){if(available.has(category))items.push({userId,category,dedupeKey:category+':'+key,titre:title,contenu:body,type,targetPath:path,lu:false});}
  const daily=(category,count,title,body,type,path,suffix='')=>{if(count>0)add(category,date+suffix,title,body,type,path)};
  if(available.has('STOCK')){
   const [r]=await sequelize.query('SELECT count(*)::integer AS n FROM "Products" WHERE "userId"= :uid AND "deletedAt" IS NULL AND stock<COALESCE("stockAlerte",5)',{replacements:{uid},transaction:t});const n=r[0].n;
   daily('STOCK',n,'Stock physique sous le seuil',n+' produit(s) sous leur seuil global au moment du contrôle. Vérifiez les disponibilités par entrepôt.','WARNING','/inventory');
  }
  if(available.has('EXPENSE_QUEUE')){
   const p=await ExpensePolicy.findOne({where:{userId:uid},order:[['id','DESC']],transaction:t});
   const where={userId:uid,status:'PENDING'};
   if(!owner(u)){where.requesterId={[Op.ne]:u.id};where.reviewedBy=null;where[Op.or]=[{dualRequired:true},...(p?.dualThreshold!=null&&p.currency===currency(org.entreprise?.devise)?[{currency:p.currency,amount:{[Op.gte]:p.dualThreshold}}]:[])];}
   const n=await ExpenseRequest.count({where,transaction:t});daily('EXPENSE_QUEUE',n,owner(u)?'Demandes de dépenses en attente':'Premier contrôle requis',n+' demande(s) à consulter au moment du contrôle.','WARNING','/expense-approvals');
  }
  if(available.has('BUDGET')){
   const plans=await budget.current(uid,currency(org.entreprise?.devise),t,date);let near=0,over=0;
   for(const p of plans.slice(0,100)){const f=await budget.figures(p,t,null,date);if(f.over)over++;else if(f.near)near++;}
   const suffix=plans.length>100?' Contrôle limité aux 100 premières enveloppes ; ouvrez le registre complet.':'';
   daily('BUDGET',near,'Budgets proches du plafond',near+' enveloppe(s) mobilisée(s) à 80 % ou plus.'+suffix,'WARNING','/budgets',':near');
   daily('BUDGET',over,'Budgets dépassés',over+' enveloppe(s) au-delà du plafond.'+suffix,'ERROR','/budgets',':over');
  }
  if(available.has('RECEIVABLE')){const n=await Receivable.count({where:{userId:uid,balance:{[Op.gt]:0},dueOn:{[Op.lt]:date}},transaction:t});daily('RECEIVABLE',n,'Créances clients échues',n+' créance(s) non réglée(s) dont la date limite est passée.','WARNING','/receivables');}
  if(available.has('LEAVE_QUEUE')){const n=await LeaveRequest.count({where:{userId:uid,status:'PENDING'},transaction:t});daily('LEAVE_QUEUE',n,'Demandes de congé en attente',n+' demande(s) de congé à examiner.','INFO','/leave');}
  if(available.has('EXPIRY')&&u.isVerified&&u.isAdminValidated)items.push(...await expiryDrafts(userId,uid,date,t,u.preferences?.expiryNoticeDays));
  if(available.has('ACCESS')){const [r]=await sequelize.query(`SELECT count(*)::integer AS n FROM "AccessRevisions" WHERE "userId"=:uid AND kind='UPDATE' AND ("createdAt" AT TIME ZONE 'Africa/Kinshasa')::date=CAST(:date AS date)`,{replacements:{uid,date},transaction:t});daily('ACCESS',r[0].n,'Droits d’accès modifiés',r[0].n+' modification(s) administrative(s) aujourd’hui. Consultez le journal des accès.','INFO','/access-governance');}
  for(const [category,table,eventTable,staffCol,path] of [['PERSONAL_EXPENSE','ExpenseRequests','ExpenseRequestEvents','requesterId','/expense-approvals'],['PERSONAL_LEAVE','LeaveRequests','LeaveEvents','staffId','/leave']]){
   if(!available.has(category))continue;
   const [events]=await sequelize.query(`SELECT e.id,e.kind,e."requestId" FROM "${eventTable}" e JOIN "${table}" r ON r.id=e."requestId" AND r."userId"=e."userId" WHERE e."userId"=:uid AND r."${staffCol}"=:userId AND e."actorId"<>:userId AND e.kind IN ('APPROVE','REJECT','CANCEL','PAY','REVIEW') AND e."createdAt">=now()-interval '7 days' ORDER BY e.id DESC LIMIT 50`,{replacements:{uid,userId},transaction:t});
   const status={APPROVE:'approuvée',REJECT:'refusée',CANCEL:'annulée',PAY:'décaissée',REVIEW:'contrôlée'};
   for(const e of events)add(category,'event:'+e.id,'Décision sur votre demande','Votre demande #'+e.requestId+' a été '+status[e.kind]+'.',e.kind==='REJECT'?'WARNING':'INFO',path);
  }
  const created=await persist(items,t);
  const lastScanAt=new Date();await pref.update({lastScanAt},{transaction:t});return {created,skipped:false,lastScanAt};
 });
 if(result.created)emit(userId);
 return result;
}
async function preferences(userId,muted,noticeDays){return sequelize.transaction(async t=>{
 await sequelize.query('SELECT pg_advisory_xact_lock(5140319, :id)',{replacements:{id:userId},transaction:t});
 const u=await User.findByPk(userId,{transaction:t,...(noticeDays===undefined?{}:{lock:t.LOCK.UPDATE})});if(!u||u.isSuspended)throw fail('Compte indisponible',403);
 const allowed=categories(u);if(muted!==undefined&&(!Array.isArray(muted)||muted.some(x=>typeof x!=='string'||!allowed.includes(x))))throw fail('Préférences invalides');
 if(noticeDays!==undefined){
  if(!owner(u)||!u.isVerified||!u.isAdminValidated)throw fail('Délai réservé au propriétaire vérifié.',403);
  if(!validExpiryNoticeDays(noticeDays))throw fail('Choisissez un délai de 7, 14 ou 30 jours.',400);
  u.preferences={...u.preferences,expiryNoticeDays:noticeDays};
  await u.save({fields:['preferences'],transaction:t});
 }
 const [row]=await NotificationSetting.findOrCreate({where:{userId},defaults:{muted:[]},transaction:t});
 if(muted!==undefined)await row.update({muted:[...new Set(muted)],lastScanAt:null},{transaction:t});
 return {muted:(row.muted||[]).filter(k=>allowed.includes(k)),categories:allowed.map(key=>({key,label:labels[key]})),lastScanAt:row.lastScanAt,
  ...(owner(u)?{expiryNoticeDays:validExpiryNoticeDays(u.preferences?.expiryNoticeDays)?u.preferences.expiryNoticeDays:EXPIRY_NOTICE_DAYS,expiryNoticeOptions:SUPPORTED_EXPIRY_NOTICE_DAYS}:{}),
 };
 });}
async function testNotice(userId){
 const result=await sequelize.transaction(async transaction=>{
  await sequelize.query('SELECT pg_advisory_xact_lock(5140319, :id)',{replacements:{id:userId},transaction});
  const [notice,created]=await Notification.findOrCreate({
   where:{userId,dedupeKey:'TEST:'+today()},
   defaults:{titre:'Notification de test',contenu:'Essai de la boîte de réception LUMO. Aucun e-mail ou SMS envoyé.',type:'INFO',category:null,targetPath:null,lu:false},
   transaction,
  });
  return {created,available:!notice.archivedAt};
 });
 if(result.created)emit(userId);
 return result;
}
module.exports={scan,scanExpiry,preferences,visibility,categories,testNotice};
