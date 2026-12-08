const crypto=require('node:crypto');
const jwt=require('jsonwebtoken');
const {authenticator}=require('otplib');
const {sequelize}=require('../config/database');
const config=require('../config');
const {User,Product,Activite,OperationReceipt}=require('../models');
const workspace=require('../utils/workspaceModules');
const {invalidateCache}=require('../utils/cache');
const {fail}=require('../utils/transactionSafety');

const operation='assistant.product.threshold';
const policy=(req)=>req.user?.role==='admin'&&!req.user.parentId&&!req.isImpersonating&&req.authSessionId;
const key=()=>crypto.createHmac('sha256',config.jwt.secret).update(operation).digest();
const noStore=res=>res.set('Cache-Control','no-store');
const int=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
const exact=(b,keys)=>b&&typeof b==='object'&&!Array.isArray(b)&&Object.keys(b).every(k=>keys.includes(k));
const canUse=async (u,t)=>{
 const plan=await workspace.configured(u.id,t)||workspace.legacy(u.preferences);
 return plan.enabled.includes('ai');
};
function method(u){
 if(!u.motDePasse||u.twoFactorEnabled&&!u.twoFactorSecret)throw fail('Vérification d’identité indisponible ici. Utilisez la fiche Produits.',403);
 return u.twoFactorEnabled?'password+totp':'password';
}
const wrap=(f)=>async(req,res,next)=>{
 noStore(res);
 try{if(!policy(req))throw fail('Action réservée au propriétaire connecté',403);await f(req,res);}
 catch(err){next(err);}
};
const preview=wrap(async(req,res)=>{
 const b=req.body;
 if(!exact(b,['productId','threshold'])||!int(b.productId,1,2147483647)||!int(b.threshold,0,1000000))throw fail('Identifiant ou seuil invalide',400);
 if(!await canUse(req.user))throw fail('Module Assistant désactivé',403);
 const authentication=method(req.user);
 const product=await Product.findOne({where:{id:b.productId,userId:req.user.id},attributes:['id','nom','stockAlerte','updatedAt']});
 if(!product)throw fail('Produit introuvable',404);
 if(product.stockAlerte===b.threshold)throw fail('Le seuil est déjà à cette valeur',409);
 const reviewId=crypto.randomUUID();
 const review=jwt.sign({sid:req.authSessionId,productId:product.id,before:product.stockAlerte,after:b.threshold,version:product.updatedAt.toISOString()},key(),{
  algorithm:'HS256',audience:operation,subject:String(req.user.id),jwtid:reviewId,expiresIn:300
 });
 return res.json({review,product:{id:product.id,name:product.nom},before:product.stockAlerte,after:b.threshold,authentication});
});

const apply=wrap(async(req,res)=>{
 const b=req.body;
 if(!exact(b,['review','password','code'])||typeof b.review!=='string'||b.review.length>2000||typeof b.password!=='string'||!b.password||b.password.length>256||
    (b.code!==undefined&&(typeof b.code!=='string'||!/^\d{6}$/.test(b.code))))throw fail('Confirmation invalide',400);
 let x;
 try{x=jwt.verify(b.review,key(),{algorithms:['HS256'],audience:operation,subject:String(req.user.id)});}catch(_){throw fail('Aperçu invalide ou expiré. Relancez la vérification.',409);}
 if(x.sid!==req.authSessionId)throw fail('Aperçu créé dans une autre session. Relancez la vérification.',409);
 if(!await canUse(req.user))throw fail('Module Assistant désactivé',403);
 const authentication=method(req.user);
 const passwordOk=await req.user.matchMotDePasse(b.password);
 const codeOk=authentication==='password'||(typeof b.code==='string'&&authenticator.check(b.code,req.user.twoFactorSecret));
 if(!passwordOk||!codeOk)throw fail('Vérification d’identité incorrecte',403);
 const uid=req.user.id;
 const result=await sequelize.transaction(async transaction=>{
  const u=await User.findByPk(uid,{transaction,lock:transaction.LOCK.UPDATE});
  if(!u||u.role!=='admin'||u.parentId||u.isSuspended||!u.isVerified||!u.isAdminValidated||
      !u.activeSessions?.some(s=>s.sessionId===req.authSessionId)||u.motDePasse!==req.user.motDePasse||
      u.twoFactorSecret!==req.user.twoFactorSecret||u.twoFactorEnabled!==req.user.twoFactorEnabled||!await canUse(u,transaction)){
   throw fail('Session ou droits modifiés. Relancez la vérification.',403);
  }
  if(Math.floor(Date.now()/1000)>=x.exp)throw fail('Aperçu expiré. Relancez la vérification.',409);
  const prior=await OperationReceipt.findOne({where:{userId:uid,operation,key:x.jti},transaction});
  if(prior)return {productId:x.productId,threshold:x.after,alreadyApplied:true};
  const product=await Product.findOne({where:{id:x.productId,userId:uid},transaction,lock:transaction.LOCK.UPDATE});
  if(!product)throw fail('Produit introuvable',404);
  if(product.stockAlerte!==x.before||product.updatedAt.toISOString()!==x.version)throw fail('Cette fiche a changé. Relancez la vérification.',409);
  await product.update({stockAlerte:x.after},{fields:['stockAlerte','updatedAt'],transaction});
  await Activite.create({type:'SEUIL_STOCK_ASSISTANT',description:`Produit #${product.id} : seuil ${x.before??'non défini'} → ${x.after}`,
    module:'Inventaire',userNom:u.nom,UserId:uid,shopId:uid,source:'Assistant LUMO'}, {transaction});
  await OperationReceipt.create({userId:uid,actorId:uid,operation,key:x.jti,
    fingerprint:crypto.createHash('sha256').update(b.review).digest('hex'),resourceId:product.id},{transaction});
  return {productId:product.id,threshold:x.after,alreadyApplied:false};
 });
 await Promise.allSettled(['products','stats'].map(k=>invalidateCache(k)));
 return res.json(result);
});
module.exports={preview,apply};
