const {Op}=require('sequelize');
const {sequelize}=require('../config/database');
const db=require('../models');
const workspace=require('../utils/workspaceModules');
const {today}=require('../utils/lotService');

// Deliberate projections. No arbitrary ORM arguments, SQL, relation expansion,
// personal contact details, client payloads, credentials, or provider tool calls.
const sources=Object.freeze({
 produits:['Produits','Products','/products',null,'Product','nom stock stockAlerte prix devise','nom'],
 ventes:['Ventes enregistrées','Recorded sales','/sales',null,'Sale','clientId montantTotal devise statut methodePaiement warehouseId'],
 lots:['Lots en stock','In-stock lots','/inventory?tab=lots',null,'InventoryLot','productId locationKey code quantity expiresOn','code',{quantity:{[Op.gt]:0}}],
 expirations:['Lots expirés ou à échéance sous 30 jours','Lots expired or due within 30 days','/inventory?tab=lots',null,'InventoryLot','productId locationKey code quantity expiresOn','code',()=>{
  const horizon=new Date(Date.parse(today())+30*86400000).toISOString().slice(0,10);
  return {quantity:{[Op.gt]:0},expiresOn:{[Op.lte]:horizon}};
 }],
 stocks:['Stock par entrepôt','Warehouse stock','/inventory',null,'WarehouseBalance','productId warehouseId quantity'],
 clients:['Clients','Clients','/clients',null,'Client','nom pointsFidelite','nom'],
 caisse:['Sessions de caisse','Cash sessions','/cash','pos','CashSession','branchKey status expectedBalance currency'],
 achats:['Achats','Purchases','/purchases','purchases','Purchase','numeroFacture statut approvalState montantTotal devise fournisseurId','numeroFacture'],
 fournisseurs:['Fournisseurs','Suppliers','/fournisseurs','suppliers','Fournisseur','entreprise categorie','entreprise'],
 documents:['Documents commerciaux','Commercial documents','/documents','documents','CommercialDocument','number type status total currency validUntil','number'],
 reparations:['Réparations','Repairs','/repairs',null,'RepairOrder','deviceName status warrantyStatus estimate currency','deviceName'],
 crm:['Opportunités CRM','CRM opportunities','/crm','crm','Opportunity','title stage amount currency followUpOn','title'],
 creances:['Créances','Receivables','/receivables','receivables','Receivable','clientId saleId balance currency dueOn'],
 tresorerie:['Comptes de trésorerie','Treasury accounts','/treasury','treasury','TreasuryAccount','name kind balance currency','name'],
 comptabilite:['Écritures comptables','Journal entries','/accounting','accounting','JournalEntry','event reference debitAccount creditAccount amount currency','reference'],
 depenses:['Approbations de dépenses','Expense approvals','/expense-approvals','expenseApprovals','ExpenseRequest','category status amount currency dualRequired','category'],
 budgets:['Révisions budgétaires','Budget revisions','/budgets','budgets','BudgetRevision','centerId periodKind periodStart amount currency mode'],
 rh:['Révisions de poste','Staff profile revisions','/hr','hr','StaffProfileRevision','staffId jobTitle department contractType hiredOn','department'],
 presences:['Présences enregistrées','Recorded attendance','/hr','hr','AttendanceRevision','staffId day status workedMinutes branchKey'],
 conges:['Congés et absences','Leave requests','/leave','leave','LeaveRequest','staffId startsOn endsOn status'],
 paie:['Bulletins de paie','Payroll slips','/payroll','payroll','PayrollSlip','staffId month status total paid currency','month'],
});
const allowed=(item,plan)=>!item[3]||plan.enabled.includes(item[3]);
const publicInfo=([fr,en,path],english)=>({label:english?en:fr,path});
async function catalog(user,english){
 const plan=await workspace.read(user);
 if(plan.configured&&!plan.enabled.includes('ai'))return null;
 return Object.entries(sources).filter(([,v])=>allowed(v,plan)).map(([id,v])=>({id,...publicInfo(v,english)}));
}
function parse(message){
 const m=/^\/registre +([a-z]+)(?: +([^\r\n]+))?$/u.exec(message);
 if(!m||!Object.hasOwn(sources,m[1]))return null;
 const filter=m[2]?.trim()||'';
 if(filter.length>80||/[\x00-\x1f]/u.test(filter))return null;
 return {id:m[1],filter};
}
async function read(user,{id,filter},english){
 const item=sources[id],uid=user.id;
 if(!Number.isSafeInteger(uid)||uid<=0||user.parentId||user.role!=='admin'||!Object.hasOwn(sources,id))return null;
 const [, , , ,model,fields,search,defaultWhere]=item;
 return sequelize.transaction({isolationLevel:'REPEATABLE READ',readOnly:true},async transaction=>{
  const asOf=new Date().toISOString();
  const plan=await workspace.configured(uid,transaction)||workspace.legacy(user.preferences);
  if(plan.configured&&!plan.enabled.includes('ai')||!allowed(item,plan))return null;
  const where={userId:uid,...(typeof defaultWhere==='function'?defaultWhere():defaultWhere)};
  if(filter){
   const reference=/^#([1-9][0-9]{0,9})$/.exec(filter);
   if(reference&&Number(reference[1])<=2147483647)where.id=Number(reference[1]);
   else if(search)where[search]={[Op.iLike]:'%'+filter.replace(/[\\%_]/g,'\\$&')+'%'};
   else return {invalidFilter:true};
  }
  const attributes=['id',...fields.split(' ')];
  const {count,rows}=await db[model].findAndCountAll({where,attributes,raw:true,order:[['id','DESC']],limit:8,transaction});
  return {...publicInfo(item,english),asOf,zone:'Africa/Kinshasa',count,rows,columns:attributes};
 });
}
const labelMap={
 nom:'Nom',stock:'Stock',stockAlerte:'Seuil d’alerte',prix:'Prix',devise:'Devise',currency:'Devise',expiry:'Péremption',
 expiresOn:'Péremption',quantity:'Quantité',montantTotal:'Total',statut:'Statut',expectedBalance:'Solde attendu',
 amount:'Montant',balance:'Solde',approvalState:'Approbation',dueOn:'Échéance',validUntil:'Valable jusqu’au',
 productId:'Produit',clientId:'Client',warehouseId:'Entrepôt',staffId:'Collaborateur',status:'Statut',number:'Numéro',
 numeroFacture:'Facture',locationKey:'Emplacement',total:'Total',paid:'Payé',createdAt:'Enregistré le'
};
function answer(register,en){
 const stamp=new Intl.DateTimeFormat(en?'en-GB':'fr-FR',{dateStyle:'short',timeStyle:'medium',timeZone:register.zone}).format(new Date(register.asOf));
 const time=en?'Read at '+stamp+' (Kinshasa)':'Lu le '+stamp+' (heure de Kinshasa)';
 const heading=[register.label+' · '+register.count+(en?' result(s)':' résultat(s)'),time];
 if(register.count>register.rows.length)heading.push(en?'Showing the latest '+register.rows.length+' records (by ID).':'Les '+register.rows.length+' fiches les plus récentes sont affichées (par identifiant).');
 return [...heading,...register.rows.map(row=>'#'+row.id+' · '+register.columns.slice(1).filter(k=>row[k]!=null).map(k=>(en?k:labelMap[k]||k)+': '+String(row[k]).replace(/[\r\n]+/g,' ').slice(0,150)).join(' · '))].join('\n');
}
module.exports={sources,catalog,parse,read,answer};
