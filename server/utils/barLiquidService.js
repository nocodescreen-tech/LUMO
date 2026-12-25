const {BarBottle,BarLiquidMovement,Product}=require('../models');
const {fail,currency,rateFor,money}=require('./transactionSafety');
const {integer,minor,portionCost,amount}=require('./barLiquidCost');
const ledger=require('./commercialLedger'),inventory=require('./inventoryService'),lots=require('./lotService'),serials=require('./serialService');
const {clean}=require('./barService');
const movements=(req,bottle,values,transaction)=>BarLiquidMovement.create({userId:bottle.userId,bottleId:bottle.id,actorId:req.user.id,revision:bottle.revision,...values},{transaction});
async function open(req,owner,transaction){
 const productId=integer(req.body.productId,'Article'),volumeMl=integer(req.body.volumeMl,'Contenance (ml)',100000);
 if(!req.body.operationId||req.body.confirmedFull!==true)throw fail('Confirmez une bouteille scellée pleine et sa contenance');
 const prior=await ledger.replay(req,'bar.bottle.open',transaction);
 if(prior){const row=await BarBottle.findOne({where:{id:prior.resourceId,userId:owner.id},transaction});if(!row)throw fail('Ouverture historique indisponible',409);return {row,replayed:true};}
 const product=await Product.findOne({where:{id:productId,userId:owner.id},transaction,lock:transaction.LOCK.UPDATE});
 if(!product)throw fail('Article introuvable',404);
 if(product.devise!==currency(owner.entreprise?.devise)||product.variantes?.length||product.metadata?.barRecipe||product.metadata?.posFamilyName||product.metadata?.serialTracked||await lots.tracked(product,transaction)||await serials.tracked(product,transaction))throw fail('Article non admissible au stock liquide central',409);
 if(product.metadata?.volumeMl!=null&&product.metadata.volumeMl!==''&&Number(product.metadata.volumeMl)!==volumeMl)throw fail('Contenance différente du catalogue',409);
 if(await inventory.available(product,null,transaction)<1)throw fail('Aucune bouteille scellée disponible au stock central',409);
 const rate=rateFor(owner),costMinor=minor(money(product.prixAchat??0),product.devise).toString();
 const row=await BarBottle.create({userId:owner.id,productId,productName:product.nom,currency:product.devise,volumeMl,remainingMl:volumeMl,costMinor,rate},{transaction});
 product.stockUpdateRaison='Ouverture bouteille Bar #'+row.id;product.stock=Number(product.stock)-1;await product.save({transaction});
 await movements(req,row,{kind:'OPEN',quantityMl:volumeMl,beforeMl:0,afterMl:volumeMl,costMinor,reason:'Transfert du stock scellé au stock liquide'},transaction);
 // The liquid remains inventory. Opening is a physical transfer, not an expense.
 await ledger.remember(req,'bar.bottle.open',row.id,transaction);
 return {row,replayed:false};
}
async function waste(req,owner,transaction){
 const bottleId=integer(req.params.id,'Bouteille'),quantityMl=integer(req.body.quantityMl,'Perte (ml)',100000),reason=clean(req.body.reason,250);
 if(!req.body.operationId||req.body.confirmLoss!==true)throw fail('Confirmez la perte physique et fournissez une clé');
 const prior=await ledger.replay(req,'bar.bottle.waste',transaction);
 if(prior){const movement=await BarLiquidMovement.findOne({where:{id:prior.resourceId,userId:owner.id,bottleId},transaction});if(!movement)throw fail('Perte historique indisponible',409);return {row:movement,replayed:true};}
 const bottle=await BarBottle.findOne({where:{id:bottleId,userId:owner.id},transaction,lock:transaction.LOCK.UPDATE});
 if(!bottle)throw fail('Bouteille introuvable',404);
 if(bottle.currency!==currency(owner.entreprise?.devise)||bottle.revision!==req.body.revision||quantityMl>bottle.remainingMl)throw fail('Bouteille modifiée, devise incompatible ou volume insuffisant',409);
 const beforeMl=bottle.remainingMl,afterMl=beforeMl-quantityMl,costMinor=portionCost(bottle.costMinor,bottle.volumeMl,beforeMl,quantityMl).toString();
 await bottle.update({remainingMl:afterMl,revision:bottle.revision+1},{transaction});
 const row=await movements(req,bottle,{kind:'WASTE',quantityMl,beforeMl,afterMl,costMinor,reason},transaction);
 await ledger.post(req,transaction,{event:'BAR_LIQUID_LOSS',reference:row.id,debit:'INVENTORY_LOSS',credit:'INVENTORY',amount:amount(costMinor,bottle.currency),devise:bottle.currency,rate:Number(bottle.rate)});
 await ledger.remember(req,'bar.bottle.waste',row.id,transaction);
 return {row,replayed:false};
}
module.exports={open,waste};
