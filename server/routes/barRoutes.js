const router=require('express').Router();
const {protect,authorize}=require('../middleware/authMiddleware');
const {sequelize}=require('../config/database');
const {User,BarTable,BarTicket,BarEvent,BarBottle,BarLiquidMovement,BarRecipe}=require('../models');
const {sendResponse}=require('../utils/response');
const {fail}=require('../utils/transactionSafety');
const svc=require('../utils/barService');
const ledger=require('../utils/commercialLedger');
const liquid=require('../utils/barLiquidService');
const recipe=require('../utils/barRecipeService');
const {integer}=require('../utils/barLiquidCost');
const {Op}=require('sequelize');
const {invalidateCache}=require('../utils/cache');
const lock=async(req,transaction)=>{
 const owner=await User.findByPk(req.user.tenantId,{transaction,lock:transaction.LOCK.UPDATE});
 await svc.guard(owner,transaction);return owner;
};
const table=async(owner,id,transaction)=>{
 const row=await BarTable.findOne({where:{id:svc.id(id),userId:owner.id},transaction,lock:transaction?.LOCK.UPDATE});
 if(!row)throw fail('Table introuvable',404);return row;
};
const ticket=async(owner,id,transaction)=>{
 const row=await BarTicket.findOne({where:{id:svc.id(id),userId:owner.id},transaction,lock:transaction?.LOCK.UPDATE});
 if(!row)throw fail('Commande introuvable',404);return row;
};
router.use(protect,authorize('admin'));
// Historical records created by the former opt-in module are never erased or
// turned into a Bar sector. Existing non-Bar owners may inspect their own
// records in read-only archives; all operational endpoints still reject them.
router.get('/archive',async(req,res,next)=>{try{
 const owner=await User.findByPk(req.user.tenantId);
 if(!owner||owner.parentId||owner.role!=='admin'||owner.typeActivite==='bar')throw fail('Archives dédiées aux anciens comptes non-Bar',403);
 const where={userId:owner.id},page=integer(req.query.page||1,'Page',1000000),limit=30,offset=(page-1)*limit;
 const [tables,tickets,bottles,recipes]=await Promise.all([
  BarTable.findAndCountAll({where,order:[['id','DESC']],limit,offset}),
  BarTicket.findAndCountAll({where,order:[['id','DESC']],limit,offset}),
  BarBottle.findAndCountAll({where,order:[['id','DESC']],limit,offset}),
  BarRecipe.findAndCountAll({where,order:[['id','DESC']],limit,offset})]);
 return sendResponse(res,200,{tables:tables.rows,tickets:tickets.rows,bottles:bottles.rows,recipes:recipes.rows,page,pages:Math.max(1,Math.ceil(Math.max(tables.count,tickets.count,bottles.count,recipes.count)/limit))},'Archives Bar en lecture seule');
}catch(e){next(e)}});

