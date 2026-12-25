const {BarRecipe,BarRecipeRevision,BarBottle,BarLiquidMovement,Product}=require('../models');
const {Op}=require('sequelize');
const {fail,currency,round,money}=require('./transactionSafety');
const {integer,portionCost,amount}=require('./barLiquidCost');
const lots=require('./lotService'),serials=require('./serialService'),ledger=require('./commercialLedger');
function normalize(body){
 if(typeof body.name!=='string'||!body.name.trim()||body.name.trim().length>120)throw fail('Nom de recette invalide');
 if(!Array.isArray(body.ingredients)||body.ingredients.length<1||body.ingredients.length>20)throw fail('De 1 à 20 ingrédients requis');
 const seen=new Set(),ingredients=body.ingredients.map(x=>{
  const productId=integer(x.productId,'Ingrédient'),ml=integer(x.ml,'Volume par portion',100000);
  if(seen.has(productId))throw fail('Ingrédient répété');seen.add(productId);return {productId,ml};
 }).sort((a,b)=>a.productId-b.productId);
 return {name:body.name.trim(),price:money(body.price),ingredients};
}
async function save(req,owner,transaction,recipeId=null){
 const code=currency(owner.entreprise?.devise),data=normalize(req.body);
 if(round(data.price,code)!==data.price)throw fail('Prix incompatible avec la devise');
 if(!req.body.operationId)throw fail('Clé de transaction requise');
 const op=recipeId?'bar.recipe.revise':'bar.recipe.create';
 const prior=await ledger.replay(req,op,transaction);
 if(prior){const row=await BarRecipe.findOne({where:{id:prior.resourceId,userId:owner.id},transaction});if(!row)throw fail('Recette historique indisponible',409);return {row,replayed:true};}
 const products=await Product.findAll({where:{userId:owner.id,id:data.ingredients.map(i=>i.productId)},transaction,order:[['id','ASC']],lock:transaction.LOCK.UPDATE});
 if(products.length!==data.ingredients.length)throw fail('Ingrédient introuvable',404);
 for(const p of products)if(p.devise!==code||p.metadata?.barRecipe||p.metadata?.serialTracked||p.variantes?.length||p.metadata?.posFamilyName||await lots.tracked(p,transaction)||await serials.tracked(p,transaction))throw fail('Ingrédient non admissible au stock liquide',409);
 let row,product;
 if(recipeId){
  row=await BarRecipe.findOne({where:{id:recipeId,userId:owner.id},transaction,lock:transaction.LOCK.UPDATE});
  if(!row)throw fail('Recette introuvable',404);
  if(req.body.version!==row.version||row.currency!==code||typeof req.body.active!=='boolean')throw fail('Version ou devise incompatible',409);
  product=await Product.findOne({where:{id:row.productId,userId:owner.id},transaction,lock:transaction.LOCK.UPDATE});
  if(!product||Number(product.stock)!==0||product.metadata?.barRecipe!==true)throw fail('Référence virtuelle incompatible',409);
  await row.update({...data,active:req.body.active,version:row.version+1},{transaction});
  await product.update({nom:data.name,prix:data.price,metadata:{barRecipe:true,barRecipeActive:req.body.active}},{transaction});
 }else{
  product=await Product.create({userId:owner.id,creatorId:req.user.id,nom:data.name,prix:data.price,prixAchat:0,stock:0,stockAlerte:0,devise:code,categorie:'Bar - Recettes',unite:'portion',metadata:{barRecipe:true,barRecipeActive:true},variantes:[]},{transaction});
  row=await BarRecipe.create({userId:owner.id,productId:product.id,currency:code,...data},{transaction});
 }
 await BarRecipeRevision.create({userId:owner.id,recipeId:row.id,actorId:req.user.id,version:row.version,snapshot:{name:row.name,price:Number(row.price),currency:row.currency,ingredients:row.ingredients,active:row.active}},{transaction});
 await ledger.remember(req,op,row.id,transaction);return {row,replayed:false};
}
async function consume(req,ticket,line,transaction){
 let costMinor=0n;
 for(const ingredient of line.ingredients){
  let remaining=ingredient.ml*line.quantity;
  const bottles=await BarBottle.findAll({where:{userId:ticket.userId,productId:ingredient.productId,currency:ticket.currency,remainingMl:{[Op.gt]:0}},order:[['id','ASC']],transaction,lock:transaction.LOCK.UPDATE});
  if(bottles.reduce((sum,b)=>sum+b.remainingMl,0)<remaining)throw fail('Volume ouvert insuffisant pour la recette '+line.name+' (ingrédient #'+ingredient.productId+')',409);
  for(const b of bottles){
   if(!remaining)break;
   const quantityMl=Math.min(remaining,b.remainingMl),beforeMl=b.remainingMl,afterMl=beforeMl-quantityMl,c=portionCost(b.costMinor,b.volumeMl,beforeMl,quantityMl);
   await b.update({remainingMl:afterMl,revision:b.revision+1},{transaction});
   await BarLiquidMovement.create({userId:b.userId,bottleId:b.id,actorId:req.user.id,kind:'SERVICE',quantityMl,beforeMl,afterMl,costMinor:c.toString(),revision:b.revision,reason:'Service de la recette #'+line.recipeId,ticketId:ticket.id,recipeId:line.recipeId},{transaction});
   costMinor+=c;remaining-=quantityMl;
  }
 }
 const lineCost=amount(costMinor,ticket.currency);
 return {...line,lineCost,unitCost:lineCost/line.quantity,currency:ticket.currency};
}
module.exports={save,consume,normalize};
