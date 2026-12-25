const {BarTable,BarTicket,BarEvent,Product,BarRecipe}=require('../models');
const {fail,round,currency,rateFor,money}=require('./transactionSafety');
const ledger=require('./commercialLedger');
const inventory=require('./inventoryService');
const lots=require('./lotService');
const modules=require('./workspaceModules');
const clean=(v,n)=>{if(typeof v!=='string'||!v.trim()||v.trim().length>n)throw fail('Texte invalide');return v.trim();};
const id=v=>{const n=Number(v);if(!Number.isSafeInteger(n)||n<=0)throw fail('Identifiant invalide');return n;};
async function guard(owner,transaction){
 if(!owner||owner.parentId||owner.role!=='admin')throw fail('Réservé au propriétaire',403);
 const plan=await modules.configured(owner.id,transaction);
 if(!plan?.enabled.includes('bar'))throw fail('Activez le module Bar dans les réglages',403);
}
function tableInput(body){
 const capacity=Number(body.capacity);
 if(!Number.isSafeInteger(capacity)||capacity<1||capacity>100)throw fail('Capacité invalide');
 return {name:clean(body.name,80),zone:clean(body.zone,80),capacity};
}
async function snapshot(owner,requested,transaction){
 if(!Array.isArray(requested)||requested.length>100)throw fail('Commande invalide');
 const q=new Map();
 for(const line of requested){
  const productId=id(line.productId),qty=Number(line.quantity);
  if(!Number.isSafeInteger(qty)||qty<1||qty>1000||q.has(productId))throw fail('Quantité ou article répété invalide');
  q.set(productId,qty);
 }
 const products=await Product.findAll({where:{userId:owner.id,id:[...q.keys()]},order:[['id','ASC']],transaction});
 if(products.length!==q.size)throw fail('Article introuvable',404);
 const code=currency(owner.entreprise?.devise);
 const lines=[];for(const p of products){
  if(p.devise!==code||p.variantes?.length||p.metadata?.serialTracked||p.metadata?.posFamilyName||await require('./serialService').tracked(p,transaction))throw fail('Ce produit nécessite la caisse standard ou une configuration dédiée',409);
  const price=Number(p.prix);
  if(!Number.isFinite(price)||price<0||round(price,code)!==price)throw fail('Prix incompatible',409);
  const recipe=await BarRecipe.findOne({where:{userId:owner.id,productId:p.id},transaction});
  if(recipe||p.metadata?.barRecipe){
   if(!recipe||!recipe.active||p.metadata?.barRecipe!==true||Number(p.stock)!==0||recipe.currency!==code||Number(recipe.price)!==price||recipe.name!==p.nom)throw fail('Recette inactive ou référence incompatible',409);
   lines.push({productId:p.id,name:p.nom,quantity:q.get(p.id),unitPrice:price,recipeId:recipe.id,recipeVersion:recipe.version,ingredients:recipe.ingredients});
  }else lines.push({productId:p.id,name:p.nom,quantity:q.get(p.id),unitPrice:price});
 }
 return {lines,currency:code,total:round(lines.reduce((s,l)=>s+l.unitPrice*l.quantity,0),code)};
}
async function record(req,ticket,kind,transaction){
 return BarEvent.create({userId:ticket.userId,ticketId:ticket.id,actorId:req.user.id,kind,revision:ticket.revision,
 snapshot:{tableId:ticket.tableId,lines:ticket.lines,currency:ticket.currency,total:ticket.total,status:ticket.status,saleId:ticket.saleId,closeReason:ticket.closeReason,servedAt:ticket.servedAt,serviceSnapshot:ticket.serviceSnapshot}},{transaction});
}
async function validateCheckout(req,owner,transaction){
 if(req.body.barTicketId==null)return null;
 await guard(owner,transaction);
 if(Number(req.user.id)!==Number(owner.id)||req.user.parentId||req.user.role!=='admin')throw fail('Règlement Bar réservé au propriétaire',403);
 if(!req.body.operationId||req.body.warehouseId!=null||req.body.quoteId!=null||req.body.clientId!=null||(req.body.clientInfo&&req.body.clientInfo.nom!=='Client de passage')||req.body.methodePaiement!=='Espèces')throw fail('Règlement Bar : caisse centrale en espèces et clé requise',409);
 const ticket=await BarTicket.findOne({where:{id:id(req.body.barTicketId),userId:owner.id},transaction,lock:transaction.LOCK.UPDATE});
 if(!ticket)throw fail('Commande introuvable',404);
 if(ticket.status!=='OPEN'||ticket.revision!==req.body.barRevision||!ticket.lines.length)throw fail('Commande modifiée, vide ou clôturée',409);
 if(req.body.devise!==ticket.currency||Number(req.body.montantTotal)!==Number(ticket.total)||req.body.items.length!==ticket.lines.length)throw fail('La commande ne correspond plus au ticket',409);
 if(!ticket.servedAt||!ticket.serviceSnapshot)throw fail('Confirmez d’abord le service physique',409);
 if(Number(req.body.montantRecu)!==Number(ticket.total)||(req.body.devisePaiement&&req.body.devisePaiement!==ticket.currency))throw fail('Le règlement doit être exact dans la devise du ticket',409);
 if(ticket.currency!==currency(owner.entreprise?.devise))throw fail('Devise historique du service : rapprochement nécessaire',409);
 for(const line of ticket.lines){
  const item=req.body.items.find(i=>Number(i.id)===line.productId);
  if(!item||Number(item.quantite)!==line.quantity||Number(item.prixUnitaire??item.prix)!==line.unitPrice)throw fail('Lignes de règlement incohérentes',409);
 }
 return ticket;
}
async function serve(req,owner,ticket,transaction){
 if(ticket.status!=='OPEN'||ticket.servedAt||ticket.revision!==req.body.revision||!ticket.lines.length)throw fail('Commande modifiée, vide, servie ou clôturée',409);
 if(!req.body.operationId)throw fail('Clé de transaction requise');
 const products=await Product.findAll({where:{userId:owner.id,id:ticket.lines.map(l=>l.productId)},order:[['id','ASC']],transaction,lock:transaction.LOCK.UPDATE});
 const refreshed=await snapshot(owner,ticket.lines,transaction);
 if(refreshed.currency!==ticket.currency||refreshed.total!==Number(ticket.total)||refreshed.lines.length!==ticket.lines.length||refreshed.lines.some((a,i)=>{const b=ticket.lines[i];return a.productId!==b.productId||a.name!==b.name||a.quantity!==b.quantity||a.unitPrice!==b.unitPrice||(a.recipeId??null)!==(b.recipeId??null)||(a.recipeVersion??null)!==(b.recipeVersion??null)||(a.ingredients||[]).length!==(b.ingredients||[]).length||(a.ingredients||[]).some((x,j)=>x.productId!==b.ingredients[j]?.productId||x.ml!==b.ingredients[j]?.ml);}))throw fail('Prix ou catalogue modifié : révisez la commande',409);
 const rate=rateFor(owner),lines=[];
 for(const line of ticket.lines){
  if(line.recipeId){lines.push(await require('./barRecipeService').consume(req,ticket,line,transaction));continue;}
  const product=products.find(p=>p.id===line.productId);
  if(!product||await lots.tracked(product,transaction))throw fail('Produit suivi par lots : service Bar non pris en charge pour ce produit',409);
  if(await inventory.available(product,null,transaction)<line.quantity)throw fail('Stock central insuffisant pour '+line.name,409);
  const unitCost=money(product.prixAchat??0);
  lines.push({...line,unitCost,currency:ticket.currency});
  product.stockUpdateRaison='Service Bar #'+ticket.id;product.stock=Number(product.stock)-line.quantity;await product.save({transaction});
 }
 const cost=round(lines.reduce((sum,l)=>sum+(l.lineCost??l.unitCost*l.quantity),0),ticket.currency);
 if(!Number.isFinite(cost)||cost>1e12)throw fail('Coût du service invalide',409);
 const serviceSnapshot={lines,cost,rate,currency:ticket.currency};
 await ticket.update({servedAt:new Date(),serviceSnapshot,revision:ticket.revision+1},{transaction});
 await record(req,ticket,'SERVE',transaction);
 await ledger.post(req,transaction,{event:'BAR_SERVICE_COST',reference:ticket.id,debit:'COST_OF_GOODS',credit:'INVENTORY',amount:cost,devise:ticket.currency,rate});
 await ledger.remember(req,'bar.serve',ticket.id,transaction);
 return ticket;
}
async function cancelServed(req,ticket,transaction){
 if(!ticket.servedAt)return;
 if(!ticket.serviceSnapshot||ticket.currency!==ticket.serviceSnapshot.currency)throw fail('Service historique incompatible',409);
 await ledger.post(req,transaction,{event:'BAR_SERVICE_LOSS',reference:ticket.id,debit:'INVENTORY_LOSS',credit:'COST_OF_GOODS',amount:ticket.serviceSnapshot.cost,devise:ticket.currency,rate:ticket.serviceSnapshot.rate});
}
async function paid(req,ticket,sale,transaction){
 if(!ticket)return;
 await ticket.update({status:'PAID',saleId:sale.id,revision:ticket.revision+1},{transaction});
 await record(req,ticket,'PAY',transaction);
}
module.exports={guard,tableInput,snapshot,record,validateCheckout,serve,cancelServed,paid,id,clean};