router.get('/',async(req,res,next)=>{try{
 const owner=await User.findByPk(req.user.tenantId);await svc.guard(owner);
 const [tables,open,recent]=await Promise.all([
 BarTable.findAll({where:{userId:owner.id},order:[['zone','ASC'],['name','ASC']],limit:100}),
 BarTicket.findAll({where:{userId:owner.id,status:'OPEN'},order:[['id','ASC']],limit:100}),
 BarTicket.findAll({where:{userId:owner.id},order:[['id','DESC']],limit:30})]);
 return sendResponse(res,200,{tables,open,recent},'Bar & lounge');
}catch(e){next(e)}});
router.get('/recipes',async(req,res,next)=>{try{
 const owner=await User.findByPk(req.user.tenantId);await svc.guard(owner);
 const page=integer(req.query.page||1,'Page',1000000),limit=30;
 const {rows,count}=await BarRecipe.findAndCountAll({where:{userId:owner.id},order:[['id','DESC']],offset:(page-1)*limit,limit});
 return sendResponse(res,200,{recipes:rows,page,pages:Math.max(1,Math.ceil(count/limit)),count});
}catch(e){next(e)}});
router.post('/recipes',async(req,res,next)=>{try{
 const result=await sequelize.transaction(async t=>recipe.save(req,await lock(req,t),t));
 if(!result.replayed)await invalidateCache('products');
 return sendResponse(res,result.replayed?200:201,result.row);
}catch(e){next(e)}});
router.put('/recipes/:id',async(req,res,next)=>{try{
 const result=await sequelize.transaction(async t=>recipe.save(req,await lock(req,t),t,integer(req.params.id,'Recette')));
 if(!result.replayed)await invalidateCache('products');
 return sendResponse(res,200,result.row);
}catch(e){next(e)}});
router.get('/liquid',async(req,res,next)=>{try{
 const owner=await User.findByPk(req.user.tenantId);await svc.guard(owner);
 const page=integer(req.query.page||1,'Page',1000000),limit=30;
 const {count,rows}=await BarBottle.findAndCountAll({where:{userId:owner.id,remainingMl:{[Op.gt]:0}},order:[['id','DESC']],offset:(page-1)*limit,limit});
 const recent=await BarLiquidMovement.findAll({where:{userId:owner.id},order:[['id','DESC']],limit:30});
 return sendResponse(res,200,{bottles:rows,recent,page,pages:Math.max(1,Math.ceil(count/limit)),count});
}catch(e){next(e)}});
router.post('/liquid/open',async(req,res,next)=>{try{
 const result=await sequelize.transaction(async t=>liquid.open(req,await lock(req,t),t));
 if(!result.replayed){await invalidateCache('products');await invalidateCache('stats');}
 return sendResponse(res,result.replayed?200:201,result.row);
}catch(e){next(e)}});
router.post('/liquid/:id/waste',async(req,res,next)=>{try{
 const result=await sequelize.transaction(async t=>liquid.waste(req,await lock(req,t),t));
 if(!result.replayed)await invalidateCache('stats');
 return sendResponse(res,result.replayed?200:201,result.row);
}catch(e){next(e)}});
router.post('/tables',async(req,res,next)=>{try{
 const result=await sequelize.transaction(async t=>{
  const owner=await lock(req,t),data=svc.tableInput(req.body);
  if(await BarTable.count({where:{userId:owner.id},transaction:t})>=100)throw fail('Limite de 100 tables atteinte',409);
  if((await BarTable.findAll({where:{userId:owner.id},transaction:t})).some(x=>x.name.toLowerCase()===data.name.toLowerCase()&&x.zone.toLowerCase()===data.zone.toLowerCase()))throw fail('Table déjà enregistrée dans cette zone',409);
  return BarTable.create({userId:owner.id,...data},{transaction:t});
 });
 return sendResponse(res,201,result);
}catch(e){next(e)}});
router.put('/tables/:id',async(req,res,next)=>{try{
 const result=await sequelize.transaction(async t=>{
  const owner=await lock(req,t),row=await table(owner,req.params.id,t);
  if(req.body.revision!==row.revision||typeof req.body.active!=='boolean')throw fail('Table modifiée : actualisez',409);
  if(!req.body.active&&await BarTicket.findOne({where:{userId:owner.id,tableId:row.id,status:'OPEN'},transaction:t}))throw fail('Clôturez la commande de cette table',409);
  const data=svc.tableInput(req.body);
  if((await BarTable.findAll({where:{userId:owner.id},transaction:t})).some(x=>x.id!==row.id&&x.name.toLowerCase()===data.name.toLowerCase()&&x.zone.toLowerCase()===data.zone.toLowerCase()))throw fail('Table déjà enregistrée dans cette zone',409);
  return row.update({...data,active:req.body.active,revision:row.revision+1},{transaction:t});
 });
 return sendResponse(res,200,result);
}catch(e){next(e)}});
router.post('/tickets',async(req,res,next)=>{try{
 const result=await sequelize.transaction(async t=>{
  const owner=await lock(req,t),tab=await table(owner,req.body.tableId,t);
  if(!tab.active)throw fail('Table désactivée',409);
  if(await BarTicket.findOne({where:{userId:owner.id,tableId:tab.id,status:'OPEN'},transaction:t}))throw fail('Cette table a déjà une commande ouverte',409);
  const draft=await svc.snapshot(owner,req.body.lines||[],t);
  const row=await BarTicket.create({userId:owner.id,tableId:tab.id,actorId:req.user.id,...draft},{transaction:t});
  await svc.record(req,row,'OPEN',t);return row;
 });
 return sendResponse(res,201,result);
}catch(e){next(e)}});
router.put('/tickets/:id',async(req,res,next)=>{try{
 const result=await sequelize.transaction(async t=>{
  const owner=await lock(req,t),row=await ticket(owner,req.params.id,t);
  if(row.status!=='OPEN'||row.servedAt||row.revision!==req.body.revision)throw fail('Commande modifiée, servie ou clôturée',409);
  const draft=await svc.snapshot(owner,req.body.lines,t);
  if(row.currency!==draft.currency)throw fail('Devise de commande modifiée',409);
  await row.update({...draft,revision:row.revision+1},{transaction:t});await svc.record(req,row,'EDIT',t);return row;
 });
 return sendResponse(res,200,result);
}catch(e){next(e)}});
router.post('/tickets/:id/serve',async(req,res,next)=>{try{
 const result=await sequelize.transaction(async t=>{
  const owner=await lock(req,t),row=await ticket(owner,req.params.id,t);
  const prior=await ledger.replay(req,'bar.serve',t);
  if(prior){if(Number(prior.resourceId)!==Number(row.id))throw fail('Service historique incompatible',409);return {row,replayed:true};}
  return {row:await svc.serve(req,owner,row,t),replayed:false};
 });
 if(!result.replayed){await invalidateCache('products');await invalidateCache('stats');}
 return sendResponse(res,result.replayed?200:201,result.row);
}catch(e){next(e)}});
router.post('/tickets/:id/cancel',async(req,res,next)=>{try{
 const result=await sequelize.transaction(async t=>{
  const owner=await lock(req,t),row=await ticket(owner,req.params.id,t);
  if(row.status!=='OPEN'||row.revision!==req.body.revision)throw fail('Commande modifiée ou clôturée',409);
  if(row.servedAt&&req.body.confirmLoss!==true)throw fail('Confirmez la perte des articles déjà servis',409);
  if(row.servedAt&&row.currency!==require('../utils/transactionSafety').currency(owner.entreprise?.devise))throw fail('Devise historique : rapprochement nécessaire',409);
  await svc.cancelServed(req,row,t);
  await row.update({status:'CANCELLED',closeReason:svc.clean(req.body.reason,250),revision:row.revision+1},{transaction:t});
  await svc.record(req,row,'CANCEL',t);return row;
 });
 if(result.servedAt)await invalidateCache('stats');
 return sendResponse(res,200,result);
}catch(e){next(e)}});
router.get('/tickets/:id',async(req,res,next)=>{try{
 const owner=await User.findByPk(req.user.tenantId);await svc.guard(owner);const row=await ticket(owner,req.params.id);
 const events=await BarEvent.findAll({where:{userId:owner.id,ticketId:row.id},order:[['revision','DESC']],limit:100});
 return sendResponse(res,200,{ticket:row,events});
}catch(e){next(e)}});
module.exports=router;
