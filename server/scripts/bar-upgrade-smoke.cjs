// Actual API/DB smoke test after applying migrations only to a restored legacy fixture.
const assert=require('node:assert/strict');
const env=process.env;
if(env.NODE_ENV!=='test'||env.LUMO_RUN_INTEGRATION!=='1'||env.DB_HOST!=='127.0.0.1'||env.DB_NAME_TEST!=='lumo_recovery_drill'||env.DB_USER!=='lumo_qa'||env.DATABASE_URL||env.PGHOSTADDR||env.PGSERVICE)
 throw Error('Disposable restored QA database required');
const {sequelize}=require('../config/database');
const {User,Product,BarBottle,BarTicket,CashSession,Sale,JournalEntry}=require('../models');
const express=require('express'),request=require('supertest');
async function main(){
 try{
  if(sequelize.config.database!=='lumo_recovery_drill'||sequelize.config.host!=='127.0.0.1')throw Error('Unexpected database');
  const app=express();app.use(express.json());app.use(require('cookie-parser')());
  app.use('/bar',require('../routes/barRoutes'));app.use('/cash',require('../routes/cashRoutes'));app.use('/sales',require('../routes/SaleRoutes'));app.use(require('../middleware/errorHandler'));
  const count=await User.count();assert.ok(count>=2);
  const owner=await User.create({nom:'QA Bar upgrade',email:'qa-bar-upgrade@example.invalid',motDePasse:'IsolatedTestPassword123!',isVerified:true,isAdminValidated:true,role:'admin',activeSessions:[{sessionId:'bar-upgrade-session'}],entreprise:{nom:'QA Bar upgrade',devise:'USD'},preferences:{exchangeRate:2500}});
  const auth=require('../utils/generateToken')(owner.id,'bar-upgrade-session').accessToken;
  const call=async(path,body,status=201)=>{const r=await request(app).post(path).set('Authorization','Bearer '+auth).send(body);assert.equal(r.status,status,path+' '+r.body?.message);return r.body.data;};
  const plan=await require('../utils/workspaceModules').change(owner.id,{id:'bar',enabled:true,revision:0});assert.ok(plan.plan.enabled.includes('bar'));
  const ingredient=await Product.create({nom:'Bouteille fictive 750',prix:15,prixAchat:10.01,devise:'USD',stock:1,metadata:{volumeMl:750},userId:owner.id});
  const bottle=await call('/bar/liquid/open',{productId:ingredient.id,volumeMl:750,confirmedFull:true,operationId:'legacy-open-bottle-01'});
  const recipe=await call('/bar/recipes',{name:'Verre fictif',price:5,ingredients:[{productId:ingredient.id,ml:50}],operationId:'legacy-create-rec-01'});
  const table=await call('/bar/tables',{name:'T1',zone:'Salle',capacity:2});
  const ticket=await call('/bar/tickets',{tableId:table.id,lines:[{productId:recipe.productId,quantity:1}]});
  const served=await call('/bar/tickets/'+ticket.id+'/serve',{revision:ticket.revision,operationId:'legacy-serve-rec-001'});
  assert.equal(Number(served.serviceSnapshot.cost),0.66);
  assert.equal((await BarBottle.findByPk(bottle.id)).remainingMl,700);assert.equal(Number((await ingredient.reload()).stock),0);
  assert.equal(await Sale.count({where:{userId:owner.id}}),0);
  await call('/cash/open',{openingBalance:20});
  const sale=await call('/sales',{items:[{id:recipe.productId,nom:'Verre fictif',prix:5,quantite:1}],montantTotal:5,devise:'USD',methodePaiement:'Espèces',montantRecu:5,barTicketId:ticket.id,barRevision:served.revision,operationId:'legacy-bar-pay-0001'});
  assert.equal(Number(sale.profitNet),4.34);
  assert.equal((await BarTicket.findByPk(ticket.id)).status,'PAID');
  assert.equal(Number((await CashSession.findOne({where:{userId:owner.id,status:'OPEN'}})).expectedBalance),25);
  assert.equal((await BarBottle.findByPk(bottle.id)).remainingMl,700);
  assert.equal(await JournalEntry.count({where:{userId:owner.id,event:'SALE_COST'}}),0);
  assert.equal(await User.count(),count+1);
  console.log('Parcours Bar sur ancienne base migrée sans sync : 750 → 700 ml, service à 0.66 USD, paiement 5 USD, caisse 20 → 25 USD.');
 }finally{await sequelize.close();}
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
