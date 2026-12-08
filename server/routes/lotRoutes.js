const router=require('express').Router();
const {InventoryLot,LotMovement,ReorderRule,Product}=require('../models');
const {Op}=require('sequelize');
const {sequelize}=require('../config/database');
const {sendResponse}=require('../utils/response');
const {invalidateCache}=require('../utils/cache');
const lots=require('../utils/lotService');
const {expiryWindow,validExpiryNoticeDays}=require('../utils/expiryWindow');
const {fail}=require('../utils/transactionSafety');
const pageOf=q=>({page:Math.max(1,Math.min(100000,parseInt(q.page)||1)),limit:Math.max(1,Math.min(100,parseInt(q.limit)||25))});
router.get('/',async(req,res,next)=>{try{
 const {page,limit}=pageOf(req.query),where={userId:req.user.tenantId};
 const filter=req.query.expiry;
 const days=req.query.days;
 if(days!==undefined&&(!['near','soon'].includes(filter)||typeof days!=='string'||!validExpiryNoticeDays(Number(days))||String(Number(days))!==days))
  throw fail('Délai de filtre invalide.',400);
 const {today,tomorrow,limit:deadline,days:noticeDays}=expiryWindow(lots.today(),days===undefined?undefined:Number(days));
 if(['expired','today','near','soon'].includes(filter)){
  if(filter==='expired')where.expiresOn={[Op.lt]:today};
  if(filter==='today')where.expiresOn=today;
  if(filter==='near'||filter==='soon')where.expiresOn={[Op.between]:[filter==='near'?tomorrow:today,deadline]};
  where.quantity={[Op.gt]:0};
  // Same scope as the alert: active products of the same tenant, never deleted catalogue items.
  where.productId={[Op.in]:sequelize.literal('(SELECT p.id FROM "Products" p WHERE p."userId"="InventoryLot"."userId" AND p."deletedAt" IS NULL)')};
 }
 if(typeof req.query.q==='string'&&req.query.q.trim())where.code={[Op.iLike]:'%'+req.query.q.trim().slice(0,80)+'%'};
 const r=await InventoryLot.findAndCountAll({where,order:[[sequelize.literal('"expiresOn" ASC NULLS LAST')],['createdAt','ASC'],['id','ASC']],limit,offset:(page-1)*limit});
 const products=await Product.findAll({where:{userId:req.user.tenantId,id:r.rows.map(x=>x.productId)},attributes:['id','nom']});
 const names=new Map(products.map(p=>[p.id,p.nom]));
 return sendResponse(res,200,{rows:r.rows.map(x=>({...x.toJSON(),productName:names.get(x.productId)})),total:r.count,page,limit,today,expiryUntil:deadline,noticeDays},'Lots');
}catch(e){next(e)}});
router.get('/movements',async(req,res,next)=>{try{const {page,limit}=pageOf(req.query),where={userId:req.user.tenantId};if(req.query.lotId)where.lotId=Number(req.query.lotId);const r=await LotMovement.findAndCountAll({where,order:[['id','DESC']],limit,offset:(page-1)*limit});return sendResponse(res,200,{rows:r.rows,total:r.count,page,limit},'Traçabilité');}catch(e){next(e)}});
router.get('/reorder',async(req,res,next)=>{try{const {page,limit}=pageOf(req.query),uid=req.user.tenantId;
 const [rows]=await sequelize.query(`WITH availability AS (SELECT r.*,p.nom AS "productName",CASE WHEN EXISTS(SELECT 1 FROM "SerialUnits" s WHERE s."userId"=r."userId" AND s."productId"=r."productId") THEN (SELECT COUNT(*) FROM "SerialUnits" s WHERE s."userId"=r."userId" AND s."productId"=r."productId" AND s."locationKey"=r."locationKey" AND s.status='AVAILABLE') WHEN EXISTS(SELECT 1 FROM "InventoryLots" l WHERE l."userId"=r."userId" AND l."productId"=r."productId") THEN COALESCE((SELECT SUM(l.quantity) FROM "InventoryLots" l WHERE l."userId"=r."userId" AND l."productId"=r."productId" AND l."locationKey"=r."locationKey" AND (l."expiresOn" IS NULL OR l."expiresOn">= :today)),0) WHEN r."locationKey"=0 THEN p.stock-COALESCE((SELECT SUM(w.quantity) FROM "WarehouseBalances" w WHERE w."userId"=r."userId" AND w."productId"=r."productId"),0) ELSE COALESCE((SELECT SUM(w.quantity) FROM "WarehouseBalances" w WHERE w."userId"=r."userId" AND w."productId"=r."productId" AND w."warehouseId"=r."locationKey"),0) END AS available FROM "ReorderRules" r JOIN "Products" p ON p.id=r."productId" AND p."userId"=r."userId" WHERE r."userId"= :uid) SELECT *,available<minimum AS "needsReorder" FROM availability ORDER BY (available<minimum) DESC,id DESC LIMIT :limit OFFSET :offset`,{replacements:{uid,today:lots.today(),limit,offset:(page-1)*limit}});
 return sendResponse(res,200,{rows,total:await ReorderRule.count({where:{userId:uid}}),page,limit},'Réapprovisionnement');
}catch(e){next(e)}});
router.put('/reorder',async(req,res,next)=>{try{return sendResponse(res,200,await lots.reorder(req),'Seuil enregistré')}catch(e){next(e)}});
for(const [route,fn] of [['assign',lots.assign],['transfer',lots.relocate],['dispose',lots.dispose]])router.post('/'+route,async(req,res,next)=>{try{const r=await fn(req);await invalidateCache('products');await invalidateCache('stats');return sendResponse(res,r.replayed?200:201,r.row,'Mouvement enregistré')}catch(e){next(e)}});
module.exports=router;
