const express=require('express');
const request=require('supertest');
const {sequelize}=require('../config/database');
const {User,Product,Client,Sale,Purchase,CashSession,JournalEntry}=require('../models');
const sale=require('../controllers/SaleController');
const purchase=require('../controllers/purchaseController');
const cash=require('../controllers/cashController');
const clients=require('../controllers/clientController');
const expenses=require('../controllers/depenseController');
const staff=require('../controllers/staffPaymentController');
const generateToken=require('../utils/generateToken');
const {protect,checkPermission}=require('../middleware/authMiddleware');
const errorHandler=require('../middleware/errorHandler');
const suite=process.env.LUMO_RUN_INTEGRATION==='1'?describe:describe.skip;
suite('Commercial PostgreSQL integration',()=>{
 jest.setTimeout(45000);
 let a,b,pa,pb,ca,cb,ta;
 const app=express();
 app.use(require('../utils/operationalMetrics').observe);
 app.use(express.json());
 app.use(require('cookie-parser')());
 app.get('/auth/profile',protect,require('../controllers/authController').getProfile);
 app.post('/auth/refresh',require('../middleware/sessionOrigin').protectRefresh,require('../controllers/authController').refreshAccessToken);
 app.get('/test-failure',(_req,_res,next)=>next(new Error('SECRET_TEST_VALUE')));
 app.post('/sales',protect,checkPermission('pos'),sale.createSale);
 app.get('/sales',protect,checkPermission('sales'),sale.getSales);
 app.get('/sales/export',protect,checkPermission('sales'),sale.exportSales);
 app.post('/sales/:id/refund',protect,checkPermission('sales.refund'),sale.refundSale);
 app.use('/purchases',require('../routes/purchaseRoutes'));
 app.use('/fournisseurs',require('../routes/fournisseurRoutes'));
 app.use('/activites',require('../routes/activiteRoutes'));
 app.post('/cash/open',protect,checkPermission('cash.open'),cash.openSession);
 app.get('/cash/current',protect,cash.getCurrentSession);
 app.get('/cash/history',protect,cash.getSessions);
 app.post('/cash/close',protect,checkPermission('cash.close'),cash.closeSession);
 app.get('/clients',protect,clients.getClients);
 app.post('/clients/:id/settle',protect,clients.settleDebt);
 app.post('/expenses',protect,expenses.create);
 app.post('/expenses/:id/reverse',protect,expenses.reverse);
 app.post('/staff-payments',protect,staff.createPayment);
 app.use('/stats',require('../routes/statsRoutes'));
 app.use('/search',require('../routes/searchRoutes'));
 app.get('/clients/:id/sales',protect,checkPermission('clients'),clients.getClientSales);
 app.use('/contact',require('../routes/contactRoutes'));
 app.use('/newsletter',require('../routes/newsletterRoutes'));
 app.use('/ai',require('../routes/aiRoutes'));
 app.use('/auth',require('../routes/authRoutes'));
 app.use('/notifications',require('../routes/notificationRoutes'));
 app.use('/backup',require('../routes/backupRoutes'));
 app.use('/support',require('../routes/supportRoutes'));
 app.use('/superadmin',require('../routes/superadminRoutes'));
 app.use('/finance',require('../routes/financeRoutes'));
 app.use('/workspace',require('../routes/workspaceRoutes'));
 app.use('/subusers',require('../routes/subUserRoutes'));
 app.get('/test-permission',protect,checkPermission('settings.exchange_rate'),(_req,res)=>res.sendStatus(200));
 app.use('/inventory',require('../routes/inventoryRoutes'));
 app.use('/products',require('../routes/productRoutes'));
 app.use('/repairs',require('../routes/repairRoutes'));
 app.use('/bar',require('../routes/barRoutes'));
 app.use('/documents',require('../routes/documentRoutes'));
 app.get('/test-products',protect,require('../controllers/productController').getProducts);
 app.use('/platform/billing',require('../routes/platformBillingRoutes'));
 app.use(errorHandler);
 const post=(url,body)=>request(app).post(url).set('Authorization','Bearer '+ta).send(body);
 const put=(url,body)=>request(app).put(url).set('Authorization','Bearer '+ta).send(body);
 const payload=(product,qty,price,extra={})=>({items:[{id:product.id,nom:product.nom,prix:price,quantite:qty}],montantTotal:qty*price,devise:'USD',methodePaiement:'Cash',...extra});
 beforeAll(async()=>{
  if(process.env.DB_NAME_TEST!=='lumo_commercial_test'||process.env.DB_HOST!=='127.0.0.1'||process.env.DATABASE_URL)throw new Error('Dedicated local test DB required');
  await sequelize.sync({force:true});
  await require('../migrations/run')();await require('../migrations/run')();
  const user=(email)=>User.create({nom:email,email,motDePasse:'TestOnlyPassword123!',isVerified:true,isAdminValidated:true,role:'admin',activeSessions:[{sessionId:'test-session'}],entreprise:{nom:'Shop',devise:'CDF'},preferences:{exchangeRate:2500}});
  a=await user('a@example.com');b=await user('b@example.com');ta=generateToken(a.id,'test-session').accessToken;
  pa=await Product.create({nom:'Own item',prix:10,prixAchat:4,devise:'USD',stock:10,userId:a.id});
  pb=await Product.create({nom:'Foreign item',prix:10,prixAchat:4,devise:'USD',stock:10,userId:b.id});
  ca=await Client.create({nom:'Own client',userId:a.id});cb=await Client.create({nom:'Foreign client',userId:b.id});
 });
 afterAll(async()=>{await sequelize.close()});
 test('Excel import previews distinct codes and confirms selected rows without overwriting or leaking catalogues',async()=>{
  const owner=await User.create({nom:'Import owner',email:'import-owner@example.invalid',motDePasse:'TestOnlyPassword123!',isVerified:true,isAdminValidated:true,role:'admin',activeSessions:[{sessionId:'import-session'}],entreprise:{nom:'Import',devise:'CDF'}});
  const token=generateToken(owner.id,'import-session').accessToken;
  const send=(url,body,auth=token)=>request(app).post('/products/bulk/'+url).set('Authorization','Bearer '+auth).send(body);
  const old=await Product.create({nom:'Produit historique',codeBarre:'IMP-EXISTANT-001',stock:11,prix:10,userId:owner.id});
  const foreign=await Product.create({nom:'Nom autre boutique',codeBarre:'IMP-EXTERNE-001',stock:21,prix:5,userId:b.id});
  const row=(line,codeBarre,overrides={})=>({line,product:{nom:'Même nom',categorie:'Fictif',prix:12.50,prixAchat:2,stock:5,devise:'USD',codeBarre,description:'',metadata:{RAM:'8 Go'},...overrides}});
  const rows=[row(2,'IMP-000421'),row(4,'IMP-000422'),row(5,'IMP-000421'),
   row(6,'IMP-EXISTANT-001'),row(7,'IMP-000423',{stock:1.1}),row(8,null),
   {...row(9,null),problem:'barcode_as_number'},row(10,null,{nom:'  PRODUIT historique  '})];
  const preview=await send('preview',{rows});
  expect(preview.status).toBe(200);
  expect(preview.body.data.rows.map(r=>[r.line,r.code])).toEqual([[2,'ready'],[4,'ready'],[5,'duplicate'],[6,'exists'],[7,'invalid'],[8,'ambiguous_name'],[9,'barcode_as_number'],[10,'exists']]);
  expect(preview.body.data.rows[0]).toMatchObject({price:12.5,currency:'USD',stock:5});
  expect(await Product.count({where:{userId:owner.id}})).toBe(1);
  const digest=preview.body.data.token;
  expect((await send('confirm',{rows,token:digest,selectedLines:[2]},ta)).status).toBe(409);
  expect((await send('confirm',{rows,token:digest,selectedLines:[5]})).status).toBe(400);
  expect((await send('confirm',{rows:[row(2,'IMP-UNREVIEWED'),...rows.slice(1)],token:digest,selectedLines:[2]})).status).toBe(409);
  const same={rows,token:digest,selectedLines:[2,4]};
  const race=await Promise.all([send('confirm',same),send('confirm',same)]);
  expect(race.map(r=>r.status).sort()).toEqual([201,409]);
  expect(race.find(r=>r.status===201).body.data.createdCount).toBe(2);
  expect((await old.reload()).stock).toBe(11);
  expect(await Product.count({where:{userId:owner.id,nom:'Même nom'}})).toBe(2);
  const colliding=[row(3,'IMP-VALID-THEN-ROLLBACK'),row(4,foreign.codeBarre)];
  const checked=await send('preview',{rows:colliding});
  expect(JSON.stringify(checked.body)).not.toContain(foreign.nom);
  expect((await send('confirm',{rows:colliding,token:checked.body.data.token,selectedLines:[3,4]})).status).toBe(409);
  expect(await Product.count({where:{userId:owner.id}})).toBe(3);
  expect((await foreign.reload()).stock).toBe(21);
 });
 test('foreign product rejected',async()=>{expect((await post('/sales',payload(pb,1,10))).status).toBe(404);expect((await pb.reload()).stock).toBe(10)});
 test('foreign client rolls back stock and sale',async()=>{expect((await post('/sales',payload(pa,1,10,{clientId:cb.id}))).status).toBe(404);expect((await pa.reload()).stock).toBe(10);expect(await Sale.count()).toBe(0)});
 test('manipulated price rejected',async()=>{expect((await post('/sales',payload(pa,1,1))).status).toBe(409);expect((await pa.reload()).stock).toBe(10)});
 test('concurrent cash open gives one register',async()=>{const r=await Promise.all([post('/cash/open',{openingBalance:100000}),post('/cash/open',{openingBalance:100000})]);expect(r.map(x=>x.status).sort()).toEqual([200,201]);expect(await CashSession.count({where:{userId:a.id,branchKey:0,status:'OPEN'}})).toBe(1)});
 test('cash sale converts amount; credit does not inflate cash; repayment is recorded',async()=>{
  expect((await post('/sales',payload(pa,2,10))).status).toBe(201);
  expect((await post('/sales',payload(pa,1,10,{methodePaiement:'Crédit',clientId:ca.id}))).status).toBe(201);
  expect(Number((await ca.reload()).detteTotale)).toBe(25000);
  let row=await CashSession.findOne({where:{userId:a.id,branchKey:0,status:'OPEN'}});expect(Number(row.totalSales)).toBe(50000);
  expect((await post('/clients/'+ca.id+'/settle',{montant:10000})).status).toBe(200);
  expect(Number((await ca.reload()).detteTotale)).toBe(15000);
  row=await row.reload();expect(Number(row.expectedBalance)).toBe(160000);
 });
 test('purchase total mismatch rolls back stock',async()=>{
  const before=(await pa.reload()).stock;
  expect((await post('/purchases',{numeroFacture:'bad',articles:[{id:pa.id,nom:pa.nom,quantite:2,prixAchat:4}],montantTotal:1,devise:'USD',statut:'Reçu'})).status).toBe(409);
  expect((await pa.reload()).stock).toBe(before);
 });
 test('purchase draft uses the shop rate and rejects a stale rate before posting',async()=>{
  const list=await request(app).get('/purchases').set('Authorization','Bearer '+ta);
  expect(list.status).toBe(200);
  expect(list.body.data.purchaseExchangeRate).toBe(2500);
  const before=(await pa.reload()).stock;
  const payload={numeroFacture:'obsolete-rate-qa',articles:[{id:pa.id,nom:pa.nom,quantite:1,prixAchat:4}],montantTotal:4,devise:'USD',statut:'Reçu'};
  expect((await post('/purchases',{...payload,expectedExchangeRate:0})).status).toBe(400);
  expect((await post('/purchases',{...payload,expectedExchangeRate:2800})).status).toBe(409);
  expect((await pa.reload()).stock).toBe(before);
  expect(await Purchase.count({where:{numeroFacture:payload.numeroFacture}})).toBe(0);
 });
 test('purchase receipt is applied once and payment updates cash',async()=>{
  const before=(await pa.reload()).stock;
  expect((await post('/purchases',{numeroFacture:'order',articles:[{id:pa.id,nom:pa.nom,quantite:2,prixAchat:4}],montantTotal:8,devise:'USD',statut:'En attente'})).status).toBe(201);
  const row=await Purchase.findOne({where:{numeroFacture:'order'}});
  expect((await pa.reload()).stock).toBe(before);
  expect((await put('/purchases/'+row.id,{statut:'Reçu'})).status).toBe(200);
  expect((await pa.reload()).stock).toBe(before+2);
  expect((await put('/purchases/'+row.id,{statut:'Payé'})).status).toBe(200);
  expect((await pa.reload()).stock).toBe(before+2);
  expect(Number((await CashSession.findOne({where:{userId:a.id,branchKey:0,status:'OPEN'}})).totalExpenses)).toBe(20000);
 });
 test('duplicate sale operation is replayed without another stock decrement',async()=>{const before=(await pa.reload()).stock;const body=payload(pa,1,10,{operationId:'sale-idempotency-0001'});const r=await Promise.all([post('/sales',body),post('/sales',body)]);expect(r.map(x=>x.status).sort()).toEqual([200,201]);expect((await pa.reload()).stock).toBe(before-1);expect((await post('/sales',{...body,montantTotal:999})).status).toBe(409);const entries=await JournalEntry.findAll({where:{userId:a.id,event:'SALE'}});expect(entries.length).toBeGreaterThan(0);expect(entries.every(e=>e.debitAccount!==e.creditAccount)).toBe(true)});
 test('expense posts once, reversal is traceable',async()=>{
 const session=await CashSession.findOne({where:{userId:a.id,branchKey:0,status:'OPEN'}});
 const before=Number(session.expectedBalance),body={description:'Transport',categorie:'Transport',montant:5000,devise:'CDF',operationId:'expense-test-key-0001'};
 const first=await post('/expenses',body);expect(first.status).toBe(201);
 expect((await post('/expenses',body)).status).toBe(200);
 expect(Number((await session.reload()).expectedBalance)).toBe(before-5000);
 const id=first.body.data.id;
 expect((await post('/expenses/'+id+'/reverse',{reason:'Remboursement reçu'})).status).toBe(200);
 expect((await post('/expenses/'+id+'/reverse',{reason:'Encore'})).status).toBe(409);
 expect(Number((await session.reload()).expectedBalance)).toBe(before);
 });
 test('staff payment rejects foreign or excessive amounts',async()=>{
 expect((await post('/staff-payments',{staffId:b.id,amount:1000,devise:'CDF'})).status).toBe(404);
 const member=await User.create({nom:'Staff',email:'staff@example.com',motDePasse:'TestOnlyPassword123!',role:'vendeur',parentId:a.id});
 expect((await post('/staff-payments',{staffId:member.id,amount:9999999,devise:'CDF'})).status).toBe(409);
 expect((await post('/staff-payments',{staffId:member.id,amount:1000,devise:'CDF',operationId:'payroll-test-key-0001'})).status).toBe(201);
 expect((await post('/staff-payments',{staffId:member.id,amount:1000,devise:'CDF',operationId:'payroll-test-key-0001'})).status).toBe(200);
 });
 test('journal entries cannot be changed',async()=>{const row=await JournalEntry.findOne();await expect(row.update({amount:99})).rejects.toThrow();});
 test('workspace module plan is owner-only, shared with staff, and isolated between businesses',async()=>{
  const actor=async(label,role,parentId=null)=>{
   const sessionId='workspace-module-test-'+label;
   const row=await User.create({nom:'Module test '+label,email:'module-'+label+'@example.com',motDePasse:'TestOnlyPassword123!',
    role,parentId,isVerified:true,isAdminValidated:true,activeSessions:[{sessionId}],preferences:{}});
   return {row, auth:'Bearer '+generateToken(row.id,sessionId).accessToken};
  };
  const owner=await actor('owner','admin'), other=await actor('other','admin');
  const staff=await actor('staff','caissier',owner.row.id),url='/workspace/module-settings';
  const read=(path,auth)=>request(app).get(path).set('Authorization',auth);
  const change=(auth,id,enabled,revision)=>request(app).put(url).set('Authorization',auth).send({id,enabled,revision});
  const fresh=await actor('fresh','admin');
  await sequelize.transaction(transaction=>require('../utils/workspaceModules').initialize(fresh.row.id,transaction));
  expect((await read('/auth/profile',fresh.auth)).body.user.workspaceModules).toEqual([]);
  const freshModules=await read(url,fresh.auth);
  expect(freshModules.body.data.plan).toMatchObject({revision:1,enabled:[],configured:true});
  expect(freshModules.body.data.core).toEqual(['products','sales','clients']);
  expect((await read(url,owner.auth)).body.data.plan.revision).toBe(0);
  expect((await change(staff.auth,'pos',false,0)).status).toBe(403);
  expect((await change(owner.auth,'pos',false,0)).body.data.plan.enabled).not.toContain('pos');
  const active=await change(owner.auth,'barcode',true,1);
  expect(active.status).toBe(200);expect(active.body.data.added).toEqual(['pos','barcode']);
  expect((await change(owner.auth,'pos',false,2)).body).toMatchObject({error:'MODULE_REQUIRED',blockers:['barcode']});
  expect((await change(owner.auth,'barcode',false,1)).body.error).toBe('MODULE_PLAN_CHANGED');
  expect((await read('/auth/profile',staff.auth)).body.user.workspaceModules).toEqual(active.body.data.plan.enabled);
  expect((await read('/auth/profile',other.auth)).body.user.workspaceModules).toBeNull();
  expect((await change(owner.auth,'accounting',false,2)).body.blockers).toContain('treasury');
  const financeOff=await change(owner.auth,'treasury',false,2);expect(financeOff.status).toBe(200);
  const accountOff=await change(owner.auth,'accounting',false,3);expect(accountOff.status).toBe(200);
  const financeOn=await change(owner.auth,'treasury',true,4);expect(financeOn.body.data.added).toEqual(['accounting','treasury']);
  expect((await change(owner.auth,'hr',false,5)).body.blockers).toEqual(['staffAssignments','leave','payroll']);
  expect((await read('/auth/profile',staff.auth)).body.user.workspaceModules).toEqual(financeOn.body.data.plan.enabled);

 });

 test('activity journal applies date, literal search, category and tenant before pagination',async()=>{
  const {Activite}=require('../models');
  const seed=(shopId,type,description,createdAt)=>Activite.create({shopId,type,description,createdAt:new Date(createdAt)});
  const matching=await seed(a.id,'PRODUIT','LUMO_JOURNAL% filtre','2026-12-09T23:00:00.000Z');
  const second=await seed(a.id,'MODIF_PRODUIT','LUMO_JOURNAL% autre','2026-12-10T22:59:59.999Z');
  await seed(a.id,'PRODUIT','LUMO_JOURNAL% la veille','2026-12-09T22:59:59.999Z');
  await seed(a.id,'PRODUIT','LUMO_JOURNAL% lendemain','2026-12-10T23:00:00.000Z');
  await seed(a.id,'PRODUIT','LUMOXJOURNALX faux','2026-12-10T12:00:00.000Z');
  await seed(a.id,'VENTE','LUMO_JOURNAL% vente','2026-12-10T13:00:00.000Z');
  await seed(b.id,'PRODUIT','LUMO_JOURNAL% autre boutique','2026-12-10T15:00:00.000Z');
  const fetchPage=page=>request(app).get('/activites').query({category:'PRODUIT',date:'2026-12-10',searchTerm:'LUMO_JOURNAL%',limit:1,page}).set('Authorization','Bearer '+ta);
  const first=await fetchPage(1), next=await fetchPage(2);
  expect(first.status).toBe(200);
  expect(first.body.data).toMatchObject({total:2,pages:2,activities:[{id:second.id}]});
  expect(next.body.data).toMatchObject({total:2,pages:2,activities:[{id:matching.id}]});
  expect((await request(app).get('/activites').query({date:'2026-02-31'}).set('Authorization','Bearer '+ta)).status).toBe(400);
 });
 test('workspace trial, concurrent quota and tenant isolation',async()=>{

 const get=(url,token=ta)=>request(app).get(url).set('Authorization','Bearer '+token);
 const r=await get('/workspace/context');expect(r.status).toBe(200);expect(r.body.data.subscription.plan).toBe('TRIAL');
 const results=await Promise.all([post('/workspace/branches',{name:'Matadi',code:'MAT'}),post('/workspace/branches',{name:'Kinshasa',code:'KIN'})]);
 expect(results.map(r=>r.status).sort()).toEqual([201,409]);
 const branch=results.find(r=>r.status===201).body.data;
 const tb=generateToken(b.id,'test-session').accessToken;
 const foreign=await request(app).post('/workspace/warehouses').set('Authorization','Bearer '+tb).send({name:'Foreign',code:'WH1',branchId:branch.id});
 expect(foreign.status).toBe(404);
 expect((await post('/workspace/warehouses',{name:'Main',code:'WH1',branchId:branch.id})).status).toBe(201);
 const opened=await Promise.all([post('/cash/open',{branchKey:branch.id,openingBalance:100000}),post('/cash/open',{branchKey:branch.id,openingBalance:100000})]);expect(opened.map(r=>r.status).sort()).toEqual([200,201]);
 expect((await get('/platform/billing/plans')).status).toBe(403);
 });
 test('manual subscription grant is platform only and replay protected',async()=>{
 const admin=await User.create({nom:'Platform',email:'platform@example.com',motDePasse:'TestOnlyPassword123!',role:'superadmin',activeSessions:[{sessionId:'test-session'}]});
 const token=generateToken(admin.id,'test-session').accessToken;
 const grant=()=>request(app).post('/platform/billing/subscriptions/'+a.id+'/grant').set('Authorization','Bearer '+token).send({plan:'BUSINESS',days:30,reference:'manual-grant-1',reason:'Integration test'});
 expect((await grant()).status).toBe(200);expect((await grant()).status).toBe(409);
 expect((await post('/workspace/branches',{name:'Other branch',code:'OTHER'})).status).toBe(201);
 });
 test('financial reports are scoped and report coverage',async()=>{
 const today=new Date().toISOString().slice(0,10);
 const url='/finance/income-statement?from='+today+'&to='+today;
 const get=(u,token=ta)=>request(app).get(u).set('Authorization','Bearer '+token);
 const report=await get(url);expect(report.status).toBe(200);expect(report.body.data.complete).toBe(false);expect(report.body.data.rows.length).toBeGreaterThan(0);
 const foreign=await get(url,generateToken(b.id,'test-session').accessToken);expect(foreign.status).toBe(200);expect(foreign.body.data.rows).toEqual([]);
 expect((await get('/finance/cash-flow?from=2026-02-30&to='+today)).status).toBe(400);
 expect((await get('/finance/cash-flow?from='+today+'&to='+today)).status).toBe(200);
 });
 test('platform console rejects owner and redacts authentication secrets',async()=>{
 const get=(url,token)=>request(app).get(url).set('Authorization','Bearer '+token);
 expect((await get('/superadmin/console/accounts',ta)).status).toBe(403);
 const platform=await User.findOne({where:{role:'superadmin'}}),token=generateToken(platform.id,'test-session').accessToken;
 const r=await get('/superadmin/console/accounts?kind=owners&limit=1',token);expect(r.status).toBe(200);expect(r.body.data.rows).toHaveLength(1);
 expect(r.body.data.rows[0]).not.toHaveProperty('motDePasse');expect(r.body.data.rows[0]).not.toHaveProperty('activeSessions');
 expect((await get('/superadmin/console/overview',token)).body.data.billing.mrr).toBeNull();
 });
 test('platform suspension revokes sessions and records audit; owner denied',async()=>{
 const platform=await User.findOne({where:{role:'superadmin'}}),token=generateToken(platform.id,'test-session').accessToken;
 const url='/superadmin/users/'+b.id+'/suspend';
 expect((await put(url,{suspended:true,reason:'Unauthorized owner'})).status).toBe(403);
 const suspend=(body)=>request(app).put(url).set('Authorization','Bearer '+token).send(body);
 expect((await suspend({suspended:true})).status).toBe(400);
 expect((await suspend({suspended:true,reason:'Test suspension'})).status).toBe(200);
 expect((await b.reload()).activeSessions).toEqual([]);
 expect((await suspend({suspended:false,reason:'Test reactivation'})).status).toBe(200);
 const audit=await request(app).get('/superadmin/console/audit?scope=platform').set('Authorization','Bearer '+token);
 expect(audit.status).toBe(200);expect(audit.body.data.rows.some(x=>x.type==='PLATFORM_SUSPENSION')).toBe(true);
 expect(audit.body.data.rows.some(x=>x.type==='PLATFORM_SUBSCRIPTION_GRANT')).toBe(true);
 });
 test('platform broadcast requires confirmation and settings are allowlisted',async()=>{
 const platform=await User.findOne({where:{role:'superadmin'}}),token=generateToken(platform.id,'test-session').accessToken;
 const call=(url,body)=>request(app).post(url).set('Authorization','Bearer '+token).send(body);
 const payload={titre:'Test message',message:'Integration test',type:'INFO'};
 expect((await call('/superadmin/notify',payload)).status).toBe(400);
 expect((await call('/superadmin/notify',{...payload,confirm:true})).status).toBe(200);
 expect((await call('/superadmin/settings',{key:'unknown',value:'true'})).status).toBe(400);
 });
 test('support tickets are tenant scoped, threaded and audited',async()=>{
 const platform=await User.findOne({where:{role:'superadmin'}}),token=generateToken(platform.id,'test-session').accessToken;
 const r=await post('/support',{subject:'Erreur de caisse',category:'TECHNICAL',body:'La clôture ne fonctionne pas.'});expect(r.status).toBe(201);
 const id=r.body.data.id;
 const overview=await request(app).get('/superadmin/console/overview').set('Authorization','Bearer '+token);expect(overview.status).toBe(200);expect(overview.body.data.support.open).toBeGreaterThan(0);
 await b.update({activeSessions:[{sessionId:'support-test'}]});
 const tb=generateToken(b.id,'support-test').accessToken;
 expect((await request(app).get('/support/'+id).set('Authorization','Bearer '+tb)).status).toBe(404);
 expect((await request(app).patch('/support/'+id).set('Authorization','Bearer '+ta).send({status:'CLOSED',reason:'test'})).status).toBe(403);
 expect((await request(app).post('/support/'+id+'/messages').set('Authorization','Bearer '+token).send({body:'Nous examinons la demande.'})).status).toBe(201);
 expect((await request(app).patch('/support/'+id).set('Authorization','Bearer '+token).send({status:'RESOLVED',assignToMe:true,priority:'HIGH',reason:'Test support'})).status).toBe(200);
 const thread=await request(app).get('/support/'+id).set('Authorization','Bearer '+ta);
 expect(thread.body.data.messages).toHaveLength(2);expect(thread.body.data.ticket.status).toBe('RESOLVED');
 expect((await post('/support/'+id+'/messages',{body:'Encore'})).status).toBe(409);
 const event=await require('../models').Activite.findOne({where:{type:'PLATFORM_SUPPORT_UPDATE'}});
 await expect(event.update({description:'tampered'})).rejects.toThrow();
 await expect(event.destroy()).rejects.toThrow();
 const msg=await require('../models').SupportMessage.findOne({where:{ticketId:id}});await expect(msg.destroy()).rejects.toThrow();
 });
 test('operations metrics expose bounded sanitized process data and deny owners',async()=>{
 const platform=await User.findOne({where:{role:'superadmin'}}),token=generateToken(platform.id,'test-session').accessToken;
 const failure=await request(app).get('/test-failure?secret=SECRET_TEST_VALUE');expect(failure.status).toBe(500);expect(failure.body.requestId).toBeTruthy();
 const route='/superadmin/operations/metrics';
 expect((await request(app).get(route).set('Authorization','Bearer '+ta)).status).toBe(403);
 const report=await request(app).get(route).set('Authorization','Bearer '+token);expect(report.status).toBe(200);
 expect(report.body.data.scope).toBe('single-process');expect(report.body.data.serverErrors).toBeGreaterThan(0);expect(JSON.stringify(report.body)).not.toContain('SECRET_TEST_VALUE');
 expect(report.body.data.recentErrors.some(e=>e.requestId===failure.body.requestId)).toBe(true);
 });
 test('platform incident and feature controls are authorized and audited',async()=>{
 const platform=await User.findOne({where:{role:'superadmin'}}),token=generateToken(platform.id,'test-session').accessToken;
 const base='/superadmin/operations',body={title:'Test incident',summary:'Test investigation',component:'API',severity:'HIGH'};
 expect((await post(base+'/incidents',body)).status).toBe(403);
 const r=await request(app).post(base+'/incidents').set('Authorization','Bearer '+token).send(body);expect(r.status).toBe(201);
 const patch=await request(app).patch(base+'/incidents/'+r.body.data.id).set('Authorization','Bearer '+token).send({status:'RESOLVED',reason:'Test resolution'});expect(patch.status).toBe(200);expect(patch.body.data.resolvedAt).toBeTruthy();
 const flag=(enabled)=>request(app).put(base+'/flags/support_new_tickets').set('Authorization','Bearer '+token).send({enabled,reason:'Integration control test'});
 expect((await flag(false)).status).toBe(200);
 expect((await post('/support',{subject:'Disabled',category:'TECHNICAL',body:'Test'})).status).toBe(503);
 expect((await request(app).get('/support').set('Authorization','Bearer '+ta)).status).toBe(200);
 expect((await flag(true)).status).toBe(200);
 expect((await post('/support',{subject:'Enabled',category:'TECHNICAL',body:'Test'})).status).toBe(201);
 const audit=await request(app).get('/superadmin/console/audit?scope=platform').set('Authorization','Bearer '+token);expect(audit.body.data.rows.some(e=>e.type==='PLATFORM_FLAG_UPDATE')).toBe(true);
 });
 test('encrypted backup is authenticated, tenant bound and includes ledger without credentials',async()=>{
 const previous=process.env.LUMO_BACKUP_KEY_HEX;process.env.LUMO_BACKUP_KEY_HEX=require('crypto').randomBytes(32).toString('hex');
 try{
 const {GlobalSetting}=require('../models');
 const settingRows=[
  {key:'workspace_modules_v1:'+a.id,value:JSON.stringify({revision:1,catalogVersion:2,enabled:['documents']})},
  {key:'document_issuer_v1:'+a.id,value:JSON.stringify({revision:1,fields:{name:'Émetteur de recette',footer:'Note de recette'}})},
  {key:'document_issuer_v1:'+b.id,value:JSON.stringify({revision:1,fields:{name:'Autre entreprise de recette'}})},
  {key:'backup_fixture_platform_excluded',value:'Donnée fictive de plateforme'},
 ];
 await GlobalSetting.bulkCreate(settingRows);
 const r=await request(app).get('/backup/export').set('Authorization','Bearer '+ta);expect(r.status).toBe(200);
 const envelope=r.body;expect(envelope.format).toBe('LUMO-ARCHIVE-2');expect(envelope.ciphertext).toBeTruthy();
 const payload=require('../utils/backupArchive').open(envelope,a.id);expect(payload.data.products.every(x=>x.userId===a.id)).toBe(true);expect(payload.data.journal.length).toBeGreaterThan(0);
 expect(payload.data.workspaceModulePlan).toEqual([{revision:1,enabled:['documents']}]);
 expect(payload.data.billingProfile).toEqual([{revision:1,fields:expect.objectContaining({name:'Émetteur de recette',footer:'Note de recette'})}]);
 expect(JSON.stringify(payload.data)).not.toMatch(/Autre entreprise de recette|Donnée fictive de plateforme/);
 const h=await request(app).get('/backup/history?page=2&limit=1').set('Authorization','Bearer '+ta);
 expect(h.status).toBe(200);expect(h.headers['cache-control']).toBe('no-store');
 expect(h.body.data.lastSuccess).toEqual({mode:'DOWNLOAD',status:'GENERATED',finishedAt:expect.any(String)});
 const preview=await post('/backup/preview',envelope);
 expect(preview.status).toBe(200);
 expect(preview.body.counts).toMatchObject({workspaceModulePlan:1,billingProfile:1});
 expect(JSON.stringify(payload.data.subUsers)).not.toContain('motDePasse');expect(payload.owner).not.toHaveProperty('activeSessions');
 const tampered={...envelope,tag:Buffer.alloc(16).toString('base64')};expect((await post('/backup/preview',tampered)).status).toBe(400);
 const tb=generateToken(b.id,'support-test').accessToken;expect((await request(app).post('/backup/preview').set('Authorization','Bearer '+tb).send(envelope)).status).toBe(400);
 expect((await post('/backup/import',envelope)).status).toBe(409);
 const platform=await User.findOne({where:{role:'superadmin'}}),token=generateToken(platform.id,'test-session').accessToken;
 expect((await request(app).get('/superadmin/backups').set('Authorization','Bearer '+ta)).status).toBe(403);
 const meta=await request(app).get('/superadmin/backups').set('Authorization','Bearer '+token);expect(meta.status).toBe(200);expect(meta.body.data.rows.some(x=>x.status==='GENERATED')).toBe(true);expect(JSON.stringify(meta.body)).not.toContain(envelope.ciphertext);
 }finally{
  const {GlobalSetting}=require('../models');
  await GlobalSetting.destroy({where:{key:['workspace_modules_v1:'+a.id,'document_issuer_v1:'+a.id,'document_issuer_v1:'+b.id,'backup_fixture_platform_excluded']}});
  if(previous===undefined)delete process.env.LUMO_BACKUP_KEY_HEX;else process.env.LUMO_BACKUP_KEY_HEX=previous;}
 });
 test('unsupported legacy archives never expose a preview or alter stock',async()=>{
  const { BackupRun }=require('../models');
  const crypto=require('node:crypto');
  const fixtures={version:'1.2',user:a.id,data:{products:[{nom:'Ancienne archive fictive',stock:9000}]}};
  const iv=crypto.randomBytes(16);
  const cipher=crypto.createCipheriv('aes-256-ctr',crypto.randomBytes(32),iv);
  const oldEncrypted={encryptedData:Buffer.concat([iv,cipher.update(JSON.stringify(fixtures)),cipher.final()]).toString('base64')};
  const count=await BackupRun.count({where:{ownerId:a.id}});
  const stock=Number((await pa.reload()).stock);
  for(const input of [fixtures,oldEncrypted]){
   const reply=await post('/backup/preview',input);
   expect(reply.status).toBe(400);
   expect(reply.body).not.toHaveProperty('counts');
   expect(JSON.stringify(reply.body)).not.toContain('Ancienne archive fictive');
   expect((await post('/backup/import',input)).status).toBe(409);
  }
  expect(Number((await pa.reload()).stock)).toBe(stock);
  expect(await Product.count({where:{userId:a.id,nom:'Ancienne archive fictive'}})).toBe(0);
  expect(await BackupRun.count({where:{ownerId:a.id}})).toBe(count);
 });
 test('warehouse transfers preserve global stock and restrict legacy sales',async()=>{
 const {Warehouse,Organization,WarehouseBalance}=require('../models');
 const org=await Organization.findOne({where:{ownerId:a.id}}),wh=await Warehouse.findOne({where:{organizationId:org.id}});
 const product=await Product.create({nom:'Allocated item',prix:10,prixAchat:4,devise:'USD',stock:10,userId:a.id});
 const body={productId:product.id,fromWarehouseId:null,toWarehouseId:wh.id,quantity:8,reason:'Allocation test',operationId:'transfer-test-key-0001'};
 expect((await post('/inventory/transfers',body)).status).toBe(201);expect((await post('/inventory/transfers',body)).status).toBe(200);
 expect((await product.reload()).stock).toBe(10);
 expect((await post('/sales',payload(product,3,10))).status).toBe(409);
 expect((await post('/sales',payload(product,2,10,{warehouseId:wh.id}))).status).toBe(201);
 expect((await product.reload()).stock).toBe(8);
 expect((await WarehouseBalance.findOne({where:{productId:product.id,warehouseId:wh.id}})).quantity).toBe(6);
 await expect(product.update({stock:1})).rejects.toThrow();
 const r=await post('/inventory/transfers',{...body,operationId:'transfer-test-key-0002',fromWarehouseId:wh.id,toWarehouseId:null,quantity:3});expect(r.status).toBe(201);
 expect((await product.reload()).stock).toBe(8);
 const other=generateToken(b.id,'support-test').accessToken;
 expect((await request(app).post('/inventory/transfers').set('Authorization','Bearer '+other).send({...body,operationId:'foreign-transfer-0001'})).status).toBe(404);
 });
 test('warehouse receipt and refund update the same allocation and catalog availability',async()=>{
 const {Warehouse,Organization,WarehouseBalance}=require('../models');
 const org=await Organization.findOne({where:{ownerId:a.id}}),wh=await Warehouse.findOne({where:{organizationId:org.id}});
 const product=await Product.create({nom:'Warehouse receipt',prix:10,prixAchat:4,devise:'USD',stock:2,userId:a.id});
 const receipt=await post('/purchases',{numeroFacture:'WH-TEST',montantTotal:12,devise:'USD',statut:'En attente',warehouseId:wh.id,articles:[{id:product.id,nom:product.nom,quantite:3,prixAchat:4}]});
 expect(receipt.status).toBe(201);expect((await product.reload()).stock).toBe(2);
 expect((await put('/purchases/'+receipt.body.data.id,{statut:'Reçu'})).status).toBe(200);
 expect((await product.reload()).stock).toBe(5);
 const balance=()=>WarehouseBalance.findOne({where:{warehouseId:wh.id,productId:product.id}});
 expect((await balance()).quantity).toBe(3);
 const sale=await post('/sales',payload(product,1,10,{warehouseId:wh.id}));expect(sale.status).toBe(201);
 expect((await balance()).quantity).toBe(2);
 expect((await post('/sales/'+sale.body.data.id+'/refund',{})).status).toBe(200);
 expect((await balance()).quantity).toBe(3);expect((await product.reload()).stock).toBe(5);
 const catalog=await request(app).get('/test-products?limit=100').set('Authorization','Bearer '+ta);expect(catalog.status).toBe(200);
 const rows=catalog.body.data.items||catalog.body.data.products||catalog.body.data.data||catalog.body.data.rows||catalog.body.data;
 const row=rows.find(x=>x.id===product.id);expect(Number(row.unallocatedStock)).toBe(2);
 });
 test('physical count reconciles warehouse stock, rejects stale counts and journals losses',async()=>{
 const {Warehouse,Organization,WarehouseBalance,InventoryCount}=require('../models');
 const org=await Organization.findOne({where:{ownerId:a.id}}),wh=await Warehouse.findOne({where:{organizationId:org.id}});
 const product=await Product.create({nom:'Physical count',prix:10,prixAchat:4,devise:'USD',stock:10,userId:a.id});
 expect((await post('/inventory/transfers',{productId:product.id,fromWarehouseId:null,toWarehouseId:wh.id,quantity:6,reason:'Count allocation',operationId:'count-allocation-001'})).status).toBe(201);
 const body={productId:product.id,warehouseId:wh.id,expected:6,counted:4,reason:'Missing items',operationId:'physical-count-0001'};
 const first=await post('/inventory/counts',body);expect(first.status).toBe(201);expect((await post('/inventory/counts',body)).status).toBe(200);
 expect((await product.reload()).stock).toBe(8);
 expect((await WarehouseBalance.findOne({where:{productId:product.id,warehouseId:wh.id}})).quantity).toBe(4);
 expect((await post('/inventory/counts',{...body,operationId:'physical-count-0002'})).status).toBe(409);
 const gain=await post('/inventory/counts',{...body,expected:4,counted:7,operationId:'physical-count-0003'});expect(gain.status).toBe(201);expect((await product.reload()).stock).toBe(11);
 const j=await JournalEntry.findOne({where:{userId:a.id,event:'INVENTORY_COUNT',reference:String(first.body.data.id)}});expect(j.debitAccount).toBe('INVENTORY_LOSS');
 const count=await InventoryCount.findByPk(first.body.data.id);await expect(count.destroy()).rejects.toThrow();
 const catalog=await request(app).get('/test-products?limit=100&warehouseId='+wh.id).set('Authorization','Bearer '+ta);expect(catalog.status).toBe(200);expect(Number(catalog.body.data.data.find(p=>p.id===product.id).availableStock)).toBe(7);
 });
 test('lots reserve physical stock and FEFO excludes expired batches',async()=>{
 const {InventoryLot,LotMovement}=require('../models');
 const product=await Product.create({nom:'Traceable medicine',prix:10,prixAchat:4,devise:'USD',stock:10,userId:a.id});
 const base={productId:product.id,warehouseId:null,reason:'Physical lot registration'};
 const assign=(code,expiresOn,quantity,operationId)=>post('/inventory/lots/assign',{...base,code,expiresOn,quantity,operationId});
 expect((await assign('OLD','2020-01-01',2,'lot-old-0000000001')).status).toBe(201);
 expect((await assign('LATE','2099-12-31',3,'lot-late-000000001')).status).toBe(201);
 expect((await assign('EARLY','2099-01-01',2,'lot-early-00000001')).status).toBe(201);
 expect((await assign('EARLY','2099-01-01',2,'lot-early-00000001')).status).toBe(200);
 expect((await product.reload()).stock).toBe(10);
 expect((await post('/sales',payload(product,6,10))).status).toBe(409);
 const sale=await post('/sales',payload(product,3,10));expect(sale.status).toBe(201);
 const read=code=>InventoryLot.findOne({where:{userId:a.id,productId:product.id,code}});
 expect((await read('EARLY')).quantity).toBe(0);expect((await read('LATE')).quantity).toBe(2);expect((await read('OLD')).quantity).toBe(2);
 expect((await post('/sales/'+sale.body.data.id+'/refund',{})).status).toBe(200);expect((await read('EARLY')).quantity).toBe(2);
 const old=await read('OLD');expect((await post('/inventory/lots/dispose',{productId:product.id,lotId:old.id,quantity:2,reason:'Expired',operationId:'lot-dispose-000001'})).status).toBe(201);
 expect((await product.reload()).stock).toBe(8);expect((await read('OLD')).quantity).toBe(0);
 const movement=await LotMovement.findOne({where:{userId:a.id,lotId:old.id,kind:'DISPOSAL'}});await expect(movement.destroy()).rejects.toThrow();
 const rule=await put('/inventory/lots/reorder',{productId:product.id,warehouseId:null,minimum:6});expect(rule.status).toBe(200);
 const alert=await request(app).get('/inventory/lots/reorder').set('Authorization','Bearer '+ta);expect(alert.status).toBe(200);expect(alert.body.data.rows.find(x=>x.productId===product.id).needsReorder).toBe(true);
 });
 test('lot-specific transfers retain identity and ordinary transfers cannot bypass lots',async()=>{
 const {Organization,Warehouse,InventoryLot,WarehouseBalance}=require('../models');
 const org=await Organization.findOne({where:{ownerId:a.id}}),wh=await Warehouse.findOne({where:{organizationId:org.id}});
 const product=await Product.create({nom:'Transfer batch',prix:10,prixAchat:4,devise:'USD',stock:5,userId:a.id});
 expect((await post('/inventory/lots/assign',{productId:product.id,warehouseId:null,code:'BATCH-T',expiresOn:'2099-12-31',quantity:5,reason:'Traceability',operationId:'lot-transfer-assign1'})).status).toBe(201);
 const lot=await InventoryLot.findOne({where:{userId:a.id,productId:product.id,locationKey:0}});
 expect((await post('/inventory/transfers',{productId:product.id,fromWarehouseId:null,toWarehouseId:wh.id,quantity:1,reason:'Ordinary transfer',operationId:'lot-ordinary-transfer'})).status).toBe(409);
 const body={productId:product.id,lotId:lot.id,toWarehouseId:wh.id,quantity:3,reason:'Delivery',operationId:'lot-relocate-00001'};
 expect((await post('/inventory/lots/transfer',body)).status).toBe(201);expect((await post('/inventory/lots/transfer',body)).status).toBe(200);
 const target=await InventoryLot.findOne({where:{userId:a.id,productId:product.id,locationKey:wh.id}});
 expect(target.code).toBe(lot.code);expect(target.expiresOn).toBe(lot.expiresOn);expect(target.quantity).toBe(3);
 expect((await lot.reload()).quantity).toBe(2);expect((await product.reload()).stock).toBe(5);
 expect((await WarehouseBalance.findOne({where:{warehouseId:wh.id,productId:product.id}})).quantity).toBe(3);
 await expect(product.update({stock:3})).rejects.toThrow();
 const foreign=generateToken(b.id,'support-test').accessToken;
 expect((await request(app).post('/inventory/lots/transfer').set('Authorization','Bearer '+foreign).send({...body,operationId:'foreign-lot-test-001'})).status).toBe(404);
 });
 test('serial tracking requires exact identifiers and quarantines returns',async()=>{
 const {SerialUnit,SerialEvent,Organization,Warehouse}=require('../models');
 const product=await Product.create({nom:'Serialized device',prix:10,prixAchat:4,devise:'USD',stock:3,userId:a.id});
 const base={productId:product.id,warehouseId:null,reason:'Physical registration',warrantyDays:365};
 const registration=await post('/inventory/serials/register',{...base,serial:'DEVICE-001',imei:'490154203237518',operationId:'serial-register-0001'});expect(registration.status).toBe(201);
 expect((await post('/inventory/serials/register',{...base,serial:'DEVICE-002',imei:'490154203237518',operationId:'serial-register-0002'})).status).toBe(409);
 expect((await post('/inventory/serials/register',{...base,serial:'DEVICE-002',imei:'490154203237519',operationId:'serial-register-0003'})).status).toBe(400);
 expect((await post('/inventory/lots/assign',{...base,code:'MIXED',quantity:1,operationId:'serial-mixed-lot-01'})).status).toBe(409);
 const unit=await SerialUnit.findOne({where:{userId:a.id,serial:'DEVICE-001'}});
 expect((await post('/sales',payload(product,1,10))).status).toBe(409);
 const saleBody=payload(product,1,10);saleBody.items[0].serialNumbers=['DEVICE-001'];
 const sale=await post('/sales',saleBody);expect(sale.status).toBe(201);expect((await unit.reload()).status).toBe('SOLD');
 expect((await post('/sales',saleBody)).status).toBe(409);
 expect((await post('/sales/'+sale.body.data.id+'/refund',{})).status).toBe(200);expect((await unit.reload()).status).toBe('QUARANTINE');
 expect((await post('/sales',saleBody)).status).toBe(409);
 expect((await post('/inventory/serials/release',{productId:product.id,unitId:unit.id,reason:'Inspection passed',inspected:true,operationId:'serial-release-0001'})).status).toBe(201);
 expect((await unit.reload()).status).toBe('AVAILABLE');expect((await product.reload()).stock).toBe(3);
 const org=await Organization.findOne({where:{ownerId:a.id}}),wh=await Warehouse.findOne({where:{organizationId:org.id}});
 expect((await post('/inventory/serials/transfer',{productId:product.id,unitId:unit.id,toWarehouseId:wh.id,reason:'Transfer',operationId:'serial-transfer-001'})).status).toBe(201);
 expect((await unit.reload()).locationKey).toBe(wh.id);expect((await product.reload()).stock).toBe(3);
 const history=await SerialEvent.findOne({where:{unitId:unit.id,kind:'SALE'}});expect(history.warrantyUntil).toBeTruthy();await expect(history.destroy()).rejects.toThrow();
 });
 test('repair lifecycle verifies warranty, isolates tenants and requires client approval',async()=>{
 const {SerialUnit,RepairOrder,RepairEvent}=require('../models');
 const product=await Product.create({nom:'SAV device',prix:10,prixAchat:4,devise:'USD',stock:2,userId:a.id});
 expect((await post('/inventory/serials/register',{productId:product.id,serial:'SAV-001',warrantyDays:365,reason:'Test registration',operationId:'sav-registration-0001'})).status).toBe(201);
 const unit=await SerialUnit.findOne({where:{userId:a.id,serial:'SAV-001'}});
 const body=payload(product,1,10);body.items[0].serialNumbers=['SAV-001'];
 const sale=await post('/sales',body);expect(sale.status).toBe(201);
 const warranty=await request(app).get('/repairs/warranty/'+unit.id).set('Authorization','Bearer '+ta);expect(warranty.body.data.warrantyStatus).toBe('ACTIVE');
 const intake={unitId:unit.id,customerName:'Client test',issue:'Écran noir',condition:'Rayure',operationId:'repair-intake-0001'};
 const created=await post('/repairs',intake);expect(created.status).toBe(201);expect((await post('/repairs',intake)).status).toBe(200);
 const id=created.body.data.id;expect((await post('/repairs',{...intake,operationId:'repair-duplicate-01'})).status).toBe(409);
 const tb=generateToken(b.id,'support-test').accessToken;expect((await request(app).get('/repairs/'+id).set('Authorization','Bearer '+tb)).status).toBe(404);
 expect((await post('/sales/'+sale.body.data.id+'/refund',{})).status).toBe(409);
 let n=0;const action=(expectedStatus,fields)=>post('/repairs/'+id+'/actions',{expectedStatus,note:'Test',operationId:'repair-action-test-'+(++n),...fields});
 expect((await action('RECEIVED',{action:'transition',status:'DIAGNOSIS'})).status).toBe(201);
 expect((await action('DIAGNOSIS',{action:'estimate',diagnosis:'Screen diagnosis',estimate:15,currency:'USD'})).status).toBe(201);
 expect((await action('WAITING_APPROVAL',{action:'transition',status:'REPAIRING'})).status).toBe(409);
 expect((await action('WAITING_APPROVAL',{action:'approval',decision:'APPROVED',confirmCustomer:true})).status).toBe(201);
 expect((await action('WAITING_APPROVAL',{action:'transition',status:'REPAIRING'})).status).toBe(201);
 expect((await action('REPAIRING',{action:'transition',status:'READY'})).status).toBe(201);
 expect((await action('READY',{action:'transition',status:'DELIVERED'})).status).toBe(409);
 expect((await action('READY',{action:'transition',status:'DELIVERED',handoverConfirmed:true})).status).toBe(409);
 const issue=await post('/repairs/'+id+'/billing/issue',{note:'Completed service',confirmCompleted:true,operationId:'sav-invoice-test-001'});expect(issue.status).toBe(201);
 expect((await post('/repairs/'+id+'/billing/pay',{amount:37500,currency:'CDF',note:'Cash received',confirmCash:true,operationId:'sav-full-payment-001'})).status).toBe(201);
 expect((await action('READY',{action:'transition',status:'DELIVERED',handoverConfirmed:true})).status).toBe(201);
 const row=await RepairOrder.findByPk(id);expect(row.status).toBe('DELIVERED');expect((await unit.reload()).status).toBe('SOLD');expect((await product.reload()).stock).toBe(1);
 const event=await RepairEvent.findOne({where:{orderId:id}});await expect(event.destroy()).rejects.toThrow();
 expect((await action('DELIVERED',{action:'note'})).status).toBe(409);
 });
 test('commercial documents preserve snapshots, convert once, and never duplicate financial postings',async()=>{
 const {CommercialDocument,DocumentEvent}=require('../models');
 const p=await Product.create({nom:'Quote product',prix:10,prixAchat:4,devise:'USD',stock:5,userId:a.id});
 const client=await Client.create({nom:'Quote customer',userId:a.id});
 const body={clientId:client.id,currency:'USD',validUntil:'2099-12-31',items:[{id:p.id,quantity:2,unitPrice:1}],operationId:'quote-create-test-001'};
 const before=await JournalEntry.count({where:{userId:a.id}});
 const r=await post('/documents/quotes',body);expect(r.status).toBe(201);expect(Number(r.body.data.total)).toBe(20);const id=r.body.data.id;
 const read=(path)=>request(app).get(path).set('Authorization','Bearer '+ta);
 const billingPath='/documents/billing-profile';
 const initial=await read(billingPath);expect(initial.status).toBe(200);
 const profile={revision:initial.body.data.revision,fields:{name:'LUMO Facturation Démo',registration:'REG-DEMO',taxId:'TAX-DEMO',footer:'Pied de page de test'}};
 const putBilling=(value,token)=>request(app).put(billingPath).set('Authorization','Bearer '+token).send(value);
 const saved=await putBilling(profile,ta);
 expect(saved.status).toBe(200);expect(saved.body.data.revision).toBe(profile.revision+1);
 expect((await putBilling(profile,ta)).status).toBe(409);
 const other=await request(app).get(billingPath).set('Authorization','Bearer '+generateToken(b.id,'support-test').accessToken);
 expect(other.status).toBe(200);expect(other.body.data.issuer.name).not.toBe(profile.fields.name);
 const original=await read('/documents/'+id);expect(original.body.data.document.issuer.name).toBe(r.body.data.issuer.name);

 expect((await post('/documents/quotes',body)).status).toBe(200);expect((await p.reload()).stock).toBe(5);
 const action=(expectedStatus,status,extra={})=>post('/documents/'+id+'/status',{expectedStatus,status,reason:'Test',operationId:'quote-'+status+'-test-0001',...extra});
 expect((await action('DRAFT','ISSUED')).status).toBe(201);
 expect((await action('ISSUED','ACCEPTED')).status).toBe(409);
 expect((await action('ISSUED','ACCEPTED',{confirmCustomer:true})).status).toBe(201);
 expect(await JournalEntry.count({where:{userId:a.id}})).toBe(before);
 expect((await post('/sales',payload(p,1,10,{quoteId:id,clientId:client.id}))).status).toBe(409);
 const sale=await post('/sales',payload(p,2,10,{quoteId:id,clientId:client.id}));expect(sale.status).toBe(201);
 expect((await post('/sales',payload(p,2,10,{quoteId:id,clientId:client.id}))).status).toBe(409);
 const after=await JournalEntry.count({where:{userId:a.id}});expect(after).toBeGreaterThan(before);
 const invoice=await post('/documents/issue',{type:'INVOICE',saleId:sale.body.data.id,operationId:'invoice-create-0001'});expect(invoice.status).toBe(201);
 expect(invoice.body.data.issuer).toMatchObject(profile.fields);
 expect((await putBilling({revision:saved.body.data.revision,fields:{}},ta)).status).toBe(200);
 const historicalInvoice=await read('/documents/'+invoice.body.data.id);
 expect(historicalInvoice.body.data.document.issuer).toMatchObject(profile.fields);

 const second=await post('/documents/issue',{type:'INVOICE',saleId:sale.body.data.id,operationId:'invoice-create-0002'});expect(second.body.data.id).toBe(invoice.body.data.id);
 expect((await post('/documents/issue',{type:'DELIVERY',saleId:sale.body.data.id,reason:'Test',operationId:'delivery-test-0001'})).status).toBe(400);
 expect((await post('/documents/issue',{type:'DELIVERY',saleId:sale.body.data.id,reason:'Test',handoverConfirmed:true,operationId:'delivery-test-0002'})).status).toBe(201);
 expect(await JournalEntry.count({where:{userId:a.id}})).toBe(after);expect((await p.reload()).stock).toBe(3);
 const doc=await CommercialDocument.findByPk(id);expect(doc.status).toBe('CONVERTED');await expect(doc.update({total:1})).rejects.toThrow();
 const event=await DocumentEvent.findOne({where:{documentId:id}});await expect(event.destroy()).rejects.toThrow();
 const foreign=generateToken(b.id,'support-test').accessToken;expect((await request(app).get('/documents/'+id).set('Authorization','Bearer '+foreign)).status).toBe(404);
 });
 test('credit deposit and targeted partial payments preserve revenue, cash and customer balance',async()=>{
 const {Receivable,ReceivablePayment}=require('../models');
 const p=await Product.create({nom:'Credit stock',prix:10,prixAchat:4,devise:'USD',stock:5,userId:a.id}),client=await Client.create({nom:'Credit client',userId:a.id});
 const session=await CashSession.findOne({where:{userId:a.id,branchKey:0,status:'OPEN'}}),cashBefore=Number(session.expectedBalance);
 const body=payload(p,2,10,{methodePaiement:'Crédit',clientId:client.id,acompte:5,dueOn:'2099-12-31',operationId:'credit-deposit-0001'});
 const sale=await post('/sales',body);expect(sale.status).toBe(201);expect((await post('/sales',body)).status).toBe(200);
 const row=await Receivable.findOne({where:{userId:a.id,saleId:sale.body.data.id}});expect(Number(row.original)).toBe(50000);expect(Number(row.balance)).toBe(37500);
 expect(Number((await client.reload()).detteTotale)).toBe(37500);expect(Number((await session.reload()).expectedBalance)).toBe(cashBefore+12500);
 const payment={montant:4,currency:'CDF',tenderCurrency:'USD',exchangeRateExpected:2500,note:'Cash receipt',operationId:'receivable-pay-0001'};
 expect((await post('/finance/receivables/'+row.id+'/payments',{...payment,exchangeRateExpected:2499})).status).toBe(409);
 const paid=await post('/finance/receivables/'+row.id+'/payments',payment);expect(paid.status).toBe(201);
 expect(paid.body.data).toMatchObject({amount:'10000.00',currency:'CDF',tenderAmount:'4.00',tenderCurrency:'USD',tenderRate:'2500.000000'});expect((await post('/finance/receivables/'+row.id+'/payments',payment)).status).toBe(200);
 expect(Number((await row.reload()).balance)).toBe(27500);
 expect((await post('/finance/receivables/'+row.id+'/payments',{...payment,montant:12,operationId:'receivable-excess-001'})).status).toBe(409);
 const foreign=generateToken(b.id,'support-test').accessToken;expect((await request(app).post('/finance/receivables/'+row.id+'/payments').set('Authorization','Bearer '+foreign).send({...payment,operationId:'foreign-receivable-001'})).status).toBe(404);
 expect((await post('/clients/'+client.id+'/settle',{montant:27500})).status).toBe(200);
 expect(Number((await row.reload()).balance)).toBe(0);expect(Number((await client.reload()).detteTotale)).toBe(0);expect(Number((await session.reload()).expectedBalance)).toBe(cashBefore+50000);
 expect((await Sale.findByPk(sale.body.data.id)).statut).toBe('Complétée');expect(await ReceivablePayment.count({where:{receivableId:row.id}})).toBe(3);
 const revenue=await JournalEntry.findAll({where:{userId:a.id,event:'SALE',reference:String(sale.body.data.id)}});expect(revenue.length).toBe(1);expect(Number(revenue[0].amount)).toBe(50000);
 const first=await ReceivablePayment.findOne({where:{receivableId:row.id}});await expect(first.destroy()).rejects.toThrow();
 });
 test('receivable paid in CDF keeps a USD balance and one sale even after replay',async()=>{
  const {Receivable,ReceivablePayment}=require('../models');
  const owner=await User.create({nom:'USD merchant',email:'fx-receivable@example.com',motDePasse:'TestOnlyPassword123!',
    isVerified:true,isAdminValidated:true,role:'admin',activeSessions:[{sessionId:'fx-test'}],
    entreprise:{nom:'USD Shop',devise:'USD'},preferences:{exchangeRate:2500}});
  const token=generateToken(owner.id,'fx-test').accessToken;
  const send=(path,body)=>request(app).post(path).set('Authorization','Bearer '+token).send(body);
  const p=await Product.create({nom:'USD product',prix:50,prixAchat:10,devise:'USD',stock:3,userId:owner.id});
  const cust=await Client.create({nom:'USD customer',userId:owner.id});
  expect((await send('/cash/open',{openingBalance:100})).status).toBe(201);
  const op='receivable-fx-sale-001';
  const salePayload=payload(p,1,50,{methodePaiement:'Crédit',clientId:cust.id,operationId:op});
  const lookup=()=>request(app).get('/finance/operations/sale.create/'+op).set('Authorization','Bearer '+token);
  expect((await lookup()).body.data).toMatchObject({committed:false,resourceId:null});
  const sale=await send('/sales',salePayload);
  expect(sale.status).toBe(201);
  const receipt=await lookup();
  expect(receipt.body.data.committed).toBe(true);
  expect(String(receipt.body.data.resourceId)).toBe(String(sale.body.data.id));
  const sameSale=await send('/sales',salePayload);
  expect(sameSale.status).toBe(200);
  expect(sameSale.body.data.id).toBe(sale.body.data.id);
  expect(Number((await p.reload()).stock)).toBe(2);
  const row=await Receivable.findOne({where:{userId:owner.id,saleId:sale.body.data.id}});
  const path='/finance/receivables/'+row.id+'/payments';
  const payment={montant:75000,currency:'USD',tenderCurrency:'CDF',exchangeRateExpected:2500,operationId:'receivable-fx-pay-cdf-001'};
  const paid=await send(path,payment);
  expect(paid.status).toBe(201);
  expect(paid.body.data).toMatchObject({amount:'30.00',currency:'USD',tenderAmount:'75000.00',tenderCurrency:'CDF',tenderRate:'2500.000000'});
  await owner.update({preferences:{...owner.preferences,exchangeRate:2600}});
  const retry=await send(path,payment);
  expect(retry.status).toBe(200);
  expect(retry.body.data.id).toBe(paid.body.data.id);
  expect(await Sale.count({where:{userId:owner.id}})).toBe(1);
  expect(await ReceivablePayment.count({where:{receivableId:row.id}})).toBe(1);
  expect(Number((await row.reload()).balance)).toBe(20);
  expect(Number((await cust.reload()).detteTotale)).toBe(20);
  const cash=await CashSession.findOne({where:{userId:owner.id,branchKey:0,status:'OPEN'}});
  expect(Number(cash.expectedBalance)).toBe(130);
  expect(await JournalEntry.count({where:{userId:owner.id,event:'SALE'}})).toBe(1);
  const entry=await JournalEntry.findOne({where:{userId:owner.id,event:'DEBT_PAYMENT'}});
  expect(entry).toMatchObject({debitAccount:'CASH',creditAccount:'RECEIVABLE',currency:'USD'});
  expect(Number(entry.amount)).toBe(30);
  const closed=await send('/cash/close',{sessionId:cash.id,branchKey:0,closingBalance:130});
  expect(closed.status).toBe(200);
  await cash.reload();
  expect(cash.status).toBe('CLOSED');
  expect(Number(cash.closingBalance)).toBe(130);
 });
 test('repair advances are liabilities until invoicing and refunds are single-use',async()=>{
 const {RepairBill,RepairPayment}=require('../models');
 const r=await post('/repairs',{deviceName:'External test',customerName:'SAV cash',issue:'Screen',condition:'Used',operationId:'sav-billing-intake-01'});expect(r.status).toBe(201);const id=r.body.data.id;
 let n=0;const act=(expectedStatus,fields)=>post('/repairs/'+id+'/actions',{expectedStatus,note:'Test',operationId:'sav-billing-action-'+(++n),...fields});
 expect((await act('RECEIVED',{action:'transition',status:'DIAGNOSIS'})).status).toBe(201);
 expect((await act('DIAGNOSIS',{action:'estimate',diagnosis:'Test',estimate:20,currency:'USD'})).status).toBe(201);
 expect((await act('WAITING_APPROVAL',{action:'approval',decision:'APPROVED',confirmCustomer:true})).status).toBe(201);
 const session=await CashSession.findOne({where:{userId:a.id,branchKey:0,status:'OPEN'}}),before=Number(session.expectedBalance);
 const url='/repairs/'+id+'/billing/',deposit={amount:10000,currency:'CDF',note:'Deposit',confirmCash:true,operationId:'sav-deposit-test-001'};
 const first=await post(url+'pay',deposit);expect(first.status).toBe(201);expect((await post(url+'pay',deposit)).status).toBe(200);
 const bill=await RepairBill.findOne({where:{userId:a.id,orderId:id}});expect(Number(bill.total)).toBe(50000);expect(Number(bill.paid)).toBe(10000);
 expect(await JournalEntry.count({where:{userId:a.id,event:'REPAIR_INVOICE',reference:String(bill.id)}})).toBe(0);
 const reversal={paymentId:first.body.data.id,note:'Return cash',confirmCash:true,operationId:'sav-reverse-test-001'};
 expect((await post(url+'reverse',reversal)).status).toBe(201);expect((await post(url+'reverse',reversal)).status).toBe(200);
 expect((await post(url+'reverse',{...reversal,operationId:'sav-reverse-test-002'})).status).toBe(409);expect(Number((await session.reload()).expectedBalance)).toBe(before);
 expect((await post(url+'pay',{...deposit,operationId:'sav-deposit-test-002'})).status).toBe(201);
 expect((await act('WAITING_APPROVAL',{action:'transition',status:'CANCELLED',handoverConfirmed:true})).status).toBe(409);
 expect((await act('WAITING_APPROVAL',{action:'transition',status:'REPAIRING'})).status).toBe(201);
 expect((await act('REPAIRING',{action:'transition',status:'READY'})).status).toBe(201);
 const issue={note:'Work complete',confirmCompleted:true,operationId:'sav-final-invoice-001'};expect((await post(url+'issue',issue)).status).toBe(201);expect((await post(url+'issue',{...issue,operationId:'sav-final-invoice-002'})).status).toBe(201);
 expect(await JournalEntry.count({where:{userId:a.id,event:'REPAIR_INVOICE',reference:String(bill.id)}})).toBe(1);
 expect((await post(url+'pay',{...deposit,amount:40001,operationId:'sav-excess-payment-01'})).status).toBe(409);
 expect((await post(url+'pay',{...deposit,amount:40000,operationId:'sav-final-payment-01'})).status).toBe(201);
 expect(Number((await bill.reload()).paid)).toBe(50000);expect(Number((await session.reload()).expectedBalance)).toBe(before+50000);
 const foreign=generateToken(b.id,'support-test').accessToken;expect((await request(app).get(url.slice(0,-1)).set('Authorization','Bearer '+foreign)).status).toBe(404);
 const payment=await RepairPayment.findByPk(first.body.data.id);await expect(payment.destroy()).rejects.toThrow();
 expect((await act('READY',{action:'transition',status:'DELIVERED',handoverConfirmed:true})).status).toBe(201);
 });
 test('accounting reports reconcile real entries, isolate tenants and protect locked dates',async()=>{
 const {AccountingLock}=require('../models'),now=new Date().toISOString().slice(0,10),base='/finance/accounting/',range='?from='+now+'&to='+now;
 const get=path=>request(app).get(base+path).set('Authorization','Bearer '+ta);
 const chart=await get('accounts');expect(chart.status).toBe(200);expect(chart.body.data.accounts.some(x=>x.code==='SERVICE_REVENUE')).toBe(true);
 const balance=await get('balance'+range);expect(balance.status).toBe(200);expect(balance.body.data.complete).toBe(false);
 const rows=balance.body.data.rows.filter(x=>x.currency==='CDF');expect(rows.length).toBeGreaterThan(0);expect(rows.reduce((s,r)=>s+Number(r.debit)-Number(r.credit),0)).toBeCloseTo(0);
 const cashRow=rows.find(x=>x.account==='CASH');const book=await get('ledger'+range+'&account=CASH&currency=CDF&limit=100');expect(book.status).toBe(200);expect(Number(book.body.data.rows.at(-1).balance)).toBe(Number(cashRow.closing));
 const position=await get('position?asOf='+now);expect(position.status).toBe(200);expect(position.body.data.openingBalancesIncluded).toBe(false);expect(Number(position.body.data.summary.find(x=>x.currency==='CDF').controlDifference)).toBe(0);
 const cash=await get('cash-reconciliation');expect(cash.status).toBe(200);expect(Number(cash.body.data.rows[0].journalDifference)).toBe(0);
 const foreign=generateToken(b.id,'support-test').accessToken;const isolated=await request(app).get(base+'balance'+range).set('Authorization','Bearer '+foreign);expect(isolated.status).toBe(200);expect(isolated.body.data.rows.length).toBe(0);
 const old=new Date(Date.now()-86400000*2).toISOString().slice(0,10),body={through:old,note:'Reviewed recorded period',confirm:true,operationId:'accounting-lock-test-01'};
 expect((await post(base+'locks',body)).status).toBe(201);expect((await post(base+'locks',body)).status).toBe(200);expect((await post(base+'locks',{...body,through:now,operationId:'accounting-lock-test-02'})).status).toBe(400);
 const lock=await AccountingLock.findOne({where:{userId:a.id}});await expect(lock.destroy()).rejects.toThrow();
 await expect(JournalEntry.create({userId:a.id,actorId:a.id,event:'TEST_BACKDATE',reference:'blocked',debitAccount:'CASH',creditAccount:'REVENUE',amount:1,currency:'CDF',createdAt:new Date(old+'T12:00:00Z')})).rejects.toThrow();
 });
 test('accounting exports include the full scoped register without certifying the accounts or truncating',async()=>{
  const actor=await User.create({nom:'Accounting export',email:'account-export@example.invalid',motDePasse:'TestOnlyPassword123!',role:'admin',isVerified:true,isAdminValidated:true,activeSessions:[{sessionId:'account-export'}]});
  const auth=generateToken(actor.id,'account-export').accessToken;
  const get=(path,query,as=auth)=>request(app).get('/finance/'+path).set('Authorization','Bearer '+as).query(query||{});
  const entry=(i,extra={})=>({userId:actor.id,actorId:actor.id,event:'EXPORT_RECETTE',reference:String(i),debitAccount:'CASH',creditAccount:'REVENUE',amount:2,currency:'CDF',createdAt:new Date('2026-12-08T03:00:00Z'),...extra});
  await JournalEntry.bulkCreate([
    entry('previous',{amount:100,createdAt:new Date('2026-12-07T23:59:59.999Z')}),
    ...Array.from({length:31},(_,i)=>entry(i)),
    entry('usd',{currency:'USD'}),
    entry('next',{createdAt:new Date('2026-12-09T00:00:00Z')}),
  ]);
  const period={from:'2026-12-08',to:'2026-12-08',currency:'CDF'};
  const pg=await get('journal',{...period,event:'EXPORT_RECETTE',limit:25});
  const exp=await get('journal',{...period,event:'EXPORT_RECETTE',scope:'all',page:66,limit:1});
  expect((await get('journal',{...period,currency:'EUR',scope:'all'})).status).toBe(400);
  expect(pg.body.data.rows).toHaveLength(25);expect(pg.body.data.allRows).toBeUndefined();
  expect(exp.status).toBe(200);expect(exp.headers['cache-control']).toBe('no-store');
  expect(exp.body.data).toMatchObject({allRows:true,total:31,timezone:'UTC',coverage:'commercial-v2-postings-only'});
  expect(exp.body.data.rows.at(-1).reference).toBe('0');
  expect((await get('journal',{...period,scope:'all',reference:'30'})).body.data.total).toBe(1);
  expect((await get('journal',{...period,event:'EXPORT_RECETTE',scope:'all'},ta)).body.data.total).toBe(0);
  const ledger=await get('accounting/ledger',{...period,scope:'all',account:'CASH'});
  expect(ledger.status).toBe(200);expect(ledger.body.data).toMatchObject({allRows:true,total:31,complete:false,statutory:false});
  expect(Number(ledger.body.data.opening)).toBe(100);
  expect(Number(ledger.body.data.rows.at(-1).balance)).toBe(162);
  await CashSession.bulkCreate(Array.from({length:27},()=>({userId:actor.id,currency:'CDF',status:'CLOSED',openingBalance:10,expectedBalance:10,closingBalance:10})));
  for(let i=0;i<5001;i+=250){
   await JournalEntry.bulkCreate(Array.from({length:Math.min(250,5001-i)},(_,j)=>entry('big-'+(i+j),{createdAt:new Date('2026-12-10T03:00:00Z')})));
  }
  const big=await get('journal',{from:'2026-12-10',to:'2026-12-10',scope:'all'});
  expect(big.status).toBe(422);expect(big.body.data).toBeUndefined();
  const {AccountingLock}=require('../models');
  await AccountingLock.bulkCreate(Array.from({length:27},(_,i)=>({userId:actor.id,actorId:actor.id,through:'2026-11-'+String(i+1).padStart(2,'0'),note:'Recette'})));
  expect((await get('accounting/cash-reconciliation',{scope:'all'})).body.data).toMatchObject({allRows:true,total:27,statutory:false});
  expect((await get('accounting/locks',{scope:'all'})).body.data).toMatchObject({allRows:true,total:27,statutory:false});
 });
 test('treasury transfers are neutral to income, reconcile cash and isolate accounts',async()=>{
 const {TreasuryAccount,TreasuryTransfer,TreasuryReconciliation}=require('../models'),base='/finance/treasury/';
 const create=(name,kind,key)=>post(base+'accounts',{name,kind,confirmZero:true,operationId:key});
 const bank=await create('Bank test','BANK','treasury-bank-test01');expect(bank.status).toBe(201);
 expect((await create('Bank test','BANK','treasury-bank-test01')).status).toBe(200);
 const wallet=await create('Wallet test','MOBILE_MONEY','treasury-wallet-test01'),second=await create('Bank second','BANK','treasury-bank-test02');expect(wallet.status).toBe(201);expect(second.status).toBe(201);
 const b1=bank.body.data.id,b2=second.body.data.id,w=wallet.body.data.id,session=await CashSession.findOne({where:{userId:a.id,branchKey:0,status:'OPEN'}}),before=Number(session.expectedBalance);
 const flow=(fromAccountId,toAccountId,amount,operationId)=>({fromAccountId,toAccountId,amount,currency:'CDF',note:'Transfer test',confirmExecuted:true,operationId});
 const deposit=flow(null,b1,10000,'treasury-deposit-0001');expect((await post(base+'transfers',deposit)).status).toBe(201);expect((await post(base+'transfers',deposit)).status).toBe(200);
 expect((await post(base+'transfers',flow(b1,b2,3000,'treasury-internal-001'))).status).toBe(201);
 expect((await post(base+'transfers',flow(b1,w,2000,'treasury-wallet-0001'))).status).toBe(201);
 expect((await post(base+'transfers',flow(w,null,500,'treasury-withdraw-01'))).status).toBe(201);
 expect((await post(base+'transfers',flow(b1,w,5001,'treasury-excess-0001'))).status).toBe(409);
 expect(Number((await session.reload()).expectedBalance)).toBe(before-9500);
 const rows=await request(app).get(base+'accounts').set('Authorization','Bearer '+ta);expect(rows.status).toBe(200);expect(rows.body.data.rows.every(r=>Number(r.controlDifference)===0)).toBe(true);
 expect(Number((await TreasuryAccount.findByPk(b1)).balance)).toBe(5000);
 expect(Number((await TreasuryAccount.findByPk(b2)).balance)).toBe(3000);
 expect(Number((await TreasuryAccount.findByPk(w)).balance)).toBe(1500);
 const postings=await JournalEntry.findAll({where:{userId:a.id,event:'TREASURY_TRANSFER'}});expect(postings.length).toBe(3);expect(postings.every(j=>!['REVENUE','SERVICE_REVENUE'].includes(j.creditAccount))).toBe(true);
 const rec={accountId:b1,expected:5000,observed:4900,statementDate:new Date().toISOString().slice(0,10),note:'Statement observed',confirmObserved:true,operationId:'treasury-recon-0001'};
 expect((await post(base+'reconciliations',rec)).status).toBe(201);expect((await post(base+'reconciliations',rec)).status).toBe(200);expect((await post(base+'reconciliations',{...rec,expected:0,operationId:'treasury-recon-stale01'})).status).toBe(409);
 expect(Number((await TreasuryAccount.findByPk(b1)).balance)).toBe(5000);const r=await TreasuryReconciliation.findOne({where:{accountId:b1}});expect(Number(r.difference)).toBe(-100);await expect(r.destroy()).rejects.toThrow();
 const tr=await TreasuryTransfer.findOne({where:{userId:a.id}});await expect(tr.destroy()).rejects.toThrow();
 const tb=generateToken(b.id,'support-test').accessToken;expect((await request(app).post(base+'transfers').set('Authorization','Bearer '+tb).send(flow(b1,b2,1,'treasury-foreign-001'))).status).toBe(404);
 const cash=await request(app).get('/finance/accounting/cash-reconciliation').set('Authorization','Bearer '+ta);expect(Number(cash.body.data.rows[0].journalDifference)).toBe(0);
 });
 test('staff POS assignment is tenant scoped and prevents location bypass',async()=>{
 const {StaffAssignment,Organization,Warehouse}=require('../models');
 const org=await Organization.findOne({where:{ownerId:a.id}}),wh=await Warehouse.findOne({where:{organizationId:org.id}});
 const employee=await User.create({nom:'Warehouse employee',email:'warehouse-employee@example.com',motDePasse:'TestOnlyPassword123!',role:'vendeur',parentId:a.id,isVerified:true,isAdminValidated:true,permissions:['pos','products'],activeSessions:[{sessionId:'staff-test'}]});
 const p=await Product.create({nom:'Assigned stock',prix:10,prixAchat:4,devise:'USD',stock:5,userId:a.id});
 expect((await post('/inventory/transfers',{productId:p.id,fromWarehouseId:null,toWarehouseId:wh.id,quantity:3,reason:'Allocation',operationId:'staff-stock-000001'})).status).toBe(201);
 const body={staffId:employee.id,warehouseId:wh.id,expectedAssignmentId:null,reason:'Warehouse duty',operationId:'staff-assignment-001'};
 const result=await post('/workspace/staff-assignments',body);expect(result.status).toBe(201);expect((await post('/workspace/staff-assignments',body)).status).toBe(200);
 expect((await post('/workspace/staff-assignments',{...body,staffId:b.id,operationId:'staff-foreign-00001'})).status).toBe(404);
 const token=generateToken(employee.id,'staff-test').accessToken,call=(body)=>request(app).post('/sales').set('Authorization','Bearer '+token).send(body);
 expect((await request(app).get('/workspace/pos-location').set('Authorization','Bearer '+token)).body.data.warehouseId).toBe(wh.id);
 const catalog=await request(app).get('/test-products?limit=100').set('Authorization','Bearer '+token);expect(catalog.status).toBe(200);const item=catalog.body.data.data.find(x=>x.id===p.id);expect(Number(item.stock)).toBe(3);expect(item.unallocatedStock).toBeUndefined();expect(item.prixAchat).toBeUndefined();
 expect((await call(payload(p,1,10))).status).toBe(403);
 expect((await call(payload(p,1,10,{warehouseId:wh.id}))).status).toBe(201);expect((await p.reload()).stock).toBe(4);
 expect((await post('/workspace/staff-assignments',{...body,warehouseId:null,operationId:'staff-stale-000001'})).status).toBe(409);
 const cleared=await post('/workspace/staff-assignments',{...body,warehouseId:null,expectedAssignmentId:result.body.data.id,operationId:'staff-clear-000001'});expect(cleared.status).toBe(201);
 expect((await call(payload(p,1,10,{warehouseId:wh.id}))).status).toBe(403);
 const record=await StaffAssignment.findByPk(result.body.data.id);await expect(record.destroy()).rejects.toThrow();
 });
 test('branch cash sales and closure isolate money and verify current session',async()=>{
 const {Organization,Warehouse}=require('../models'),org=await Organization.findOne({where:{ownerId:a.id}}),wh=await Warehouse.findOne({where:{organizationId:org.id}}),branchKey=wh.branchId;
 const central=await CashSession.findOne({where:{userId:a.id,branchKey:0,status:'OPEN'}}),local=await CashSession.findOne({where:{userId:a.id,branchKey,status:'OPEN'}}),before=Number(local.expectedBalance),centralBefore=Number(central.expectedBalance);
 const product=await Product.create({nom:'Branch cash test',prix:10,prixAchat:4,devise:'USD',stock:3,userId:a.id});
 expect((await post('/inventory/transfers',{productId:product.id,fromWarehouseId:null,toWarehouseId:wh.id,quantity:2,reason:'Allocation',operationId:'branch-cash-stock-001'})).status).toBe(201);
 const sale=await post('/sales',payload(product,1,10,{warehouseId:wh.id}));expect(sale.status).toBe(201);expect(sale.body.data.cashSessionId).toBe(local.id);
 expect(Number((await local.reload()).expectedBalance)).toBe(before+25000);expect(Number((await central.reload()).expectedBalance)).toBe(centralBefore);
 const employee=await User.findOne({where:{email:'warehouse-employee@example.com'}}),{StaffAssignment}=require('../models'),last=await StaffAssignment.findOne({where:{staffId:employee.id,userId:a.id},order:[['id','DESC']]});
 expect((await post('/workspace/staff-assignments',{staffId:employee.id,warehouseId:wh.id,expectedAssignmentId:last.id,reason:'Branch duty',operationId:'branch-cash-assign-01'})).status).toBe(201);
 const token=generateToken(employee.id,'staff-test').accessToken;
 expect((await request(app).get('/cash/current?branchKey=0').set('Authorization','Bearer '+token)).status).toBe(403);
 expect((await request(app).get('/cash/current').set('Authorization','Bearer '+token)).body.id).toBe(local.id);
 expect((await post('/cash/close',{branchKey,sessionId:central.id,closingBalance:0,note:'Wrong session'})).status).toBe(409);
 expect((await post('/cash/close',{branchKey,sessionId:local.id,closingBalance:0})).status).toBe(400);
 expect((await post('/cash/close',{branchKey,sessionId:local.id,closingBalance:Number(local.expectedBalance)})).status).toBe(200);
 expect((await central.reload()).status).toBe('OPEN');
 expect((await post('/sales',payload(product,1,10,{warehouseId:wh.id}))).status).toBe(409);expect((await product.reload()).stock).toBe(2);
 });
 test('HR revisions are tenant scoped, idempotent and preserve attendance corrections',async()=>{
 const {StaffProfileRevision,AttendanceRevision}=require('../models'),employee=await User.findOne({where:{email:'warehouse-employee@example.com'}}),base='/workspace/hr/',day=require('../utils/lotService').today();
 const profile={jobTitle:'Vendeur',department:'Commerce',contractType:'UNSPECIFIED',hiredOn:null,reason:'Initial profile',expectedRevisionId:null,operationId:'hr-profile-test-0001'};
 const first=await post(base+employee.id+'/profile',profile);expect(first.status).toBe(201);expect((await post(base+employee.id+'/profile',profile)).status).toBe(200);
 expect((await post(base+employee.id+'/profile',{...profile,operationId:'hr-profile-stale-001'})).status).toBe(409);
 const attendance={day,status:'PRESENT',workedMinutes:420,branchKey:0,reason:'Verified attendance',expectedRevisionId:null,operationId:'hr-attendance-00001'};
 const ar=await post(base+employee.id+'/attendance',attendance);expect(ar.status).toBe(201);
 expect((await post(base+employee.id+'/attendance',{...attendance,status:'ABSENT',operationId:'hr-invalid-minutes-01'})).status).toBe(400);
 const corrected=await post(base+employee.id+'/attendance',{...attendance,status:'ABSENT',workedMinutes:null,reason:'Correction',expectedRevisionId:ar.body.data.id,operationId:'hr-correction-00001'});expect(corrected.status).toBe(201);
 const team=await request(app).get(base+'team?day='+day).set('Authorization','Bearer '+ta);expect(team.status).toBe(200);const row=team.body.data.rows.find(x=>x.id===employee.id);expect(row.profile.jobTitle).toBe('Vendeur');expect(row.attendance.status).toBe('ABSENT');
 expect(await AttendanceRevision.count({where:{staffId:employee.id,day}})).toBe(2);expect((await AttendanceRevision.findByPk(ar.body.data.id)).status).toBe('PRESENT');await expect((await StaffProfileRevision.findByPk(first.body.data.id)).destroy()).rejects.toThrow();
 const foreignOwner=await User.create({nom:'HR foreign owner',email:'hr-foreign@example.com',motDePasse:'TestOnlyPassword123!',role:'admin',isVerified:true,isAdminValidated:true,activeSessions:[{sessionId:'hr-foreign-session'}]});const foreign=generateToken(foreignOwner.id,'hr-foreign-session').accessToken;expect((await request(app).get(base+employee.id+'/history').set('Authorization','Bearer '+foreign)).status).toBe(404);
 expect((await request(app).post(base+employee.id+'/attendance').set('Authorization','Bearer '+foreign).send({...attendance,operationId:'hr-foreign-write-001'})).status).toBe(404);
 const staffToken=generateToken(employee.id,'staff-test').accessToken;expect((await request(app).get(base+'team').set('Authorization','Bearer '+staffToken)).status).toBe(403);
 });
 test('monthly payroll accrues expense once, applies advances and prevents duplicate cash payments',async()=>{
 const {PayrollSlip,PayrollMovement}=require('../models'),u=await User.findOne({where:{email:'warehouse-employee@example.com'}}),month=require('../utils/lotService').today().slice(0,7),url='/workspace/hr/payroll/',session=await CashSession.findOne({where:{userId:a.id,branchKey:0,status:'OPEN'}}),before=Number(session.expectedBalance);
 const rate={effectiveMonth:month,base:10000,currency:'CDF',reason:'Agreed pay',expectedRateId:null,confirm:true,operationId:'payroll-rate-test-01'};
 const r=await post(url+'rates/'+u.id,rate);expect(r.status).toBe(201);expect((await post(url+'rates/'+u.id,rate)).status).toBe(200);
 const body={staffId:u.id,month,bonus:1000,allowance:500,expectedRateId:r.body.data.id,reason:'Monthly pay',operationId:'payroll-slip-test-01'};
 const s=await post(url+'slips',body);expect(s.status).toBe(201);expect(Number(s.body.data.total)).toBe(11500);expect((await post(url+'slips',{...body,operationId:'payroll-duplicate-01'})).status).toBe(409);
 const endpoint=url+'slips/'+s.body.data.id+'/',move={expectedStatus:'DRAFT',expectedPaid:0,amount:2000,currency:'CDF',reason:'Advance paid',confirm:true,operationId:'payroll-advance-001'};
 const p=await post(endpoint+'pay',move);expect(p.status).toBe(201);expect((await post(endpoint+'pay',move)).status).toBe(200);
 expect(await JournalEntry.count({where:{userId:a.id,event:'PAYROLL_APPROVAL'}})).toBe(0);
 const reverse={expectedStatus:'DRAFT',expectedPaid:2000,paymentId:p.body.data.id,currency:'CDF',reason:'Cash returned',confirm:true,operationId:'payroll-reverse-001'};
 expect((await post(endpoint+'reverse',reverse)).status).toBe(201);expect(Number((await session.reload()).expectedBalance)).toBe(before);
 expect((await post(endpoint+'pay',{...move,operationId:'payroll-advance-002'})).status).toBe(201);
 const approve={expectedStatus:'DRAFT',expectedPaid:2000,reason:'Approved pay',confirm:true,operationId:'payroll-approve-001'};
 expect((await post(endpoint+'approve',approve)).status).toBe(201);expect((await post(endpoint+'approve',approve)).status).toBe(200);
 expect((await post(endpoint+'pay',{...move,expectedStatus:'APPROVED',expectedPaid:2000,amount:9501,operationId:'payroll-excess-0001'})).status).toBe(409);
 expect((await post(endpoint+'pay',{...move,expectedStatus:'APPROVED',expectedPaid:2000,amount:9500,operationId:'payroll-final-0001'})).status).toBe(201);
 expect(Number((await PayrollSlip.findByPk(s.body.data.id)).paid)).toBe(11500);expect(Number((await session.reload()).expectedBalance)).toBe(before-11500);
 expect(await JournalEntry.count({where:{userId:a.id,event:'PAYROLL_APPROVAL'}})).toBe(1);
 expect((await post('/staff-payments',{staffId:u.id,amount:1000,devise:'CDF',operationId:'payroll-legacy-0001'})).status).toBe(409);
 await expect((await PayrollMovement.findByPk(p.body.data.id)).destroy()).rejects.toThrow();
 const foreign=await User.findOne({where:{email:'hr-foreign@example.com'}}),token=generateToken(foreign.id,'hr-foreign-session').accessToken;expect((await request(app).get(url+'slips/'+s.body.data.id).set('Authorization','Bearer '+token)).status).toBe(404);
 });
 test('access governance denies delegated escalation, removes secrets and preserves audit history',async()=>{
 const {AccessRevision}=require('../models');
 const created=await post('/subusers',{nom:'Governance test',email:'governance-test@example.com',motDePasse:'TestOnlyPassword123!',role:'gerant',permissions:['settings','team']});expect(created.status).toBe(201);const u=created.body.data;
 for(const k of ['motDePasse','activeSessions','twoFactorSecret','verificationCode','resetPasswordToken'])expect(u[k]).toBeUndefined();
 const account=await User.findByPk(u.id);await account.update({activeSessions:[{sessionId:'gov-test'}]});const token=generateToken(u.id,'gov-test').accessToken;
 expect((await request(app).get('/subusers').set('Authorization','Bearer '+token)).status).toBe(403);
 expect((await request(app).get('/test-permission').set('Authorization','Bearer '+token)).status).toBe(403);
 const change={role:'vendeur',permissions:['pos','products'],expectedRevisionId:(await AccessRevision.findOne({where:{userId:a.id,staffId:u.id},order:[['id','DESC']]})).id,reason:'Least privilege',operationId:'access-governance-001'};
 expect((await put('/subusers/'+u.id,{...change,permissions:['superadmin']})).status).toBe(400);
 expect((await put('/subusers/'+u.id,change)).status).toBe(200);expect((await put('/subusers/'+u.id,change)).status).toBe(200);
 expect((await request(app).get('/test-permission').set('Authorization','Bearer '+token)).status).toBe(401);
 expect((await put('/subusers/'+u.id,{...change,permissions:[],operationId:'access-stale-test-01'})).status).toBe(409);
 const log=await AccessRevision.findAll({where:{userId:a.id,staffId:u.id},order:[['id','ASC']]});expect(log.length).toBe(2);expect(log[1].after.permissions).toEqual(['pos','products']);await expect(log[0].destroy()).rejects.toThrow();
 expect((await request(app).delete('/subusers/'+u.id).set('Authorization','Bearer '+ta)).status).toBe(409);
 const foreign=await User.findOne({where:{email:'hr-foreign@example.com'}}),other=generateToken(foreign.id,'hr-foreign-session').accessToken;
 expect((await request(app).get('/subusers/'+u.id+'/access-history').set('Authorization','Bearer '+other)).status).toBe(404);
 });
 test('expense approvals enforce threshold, independent approval and atomic single payment',async()=>{
 const {ExpenseRequest,ExpenseRequestEvent,Depense}=require('../models'),url='/workspace/expense-approvals',session=await CashSession.findOne({where:{userId:a.id,branchKey:0,status:'OPEN'}}),before=Number(session.expectedBalance);
 const u=await User.create({nom:'Requester',email:'expense-requester@example.com',motDePasse:'TestOnlyPassword123!',role:'vendeur',parentId:a.id,isVerified:true,isAdminValidated:true,permissions:['expenses.request'],activeSessions:[{sessionId:'expense-request-session'}]});
 const token=generateToken(u.id,'expense-request-session').accessToken,staffPost=(path,body)=>request(app).post(path).set('Authorization','Bearer '+token).send(body);
 const p=await post(url+'/policy',{currency:'CDF',threshold:1000,expectedPolicyId:null,reason:'Expense controls',confirm:true,operationId:'expense-policy-test-01'});expect(p.status).toBe(201);
 expect((await post('/expenses',{description:'Direct blocked',categorie:'Test',montant:1000,devise:'CDF',operationId:'expense-direct-block-01'})).status).toBe(409);
 const body={description:'Office supplies',category:'Office',amount:1000,currency:'CDF',operationId:'expense-request-test-01'};
 expect((await post(url,body)).status).toBe(403);const r=await staffPost(url,body);expect(r.status).toBe(201);expect((await staffPost(url,body)).status).toBe(200);
 const id=r.body.data.id,path=url+'/'+id+'/actions',approval={action:'APPROVE',expectedStatus:'PENDING',confirm:true,reason:'Approved',operationId:'expense-approve-test-01'};
 expect((await staffPost(path,approval)).status).toBe(403);
 expect((await post(path,{...approval,action:'PAY',operationId:'expense-premature-pay-01'})).status).toBe(409);
 expect(Number((await session.reload()).expectedBalance)).toBe(before);
 expect((await post(path,approval)).status).toBe(201);expect(Number((await session.reload()).expectedBalance)).toBe(before);
 const payment={action:'PAY',expectedStatus:'APPROVED',confirm:true,reason:'Physical cash paid',operationId:'expense-approved-pay-01'};
 const paid=await post(path,payment);expect(paid.status).toBe(201);expect((await post(path,payment)).status).toBe(200);expect((await post(path,{...payment,operationId:'expense-approved-pay-02'})).status).toBe(409);
 expect(Number((await session.reload()).expectedBalance)).toBe(before-1000);const expense=await Depense.findByPk(paid.body.data.expenseId);expect(Number(expense.montant)).toBe(1000);
 expect(await JournalEntry.count({where:{userId:a.id,event:'EXPENSE',reference:String(expense.id)}})).toBe(1);
 expect(await ExpenseRequestEvent.count({where:{requestId:id}})).toBe(3);await expect((await ExpenseRequest.findByPk(id)).destroy()).rejects.toThrow();
 const foreign=await User.findOne({where:{email:'hr-foreign@example.com'}}),other=generateToken(foreign.id,'hr-foreign-session').accessToken;expect((await request(app).get(url+'/'+id+'/events').set('Authorization','Bearer '+other)).status).toBe(404);
 });
 test('supplier purchase requests cannot receive or pay before independent approval',async()=>{
 const u=await User.create({nom:'Purchaser',email:'purchase-requester@example.com',motDePasse:'TestOnlyPassword123!',role:'vendeur',parentId:a.id,isVerified:true,isAdminValidated:true,permissions:['purchases','purchases.add','purchases.edit'],activeSessions:[{sessionId:'purchase-request-session'}]});
 const token=generateToken(u.id,'purchase-request-session').accessToken;
 const staffPost=body=>request(app).post('/purchases').set('Authorization','Bearer '+token).send(body);
 const staffPut=(id,body)=>request(app).put('/purchases/'+id).set('Authorization','Bearer '+token).send(body);
 const product=await Product.create({nom:'Approval test stock',prix:10,prixAchat:4,devise:'USD',stock:5,userId:a.id});
 const body={numeroFacture:'PURCHASE-APPROVAL',articles:[{id:product.id,nom:product.nom,quantite:1,prixAchat:4}],montantTotal:4,devise:'USD',statut:'En attente',operationId:'purchase-request-test-01'};
 expect((await staffPost({...body,statut:'Reçu'})).status).toBe(409);
 const result=await staffPost(body);expect(result.status).toBe(201);const id=result.body.data.id;expect(result.body.data.approvalState).toBe('PENDING');
 expect((await staffPost(body)).body.data.id).toBe(id);
 expect((await put('/purchases/'+id,{statut:'Reçu'})).status).toBe(409);
 const decision={approvalAction:'APPROVE',expectedApprovalState:'PENDING',reason:'Approved order',confirm:true,operationId:'purchase-decision-test-01'};
 expect((await staffPut(id,decision)).status).toBe(403);
 const otherOwner=await User.create({nom:'Foreign purchaser',email:'purchase-foreign-owner@example.com',motDePasse:'TestOnlyPassword123!',role:'admin',isVerified:true,isAdminValidated:true,activeSessions:[{sessionId:'purchase-foreign-session'}],entreprise:{nom:'Other shop',devise:'CDF'}});
 const foreign=generateToken(otherOwner.id,'purchase-foreign-session').accessToken;expect((await request(app).put('/purchases/'+id).set('Authorization','Bearer '+foreign).send(decision)).status).toBe(404);
 expect((await put('/purchases/'+id,decision)).status).toBe(200);
 expect((await put('/purchases/'+id,decision)).status).toBe(200);
 expect((await product.reload()).stock).toBe(5);
 expect(await JournalEntry.count({where:{userId:a.id,event:'PURCHASE_RECEIPT',reference:String(id)}})).toBe(0);
 expect((await staffPut(id,{statut:'Reçu'})).status).toBe(403);
 expect((await put('/purchases/'+id,{statut:'Reçu'})).status).toBe(200);
 expect((await product.reload()).stock).toBe(6);
 expect((await put('/purchases/'+id,{statut:'Reçu'})).status).toBe(200);
 expect((await product.reload()).stock).toBe(6);
 expect(await JournalEntry.count({where:{userId:a.id,event:'PURCHASE_RECEIPT',reference:String(id)}})).toBe(1);
 const second=await staffPost({...body,numeroFacture:'REJECTED-PURCHASE',operationId:'purchase-request-test-02'});
 expect(second.status).toBe(201);const rejected=second.body.data.id;
 expect((await put('/purchases/'+rejected,{...decision,approvalAction:'REJECT',operationId:'purchase-decision-test-02'})).status).toBe(200);
 expect((await put('/purchases/'+rejected,{statut:'Payé'})).status).toBe(409);
 await expect((await Purchase.findByPk(rejected)).destroy()).rejects.toThrow();
 });
 test('leave requests isolate tenants and preserve decisions without altering attendance',async()=>{
 const {LeaveRequest,LeaveEvent,AttendanceRevision}=require('../models'),url='/workspace/leave';
 const staff=await User.create({nom:'Leave requester',email:'leave-requester@example.com',motDePasse:'TestOnlyPassword123!',role:'vendeur',parentId:a.id,isVerified:true,isAdminValidated:true,activeSessions:[{sessionId:'leave-request-session'}]});
 const other=await User.create({nom:'Leave other',email:'leave-other@example.com',motDePasse:'TestOnlyPassword123!',role:'vendeur',parentId:a.id,isVerified:true,isAdminValidated:true,activeSessions:[{sessionId:'leave-other-session'}]});
 const foreign=await User.create({nom:'Leave foreign owner',email:'leave-foreign-owner@example.com',motDePasse:'TestOnlyPassword123!',role:'admin',isVerified:true,isAdminValidated:true,activeSessions:[{sessionId:'leave-foreign-session'}],entreprise:{nom:'Other shop',devise:'CDF'}});
 const token=generateToken(staff.id,'leave-request-session').accessToken,otherToken=generateToken(other.id,'leave-other-session').accessToken,foreignToken=generateToken(foreign.id,'leave-foreign-session').accessToken;
 const staffPost=(path,body)=>request(app).post(path).set('Authorization','Bearer '+token).send(body);
 const get=(path,t=ta)=>request(app).get(path).set('Authorization','Bearer '+t);
 const today=require('../utils/lotService').today(),plus=n=>new Date(Date.parse(today)+n*86400000).toISOString().slice(0,10);
 const body={kind:'ANNUAL',startsOn:plus(2),endsOn:plus(4),note:'Personal leave',confirm:true,operationId:'leave-request-test-01'};
 expect((await post(url,body)).status).toBe(403);const first=await staffPost(url,body);expect(first.status).toBe(201);const id=first.body.data.id;
 expect((await staffPost(url,body)).status).toBe(200);
 expect((await staffPost(url,{...body,startsOn:plus(3),operationId:'leave-request-test-02'})).status).toBe(409);
 expect((await get(url+'/'+id+'/events',otherToken)).status).toBe(404);
 expect((await get(url+'/'+id+'/events',foreignToken)).status).toBe(404);
 const path=url+'/'+id+'/actions',decision={action:'APPROVE',expectedStatus:'PENDING',reason:'Approved',confirm:true,operationId:'leave-decision-test-01'};
 expect((await staffPost(path,decision)).status).toBe(403);
 const before=await AttendanceRevision.count({where:{userId:a.id,staffId:staff.id}});
 expect((await post(path,decision)).status).toBe(201);expect((await post(path,decision)).status).toBe(200);
 expect(await AttendanceRevision.count({where:{userId:a.id,staffId:staff.id}})).toBe(before);
 const calendar=url+'/calendar?from='+plus(1)+'&to='+plus(7);
 expect((await get(calendar)).body.data.rows.some(x=>x.id===id)).toBe(true);expect((await get(calendar,otherToken)).body.data.rows).toEqual([]);
 expect((await post(path,{action:'CANCEL',expectedStatus:'APPROVED',reason:'Cancelled before start',confirm:true,operationId:'leave-cancel-test-01'})).status).toBe(201);
 expect((await get(calendar)).body.data.rows.some(x=>x.id===id)).toBe(false);
 expect(await LeaveEvent.count({where:{requestId:id}})).toBe(3);await expect((await LeaveRequest.findByPk(id)).destroy()).rejects.toThrow();
 });
 test('dual expense approval separates requester reviewer and owner, survives policy downgrade',async()=>{
 const {ExpensePolicy,ExpenseRequestEvent}=require('../models'),url='/workspace/expense-approvals';
 const previous=await ExpensePolicy.findOne({where:{userId:a.id},order:[['id','DESC']]});
 const make=async(email,permissions,sid)=>{const u=await User.create({nom:email,email,motDePasse:'TestOnlyPassword123!',role:'manager',parentId:a.id,isVerified:true,isAdminValidated:true,permissions,activeSessions:[{sessionId:sid}]});return {u,token:generateToken(u.id,sid).accessToken}};
 const submitter=await make('dual-request@example.com',['expenses.request','expenses.review'],'dual-request-session'),reviewer=await make('dual-review@example.com',['expenses.review'],'dual-review-session');
 const as=(actor,path,body)=>request(app).post(path).set('Authorization','Bearer '+actor.token).send(body);
 const config={currency:'CDF',threshold:1000,dualThreshold:2000,expectedPolicyId:previous.id,reason:'Dual controls',confirm:true,operationId:'dual-policy-test-001'};
 const p=await post(url+'/policy',config);expect(p.status).toBe(201);
 const session=await CashSession.findOne({where:{userId:a.id,branchKey:0,status:'OPEN'}}),before=Number(session.expectedBalance);
 const body={description:'Dual control',category:'Office',amount:2000,currency:'CDF',operationId:'dual-request-test-001'};
 const r=await as(submitter,url,body);expect(r.status).toBe(201);expect(r.body.data.dualRequired).toBe(true);
 const id=r.body.data.id,path=url+'/'+id+'/actions',review={action:'REVIEW',expectedStatus:'PENDING',confirm:true,reason:'Reviewed',operationId:'dual-review-test-001'},approve={...review,action:'APPROVE',operationId:'dual-approve-test-001'};
 expect((await as(submitter,path,review)).status).toBe(403);
 expect((await post(path,review)).status).toBe(403);
 expect((await post(path,approve)).status).toBe(409);
 expect((await as(reviewer,path,{...review,action:'CANCEL',operationId:'dual-cancel-test-001'})).status).toBe(409);
 expect((await post(url+'/policy',{...config,expectedPolicyId:p.body.data.id,dualThreshold:null,operationId:'dual-policy-test-002'})).status).toBe(201);
 expect((await post(path,approve)).status).toBe(409);
 expect((await as(reviewer,path,review)).status).toBe(201);
 expect((await as(reviewer,path,review)).status).toBe(200);
 expect((await as(reviewer,path,{...review,operationId:'dual-review-test-002'})).status).toBe(409);
 expect((await as(reviewer,path,approve)).status).toBe(403);
 expect((await post(path,approve)).status).toBe(201);expect(Number((await session.reload()).expectedBalance)).toBe(before);
 const paid=await post(path,{...approve,action:'PAY',expectedStatus:'APPROVED',operationId:'dual-payment-test-001'});expect(paid.status).toBe(201);
 expect(Number((await session.reload()).expectedBalance)).toBe(before-2000);expect(await ExpenseRequestEvent.count({where:{requestId:id}})).toBe(4);
 });
 test('budgets reserve approvals and enforce monthly and annual limits atomically',async()=>{
 const {BudgetRevision,ExpenseRequest,ExpensePolicy,Depense}=require('../models'),url='/workspace/budgets',expenseUrl='/workspace/expense-approvals';
 const dates=require('../utils/budgetService').periods();
 const centerResponse=await post(url+'/centers',{name:'Office budget',department:'Administration',branchKey:0,confirm:true,operationId:'budget-center-test-01'});expect(centerResponse.status).toBe(201);const centerId=centerResponse.body.data.id;
 const config={centerId,currency:'CDF',periodKind:'MONTH',periodStart:dates.MONTH,amount:3000,mode:'BLOCK',expectedRevisionId:null,reason:'Approved plan',confirm:true,operationId:'budget-revision-test-01'};
 const monthly=await post(url+'/revisions',config);expect(monthly.status).toBe(201);
 expect((await post(url+'/revisions',{...config,operationId:'budget-revision-test-02'})).status).toBe(409);
 const annual=await post(url+'/revisions',{...config,periodKind:'YEAR',periodStart:dates.YEAR,amount:2500,operationId:'budget-revision-test-03'});expect(annual.status).toBe(201);
 const u=await User.create({nom:'Budget requester',email:'budget-requester@example.com',motDePasse:'TestOnlyPassword123!',role:'vendeur',parentId:a.id,isVerified:true,isAdminValidated:true,permissions:['expenses.request'],activeSessions:[{sessionId:'budget-request-session'}]});
 const token=generateToken(u.id,'budget-request-session').accessToken;
 const staffPost=body=>request(app).post(expenseUrl).set('Authorization','Bearer '+token).send(body);
 const body={description:'Office',category:'Office',amount:1500,currency:'CDF',operationId:'budget-request-test-01'};
 expect((await staffPost(body)).status).toBe(409);
 const one=await staffPost({...body,budgetCenterId:centerId});expect(one.status).toBe(201);
 const two=await staffPost({...body,budgetCenterId:centerId,operationId:'budget-request-test-02'});expect(two.status).toBe(201);
 const action=(id,action,expectedStatus,key)=>post(expenseUrl+'/'+id+'/actions',{action,expectedStatus,reason:'Test control',confirm:true,operationId:key});
 const concurrent=await Promise.all([action(one.body.data.id,'APPROVE','PENDING','budget-approve-test-01'),action(two.body.data.id,'APPROVE','PENDING','budget-approve-test-02')]);expect(concurrent.map(r=>r.status).sort()).toEqual([201,409]);
 const approved=concurrent.find(r=>r.status===201).body.data.id;
 const get=()=>request(app).get(url+'?kind=MONTH&start='+dates.MONTH+'&currency=CDF').set('Authorization','Bearer '+ta);
 let result=await get();expect(result.status).toBe(200);let row=result.body.data.rows.find(x=>x.centerId===centerId);expect(Number(row.actual)).toBe(0);expect(Number(row.committed)).toBe(1500);
 expect((await post('/expenses',{description:'Direct',categorie:'Office',montant:10,devise:'CDF',operationId:'budget-direct-test-01'})).status).toBe(409);
 const paid=await action(approved,'PAY','APPROVED','budget-payment-test-01');expect(paid.status).toBe(201);
 result=await get();row=result.body.data.rows.find(x=>x.centerId===centerId);expect(Number(row.actual)).toBe(1500);expect(Number(row.committed)).toBe(0);
 expect((await post('/expenses/'+paid.body.data.expenseId+'/reverse',{reason:'Reversal'})).status).toBe(200);
 result=await get();row=result.body.data.rows.find(x=>x.centerId===centerId);expect(Number(row.actual)).toBe(0);
 const foreign=await User.findOne({where:{email:'leave-foreign-owner@example.com'}}),foreignToken=generateToken(foreign.id,'leave-foreign-session').accessToken;
 expect((await request(app).post(url+'/revisions').set('Authorization','Bearer '+foreignToken).send({...config,operationId:'budget-foreign-test-01'})).status).toBe(404);
 await expect((await BudgetRevision.findByPk(monthly.body.data.id)).destroy()).rejects.toThrow();
 });
 test('personal notifications isolate inboxes, preferences and deduplication',async()=>{
 const {Notification}=require('../models'),svc=require('../utils/notificationService');
 const staff=await User.create({nom:'Alert user',email:'alert-user@example.com',motDePasse:'TestOnlyPassword123!',role:'vendeur',parentId:a.id,isVerified:true,isAdminValidated:true,permissions:['expenses.request'],activeSessions:[{sessionId:'alert-user-session'}]});
 const token=generateToken(staff.id,'alert-user-session').accessToken;
 const get=(path,t=ta)=>request(app).get(path).set('Authorization','Bearer '+t);
 const staffPut=(path,body)=>request(app).put(path).set('Authorization','Bearer '+token).send(body);
 const n=await Notification.create({userId:a.id,titre:'Private owner',contenu:'Owner only',type:'INFO'});
 expect((await get('/notifications',token)).body.some(x=>x.id===n.id)).toBe(false);
 expect((await staffPut('/notifications/'+n.id+'/read',{})).status).toBe(404);
 expect((await n.reload()).lu).toBe(false);
 expect((await staffPut('/notifications/preferences',{muted:['BUDGET']})).status).toBe(400);
 expect((await staffPut('/notifications/preferences',{muted:['PERSONAL_LEAVE']})).status).toBe(200);
 const low=await Product.create({nom:'Alert low stock',prix:10,prixAchat:4,devise:'USD',stock:1,stockAlerte:5,userId:a.id});
 await svc.scan(a.id,{force:true});const alert=await Notification.findOne({where:{userId:a.id,category:'STOCK'}});expect(alert).not.toBeNull();
 const count=await Notification.count({where:{userId:a.id,category:'STOCK'}});
 await svc.scan(a.id,{force:true});expect(await Notification.count({where:{userId:a.id,category:'STOCK'}})).toBe(count);
 expect((await request(app).delete('/notifications/'+alert.id).set('Authorization','Bearer '+ta)).status).toBe(200);
 await svc.scan(a.id,{force:true});expect(await Notification.count({where:{userId:a.id,category:'STOCK'}})).toBe(count);
 expect((await get('/notifications/center')).body.data.rows.some(x=>x.id===alert.id)).toBe(false);
 expect((await get('/notifications/summary')).body.data.unread).toBe(await Notification.count({where:{...svc.visibility(a),lu:false}}));
 expect((await get('/notifications/center',token)).body.data.rows.every(x=>x.userId===staff.id)).toBe(true);
 });
 test('account sessions show only safe metadata and revoke other sign-ins without closing the current one',async()=>{
  const stamp='2026-12-08T06:00:00.000Z';
  const actor=await User.create({nom:'Sessions recette',email:'sessions-fixture@example.com',motDePasse:'TestOnlyPassword123!',role:'admin',isVerified:true,isAdminValidated:true,activeSessions:[
   {sessionId:'sessions-current',createdAt:stamp,userAgent:'Mozilla Android Chrome/120.0',ip:'192.0.2.1'},
   {sessionId:'sessions-older',createdAt:stamp,userAgent:'Mozilla Windows Firefox/100.0',ip:'192.0.2.2'},
   {sessionId:'sessions-other',createdAt:stamp},
  ]});
  const current=generateToken(actor.id,'sessions-current').accessToken;
  const older=generateToken(actor.id,'sessions-older').accessToken;
  const list=(token)=>request(app).get('/auth/sessions').set('Authorization','Bearer '+token);
  const remove=(id)=>request(app).delete('/auth/sessions/'+id).set('Authorization','Bearer '+current);
  const r=await list(current);expect(r.status).toBe(200);expect(r.headers['cache-control']).toBe('no-store');
  const sessions=r.body.data.sessions;
  expect(sessions).toHaveLength(3);expect(sessions[0]).toMatchObject({current:true,device:'Android',browser:'Chrome'});
  for(const s of sessions)expect(Object.keys(s).sort()).toEqual(['browser','createdAt','current','device','id']);
  expect(JSON.stringify(sessions)).not.toMatch(/sessions-current|192\.0\.2\.|Firefox\/100/);
  expect((await remove(sessions[0].id)).status).toBe(409);
  const win=sessions.find(x=>x.device==='Windows');
  expect((await remove(win.id)).body.data.revoked).toBe(1);
  expect((await list(older)).status).toBe(401);
  expect((await remove('others')).body.data.revoked).toBe(1);
  expect((await list(current)).body.data.sessions).toEqual([sessions[0]]);
 });
 test('notification test creates one internal notice per account and does not restore an archived test',async()=>{
  const {Notification}=require('../models');
  const [first,second]=await Promise.all([post('/notifications/test',{}),post('/notifications/test',{})]);
  expect([first,second].map(r=>r.status)).toEqual([200,200]);
  expect([first,second].filter(r=>r.body.data.created)).toHaveLength(1);
  const row=await Notification.findOne({where:{userId:a.id,titre:'Notification de test'}});
  expect(row.category).toBeNull();expect(row.targetPath).toBeNull();
  const other=await request(app).get('/notifications/center').set('Authorization','Bearer '+generateToken(b.id,'support-test').accessToken);
  expect(other.status).toBe(200);expect(other.body.data.rows.some(x=>x.id===row.id)).toBe(false);
  expect((await request(app).delete('/notifications/'+row.id).set('Authorization','Bearer '+ta)).status).toBe(200);
  expect((await post('/notifications/test',{})).body.data).toEqual({created:false,available:false});
 });
 test('automated expiry alerts identify dated lots still in stock, respect ownership and do not duplicate',async()=>{
  const {InventoryLot,Notification}=require('../models'),service=require('../utils/notificationService');
  const cron=require('../cron/notificationCron');
  expect(cron.scheduleMode({NODE_ENV:'production'})).toBe('expiry');
  expect(cron.scheduleMode({NODE_ENV:'production',LUMO_ALERT_CRON:'false'})).toBeNull();
  expect(cron.scheduleMode({NODE_ENV:'production',LUMO_ALERT_CRON:'true'})).toBe('all');
  const account=await User.create({nom:'Alert owner',email:'dated-lots-owner@example.com',motDePasse:'TestOnlyPassword123!',
   role:'admin',isVerified:true,isAdminValidated:true,entreprise:{nom:'Alert test',devise:'CDF'},preferences:{exchangeRate:2500}});
  const item=await Product.create({nom:'Jus de gingembre',prix:1000,prixAchat:500,devise:'CDF',stock:9,userId:account.id});
  const date='2099-06-10';
  await InventoryLot.bulkCreate([
   ['JUS-EXPIRED','2099-06-09',3],['JUS-TODAY','2099-06-10',2],['JUS-NEAR','2099-06-16',1],
   ['JUS-EMPTY','2099-06-09',0],['JUS-FAR','2099-07-16',1],['JUS-UNKNOWN',null,1],
  ].map(([code,expiresOn,quantity])=>({code,expiresOn,quantity,userId:account.id,productId:item.id,locationKey:0})));
  await InventoryLot.create({code:'OTHER-BUSINESS',expiresOn:'2099-06-09',quantity:1,userId:b.id,productId:pb.id,locationKey:0});
  const first=await service.scanExpiry(account.id,{date});
  expect(first).toEqual({created:3});expect(await service.scanExpiry(account.id,{date})).toEqual({created:0});
  const notices=await Notification.findAll({where:{userId:account.id,category:'EXPIRY'}});
  expect(notices).toHaveLength(3);
  expect(notices.map(x=>x.contenu).join(' ')).toContain('Jus de gingembre');
  expect(notices.map(x=>x.contenu).join(' ')).not.toMatch(/JUS-EMPTY|JUS-FAR|JUS-UNKNOWN|OTHER-BUSINESS/);
  expect(notices.find(x=>x.contenu.includes('JUS-TODAY'))).toMatchObject({type:'ERROR',titre:'Lots qui expirent aujourd’hui',targetPath:'/inventory?tab=lots&expiry=today'});
  expect(notices.find(x=>x.contenu.includes('JUS-NEAR'))?.type).toBe('WARNING');
  await service.preferences(account.id,['EXPIRY']);
  expect(await service.scanExpiry(account.id,{date:'2099-06-11'})).toEqual({created:0});
 });
 test('expiry cron links to three exact live lot filters with stock and tenant isolation',async()=>{
  const {InventoryLot,Notification}=require('../models'),lotService=require('../utils/lotService');
  const {expiryWindow}=require('../utils/expiryWindow');
  const cron=require('../cron/notificationCron');
  const today=lotService.today(),{tomorrow,limit}=expiryWindow(today);
  const offset=(date,n)=>new Date(Date.parse(date)+n*86400000).toISOString().slice(0,10);
  const owner=await User.create({nom:'Expiry route owner',email:'expiry-route-fixture@example.invalid',motDePasse:'TestOnlyPassword123!',
   role:'admin',isVerified:true,isAdminValidated:true,activeSessions:[{sessionId:'expiry-route'}],entreprise:{nom:'Expiry test',devise:'CDF'}});
  const product=await Product.create({nom:'Stock fictif',prix:500,stock:9,userId:owner.id});
  const removed=await Product.create({nom:'Produit archivé',prix:500,stock:1,userId:owner.id});
  await InventoryLot.bulkCreate([
   ['PASSE',offset(today,-1),1,product.id],['CE-JOUR',today,1,product.id],['DEMAIN',tomorrow,1,product.id],['LIMITE-30',limit,1,product.id],
   ['HORS-DELAI',offset(limit,1),1,product.id],['VIDE',today,0,product.id],['ARCHIVE',today,1,removed.id],['INCONNU',null,1,product.id],
  ].map(([code,expiresOn,quantity,productId])=>({code,expiresOn,quantity,productId,userId:owner.id,locationKey:0})));
  await removed.destroy();
  await InventoryLot.create({code:'AUTRE-ENTREPRISE',expiresOn:today,quantity:1,userId:b.id,productId:pb.id,locationKey:0});
  await cron.run('expiry');
  await cron.run('expiry');
  const notices=await Notification.findAll({where:{userId:owner.id,category:'EXPIRY'}});
  expect(notices.map(n=>n.targetPath).sort()).toEqual(['expired','near','today'].map(stage=>'/inventory?tab=lots&expiry='+stage));
  const token=generateToken(owner.id,'expiry-route').accessToken;
  const read=stage=>request(app).get('/inventory/lots').query({expiry:stage}).set('Authorization','Bearer '+token);
  for(const [stage,expected] of [['expired',['PASSE']],['today',['CE-JOUR']],['near',['DEMAIN','LIMITE-30']],['soon',['CE-JOUR','DEMAIN','LIMITE-30']]]){
   const response=await read(stage);expect(response.status).toBe(200);
   expect(response.body.data).toMatchObject({today,expiryUntil:limit,total:expected.length});
   expect(response.body.data.rows.map(row=>row.code)).toEqual(expected);
  }
 });
 test('expiry preference is owner-only and binds the notification to its exact lot horizon',async()=>{
  const {InventoryLot,Notification}=require('../models'),service=require('../utils/notificationService');
  const date=require('../utils/lotService').today(),after=n=>new Date(Date.parse(date)+n*86400000).toISOString().slice(0,10);
  const sessionId='expiry-range-control';
  const owner=await User.create({nom:'Range owner',email:'range-owner@example.invalid',motDePasse:'TestOnlyPassword123!',role:'admin',
   isVerified:true,isAdminValidated:true,activeSessions:[{sessionId}],entreprise:{nom:'Range fixture',devise:'CDF'}});
  const staff=await User.create({nom:'Range staff',email:'range-staff@example.invalid',motDePasse:'TestOnlyPassword123!',role:'vendeur',
   parentId:owner.id,isVerified:true,isAdminValidated:true,activeSessions:[{sessionId}]});
  const tFor=u=>'Bearer '+generateToken(u.id,sessionId).accessToken;
  const prefs=(body,u=owner)=>request(app).put('/notifications/preferences').set('Authorization',tFor(u)).send(body);
  const inventory=days=>request(app).get('/inventory/lots').set('Authorization',tFor(owner)).query({expiry:'near',...(days==null?{}:{days})});
  expect((await request(app).get('/notifications/preferences').set('Authorization',tFor(owner))).body.data.expiryNoticeDays).toBe(30);
  expect((await prefs({muted:[],expiryNoticeDays:8})).status).toBe(400);
  expect((await prefs({muted:[],expiryNoticeDays:'7'})).status).toBe(400);
  expect((await prefs({muted:[],expiryNoticeDays:7},staff)).status).toBe(403);
  expect((await prefs({muted:[],expiryNoticeDays:7})).body.data.expiryNoticeDays).toBe(7);
  const product=await Product.create({nom:'À vérifier',prix:100,stock:8,userId:owner.id});
  await InventoryLot.bulkCreate([[0,'TODAY'],[1,'DAY-01'],[7,'DAY-07'],[8,'DAY-08'],[14,'DAY-14']].map(([offset,code])=>({code,expiresOn:after(offset),quantity:1,productId:product.id,userId:owner.id,locationKey:0})));
  const manual=await request(app).post('/notifications/refresh').set('Authorization',tFor(owner)).send({});
  expect(manual.status).toBe(200);
  expect(await service.scanExpiry(owner.id,{date})).toEqual({created:0});
  const warning=await Notification.findOne({where:{userId:owner.id,dedupeKey:'EXPIRY:'+date+':near'}});
  expect(warning.targetPath).toBe('/inventory?tab=lots&expiry=near&days=7');
  expect(warning.contenu).toContain('DAY-07');expect(warning.contenu).not.toMatch(/DAY-08|DAY-14|TODAY/);
  expect((await prefs({muted:[],expiryNoticeDays:14})).body.data.expiryNoticeDays).toBe(14);
  expect(await service.scanExpiry(owner.id,{date})).toEqual({created:0});
  expect((await warning.reload()).targetPath).toBe('/inventory?tab=lots&expiry=near&days=7');
  const seven=(await inventory(7)).body.data,fourteen=(await inventory(14)).body.data;
  expect(seven).toMatchObject({noticeDays:7,expiryUntil:after(7),total:2});
  expect(seven.rows.map(row=>row.code)).toEqual(['DAY-01','DAY-07']);
  expect(fourteen.rows.map(row=>row.code)).toEqual(['DAY-01','DAY-07','DAY-08','DAY-14']);
  expect((await inventory('007')).status).toBe(400);
  await service.scanExpiry(owner.id,{date:after(1)});
  const next=await Notification.findOne({where:{userId:owner.id,dedupeKey:'EXPIRY:'+after(1)+':near'}});
  expect(next.targetPath).toBe('/inventory?tab=lots&expiry=near&days=14');
 });
 test('CRM assignment, versioning and financial targets use tenant-scoped journal data',async()=>{
 const {Opportunity,OpportunityEvent,SalesTarget}=require('../models'),url='/workspace/crm';
 const make=async(email,sid)=>{const u=await User.create({nom:email,email,motDePasse:'TestOnlyPassword123!',role:'vendeur',parentId:a.id,isVerified:true,isAdminValidated:true,permissions:['crm.manage'],activeSessions:[{sessionId:sid}]});return {u,token:generateToken(u.id,sid).accessToken}};
 const x=await make('crm-seller-one@example.com','crm-one-session'),y=await make('crm-seller-two@example.com','crm-two-session');
 const as=(actor,path,body)=>request(app).post(path).set('Authorization','Bearer '+actor.token).send(body);
 const get=(path,t=ta)=>request(app).get(path).set('Authorization','Bearer '+t);
 const body={title:'Office contract',contactName:'Prospect',amount:5000,currency:'CDF',assigneeId:x.u.id,clientId:ca.id,operationId:'crm-create-test-001'};
 expect((await as(y,url+'/opportunities',body)).status).toBe(403);
 expect((await post(url+'/opportunities',{...body,clientId:cb.id})).status).toBe(404);
 const first=await post(url+'/opportunities',body);expect(first.status).toBe(201);const id=first.body.data.id;
 expect((await post(url+'/opportunities',body)).status).toBe(200);
 expect((await get(url+'/opportunities/'+id+'/events',y.token)).status).toBe(404);
 const path=url+'/opportunities/'+id+'/actions',move={action:'MOVE',stage:'QUALIFIED',expectedVersion:1,note:'Contact confirmed',operationId:'crm-move-test-001'};
 expect((await as(x,path,move)).status).toBe(201);
 expect((await as(x,path,{...move,operationId:'crm-move-test-002'})).status).toBe(409);
 expect((await as(x,path,{...move,stage:'WON',expectedVersion:2,confirm:true,operationId:'crm-won-test-001'})).status).toBe(201);
 expect(await OpportunityEvent.count({where:{opportunityId:id}})).toBe(3);
 const m=require('../utils/lotService').today().slice(0,7)+'-01';
 const target={sellerKey:x.u.id,month:m,currency:'CDF',amount:10000,reason:'Monthly plan',expectedTargetId:null,confirm:true,operationId:'crm-target-test-001'};
 expect((await as(x,url+'/targets',target)).status).toBe(403);const saved=await post(url+'/targets',target);expect(saved.status).toBe(201);
 const perf=await get(url+'/performance?month='+m+'&currency=CDF',x.token);expect(perf.status).toBe(200);expect(perf.body.data.rows).toHaveLength(1);expect(Number(perf.body.data.rows[0].net)).toBe(0);expect(Number(perf.body.data.rows[0].target.amount)).toBe(10000);
 expect((await get(url+'/segments?currency=CDF',x.token)).status).toBe(403);
 expect((await get(url+'/segments?currency=CDF')).status).toBe(200);
 await expect((await Opportunity.findByPk(id)).destroy()).rejects.toThrow();await expect((await SalesTarget.findByPk(saved.body.data.id)).destroy()).rejects.toThrow();
 });
 test('executive dashboard reconciles journal, comparison, tenant scope and currency',async()=>{
 const u=await User.create({nom:'Executive test',email:'executive-test@example.com',motDePasse:'TestOnlyPassword123!',role:'admin',isVerified:true,isAdminValidated:true,activeSessions:[{sessionId:'executive-test-session'}],entreprise:{nom:'Executive',devise:'CDF'}});
 const token=generateToken(u.id,'executive-test-session').accessToken,day=require('../utils/lotService').today(),start=day.slice(0,7)+'-01';
 const s=await Sale.create({userId:u.id,sellerId:u.id,montantTotal:1000,devise:'CDF',accountingCurrency:'CDF'});
 for(const [event,debitAccount,creditAccount,amount,currency] of [['SALE','CASH','REVENUE',1000,'CDF'],['SALE_COST','COST_OF_GOODS','INVENTORY',400,'CDF'],['REFUND_SALE','REVENUE','CASH',200,'CDF'],['EXPENSE','OPERATING_EXPENSE','CASH',100,'CDF'],['SERVICE_PAYMENT','CASH','SERVICE_REVENUE',20,'USD']])await JournalEntry.create({userId:u.id,actorId:u.id,event,reference:String(s.id),debitAccount,creditAccount,amount,currency});
 const get=(c,t=token)=>request(app).get('/workspace/executive?kind=MONTH&start='+start+'&currency='+c).set('Authorization','Bearer '+t);
 const r=await get('CDF');expect(r.status).toBe(200);const data=r.body.data;
 expect(Number(data.current.revenue)).toBe(800);expect(Number(data.current.goodsMargin)).toBe(400);expect(Number(data.current.recordedResult)).toBe(300);
 expect(Number(data.current.cashNet)).toBe(700);expect(Number(data.locations[0].net)).toBe(800);expect(Number(data.sellers[0].net)).toBe(800);
 expect(data.trend.reduce((n,v)=>n+Number(v.revenue),0)).toBe(800);expect(Number((await get('USD')).body.data.current.serviceRevenue)).toBe(20);
 const staff=await User.findOne({where:{email:'crm-seller-one@example.com'}});expect((await get('CDF',generateToken(staff.id,'crm-one-session').accessToken)).status).toBe(403);
 expect((await get('CDF',ta)).body.data.sellers.every(v=>v.sellerKey!==u.id)).toBe(true);
 });
 test('SaaS invoices freeze prices and activate licenses only after manual receipt',async()=>{
 const {SaasPrice,SaasInvoice,SaasPayment,Subscription,Organization}=require('../models');
 const p=await User.findOne({where:{email:'platform@example.com'}}),token=generateToken(p.id,'test-session').accessToken;
 const customer=await User.create({nom:'SaaS customer',email:'saas-test@example.com',motDePasse:'TestOnlyPassword123!',role:'admin',isVerified:true,isAdminValidated:true,activeSessions:[{sessionId:'saas-customer-session'}],entreprise:{nom:'SaaS test',devise:'CDF'}});
 const ct=generateToken(customer.id,'saas-customer-session').accessToken,base='/platform/billing/commercial';
 const send=(path,body,t=token)=>request(app).post(base+path).set('Authorization','Bearer '+t).send(body);
 const get=(path,t)=>request(app).get(path).set('Authorization','Bearer '+t);
 const price={plan:'BUSINESS',currency:'USD',days:30,amount:12,enabled:true,expectedPriceId:null,reason:'Test price',confirm:true,operationId:'saas-price-test-001'};
 expect((await send('/prices',price,ct)).status).toBe(403);const created=await send('/prices',price);expect(created.status).toBe(201);
 const invoice={ownerId:customer.id,priceId:created.body.data.id,dueOn:require('../utils/lotService').today(),reason:'Subscription invoice',confirm:true,operationId:'saas-invoice-test-001'};
 const issued=await send('/invoices',invoice);expect(issued.status).toBe(201);const iid=issued.body.data.id;
 expect((await send('/invoices',{...invoice,operationId:'saas-invoice-test-002'})).status).toBe(409);
 const before=await get('/workspace/subscription',ct);expect(before.body.data.subscription.plan).toBe('TRIAL');expect(before.body.data.onboarding).toEqual({profile:true,products:false,clients:false,staff:false,cash:false,sales:false});
 await Product.create({nom:'Onboarding product',prix:100,prixAchat:50,devise:'CDF',stock:1,userId:customer.id});
 const ready=await get('/workspace/subscription',ct);expect(ready.body.data.onboarding.products).toBe(true);expect(ready.body.data.onboarding.sales).toBe(false);
 expect((await get('/workspace/subscription/invoices/'+iid,ta)).status).toBe(404);
 expect((await send('/prices',{...price,amount:15,expectedPriceId:created.body.data.id,operationId:'saas-price-test-002'})).status).toBe(201);
 const pay={action:'PAY',expectedStatus:'ISSUED',amount:12,currency:'USD',method:'BANK',externalReference:'TEST-RECEIPT-1',reason:'Manual receipt confirmed',confirm:true,operationId:'saas-payment-test-001'};
 expect((await send('/invoices/'+iid+'/actions',{...pay,amount:15})).status).toBe(400);
 expect((await send('/invoices/'+iid+'/actions',pay)).status).toBe(201);
 expect((await send('/invoices/'+iid+'/actions',pay)).status).toBe(200);
 expect(await SaasPayment.count({where:{invoiceId:iid}})).toBe(1);
 const after=await get('/workspace/subscription',ct);expect(after.body.data.subscription.plan).toBe('BUSINESS');
 const detail=await get('/workspace/subscription/invoices/'+iid,ct);expect(detail.body.data.invoice.amount).toBe('12.00');expect(detail.body.data.invoice.status).toBe('PAID');
 await expect((await SaasPrice.findByPk(created.body.data.id)).destroy()).rejects.toThrow();
 await expect((await SaasInvoice.findByPk(iid)).destroy()).rejects.toThrow();
 expect((await get(base+'/metrics',token)).status).toBe(200);
 });
 test('AI knowledge is tenant-scoped aggregate-only and uses posted currency totals',async()=>{
 const k=require('../ai/businessKnowledge'),u=await User.findOne({where:{email:'executive-test@example.com'}}),token=generateToken(u.id,'executive-test-session').accessToken;
 const s=await k.snapshot(u.id);expect(Number(s.financial.find(v=>v.currency==='CDF').revenue)).toBe(800);expect(Number(s.financial.find(v=>v.currency==='USD').serviceRevenue)).toBe(20);
 expect(JSON.stringify(s)).not.toContain(u.email);expect(JSON.stringify(s)).not.toContain('Foreign item');expect(k.modules.some(m=>m.path==='/budgets')).toBe(true);
 const get=(path,t)=>request(app).get(path).set('Authorization','Bearer '+t);
 const r=await get('/ai/insights',token);expect(r.status).toBe(200);expect(r.body.source).toBe('recorded-rules');
 const staff=await User.findOne({where:{email:'crm-seller-one@example.com'}});expect((await get('/ai/insights',generateToken(staff.id,'crm-one-session').accessToken)).status).toBe(403);
 expect((await request(app).post('/ai/chat').set('Authorization','Bearer '+token).send({message:'x'.repeat(2001)})).status).toBe(400);
 expect((await request(app).delete('/ai/chat/history').set('Authorization','Bearer '+token)).status).toBe(200);
 expect((await get('/ai/chat/history',token)).body).toEqual([]);
 });
 test('assistant reads live projections with tenant isolation, module access and zero writes',async()=>{
  const registry=require('../ai/liveRegisters'), workspace=require('../utils/workspaceModules');
  for(const [,,,,model,fields] of Object.values(registry.sources)){
   const columns=require('../models')[model].getAttributes();
   for(const field of fields.split(' '))expect(columns).toHaveProperty(field);
   expect(columns).toHaveProperty('userId');
  }
  const t=generateToken(a.id,'test-session').accessToken;
  const chat=(message,token=t)=>request(app).post('/ai/chat').set('Authorization','Bearer '+token).send({message});
  const historyBefore=(await User.findByPk(a.id,{attributes:['chatHistory']})).chatHistory;
  const own=await Product.create({nom:'Vérification directe 1',prix:'123.40',stock:19,devise:'USD',userId:a.id});
  const foreign=await chat('/registre produits #'+pb.id);
  expect(foreign.status).toBe(200);expect(foreign.text).toContain('0 résultat');expect(foreign.text).not.toContain(pb.nom);
  const first=await chat('/registre produits #'+own.id);
  expect(first.text).toContain('Stock: 19');expect(first.text).toContain('123.40');expect(first.text).toContain('"source":"live-register"');expect(first.text).toContain('"path":"/products"');
  await own.update({stock:23});
  const next=await chat('/registre produits #'+own.id);
  expect(next.text).toContain('Stock: 23');expect(next.text).not.toContain('Stock: 19');
  const wildcard=await chat('/registre produits %');expect(wildcard.text).toContain('0 résultat');
  const staff=await User.findOne({where:{email:'crm-seller-one@example.com'}});
  expect((await chat('/registre produits',generateToken(staff.id,'crm-one-session').accessToken)).status).toBe(403);
  expect((await chat('/registre user')).status).toBe(400);
  const disabledOwner=await User.create({nom:'Rapport public fictif',email:'register-fresh@example.com',motDePasse:'TestOnlyPassword123!',isVerified:true,isAdminValidated:true,role:'admin',activeSessions:[{sessionId:'regs'}],entreprise:{nom:'Démo',devise:'USD'}});
  await workspace.initialize(disabledOwner.id);
  const disabledToken=generateToken(disabledOwner.id,'regs').accessToken;
  expect((await request(app).get('/ai/registers').set('Authorization','Bearer '+disabledToken)).status).toBe(403);
  const enabled=await workspace.change(disabledOwner.id,{id:'ai',enabled:true,revision:1});
  expect(enabled.plan.enabled).toContain('ai');
  const catalog=await request(app).get('/ai/registers').set('Authorization','Bearer '+disabledToken);
  expect(catalog.body.map(r=>r.id)).toContain('produits');expect(catalog.body.map(r=>r.id)).not.toContain('paie');
  expect((await chat('/registre paie',disabledToken)).status).toBe(403);
  expect((await request(app).patch('/ai/registers/produits/'+own.id).set('Authorization','Bearer '+t).send({stock:0})).status).toBe(404);
  expect((await own.reload()).stock).toBe(23);
  expect((await User.findByPk(a.id,{attributes:['chatHistory']})).chatHistory).toEqual(historyBefore);
 });
 test('assistant threshold preview is read-only, verified, tenant-bound, stale-safe and audited once',async()=>{
  const {Activite,OperationReceipt}=require('../models'),workspace=require('../utils/workspaceModules');
  const createOwner=async(suffix,extra={})=>{
   const u=await User.create({nom:'Recette assistant',email:'threshold-'+suffix+'@example.test',motDePasse:'TestOnlyPassword123!',isVerified:true,isAdminValidated:true,role:'admin',activeSessions:[{sessionId:'threshold-session'},{sessionId:'other-session'}],entreprise:{nom:'Démo',devise:'USD'},...extra});
   await workspace.initialize(u.id);await workspace.change(u.id,{id:'ai',enabled:true,revision:1});
   return {u,token:generateToken(u.id,'threshold-session').accessToken};
  };
  const {u,token}=await createOwner('owner'), other=await createOwner('other');
  const item=await Product.create({nom:'Cahier fictif',prix:'4.55',stock:18,stockAlerte:3,devise:'USD',userId:u.id});
  const call=(kind,body,t=token)=>request(app).post('/ai/actions/product-threshold/'+kind).set('Authorization','Bearer '+t).send(body);
  expect((await call('preview',{productId:item.id,threshold:8},other.token)).status).toBe(404);
  expect((await call('preview',{productId:item.id,threshold:8,stock:0})).status).toBe(400);
  const p=await call('preview',{productId:item.id,threshold:8});
  expect(p.status).toBe(200);expect(p.headers['cache-control']).toBe('no-store');
  expect(p.body).toMatchObject({product:{id:item.id},before:3,after:8,authentication:'password'});
  expect((await item.reload()).stockAlerte).toBe(3);
  const password='TestOnlyPassword123!';
  expect((await call('confirm',{review:p.body.review,password:'wrong'})).status).toBe(403);
  expect((await call('confirm',{review:p.body.review,password},generateToken(u.id,'other-session').accessToken)).status).toBe(409);
  await item.update({stockAlerte:4});
  expect((await call('confirm',{review:p.body.review,password})).status).toBe(409);
  expect((await item.reload()).stockAlerte).toBe(4);
  const second=(await call('preview',{productId:item.id,threshold:8})).body;
  const verified=await call('confirm',{review:second.review,password});
  expect(verified.body).toMatchObject({threshold:8,alreadyApplied:false});
  expect((await call('confirm',{review:second.review,password})).body.alreadyApplied).toBe(true);
  const stored=await item.reload();expect(stored.stock).toBe(18);expect(stored.stockAlerte).toBe(8);expect(stored.prix).toBe('4.55');
  expect(await Activite.count({where:{shopId:u.id,type:'SEUIL_STOCK_ASSISTANT'}})).toBe(1);
  expect(await OperationReceipt.count({where:{userId:u.id,operation:'assistant.product.threshold'}})).toBe(1);
  const {authenticator}=require('otplib'), secret=authenticator.generateSecret();
  const mfa=await createOwner('mfa',{twoFactorEnabled:true,twoFactorSecret:secret});
  const secured=await Product.create({nom:'Seuil TOTP fictif',prix:4,stock:2,devise:'USD',userId:mfa.u.id});
  const step=(await call('preview',{productId:secured.id,threshold:0},mfa.token)).body;
  expect(step.authentication).toBe('password+totp');
  expect((await call('confirm',{review:step.review,password},mfa.token)).status).toBe(403);
  expect((await call('confirm',{review:step.review,password,code:authenticator.generate(secret)},mfa.token)).status).toBe(200);
  expect((await secured.reload()).stockAlerte).toBe(0);
 });
 test('plan policies control new CRM records and serialize AI attempts without locking existing data',async()=>{
 const {PlanEntitlement,Subscription,Organization}=require('../models'),rights=require('../utils/planEntitlements');
 const owner=await User.findOne({where:{email:'saas-test@example.com'}}),ct=generateToken(owner.id,'saas-customer-session').accessToken,p=await User.findOne({where:{email:'platform@example.com'}}),pt=generateToken(p.id,'test-session').accessToken;
 const url='/platform/billing/commercial/entitlements',body={plan:'BUSINESS',enforced:true,crmCreate:false,aiLimit:1,reason:'Controlled rollout',expectedPolicyId:null,confirm:true,operationId:'entitlement-test-001'};
 const postAs=(path,b,t)=>request(app).post(path).set('Authorization','Bearer '+t).send(b);
 expect((await postAs(url,body,ct)).status).toBe(403);
 const saved=await postAs(url,body,pt);expect(saved.status).toBe(201);
 expect((await postAs(url,body,pt)).status).toBe(200);
 const attempts=await Promise.allSettled([rights.reserveAI(owner.id),rights.reserveAI(owner.id)]);expect(attempts.filter(v=>v.status==='fulfilled')).toHaveLength(1);expect(attempts.find(v=>v.status==='rejected').reason.statusCode).toBe(429);
 const crm='/workspace/crm/opportunities',op={title:'Quota test',contactName:'Prospect',amount:100,currency:'CDF',operationId:'crm-policy-test-001'};
 expect((await postAs(crm,op,ct)).status).toBe(403);
 expect((await request(app).get(crm).set('Authorization','Bearer '+ct)).status).toBe(200);
 const revised=await postAs(url,{...body,crmCreate:true,aiLimit:2,expectedPolicyId:saved.body.data.id,operationId:'entitlement-test-002'},pt);expect(revised.status).toBe(201);
 expect((await postAs(crm,op,ct)).status).toBe(201);expect(await rights.reserveAI(owner.id)).toBe(2);
 const info=await request(app).get('/workspace/subscription').set('Authorization','Bearer '+ct);expect(info.body.data.entitlements.aiUsed).toBe(2);
 const org=await Organization.findOne({where:{ownerId:owner.id}});await Subscription.update({endsAt:new Date(Date.now()-1000)},{where:{organizationId:org.id}});
 await expect(rights.reserveAI(owner.id)).rejects.toMatchObject({statusCode:403});expect((await request(app).get('/workspace/subscription').set('Authorization','Bearer '+ct)).status).toBe(200);
 expect((await request(app).get(crm).set('Authorization','Bearer '+ct)).status).toBe(200);
 await expect((await PlanEntitlement.findByPk(saved.body.data.id)).destroy()).rejects.toThrow();
 });
 test('commercial registers filter server-side and preserve tenant boundaries',async()=>{
 const get=(path,token=ta)=>request(app).get(path).set('Authorization','Bearer '+token);
 const {Client,CommercialDocument,Receivable}=require('../models');
 const target=await Client.create({nom:'ZZZ FilterTarget',userId:a.id,detteTotale:11});
 await Client.create({nom:'ZZZ FilterTarget foreign',userId:b.id,detteTotale:99});
 const list=await get('/clients?q=FilterTarget&debt=open&limit=1');expect(list.status).toBe(200);expect(list.body.pagination.total).toBe(1);expect(list.body.data[0].id).toBe(target.id);
 expect((await get('/clients?q=FilterTarget&debt=none')).body.pagination.total).toBe(0);
 const doc=await CommercialDocument.findOne({where:{userId:a.id,type:'INVOICE'}});
 expect((await get('/documents?type=INVOICE&status='+doc.status+'&currency='+doc.currency)).body.data.rows.some(x=>x.id===doc.id)).toBe(true);
 const debt=await Receivable.findOne({where:{userId:a.id}});
 const filtered=await get('/finance/receivables?saleId='+debt.saleId+'&currency='+debt.currency);expect(filtered.status).toBe(200);expect(filtered.body.data.rows.every(x=>x.saleId===debt.saleId&&x.currency===debt.currency)).toBe(true);
 expect((await get('/finance/receivables?saleId=bad')).status).toBe(400);
 });
 test('finance register filters retain tenant scope and exact date coverage',async()=>{
 const get=path=>request(app).get(path).set('Authorization','Bearer '+ta);
 const {JournalEntry,TreasuryTransfer}=require('../models'),row=await JournalEntry.findOne({where:{userId:a.id}}),date=row.createdAt.toISOString().slice(0,10);
 const j=await get('/finance/journal?from='+date+'&to='+date+'&currency='+row.currency+'&event='+encodeURIComponent(row.event)+'&reference='+encodeURIComponent(row.reference));expect(j.status).toBe(200);expect(j.body.data.total).toBeGreaterThan(0);expect(j.body.data.rows.every(v=>v.userId===a.id&&v.currency===row.currency&&v.event===row.event&&v.reference===row.reference&&v.createdAt.slice(0,10)===date)).toBe(true);
 expect((await get('/finance/journal?from=2026-02-31&to=2026-03-01')).status).toBe(400);
 const transfer=await TreasuryTransfer.findOne({where:{userId:a.id}}),account=transfer.fromAccountId||transfer.toAccountId;
 const tr=await get('/finance/treasury/transfers?accountId='+account+'&currency='+transfer.currency);expect(tr.status).toBe(200);expect(tr.body.data.total).toBeGreaterThan(0);expect(tr.body.data.rows.every(v=>v.userId===a.id&&v.currency===transfer.currency&&(v.fromAccountId===account||v.toAccountId===account))).toBe(true);
 const requests=await get('/workspace/expense-approvals?status=PENDING');expect(requests.status).toBe(200);expect(Number(requests.body.data.counts.find(v=>v.status==='PENDING')?.count||0)).toBe(requests.body.data.total);
 });
 test('platform account and invoice filters preserve privileged scope',async()=>{
 const p=await User.findOne({where:{email:'platform@example.com'}}),token=generateToken(p.id,'test-session').accessToken;
 const get=(path,auth=token)=>request(app).get(path).set('Authorization','Bearer '+auth);
 const owner=await User.findOne({where:{email:'saas-test@example.com'}});
 const found=await get('/superadmin/console/accounts?kind=owners&q='+owner.id);expect(found.status).toBe(200);expect(found.body.data.rows.some(v=>v.id===owner.id)).toBe(true);
 const {Organization,Subscription,SaasInvoice}=require('../models'),org=await Organization.findOne({where:{ownerId:owner.id}}),sub=await Subscription.findOne({where:{organizationId:org.id}});
 const filtered=await get('/superadmin/console/accounts?kind=owners&plan='+sub.plan+'&license='+require('../utils/workspaceService').effective(sub)+'&q='+owner.id);
 expect(filtered.status).toBe(200);expect(filtered.body.data.rows.some(v=>v.id===owner.id)).toBe(true);
 expect((await get('/superadmin/console/accounts?kind=owners&license=NONE&q='+owner.id)).body.data.rows.some(v=>v.id===owner.id)).toBe(false);
 const inv=await SaasInvoice.findOne({where:{ownerId:owner.id}}),path='/platform/billing/commercial/invoices?ownerId='+owner.id+'&currency='+inv.currency+'&plan='+inv.plan;
 const invoices=await get(path);expect(invoices.status).toBe(200);expect(invoices.body.data.rows.some(v=>v.id===inv.id)).toBe(true);expect(invoices.body.data.rows.every(v=>v.ownerId===owner.id&&v.currency===inv.currency&&v.plan===inv.plan)).toBe(true);
 expect((await get(path,ta)).status).toBe(403);
 });
 test('alternate sales reads preserve branch scope and hide costs',async()=>{
 const employee=await User.findOne({where:{email:'warehouse-employee@example.com'}});
 const {StaffAssignment}=require('../models'),assignment=await StaffAssignment.findOne({where:{staffId:employee.id,userId:a.id},order:[['id','DESC']]});
 // Create an isolated read-only test actor without changing existing fixtures.
 const reader=await User.create({nom:'Scoped reader',email:'scoped-reader@example.com',motDePasse:'TestOnlyPassword123!',role:'vendeur',parentId:a.id,isVerified:true,isAdminValidated:true,permissions:['sales','clients','products'],activeSessions:[{sessionId:'reader-session'}]});
 const token=generateToken(reader.id,'reader-session').accessToken,get=path=>request(app).get(path).set('Authorization','Bearer '+token);
 const initial=await get('/clients/'+ca.id+'/sales');expect(initial.status).toBe(200);expect(initial.body.data.every(v=>v.warehouseId==null&&v.profitNet===undefined&&v.articles.every(x=>x.prixAchat===undefined))).toBe(true);
 const product=await get('/search?q=Own');expect(product.status).toBe(200);expect(product.body.products.every(v=>v.stock===undefined)).toBe(true);
 expect(product.body.products.some(v=>v.id===pa.id)).toBe(true);
 if(assignment?.warehouseId){const assigned=await post('/workspace/staff-assignments',{staffId:reader.id,warehouseId:assignment.warehouseId,expectedAssignmentId:null,reason:'Read scope test',operationId:'audit-reader-assignment'});expect(assigned.status).toBe(201);const scoped=await get('/clients/'+ca.id+'/sales');expect(scoped.status).toBe(200);expect(scoped.body.data.every(v=>v.warehouseId===assignment.warehouseId&&v.profitNet===undefined)).toBe(true);}
 });
 test('Excel export includes off-page sales, preserves Kinshasa boundaries and staff scope and never truncates',async()=>{
  const owner=await User.create({nom:'Export Owner',email:'sales-export-owner@example.invalid',motDePasse:'TestOnlyPassword123!',role:'admin',isVerified:true,isAdminValidated:true,activeSessions:[{sessionId:'export-session'}]});
  const reader=await User.create({nom:'Export Reader',email:'sales-export-reader@example.invalid',motDePasse:'TestOnlyPassword123!',role:'vendeur',parentId:owner.id,isVerified:true,isAdminValidated:true,permissions:['sales'],activeSessions:[{sessionId:'export-session'}]});
  const {Organization,Branch,Warehouse}=require('../models');
  const org=await Organization.create({ownerId:owner.id,name:'Export fixtures',currency:'CDF'});
  const branch=await Branch.create({organizationId:org.id,name:'Export branch',code:'EXP'});
  const warehouseScoped=(await Warehouse.create({organizationId:org.id,branchId:branch.id,name:'Export warehouse',code:'EXP-WH'})).id;
  const requestAs=(path,query={},actor=owner)=>request(app).get(path).set('Authorization','Bearer '+generateToken(actor.id,'export-session').accessToken).query(query);
  const row=(at,extra={})=>({userId:owner.id,warehouseId:null,montantTotal:10,devise:'USD',tauxChange:2500,
    methodePaiement:' cash ',statut:'Complétée',clientInfo:{nom:'Alpha %_',email:'omit@example.invalid'},articles:[{prixAchat:4}],
    createdAt:new Date(at),...extra});
  const base=Array.from({length:204},()=>row('2026-12-08T00:00:00Z'));
  const extras=[row('2026-12-07T23:00:00Z'),row('2026-12-08T22:59:59.999Z',{warehouseId:warehouseScoped}),row('2026-12-07T22:59:59.999Z'),row('2026-12-08T23:00:00Z'),
    row('2026-12-08T00:00:00Z',{devise:'CDF'}),row('2026-12-08T00:00:00Z',{methodePaiement:'Crédit'}),
    row('2026-12-08T00:00:00Z',{clientInfo:{nom:'Alpha XX'}}),row('2026-12-08T00:00:00Z',{statut:'Remboursée'}),
    row('2026-12-08T00:00:00Z',{userId:b.id}),row('2026-12-08T00:00:00Z',{deletedAt:new Date('2026-12-08T12:00:00Z')})];
  await Sale.bulkCreate([...base,...extras],{hooks:false});
  const query={from:'2026-12-08',to:'2026-12-08',search:'alpha %_',payment:'Espèces',status:'Complétée',currency:'USD'};
  expect((await requestAs('/sales',{limit:200})).body.data.data).toHaveLength(200);
  const full=await requestAs('/sales/export',query);
  expect(full.status).toBe(200);expect(full.headers['cache-control']).toBe('no-store');
  expect(full.body.data).toMatchObject({total:206,complete:true,timeZone:'Africa/Kinshasa'});
  const rows=full.body.data.rows;
  expect(rows.at(-1).createdAt).toBe('2026-12-07T23:00:00.000Z');
  expect(rows[0].createdAt).toBe('2026-12-08T22:59:59.999Z');
  expect(rows[0]).toMatchObject({lineCount:1,customerName:'Alpha %_',tauxChange:'2500.00000000'});
  expect(rows[0]).not.toHaveProperty('articles');expect(rows[0]).not.toHaveProperty('clientInfo');expect(rows[0]).not.toHaveProperty('profitNet');
  const assignedLimit=await requestAs('/sales/export',{...query,warehouseId:warehouseScoped,userId:b.id},reader);
  expect(assignedLimit.body.data.total).toBe(205);
  await require('../models').StaffAssignment.create({staffId:reader.id,userId:owner.id,actorId:owner.id,warehouseId:warehouseScoped,branchId:branch.id,reason:'Export fixture scope'});
  const branchOnly=await requestAs('/sales/export',query,reader);
  expect(branchOnly.status).toBe(200);expect(branchOnly.body.data.total).toBe(1);
  expect(branchOnly.body.data.rows[0].id).toBe(rows[0].id);
  expect((await requestAs('/sales/export',{from:'2026-02-30'})).status).toBe(400);
  expect((await requestAs('/sales/export',{from:'2026-12-09',to:'2026-12-08'})).status).toBe(400);
  for(let i=0;i<5001;i+=250)await Sale.bulkCreate(Array.from({length:Math.min(250,5001-i)},()=>row('2026-12-10T12:00:00Z')),{hooks:false});
  const oversized=await requestAs('/sales/export',{from:'2026-12-10'});
  expect(oversized.status).toBe(422);
  expect(oversized.body).not.toHaveProperty('data');
 });
 test('catalogue export applies literal filters to all rows and keeps staff scope and cost permissions',async()=>{
  const actor=(email,role,parentId,permissions=[])=>User.create({nom:'Catalogue fictif',email:email+'@example.invalid',motDePasse:'TestOnlyPassword123!',
    role,parentId,permissions,isVerified:true,isAdminValidated:true,activeSessions:[{sessionId:'catalogue-export'}]});
  const owner=await actor('catalog-owner','admin',null), cashier=await actor('catalog-cashier','caissier',owner.id,['products','products.export','products.view_purchase_price']);
  const restricted=await actor('catalog-restricted','vendeur',owner.id,['products','products.add']);
  const get=(path,query={},user=owner)=>request(app).get(path).set('Authorization','Bearer '+generateToken(user.id,'catalogue-export').accessToken).query(query);
  const {Organization,Branch,Warehouse,WarehouseBalance,StaffAssignment}=require('../models');
  const org=await Organization.create({ownerId:owner.id,name:'Catalogue export',currency:'CDF'});
  const branch=await Branch.create({organizationId:org.id,name:'Catalogue branch',code:'CAT'});
  const wh=await Warehouse.create({organizationId:org.id,branchId:branch.id,name:'Dépôt catalogue',code:'CAT-WH'});
  const product={userId:owner.id,nom:'Article %_',categorie:'Tech',prix:42,prixAchat:22,devise:'USD',stock:10,stockAlerte:5,metadata:{posFamilyName:'HP test',privateNote:'omit this'}};
  const [target]=await Product.bulkCreate([{...product,codeBarre:'00078421'},...Array.from({length:110},(_,i)=>({...product,nom:'Article %_ '+i})),
    {...product,nom:'Article XX'},{...product,categorie:'Autre'},{...product,stock:0},{...product,userId:b.id},
    {...product,deletedAt:new Date()}],{hooks:false});
  const filters={search:'%_',category:'Tech',stock:'OK',sort:'stock'};
  const full=await get('/products/export',filters);
  expect(full.status).toBe(200);expect(full.headers['cache-control']).toContain('no-store');
  expect(full.body.data).toMatchObject({allRows:true,total:111,includesCost:true,stockScope:'recorded-global'});
  expect(full.body.data.rows.find(row=>row.id===target.id)).toMatchObject({codeBarre:'00078421',prixAchat:'22.00',devise:'USD',family:'HP test',stock:10});
  expect(full.body.data.rows.some(row=>Object.hasOwn(row,'metadata')||Object.hasOwn(row,'userId'))).toBe(false);
  const padded=target.id<10000?String(target.id).padStart(5,'0'):String(target.id);
  expect((await get('/products/export',{search:'#'+padded})).body.data.rows.some(row=>row.id===target.id)).toBe(true);
  expect((await get('/products/export',filters,restricted)).status).toBe(403);
  expect((await get('/products/export',{warehouseId:wh.id},cashier)).status).toBe(400);
  expect((await get('/products/export',{stock:'UNKNOWN'})).status).toBe(400);
  await StaffAssignment.create({userId:owner.id,staffId:cashier.id,actorId:owner.id,warehouseId:wh.id,branchId:branch.id,reason:'Export test'});
  await WarehouseBalance.create({userId:owner.id,organizationId:org.id,warehouseId:wh.id,productId:target.id,quantity:3});
  const scoped=await get('/products/export',{...filters,stock:'LOW'},cashier);
  expect(scoped.status).toBe(200);
  expect(scoped.body.data).toMatchObject({allRows:true,total:1,includesCost:false,stockScope:'available-location',warehouseName:'Dépôt catalogue'});
  expect(scoped.body.data.rows[0]).toMatchObject({id:target.id,stock:3});
  expect(scoped.body.data.rows[0]).not.toHaveProperty('prixAchat');
  for(let i=0;i<5001;i+=250)await Product.bulkCreate(Array.from({length:Math.min(250,5001-i)},()=>({...product,categorie:'Volume',stock:0})),{hooks:false});
  const refused=await get('/products/export',{category:'Volume'});
  expect(refused.status).toBe(422);expect(refused.body).not.toHaveProperty('data');
 });
 test('purchase export keeps currency, approval, supplier and assigned stock scope across the complete result',async()=>{
  const actor=(email,role,parentId,permissions=[])=>User.create({nom:'Achats fictifs',email:email+'@example.invalid',motDePasse:'TestOnlyPassword123!',
    role,parentId,permissions,isVerified:true,isAdminValidated:true,activeSessions:[{sessionId:'purchases-export'}]});
  const owner=await actor('purchases-export-owner','admin',null),staff=await actor('purchases-export-staff','vendeur',owner.id,['purchases']);
  const other=await actor('purchases-export-denied','vendeur',owner.id,['products']);
  const get=(path,query={},user=owner)=>request(app).get(path).set('Authorization','Bearer '+generateToken(user.id,'purchases-export').accessToken).query(query);
  const {Fournisseur,Organization,Branch,Warehouse,StaffAssignment}=require('../models');
  const supplier=await Fournisseur.create({userId:owner.id,nom:'Qualité %_',entreprise:'Synthétique',email:'hidden@example.invalid'});
  const foreign=await Fournisseur.create({userId:b.id,nom:'Foreign %_',entreprise:'Isolated'});
  const org=await Organization.create({ownerId:owner.id,name:'Achats export',currency:'CDF'});
  const branch=await Branch.create({organizationId:org.id,name:'Achats branch',code:'ACH'});
  const wh=await Warehouse.create({organizationId:org.id,branchId:branch.id,name:'Dépôt achats',code:'ACH-WH'});
  const base={userId:owner.id,fournisseurId:supplier.id,devise:'USD',montantTotal:42,statut:'Reçu',approvalState:'APPROVED',requestedBy:staff.id,decidedBy:owner.id,decidedAt:new Date(),decisionReason:'internal'};
  const [past,remote,invalid]=await Purchase.bulkCreate([
    {...base,numeroFacture:'0001801',createdAt:new Date('2025-01-10T08:00:00Z')},
    {...base,numeroFacture:'0001802',warehouseId:wh.id,devise:'CDF',montantTotal:125000,tauxChange:2500},
    {...base,numeroFacture:'SENSITIVE',fournisseurId:foreign.id},
    {...base,numeroFacture:'Wrong approval',approvalState:'PENDING',statut:'En attente',decidedBy:null,decisionReason:null,decidedAt:null},
    {...base,numeroFacture:'Wrong status',statut:'En attente'},
    {...base,numeroFacture:'Foreign',userId:b.id},
    ...Array.from({length:110},(_,j)=>({...base,numeroFacture:'F-'+j})),
  ]);
  const filters={search:'%_',approval:'APPROVED',status:'Reçu'};
  const report=await get('/purchases/export',filters);
  expect(report.status).toBe(200);expect(report.headers['cache-control']).toContain('no-store');
  expect(report.body.data).toMatchObject({allRows:true,total:112,locationScope:'all'});
  const [usd,cdf]=[past,remote].map(p=>report.body.data.rows.find(r=>r.id===p.id));
  expect(usd).toMatchObject({numeroFacture:'0001801',devise:'USD',montantTotal:'42.00',tauxChange:null,supplierName:'Qualité %_'});
  expect(cdf).toMatchObject({numeroFacture:'0001802',devise:'CDF',montantTotal:'125000.00',tauxChange:'2500.00000000'});
  expect(cdf).not.toHaveProperty('decisionReason');expect(cdf).not.toHaveProperty('articles');
  expect((await get('/purchases/export',{search:'SENSITIVE'})).body.data.rows[0]).toMatchObject({id:invalid.id,supplierName:null});
  expect((await get('/purchases/export',filters,other)).status).toBe(403);
  expect((await get('/purchases/export',{warehouseId:wh.id},staff)).status).toBe(400);
  expect((await get('/purchases/export',filters,staff)).body.data.total).toBe(111);
  await StaffAssignment.create({userId:owner.id,staffId:staff.id,actorId:owner.id,warehouseId:wh.id,branchId:branch.id,reason:'Export test'});
  const scoped=await get('/purchases/export',filters,staff);
  expect(scoped.body.data).toMatchObject({allRows:true,total:1,locationScope:'assigned',warehouseName:'Dépôt achats',rows:[{id:remote.id}]});
  for(let i=0;i<5001;i+=250)await Purchase.bulkCreate(Array.from({length:Math.min(250,5001-i)},(_,j)=>({...base,numeroFacture:'OVERLIMIT-'+(i+j)})),{hooks:false});
  const refused=await get('/purchases/export',{search:'OVERLIMIT'});
  expect(refused.status).toBe(422);expect(refused.body).not.toHaveProperty('data');
 });
 test('public form rejects invalid payloads and limits analytics collection',async()=>{
 expect((await request(app).post('/contact').send({nom:'Test',email:'invalid',message:'Hello'})).status).toBe(400);
 expect((await request(app).post('/contact').send({nom:'x'.repeat(121),email:'test@example.com',message:'Hello'})).status).toBe(400);
 expect((await request(app).post('/newsletter/subscribe').send({email:'invalid'})).status).toBe(400);
 expect((await request(app).post('/contact/visit').send({path:'/private',ua:'secret',referrer:'secret'})).status).toBe(400);
 expect((await request(app).post('/contact/visit').send({path:'/',lang:'fr',ua:'secret',referrer:'secret'})).status).toBe(200);
 const event=await require('../models').Activite.findOne({where:{type:'LANDING_VISIT'},order:[['id','DESC']]});expect(JSON.parse(event.description)).not.toHaveProperty('ua');expect(JSON.parse(event.description)).not.toHaveProperty('referrer');
 });
 test('cookie refresh requires client header and never restores revoked sessions',async()=>{
 const actor=await User.create({nom:'Refresh test',email:'refresh-check@example.com',motDePasse:'TestOnlyPassword123!',role:'admin',isVerified:true,isAdminValidated:true,activeSessions:[{sessionId:'refresh-valid'}]});
 const token=generateToken(actor.id,'refresh-valid').refreshToken,cookie='refreshToken='+token;
 const refresh=(header=true)=>{const r=request(app).post('/auth/refresh').set('Cookie',cookie);return header?r.set('X-Lumo-Client','1'):r};
 expect((await refresh(false)).status).toBe(403);
 expect((await refresh().set('Origin','https://untrusted.example')).status).toBe(403);
 const valid=await refresh();expect(valid.status).toBe(200);expect(valid.body.token).toBeTruthy();expect(valid.body.refreshToken).toBeUndefined();expect(valid.headers['set-cookie'].some(v=>v.includes('HttpOnly'))).toBe(true);
 expect((await actor.reload()).activeSessions).toEqual([{sessionId:'refresh-valid'}]);
 await actor.update({activeSessions:[]},{hooks:false});expect((await refresh()).status).toBe(401);
 expect((await actor.reload()).activeSessions).toEqual([]);
 expect((await request(app).get('/cash/current').set('Authorization','Bearer '+valid.body.token)).status).toBe(401);
 });
 test('release read indexes are installed and tenant reads retain stable ordering',async()=>{
 const names=["lumo_rc_sales_tenant_date","lumo_rc_sales_branch_date","lumo_rc_sales_client_date","lumo_rc_products_tenant_date","lumo_rc_clients_tenant_name","lumo_rc_purchases_tenant_date","lumo_rc_serial_product_location","lumo_rc_journal_currency_date","lumo_rc_receivables_open_due","lumo_rc_receivables_tenant_id","lumo_rc_notifications_inbox"];
 const [rows]=await sequelize.query("SELECT indexname,indexdef FROM pg_indexes WHERE schemaname=current_schema() AND indexname IN (:names)",{replacements:{names}});
 expect(rows.map(v=>v.indexname).sort()).toEqual([...names].sort());
 const clientHistory=await request(app).get('/clients/'+ca.id+'/sales?limit=50').set('Authorization','Bearer '+ta);
 expect(clientHistory.status).toBe(200);
 const sales=clientHistory.body.data;expect(sales.every(v=>v.userId===a.id&&v.clientId===ca.id)).toBe(true);
 for(let i=1;i<sales.length;i++){const previous=sales[i-1],next=sales[i];expect(+new Date(previous.createdAt)>=+new Date(next.createdAt)).toBe(true);if(previous.createdAt===next.createdAt)expect(previous.id).toBeGreaterThan(next.id);}
 });
 test('synthetic contention: limited stock, idempotent replay, ledger and register invariants',async()=>{
  const {performance}=require('node:perf_hooks'),fs=require('node:fs');
  const owner=await User.create({nom:'Load fixture',email:'load-fixture@example.com',motDePasse:'TestOnlyPassword123!',isVerified:true,isAdminValidated:true,role:'admin',activeSessions:[{sessionId:'load-session'}],entreprise:{nom:'Load fixture',devise:'CDF'},preferences:{exchangeRate:2500}});
  const auth=generateToken(owner.id,'load-session').accessToken;
  const item=await Product.create({nom:'Load item',prix:10,prixAchat:4,devise:'USD',stock:8,userId:owner.id});
  const replayItem=await Product.create({nom:'Replay item',prix:10,prixAchat:4,devise:'USD',stock:1,userId:owner.id});
  const send=(url,body)=>request(app).post(url).set('Authorization','Bearer '+auth).send(body);
  expect((await send('/cash/open',{openingBalance:100000})).status).toBe(201);
  const measurements=[];
  async function burst(name,count,fn){
   const start=performance.now();
   const rows=await Promise.all(Array.from({length:count},async(_,i)=>{const begun=performance.now();const response=await fn(i);return {status:response.status,ms:performance.now()-begun}}));
   const elapsed=performance.now()-start,sorted=rows.map(v=>v.ms).sort((a,b)=>a-b),pct=p=>Math.round(sorted[Math.max(0,Math.ceil(p*sorted.length)-1)]*100)/100;
   const statuses={};for(const row of rows)statuses[row.status]=(statuses[row.status]||0)+1;
   measurements.push({scenario:name,concurrentRequests:count,elapsedMs:Math.round(elapsed),p50Ms:pct(.5),p95Ms:pct(.95),maxMs:pct(1),statuses});
   return statuses;
  }
  const limited=await burst('same product / oversell prevention',12,i=>send('/sales',payload(item,1,10,{operationId:'load-sale-distinct-'+i})));
  expect(limited).toEqual({201:8,409:4});expect((await item.reload()).stock).toBe(0);
  const duplicate=await burst('same financial operation / replay',12,()=>send('/sales',payload(replayItem,1,10,{operationId:'load-sale-shared-001'})));
  expect(duplicate).toEqual({200:11,201:1});expect((await replayItem.reload()).stock).toBe(0);
  const reads=await burst('mixed protected register reads',24,i=>request(app).get(['/test-products?limit=25','/cash/current','/finance/journal?limit=25'][i%3]).set('Authorization','Bearer '+auth));
  expect(reads).toEqual({200:24});
  expect(await Sale.count({where:{userId:owner.id}})).toBe(9);
  expect(await JournalEntry.count({where:{userId:owner.id,event:'SALE'}})).toBe(9);
  expect(await JournalEntry.count({where:{userId:owner.id,event:'SALE_COST'}})).toBe(9);
  expect(Number(await JournalEntry.sum('amount',{where:{userId:owner.id,event:'SALE'}}))).toBe(225000);
  const session=await CashSession.findOne({where:{userId:owner.id,status:'OPEN',branchKey:0}});
  expect(Number(session.expectedBalance)).toBe(325000);
  const report={commit:process.env.GITHUB_SHA||null,synthetic:true,scope:'isolated PostgreSQL + in-process Express, not production network capacity',measurements,invariants:'passed'};
  console.log('LUMO_PERFORMANCE '+JSON.stringify(report));
  fs.writeFileSync('commercial-performance.json',JSON.stringify(report,null,2));
 },120000);
 test('large legacy analytics fixture: batch boundary, FX, refund exclusion and tenant isolation',async()=>{
 const {performance}=require('node:perf_hooks'),fs=require('node:fs');
 const owner=await User.create({nom:'Stats fixture',email:'stats-volume@example.com',motDePasse:'TestOnlyPassword123!',isVerified:true,isAdminValidated:true,role:'admin',activeSessions:[{sessionId:'stats-volume'}],entreprise:{nom:'Stats fixture',devise:'CDF'},preferences:{exchangeRate:2500}});
 const token=generateToken(owner.id,'stats-volume').accessToken,stamp=new Date(Date.now()-3600000);
 const row=(i,extra={})=>({userId:owner.id,sellerId:owner.id,montantTotal:i%2?25000:10,devise:i%2?'CDF':'USD',tauxChange:2500,statut:'Complétée',profitNet:15000,articles:[{nom:'__proto__',quantite:1,prixAchat:i%2?10000:4,prixUnitaire:i%2?25000:10,deviseProduit:i%2?'CDF':'USD'}],createdAt:stamp,updatedAt:stamp,...extra});
 for(let i=0;i<2400;i+=300)await Sale.bulkCreate(Array.from({length:300},(_,j)=>row(i+j)),{hooks:false});
 await Sale.bulkCreate([row(0,{statut:'Remboursée'}),row(0,{deletedAt:stamp}),row(0,{userId:b.id,sellerId:b.id})],{hooks:false});
 const get=async(path)=>{const start=performance.now(),r=await request(app).get(path).set('Authorization','Bearer '+token);expect(r.status).toBe(200);return {data:r.body.data,ms:Math.round(performance.now()-start)}};
 const dashboard=await get('/stats/dashboard'),chart=await get('/stats/sales-chart?period=7d'),analytics=await get('/stats/analytics?period=7d');
 expect(dashboard.data.summary.totalSales).toBe(2400);expect(dashboard.data.summary.revenue).toBe(60000000);expect(dashboard.data.summary.revenueUSD).toBe(24000);expect(dashboard.data.summary.profitNetEstimation).toBe(36000000);
 expect(chart.data.data.reduce((n,r)=>n+r.totalCommandes,0)).toBe(2400);expect(chart.data.data.reduce((n,r)=>n+r.revenue,0)).toBe(60000000);
 expect(analytics.data.totals).toEqual({revenue:60000000,profit:36000000});expect(analytics.data.topProducts[0]).toEqual({nom:'__proto__',quantite:2400,revenu:60000000});expect(analytics.data.monthlyRevenue.values.reduce((a,b)=>a+b,0)).toBe(60000000);
 expect((await request(app).get('/stats/analytics?period=invalid').set('Authorization','Bearer '+token)).status).toBe(400);
 const report={commit:process.env.GITHUB_SHA||null,syntheticLegacySales:2403,acceptedSales:2400,batchSize:500,measurementsMs:{dashboard:dashboard.ms,chart:chart.ms,analytics:analytics.ms},invariants:'passed',scope:'isolated PostgreSQL; imported legacy fixtures have no journal postings'};
 console.log('LUMO_ANALYTICS_VOLUME '+JSON.stringify(report));fs.writeFileSync('commercial-analytics-volume.json',JSON.stringify(report,null,2));
 },120000);
 test('security regression: original and v1 APIs, account and privilege boundaries, upload validation',async()=>{
 const audit=express();audit.use(express.json());audit.use(require('cookie-parser')());
 const router=express.Router();
 const modules=[['auth','authRoutes'],['products','productRoutes'],['sales','SaleRoutes'],['clients','clientRoutes'],['suppliers','fournisseurRoutes'],['fournisseurs','fournisseurRoutes'],['purchases','purchaseRoutes'],['achats','purchaseRoutes'],['stats','statsRoutes'],['activities','activiteRoutes'],['activites','activiteRoutes'],['ai','aiRoutes'],['superadmin','superadminRoutes'],['notifications','notificationRoutes'],['cash','cashRoutes'],['cash-sessions','cashRoutes'],['finance','financeRoutes'],['workspace','workspaceRoutes'],['inventory','inventoryRoutes'],['repairs','repairRoutes'],['documents','documentRoutes'],['platform/billing','platformBillingRoutes'],['support','supportRoutes'],['backup','backupRoutes'],['subusers','subUserRoutes']];
 for(const [prefix,file] of modules)router.use('/'+prefix,require('../routes/'+file));
 audit.use('/api/v1',router);audit.use('/api',router);
 audit.post('/upload-test',require('../middleware/uploadMiddleware').single('image'),(_req,res)=>res.sendStatus(204));
 audit.use(errorHandler);
 const routes=['auth/profile','products','sales','clients','suppliers','fournisseurs','purchases','achats','stats/dashboard','activities','activites','ai/insights','superadmin/console/overview','notifications/summary','cash/current','cash-sessions/current','finance/journal','workspace/context','workspace/executive','workspace/subscription','repairs','documents','platform/billing/plans','support','backup/history'];
 for(const prefix of ['/api','/api/v1'])for(const endpoint of routes){const res=await request(audit).get(prefix+'/'+endpoint);expect({endpoint:prefix+'/'+endpoint,status:res.status}).toEqual({endpoint:prefix+'/'+endpoint,status:401});}
 const actor=await User.create({nom:'Security reader',email:'security-reader@example.com',motDePasse:'TestOnlyPassword123!',role:'vendeur',parentId:a.id,isVerified:true,isAdminValidated:true,permissions:['products'],activeSessions:[{sessionId:'security-reader-session'}]});
 const token=generateToken(actor.id,'security-reader-session').accessToken;
 for(const endpoint of ['finance/journal','workspace/context','workspace/executive','workspace/subscription','stats/dashboard','platform/billing/plans','superadmin/console/overview','backup/history','ai/insights','repairs','documents','support','sales','clients'])expect((await request(audit).get('/api/'+endpoint).set('Authorization','Bearer '+token)).status).toBe(403);
 expect((await request(audit).get('/api/products').set('Authorization','Bearer '+token)).status).toBe(200);
 await actor.update({isAdminValidated:false},{hooks:false});
 expect((await request(audit).get('/api/products').set('Authorization','Bearer '+token)).status).toBe(403);
 const refresh=generateToken(actor.id,'security-reader-session').refreshToken;
 expect((await request(audit).post('/api/auth/refresh').send({refreshToken:refresh})).status).toBe(403);
 const foreign=await request(audit).get('/api/clients/'+cb.id+'/sales').set('Authorization','Bearer '+ta);expect(foreign.status).toBe(404);
 expect((await request(audit).get('/api/auth/profile').set('Authorization','Bearer '+generateToken(a.id,'test-session').refreshToken)).status).toBe(401);
 const upload=(buffer,name,type)=>request(audit).post('/upload-test').attach('image',buffer,{filename:name,contentType:type});
 expect((await upload(Buffer.from('not an image'),'image.png','image/png')).status).toBe(400);
 expect((await upload(Buffer.from('not an image'),'image.png.exe','image/png')).status).toBe(400);
 expect((await upload(Buffer.alloc(5*1024*1024+1),'large.png','image/png')).status).toBe(400);
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/X1sAAAAASUVORK5CYII=','base64');expect((await upload(png,'pixel.png','image/png')).status).toBe(204);
 console.log('LUMO_SECURITY_REGRESSION '+JSON.stringify({anonymousRoutes:routes.length*2,staffDenied:14,verificationRevocation:'passed',uploadChecks:4,tenantBoundary:'passed'}));
 },120000);
 test('websocket and HTTP authorization reject invalid account and parent state',async()=>{
 const {socketIdentity}=require('../middleware/socketAuth');
 const owner=await User.create({nom:'Socket owner',email:'socket-owner@example.com',motDePasse:'TestOnlyPassword123!',isVerified:true,isAdminValidated:true,role:'admin',activeSessions:[{sessionId:'socket-owner'}]});
 const member=await User.create({nom:'Socket member',email:'socket-member@example.com',motDePasse:'TestOnlyPassword123!',isVerified:true,isAdminValidated:true,role:'vendeur',parentId:owner.id,permissions:['products'],activeSessions:[{sessionId:'socket-member'}]});
 const tokens=generateToken(member.id,'socket-member');
 expect(await socketIdentity(tokens.accessToken)).toEqual({userId:member.id,tenantId:owner.id});
 expect(await socketIdentity(tokens.refreshToken)).toBeNull();expect(await socketIdentity(tokens.accessToken,'https://untrusted.example')).toBeNull();
 await owner.update({isAdminValidated:false},{hooks:false});
 expect(await socketIdentity(tokens.accessToken)).toBeNull();
 expect((await request(app).get('/test-products').set('Authorization','Bearer '+tokens.accessToken)).status).toBe(403);
 expect((await request(app).post('/auth/refresh').set('X-Lumo-Client','1').set('Cookie','refreshToken='+tokens.refreshToken)).status).toBe(403);
 await owner.update({isAdminValidated:true},{hooks:false});
 await member.update({isAdminValidated:false},{hooks:false});expect(await socketIdentity(tokens.accessToken)).toBeNull();
 await member.update({isAdminValidated:true,activeSessions:[]},{hooks:false});expect(await socketIdentity(tokens.accessToken)).toBeNull();
 });
 test('password change requires current credential and revokes other sessions',async()=>{
 const actor=await User.create({nom:'Password fixture',email:'password-change@example.com',motDePasse:'TestOnlyPassword123!',isVerified:true,isAdminValidated:true,role:'admin',activeSessions:[{sessionId:'pwd-current'},{sessionId:'pwd-other'}]});
 const current=generateToken(actor.id,'pwd-current'),other=generateToken(actor.id,'pwd-other');
 const fixture=express();fixture.use(express.json());fixture.put('/profile',protect,require('../controllers/authController').updateProfile);fixture.use(errorHandler);
 const change=body=>request(fixture).put('/profile').set('Authorization','Bearer '+current.accessToken).send(body);
 expect((await change({motDePasse:'NewTestPassword456!'})).status).toBe(400);
 expect((await change({motDePasse:'NewTestPassword456!',currentPassword:'wrong'})).status).toBe(403);
 expect(await (await actor.reload()).matchMotDePasse('TestOnlyPassword123!')).toBe(true);
 expect((await change({motDePasse:'NewTestPassword456!',currentPassword:'TestOnlyPassword123!'})).status).toBe(200);
 await actor.reload();expect(await actor.matchMotDePasse('NewTestPassword456!')).toBe(true);expect(actor.activeSessions.map(v=>v.sessionId)).toEqual(['pwd-current']);
 expect((await request(app).get('/test-products').set('Authorization','Bearer '+other.accessToken)).status).toBe(401);
 expect((await request(app).post('/auth/refresh').set('X-Lumo-Client','1').set('Cookie','refreshToken='+other.refreshToken)).status).toBe(401);
 expect((await request(app).get('/test-products').set('Authorization','Bearer '+current.accessToken)).status).toBe(200);
 });
 test('registration credential size and sale line limits are bounded',async()=>{
 const {validateRegister,validateSale}=require('../middleware/validators');
 const registration={nom:'Fixture',email:'fixture@example.com',entrepriseNom:'Shop',motDePasse:'ValidTest123!',typeActivite:'commerce-general'};
 expect(validateRegister(registration).error).toBeUndefined();
 expect(validateRegister({...registration,motDePasse:'ValidTest123!'+'a'.repeat(70)}).error).toBeDefined();
 expect(validateRegister({...registration,motDePasse:'ValidTest123!'+'é'.repeat(40)}).error).toBeDefined();
 const item={id:pa.id,nom:'Fixture',prix:10,quantite:1};
 const oversized={items:Array.from({length:501},()=>({...item})),montantTotal:5010,methodePaiement:'Cash',devise:'USD'};
 expect(validateSale(oversized).error).toBeDefined();
 const before=await Sale.count({where:{userId:a.id}});
 expect((await post('/sales',oversized)).status).toBe(400);
 expect(await Sale.count({where:{userId:a.id}})).toBe(before);
 });
 test('TOTP enrollment is password confirmed, session bound and cannot replace active factor',async()=>{
 const {authenticator}=require('otplib');
 const actor=await User.create({nom:'MFA fixture',email:'totp-fixture@example.com',motDePasse:'TestOnlyPassword123!',isVerified:true,isAdminValidated:true,role:'admin',activeSessions:[{sessionId:'totp-current'},{sessionId:'totp-other'}]});
 const current=generateToken(actor.id,'totp-current'),other=generateToken(actor.id,'totp-other');
 const fixture=express();fixture.use(express.json());fixture.use('/auth',require('../routes/authRoutes'));fixture.use(errorHandler);
 const send=(endpoint,body,token=current.accessToken)=>request(fixture).post('/auth/2fa/'+endpoint).set('Authorization','Bearer '+token).send(body);
 expect((await request(fixture).get('/auth/2fa/setup').set('Authorization','Bearer '+current.accessToken)).status).toBe(405);
 expect((await send('setup',{})).status).toBe(400);
 expect((await send('setup',{currentPassword:'wrong'})).status).toBe(403);
 const setup=await send('setup',{currentPassword:'TestOnlyPassword123!'});expect(setup.status).toBe(200);
 const code=authenticator.generate(setup.body.secret);
 expect((await send('activate',{code},other.accessToken)).status).toBe(400);
 expect((await send('activate',{code})).status).toBe(200);
 expect((await actor.reload()).twoFactorEnabled).toBe(true);
 expect(actor.activeSessions.map(v=>v.sessionId)).toEqual(['totp-current']);
 expect((await send('setup',{currentPassword:'TestOnlyPassword123!'})).status).toBe(409);
 expect((await send('disable',{motDePasse:'TestOnlyPassword123!'})).status).toBe(403);
 expect((await send('disable',{motDePasse:'TestOnlyPassword123!',code:authenticator.generate(setup.body.secret)})).status).toBe(200);
 expect((await actor.reload()).twoFactorEnabled).toBe(false);
 });
 test('expanded encrypted archive includes new tenant records and excludes other organizations',async()=>{
 const {BudgetCenter,Opportunity,LeaveRequest}=require('../models');
 const archive=require('../utils/backupArchive'),crypto=require('crypto');
 const previous=process.env.LUMO_BACKUP_KEY_HEX;process.env.LUMO_BACKUP_KEY_HEX=crypto.randomBytes(32).toString('hex');
 try{
 const owner=await User.create({nom:'Archive owner',email:'archive-owner@example.com',motDePasse:'TestOnlyPassword123!',role:'admin',isVerified:true,isAdminValidated:true});
 const foreign=await User.create({nom:'Archive other',email:'archive-other@example.com',motDePasse:'TestOnlyPassword123!',role:'admin',isVerified:true,isAdminValidated:true});
 const own=await BudgetCenter.create({userId:owner.id,actorId:owner.id,branchKey:0,department:'Admin',name:'Archive own'});
 await BudgetCenter.create({userId:foreign.id,actorId:foreign.id,branchKey:0,department:'Admin',name:'Archive foreign'});
 const opportunity=await Opportunity.create({userId:owner.id,assigneeId:owner.id,actorId:owner.id,title:'Archive CRM',contactName:'Synthetic',amount:10,currency:'USD',stage:'NEW'});
 const staff=await User.create({nom:'Archive staff',email:'archive-staff@example.com',motDePasse:'TestOnlyPassword123!',role:'vendeur',parentId:owner.id,isVerified:true,isAdminValidated:true});
 const leave=await LeaveRequest.create({userId:owner.id,staffId:staff.id,kind:'ANNUAL',startsOn:'2026-12-01',endsOn:'2026-12-02',note:'Synthetic',status:'PENDING'});
 const output=await archive.create(owner.id),payload=archive.open(output.archive,owner.id);
 expect(payload.data.budgetCenters.map(v=>v.id)).toEqual([own.id]);expect(payload.data.opportunities.map(v=>v.id)).toEqual([opportunity.id]);expect(payload.data.leaveRequests.map(v=>v.id)).toEqual([leave.id]);
 for(const key of ['budgetRevisions','opportunityEvents','salesTargets','leaveEvents','notificationSettings','saasInvoices','saasPayments','saasInvoiceEvents'])expect(Array.isArray(payload.data[key])).toBe(true);
 expect(JSON.stringify(payload.data.subUsers)).not.toContain('motDePasse');
 expect(()=>archive.open({...output.archive,iv:output.archive.iv+'AAAA'},owner.id)).toThrow();
 expect(()=>archive.open(output.archive,foreign.id)).toThrow();
 }finally{if(previous===undefined)delete process.env.LUMO_BACKUP_KEY_HEX;else process.env.LUMO_BACKUP_KEY_HEX=previous;}
 });
 test('R2 backup recovery rehearsal authenticates a downloaded copy from a synthetic shop',async()=>{
  const fs=require('node:fs/promises'),{join}=require('node:path'),{tmpdir}=require('node:os');
  const archive=require('../utils/backupArchive'),{save}=require('../services/backupStorage');
  const {verifyRemoteArchive}=require('../scripts/verify-remote-archive.cjs');
  const previous=process.env.LUMO_BACKUP_KEY_HEX;
  process.env.LUMO_BACKUP_KEY_HEX=require('node:crypto').randomBytes(32).toString('hex');
  const workspace=await fs.mkdtemp(join(tmpdir(),'lumo-recovery-roundtrip-'));
  try{
   const owner=await User.create({nom:'Recette R2',email:'recovery-rehearsal@example.invalid',motDePasse:'TestOnlyPassword123!',
    isVerified:true,isAdminValidated:true,role:'admin',entreprise:{nom:'Boutique fictive',devise:'USD'}});
   await Product.create({nom:'Stock fictif contrôlé',prix:12,prixAchat:5,stock:4,userId:owner.id});
   await Client.create({nom:'Client fictif',userId:owner.id});
   const output=await archive.create(owner.id), name='lumo-'+output.archive.archiveId+'.json';
   const source=join(workspace,name),r2=join(workspace,'r2-copy.json');
   await fs.writeFile(source,output.buffer,{mode:0o600});
   const env={LUMO_BACKUP_STORAGE:'r2',LUMO_VERIFY_REMOTE_ARCHIVE:'true',LUMO_R2_ENDPOINT:'https://'+'1'.repeat(32)+'.r2.cloudflarestorage.com',
    LUMO_R2_BUCKET:'lumo-test-isolated',LUMO_R2_ACCESS_KEY_ID:'fixture',LUMO_R2_SECRET_ACCESS_KEY:'fixture'};
   // The local store stands in for R2; no cloud credentials are used.
   const result=await save(source,name,owner.id,output.digest,{
    env,
    uploadR2:async(_opts,key,buffer,digest)=>{
     expect(key).toBe('backups/'+owner.id+'/'+name);expect(digest).toBe(output.digest);
     await fs.writeFile(r2,buffer,{mode:0o600});return true;
    },
   });
   expect(result).toEqual({status:'STORED',failure:null});
   const args={ownerId:owner.id,archiveId:output.archive.archiveId,sha256:output.digest};
   const deps={env,r2:async(_config,key)=>{expect(key).toBe('backups/'+owner.id+'/'+name);return fs.readFile(r2);}};
   const report=await verifyRemoteArchive(args,deps);
   expect(report).toMatchObject({ok:true,code:'R2_ARCHIVE_VERIFIED',archiveId:output.archive.archiveId,counts:{products:1,clients:1},databaseRestored:false});
   expect(report.counts).toEqual(output.counts);
   expect((await verifyRemoteArchive({...args,sha256:'0'.repeat(64)},deps)).ok).toBe(false);
   await fs.writeFile(r2,Buffer.from('copy altered'));
   expect((await verifyRemoteArchive(args,deps)).copy.status).toBe('HASH_MISMATCH');
   expect(await Product.count({where:{userId:owner.id}})).toBe(1);
  } finally {
   await fs.rm(workspace,{recursive:true,force:true});
   if(previous===undefined)delete process.env.LUMO_BACKUP_KEY_HEX;else process.env.LUMO_BACKUP_KEY_HEX=previous;
  }
 });
 test('backup key rotation preserves old archives and authenticates key identifiers',async()=>{
 const archive=require('../utils/backupArchive'),crypto=require('crypto');
 const names=['LUMO_BACKUP_KEY_HEX','LUMO_BACKUP_KEYS_JSON','LUMO_BACKUP_ACTIVE_KEY_ID'],prior=Object.fromEntries(names.map(n=>[n,process.env[n]]));
 const legacy=crypto.randomBytes(32).toString('hex'),k1=crypto.randomBytes(32).toString('hex'),k2=crypto.randomBytes(32).toString('hex');
 try{
 delete process.env.LUMO_BACKUP_KEYS_JSON;delete process.env.LUMO_BACKUP_ACTIVE_KEY_ID;process.env.LUMO_BACKUP_KEY_HEX=legacy;
 const payload={version:2,ownerId:a.id,archiveId:crypto.randomUUID(),data:{products:[]}};
 const old=archive.seal(payload);expect(old.keyId).toBeUndefined();
 process.env.LUMO_BACKUP_KEYS_JSON=JSON.stringify({k1});process.env.LUMO_BACKUP_ACTIVE_KEY_ID='k1';
 const first=archive.seal(payload);expect(first.keyId).toBe('k1');expect(archive.open(old,a.id)).toEqual(payload);
 process.env.LUMO_BACKUP_KEYS_JSON=JSON.stringify({k1,k2});process.env.LUMO_BACKUP_ACTIVE_KEY_ID='k2';
 const next=archive.seal(payload);expect(next.keyId).toBe('k2');expect(archive.open(first,a.id)).toEqual(payload);expect(archive.open(next,a.id)).toEqual(payload);expect(archive.open(old,a.id)).toEqual(payload);
 expect(()=>archive.open({...first,keyId:'k2'},a.id)).toThrow();expect(()=>archive.open({...first,keyId:'unknown'},a.id)).toThrow();expect(()=>archive.open(next,b.id)).toThrow();
 const unlabelled={...next};delete unlabelled.keyId;expect(()=>archive.open(unlabelled,a.id)).toThrow();
 process.env.LUMO_BACKUP_KEYS_JSON=JSON.stringify({k2});expect(()=>archive.open(first,a.id)).toThrow();expect(archive.open(next,a.id)).toEqual(payload);
 process.env.LUMO_BACKUP_ACTIVE_KEY_ID='missing';expect(archive.ready()).toBe(false);expect(()=>archive.seal(payload)).toThrow();
 }finally{for(const n of names){if(prior[n]===undefined)delete process.env[n];else process.env[n]=prior[n]}}
 });
 test('checkout families keep catalog references and sale stock completely independent',async()=>{
  const ctrl=require('../controllers/productController');
  app.post('/sku-rehearsal',protect,checkPermission('products.add'),ctrl.createProduct);
  app.put('/sku-rehearsal/:id',protect,checkPermission('products.edit'),ctrl.updateProduct);
  const A={nom:'Pavilion 3 Go Intel',prix:180,stock:4,devise:'USD',categorie:'Informatique',codeBarre:'000986310',
    metadata:{posFamilyName:' HP  Pavilion 7 ',warranty:'fixture'},variantes:[]};
  const B={...A,nom:'Pavilion 8 Go GTX 1650',prix:260,stock:1,codeBarre:'000986320',metadata:{posFamilyName:'HP Pavilion 7'}};
  const first=await post('/sku-rehearsal',A),second=await post('/sku-rehearsal',B);
  expect([first.status,second.status]).toEqual([201,201]);
  const x=first.body.data,y=second.body.data;
  expect(x.id).not.toBe(y.id);
  expect(x.metadata).toEqual({posFamilyName:'HP Pavilion 7',warranty:'fixture'});
  expect(y.codeBarre).toBe('000986320');
  expect((await post('/sku-rehearsal',{...B,codeBarre:'000986330',metadata:{posFamilyName:77}})).status).toBe(400);
  await post('/cash/open',{openingBalance:100000});
  const saleA=await post('/sales',payload(x,1,180)), saleB=await post('/sales',payload(y,1,260));
  expect([saleA.status,saleB.status]).toEqual([201,201]);
  const afterA=await Product.findByPk(x.id),afterB=await Product.findByPk(y.id);
  expect([Number(afterA.stock),Number(afterB.stock)]).toEqual([3,0]);
  const rowB=await Sale.findByPk(saleB.body.data.id);
  expect(Number(rowB.montantTotal)).toBe(260);
  expect(rowB.articles[0]).toMatchObject({id:y.id,nom:B.nom});
  expect((await post('/sales',payload(y,1,260))).status).toBe(409);
  const unlinked=await put('/sku-rehearsal/'+x.id,{nom:A.nom,prix:A.prix,categorie:A.categorie,metadata:{posFamilyName:'',warranty:'fixture'}});
  expect(unlinked.status).toBe(200);
  expect(unlinked.body).toMatchObject({id:x.id,codeBarre:A.codeBarre,stock:3,metadata:{posFamilyName:'',warranty:'fixture'}});
 });
 test('POS variant selection persists a catalog-verified snapshot and rejects a stale choice without stock change',async()=>{
  const owner=await User.create({nom:'Recette configuration',email:'variant-rehearsal@example.com',motDePasse:'TestOnlyPassword123!',role:'admin',isVerified:true,isAdminValidated:true,activeSessions:[{sessionId:'variant-flow'}],entreprise:{nom:'Recette configuration',devise:'CDF'},preferences:{exchangeRate:2500}});
  const auth='Bearer '+generateToken(owner.id,'variant-flow').accessToken;
  const send=(url,body)=>request(app).post(url).set('Authorization',auth).send(body);
  const item=await Product.create({nom:'HP Pavilion 7',prix:10,prixAchat:4,devise:'USD',stock:3,userId:owner.id,metadata:{posVariantMode:'options'},variantes:[{nom:'RAM',valeur:'3 Go, 8 Go'},{nom:'CPU',valeur:'Core i5'},{nom:'GPU',valeur:'Intel UHD'}]});
  expect((await send('/cash/open',{openingBalance:100000})).status).toBe(201);
  const line={id:item.id,nom:item.nom,prix:10,quantite:1,metadata:{RAM:'16 Go'}};
  const base=payload(item,1,10);
  expect((await send('/sales',{...base,items:[{...line,selectedVariantes:[{nom:'RAM',valeur:'16 Go'},{nom:'CPU',valeur:'Core i5'},{nom:'GPU',valeur:'Intel UHD'}]}]})).status).toBe(409);
  expect(Number((await item.reload()).stock)).toBe(3);
  const response=await send('/sales',{...base,items:[{...line,selectedVariantes:[{nom:'RAM',valeur:'3 Go'},{nom:'CPU',valeur:'Core i5'},{nom:'GPU',valeur:'Intel UHD'}]}]});
  expect(response.status).toBe(201);
  const sale=await Sale.findByPk(response.body.data.id);
  expect(sale.articles[0]).toMatchObject({nomAffiche:'HP Pavilion 7',metadata:{RAM:'3 Go',CPU:'Core i5',GPU:'Intel UHD'}});
  expect(Number((await item.reload()).stock)).toBe(2);
 });

 test('saved configuration stays on sale and commercial invoice after the catalogue changes',async()=>{
  const owner=await User.create({nom:'Fictitious document shop',email:'saved-config-doc@example.invalid',motDePasse:'TestOnlyPassword123!',role:'admin',isVerified:true,isAdminValidated:true,activeSessions:[{sessionId:'saved-config-flow'}],entreprise:{nom:'Fictitious document shop',devise:'CDF'},preferences:{exchangeRate:2500}});
  const auth='Bearer '+generateToken(owner.id,'saved-config-flow').accessToken;
  const send=(url,body)=>request(app).post(url).set('Authorization',auth).send(body);
  const savedSpecs='RAM 8 Go · Core i5 · Intel UHD',otherSpecs='RAM 16 Go · Core i7 · GTX';
  const item=await Product.create({nom:'Portable exemple',prix:10,prixAchat:4,devise:'USD',stock:3,userId:owner.id,
   variantes:[{nom:'Standard',valeur:savedSpecs},{nom:'Plus',valeur:otherSpecs}]});
  expect((await send('/cash/open',{openingBalance:100000})).status).toBe(201);
  const line={id:item.id,nom:item.nom,prix:10,quantite:1};
  const base=payload(item,1,10);
  const invalid=await send('/sales',{...base,items:[{...line,selectedVariantes:[{nom:'Standard',valeur:otherSpecs}]}]});
  expect(invalid.status).toBe(409);expect(Number((await item.reload()).stock)).toBe(3);
  const response=await send('/sales',{...base,items:[{...line,nomAffiche:'Portable provisoire',selectedVariantes:[{nom:'Standard',valeur:savedSpecs}]}]});
  expect(response.status).toBe(201);
  expect(response.body.data.articles[0]).toMatchObject({nomAffiche:'Portable exemple - Standard',metadata:{Standard:savedSpecs}});
  await item.update({nom:'Portable renommé',variantes:[{nom:'Standard',valeur:'RAM 32 Go'}]});
  const doc=await send('/documents/issue',{type:'INVOICE',saleId:response.body.data.id,operationId:'variant-doc-example-001'});
  expect(doc.status).toBe(201);
  expect(doc.body.data.lines[0]).toMatchObject({name:'Portable exemple - Standard',metadata:{Standard:savedSpecs},unitPrice:10,quantity:1});
  expect(Number((await item.reload()).stock)).toBe(2);
 });
 test('commercial retail rehearsal reconciles purchase, stock, CDF and USD sale, refund, reports and cash close',async()=>{
  const {StockMovement}=require('../models');
  const owner=await User.create({
   nom:'Boutique recette complète',email:'retail-rehearsal@example.com',motDePasse:'TestOnlyPassword123!',role:'admin',
   isVerified:true,isAdminValidated:true,activeSessions:[{sessionId:'retail-flow'}],
   entreprise:{nom:'Boutique recette complète',devise:'CDF'},preferences:{exchangeRate:2500},
  });
  const auth='Bearer '+generateToken(owner.id,'retail-flow').accessToken;
  const send=(verb,path,body)=>request(app)[verb](path).set('Authorization',auth).send(body);
  const ok=async(verb,path,status,body)=>{
   const res=await send(verb,path,body);
   if(res.status!==status)throw Error(verb+' '+path+' expected '+status+', got '+res.status+': '+JSON.stringify(res.body).slice(0,500));
   return res.body;
  };
  const get=path=>ok('get',path,200);
  const item=await Product.create({nom:'Cahier de recette',prix:10,prixAchat:4,devise:'USD',stock:0,userId:owner.id});
  const stock=async()=>Number((await item.reload()).stock);
  const currentCash=async()=>Number((await get('/cash/current')).expectedBalance);
  const session=(await ok('post','/cash/open',201,{openingBalance:100000})).data;
  expect(await currentCash()).toBe(100000);

  const order=(await ok('post','/purchases',201,{
   numeroFacture:'DEMO-RETAIL-01',statut:'En attente',devise:'USD',montantTotal:16,operationId:'retail-order-0001',
   articles:[{id:item.id,nom:item.nom,quantite:4,prixAchat:4}],
  })).data;
  expect(await stock()).toBe(0);expect(await currentCash()).toBe(100000);
  const orderPath='/purchases/'+order.id;
  await ok('put',orderPath,200,{statut:'Reçu'});await ok('put',orderPath,200,{statut:'Reçu'});
  expect(await stock()).toBe(4);expect(await currentCash()).toBe(100000);
  await ok('put',orderPath,200,{statut:'Payé'});await ok('put',orderPath,200,{statut:'Payé'});
  expect(await stock()).toBe(4);expect(await currentCash()).toBe(60000);

  const paidCDF=payload(item,1,25000,{devise:'CDF',montantRecu:30000,operationId:'retail-sale-cdf-001'});
  const paidUSD=payload(item,1,10,{devise:'USD',montantRecu:10.75,operationId:'retail-sale-usd-001'});
  await ok('post','/sales',400,{...paidCDF,montantRecu:24999,operationId:'retail-tender-short-001'});
  await ok('post','/sales',400,{...paidCDF,montantRecu:30000.5,operationId:'retail-tender-franc-001'});
  await ok('post','/sales',400,{...paidUSD,montantRecu:10.755,operationId:'retail-tender-cent-001'});
  expect(await stock()).toBe(4);expect(await currentCash()).toBe(60000);
  const kept=(await ok('post','/sales',201,paidCDF)).data;
  const reversed=(await ok('post','/sales',201,paidUSD)).data;
  expect(Number(kept.montantRecu)).toBe(30000);
  expect(Number(reversed.montantRecu)).toBe(10.75);
  expect((await ok('post','/sales',200,paidUSD)).data.id).toBe(reversed.id);
  expect(await stock()).toBe(2);expect(await currentCash()).toBe(110000);
  expect((await get('/stats/dashboard')).data.summary).toMatchObject({totalSales:2,revenue:50000,revenueUSD:20});

  // Change only the simulated current rate: both the refund and the report use original amounts.
  await owner.update({preferences:{exchangeRate:2600}});
  const refund='/sales/'+reversed.id+'/refund';
  await ok('post',refund,200,{});await ok('post',refund,409,{});
  expect(await stock()).toBe(3);expect(await currentCash()).toBe(85000);
  expect((await get('/stats/dashboard')).data.summary).toMatchObject({totalSales:1,revenue:25000,revenueUSD:10});

  const current=(await ok('post','/cash/close',200,{sessionId:session.id,branchKey:0,closingBalance:85000}));
  expect(current.status).toBe('CLOSED');expect(Number(current.closingBalance)).toBe(85000);
  expect(Number(current.expectedBalance)).toBe(85000);
  expect(await get('/cash/current')).toBeNull();
  await ok('post','/sales/'+kept.id+'/refund',409,{});
  expect(await stock()).toBe(3);
  const day=new Date(current.closingTime).toISOString().slice(0,10);
  const range='?from='+day+'&to='+day;
  const [income,flow]=await Promise.all([get('/finance/income-statement'+range),get('/finance/cash-flow'+range)]);
  const cdf=income.data.rows.find(x=>x.currency==='CDF');
  expect([Number(cdf.revenue),Number(cdf.costOfGoods),Number(cdf.recordedResult)]).toEqual([25000,10000,15000]);
  const net=flow.data.rows.filter(x=>x.currency==='CDF').reduce((sum,x)=>sum+Number(x.inflow)-Number(x.outflow),0);
  expect(Number(current.openingBalance)+net).toBe(Number(current.closingBalance));


  const journal=(await get('/finance/journal?limit=100')).data.rows;
  const entry=(event,ref)=>journal.filter(j=>j.event===event&&j.reference===String(ref));
  for(const [event,ref,debitAccount,creditAccount,amount] of [
   ['PURCHASE_RECEIPT',order.id,'INVENTORY','PAYABLE',40000],
   ['PURCHASE_PAYMENT',order.id,'PAYABLE','CASH',40000],
   ['SALE',kept.id,'CASH','REVENUE',25000],
   ['SALE',reversed.id,'CASH','REVENUE',25000],
   ['REFUND_SALE',reversed.id,'REVENUE','CASH',25000],
   ['REFUND_SALE_COST',reversed.id,'INVENTORY','COST_OF_GOODS',10000],
  ]){
   const rows=entry(event,ref);expect(rows).toHaveLength(1);
   expect(rows[0]).toMatchObject({debitAccount,creditAccount,currency:'CDF'});
   expect(Number(rows[0].amount)).toBe(amount);
  }
  const movements=await StockMovement.findAll({where:{userId:owner.id,productId:item.id},order:[['id','ASC']]});
  expect(movements.map(x=>[x.ancienStock,x.nouveauStock])).toEqual([[0,4],[4,3],[3,2],[2,3]]);
  expect(await request(app).get('/finance/journal?reference='+reversed.id).set('Authorization','Bearer '+ta)
    .then(r=>r.body.data.rows.some(row=>row.userId===owner.id))).toBe(false);
 });
 test('late cash refund uses the live till, historical journal, owner confirmation and once-only stock return',async()=>{
  const {Activite}=require('../models');
  async function account(email,role,parentId,sessionId,permissions=[]){
   const row=await User.create({nom:'Refund fixture',email,motDePasse:'TestOnlyPassword123!',role,parentId,permissions,
    isVerified:true,isAdminValidated:true,activeSessions:[{sessionId}],entreprise:{nom:'Remboursement démo',devise:'CDF'},preferences:{exchangeRate:2500}});
   return {row,auth:'Bearer '+generateToken(row.id,sessionId).accessToken};
  }
  const owner=await account('refund-closed-owner@example.com','admin',null,'refund-closed-owner');
  const staff=await account('refund-closed-staff@example.com','caissier',owner.row.id,'refund-closed-staff',['sales.refund']);
  const send=(path,body,auth=owner.auth)=>request(app).post(path).set('Authorization',auth).send(body);
  const item=await Product.create({nom:'Remboursement démo',prix:10,prixAchat:4,devise:'USD',stock:2,userId:owner.row.id});
  const initial=await send('/cash/open',{openingBalance:100000});
  expect(initial.status).toBe(201);
  const origin=initial.body.data.id;
  const sold=await send('/sales',payload(item,1,10,{operationId:'closed-refund-sale-01'}));
  expect(sold.status).toBe(201);
  const saleId=sold.body.data.id,path='/sales/'+saleId+'/refund';
  expect((await send('/cash/close',{sessionId:origin,closingBalance:125000})).status).toBe(200);
  const fixed=(await CashSession.findByPk(origin)).toJSON();
  await owner.row.update({preferences:{exchangeRate:2600}});
  const input={confirmLateRefund:true,reason:'Retour client et espèces remises',operationId:'closed-refund-run-01'};
  expect((await send(path,input)).status).toBe(409); // No till is open.
  const branch=await send('/workspace/branches',{name:'Autre caisse de recette',code:'REFUND-OTHER'});
  expect(branch.status).toBe(201);
  const wrongBranch=await send('/cash/open',{openingBalance:70000,branchKey:branch.body.data.id});
  expect(wrongBranch.status).toBe(201);
  expect((await send(path,input)).status).toBe(409);
  expect(Number((await CashSession.findByPk(wrongBranch.body.data.id)).expectedBalance)).toBe(70000);

  const small=await send('/cash/open',{openingBalance:1000});
  expect(small.status).toBe(201);expect((await send(path,input)).status).toBe(409); // Not enough cash.
  expect((await send('/cash/close',{sessionId:small.body.data.id,closingBalance:1000})).status).toBe(200);
  const current=await send('/cash/open',{openingBalance:60000});
  expect(current.status).toBe(201);
  expect((await send(path,{})).status).toBe(409);
  expect((await send(path,{...input,reason:'  '})).status).toBe(400);
  expect((await send(path,input,staff.auth)).status).toBe(403);
  expect(Number((await item.reload()).stock)).toBe(1);
  const replies=await Promise.all([send(path,input),send(path,input)]);
  expect(replies.map(r=>r.status)).toEqual([200,200]);
  expect((await send(path,{...input,reason:'Motif différent'})).status).toBe(409);
  expect((await send(path,{...input,operationId:'closed-refund-run-02'})).status).toBe(409);
  expect(Number((await item.reload()).stock)).toBe(2);
  const opened=await CashSession.findByPk(current.body.data.id);
  expect(opened.toJSON()).toMatchObject({totalSales:'0.00',totalExpenses:'25000.00',expectedBalance:'35000.00'});
  expect((await CashSession.findByPk(origin)).toJSON()).toEqual(fixed);
  const journal=await JournalEntry.findAll({where:{userId:owner.row.id,event:'REFUND_SALE',reference:String(saleId)}});
  expect(journal).toHaveLength(1);expect(journal[0].toJSON()).toMatchObject({amount:'25000.00',currency:'CDF',cashSessionId:opened.id,debitAccount:'REVENUE',creditAccount:'CASH'});
  expect(await Activite.count({where:{shopId:owner.row.id,type:'REMBOURSEMENT'}})).toBe(1);
  const audit=await Activite.findOne({where:{shopId:owner.row.id,type:'REMBOURSEMENT'}});
  expect(audit.description).toContain('caisse #'+origin+' → caisse #'+opened.id+' · '+input.reason);
  expect((await send('/cash/close',{sessionId:opened.id,closingBalance:35000})).status).toBe(200);
 });
 test('revoked session denied',async()=>{
  const token=generateToken(b.id,'revoked').accessToken;
  const res=await request(app).get('/cash/current').set('Authorization','Bearer '+token);
  expect(res.status).toBe(401);
 });
 test('A supplier created from Purchases returns its id and is reusable in a pending purchase',async()=>{
  const nom='Fournisseur recette factures';
  const result=await post('/fournisseurs',{nom,entreprise:nom,categorie:'Importé via Achat'});
  expect(result.status).toBe(201);
  const id=result.body.data.id;
  expect(Number.isInteger(id)).toBe(true);
  const {Activite,Fournisseur}=require('../models');
  expect(await Activite.count({where:{shopId:a.id,type:'FOURNISSEUR',description:'Nouveau fournisseur: '+nom}})).toBe(1);
  const purchase=await post('/purchases',{fournisseurId:id,numeroFacture:'000071',montantTotal:4,devise:'USD',statut:'En attente',expectedExchangeRate:2500,
     articles:[{id:pa.id,nom:pa.nom,quantite:1,prixAchat:4}]});
  expect(purchase.status).toBe(201);
  expect(purchase.body.data).toMatchObject({fournisseurId:id,numeroFacture:'000071',devise:'USD',statut:'En attente'});
  expect((await put('/fournisseurs/'+id,{nom:nom+' corrigé'})).status).toBe(200);
  const disposable=await post('/fournisseurs',{nom:'Fournisseur jetable recette'});
  expect(disposable.status).toBe(201);
  expect((await request(app).delete('/fournisseurs/'+disposable.body.data.id).set('Authorization','Bearer '+ta)).status).toBe(200);
  expect(await Fournisseur.count({where:{id:disposable.body.data.id,userId:a.id}})).toBe(0);
 });

 test('business type is chosen at creation, immutable, and only Bar owners can operate Bar',async()=>{
  const modules=require('../utils/workspaceModules');
  const {BarTable}=require('../models');
  const make=(tag,typeActivite)=>User.create({nom:tag,email:tag+'@example.com',motDePasse:'TestOnlyPassword123!',isVerified:true,isAdminValidated:true,role:'admin',typeActivite,activeSessions:[{sessionId:'sector-session'}],entreprise:{nom:tag,devise:'CDF'},preferences:{}});
  const general=await make('sector-general-qa','commerce-general'),bar=await make('sector-bar-qa','bar');
  const ga=generateToken(general.id,'sector-session').accessToken,ba=generateToken(bar.id,'sector-session').accessToken;
  await sequelize.transaction(t=>modules.initialize(general.id,t,general.typeActivite));
  await sequelize.transaction(t=>modules.initialize(bar.id,t,bar.typeActivite));
  expect((await request(app).get('/bar').set('Authorization','Bearer '+ga)).status).toBe(403);
  expect((await request(app).post('/bar/tables').set('Authorization','Bearer '+ga).send({name:'Forbidden',zone:'Z',capacity:2})).status).toBe(403);
  expect((await request(app).get('/bar').set('Authorization','Bearer '+ba)).status).toBe(200);
  expect((await request(app).post('/bar/tables').set('Authorization','Bearer '+ba).send({name:'Sector QA',zone:'Z',capacity:2})).status).toBe(201);
  expect((await modules.read(bar)).enabled).toContain('pos');
  expect((await modules.change(bar.id,{id:'pos',enabled:false,revision:1})).error).toBe('MODULE_SECTOR_REQUIRED');
  const {validateRegister}=require('../middleware/validators');
  const body={nom:'Fixture',email:'fixture@example.com',entrepriseNom:'Shop',motDePasse:'ValidTest123!'};
  expect(validateRegister(body).error).toBeDefined();expect(validateRegister({...body,typeActivite:'bar'}).error).toBeUndefined();
  expect((await request(app).put('/auth/profile').set('Authorization','Bearer '+ga).send({typeActivite:'bar'})).status).toBe(409);
  await expect(sequelize.query(`UPDATE "Users" SET "typeActivite"='bar' WHERE id=:id`,{replacements:{id:general.id}})).rejects.toThrow();
  expect((await general.reload()).typeActivite).toBe('commerce-general');
  // Simulate historical optional Bar data from the previous system without changing its owner.
  await BarTable.create({userId:general.id,name:'Ancienne table',zone:'Archive',capacity:2});
  const archive=await request(app).get('/bar/archive').set('Authorization','Bearer '+ga);
  expect(archive.status).toBe(200);expect(archive.body.data.tables.map(x=>x.name)).toEqual(['Ancienne table']);
  expect((await request(app).get('/auth/profile').set('Authorization','Bearer '+ga)).body.user.legacyBarArchive).toBe(true);
 });
 test('bar service consumes stock once; payment, cancellation and refund never restock consumed items',async()=>{
  const {BarTicket,BarEvent,BarTable}=require('../models');
  const modules=require('../utils/workspaceModules');
  const make=async(tag)=>User.create({nom:tag,email:tag+'@example.invalid',motDePasse:'TestOnlyPassword123!',isVerified:true,isAdminValidated:true,role:'admin',typeActivite:'bar',activeSessions:[{sessionId:'bar-session'}],entreprise:{nom:tag,devise:'CDF'},preferences:{exchangeRate:2500}});
  const owner=await make('bar-qa-owner'),other=await make('bar-qa-other');
  const auth=generateToken(owner.id,'bar-session').accessToken,otherAuth=generateToken(other.id,'bar-session').accessToken;
  const call=(method,url,body,token=auth)=>{const r=request(app)[method](url).set('Authorization','Bearer '+token);return body===undefined?r:r.send(body);};
  expect((await call('get','/bar')).status).toBe(200);
  for(const u of [owner,other]){expect((await modules.change(u.id,{id:'bar',enabled:true,revision:0})).error).toBe('INVALID_MODULE');}
  const item=await Product.create({nom:'Jus fictif',prix:3000,prixAchat:1000,devise:'CDF',stock:4,userId:owner.id});
  const table=await call('post','/bar/tables',{name:'T1',zone:'Terrasse',capacity:4});
  expect(table.status).toBe(201);
  const tableId=table.body.data.id;
  expect((await call('post','/bar/tickets',{tableId,lines:[]},otherAuth)).status).toBe(404);
  expect((await call('get','/bar',undefined,otherAuth)).body.data.tables).toEqual([]);
  const open=await call('post','/bar/tickets',{tableId,lines:[{productId:item.id,quantity:2}]});
  expect(open.status).toBe(201);
  const t=open.body.data;
  expect(Number(t.total)).toBe(6000);
  expect((await call('post','/bar/tickets',{tableId,lines:[]})).status).toBe(409);
  expect((await call('put','/bar/tickets/'+t.id,{revision:0,lines:[]})).status).toBe(409);
  expect((await call('put','/bar/tickets/'+t.id,{revision:t.revision,lines:[{productId:pb.id,quantity:1}]})).status).toBe(404);
  expect((await modules.change(owner.id,{id:'bar',enabled:false,revision:1})).error).toBe('INVALID_MODULE');
  expect(Number((await item.reload()).stock)).toBe(4);
  const opened=await call('post','/cash/open',{openingBalance:10000});
  expect(opened.status).toBe(201);
  const saleBody={items:[{id:item.id,nom:item.nom,prix:3000,quantite:2}],montantTotal:6000,devise:'CDF',methodePaiement:'Espèces',montantRecu:6000,barTicketId:t.id,barRevision:t.revision,operationId:'bar-checkout-fixture-01'};
  expect((await call('post','/sales',saleBody)).status).toBe(409);
  expect(Number((await item.reload()).stock)).toBe(4);
  const serve={revision:t.revision,operationId:'bar-service-fixture-01'};
  expect((await call('post','/bar/tickets/'+t.id+'/serve',serve,otherAuth)).status).toBe(404);
  const served=await Promise.all([call('post','/bar/tickets/'+t.id+'/serve',serve),call('post','/bar/tickets/'+t.id+'/serve',serve)]);
  expect(served.map(r=>r.status).sort()).toEqual([200,201]);
  const service=served.find(r=>r.status===201).body.data;
  expect(service.servedAt).toBeTruthy();expect(service.serviceSnapshot.cost).toBe(2000);
  expect(Number((await item.reload()).stock)).toBe(2);
  expect(await Sale.count({where:{userId:owner.id}})).toBe(0);
  expect(Number((await CashSession.findOne({where:{userId:owner.id,status:'OPEN'}})).expectedBalance)).toBe(10000);
  expect(await JournalEntry.count({where:{userId:owner.id,event:'BAR_SERVICE_COST',reference:String(t.id)}})).toBe(1);
  expect((await call('put','/bar/tickets/'+t.id,{revision:service.revision,lines:[]})).status).toBe(409);
  await item.update({prix:3500,prixAchat:1500}); // historical service fixes price and cost
  saleBody.barRevision=service.revision;
  expect((await call('post','/sales',{...saleBody,montantTotal:3000})).status).toBe(409);
  expect(Number((await item.reload()).stock)).toBe(2);
  const result=await Promise.all([call('post','/sales',saleBody),call('post','/sales',saleBody)]);
  expect(result.map(r=>r.status).sort()).toEqual([200,201]);
  const saleId=result.find(r=>r.status===201).body.data.id;
  expect(await Sale.count({where:{userId:owner.id}})).toBe(1);
  const settled=await BarTicket.findByPk(t.id);
  expect(settled.status).toBe('PAID');expect(Number(settled.saleId)).toBe(Number(saleId));
  expect(await BarEvent.count({where:{userId:owner.id,ticketId:t.id}})).toBe(3);
  expect(Number((await item.reload()).stock)).toBe(2);
  expect(Number((await CashSession.findOne({where:{userId:owner.id,status:'OPEN'}})).expectedBalance)).toBe(16000);
  expect(await JournalEntry.count({where:{userId:owner.id,event:'SALE',reference:String(saleId)}})).toBe(1);
  expect((await call('post','/sales',{...saleBody,operationId:'bar-checkout-fixture-02'})).status).toBe(409);
  const second=await call('post','/bar/tickets',{tableId,lines:[]});
  expect(second.status).toBe(201);
  expect((await call('post','/bar/tickets/'+second.body.data.id+'/cancel',{revision:1,reason:'Brouillon fictif'})).status).toBe(200);
  expect(await Sale.count({where:{userId:owner.id}})).toBe(1);
  expect((await call('get','/bar/tickets/'+t.id,undefined,otherAuth)).status).toBe(404);
  expect(await BarTable.count({where:{userId:other.id}})).toBe(0);
  expect(await JournalEntry.count({where:{userId:owner.id,event:'SALE_COST',reference:String(saleId)}})).toBe(0);
  expect(Number((await Sale.findByPk(saleId)).articles[0].prixAchat)).toBe(1000);
  expect((await call('post','/sales/'+saleId+'/refund',{reason:'Boisson consommée',operationId:'bar-refund-fixture-01'})).status).toBe(409);
  expect((await call('post','/sales/'+saleId+'/refund',{reason:'Boisson consommée',operationId:'bar-refund-fixture-01',confirmConsumedRefund:true})).status).toBe(200);
  expect(Number((await item.reload()).stock)).toBe(2);
  expect(Number((await CashSession.findOne({where:{userId:owner.id,status:'OPEN'}})).expectedBalance)).toBe(10000);
  expect(await JournalEntry.count({where:{userId:owner.id,event:'REFUND_SALE_COST',reference:String(saleId)}})).toBe(0);
  const third=await call('post','/bar/tickets',{tableId,lines:[{productId:item.id,quantity:3}]});
  expect(third.status).toBe(201);
  expect((await call('post','/bar/tickets/'+third.body.data.id+'/serve',{revision:1,operationId:'bar-service-fixture-02'})).status).toBe(409);
  expect(Number((await item.reload()).stock)).toBe(2);
  const edited=await call('put','/bar/tickets/'+third.body.data.id,{revision:1,lines:[{productId:item.id,quantity:1}]});
  expect(edited.status).toBe(200);
  const servedThird=await call('post','/bar/tickets/'+third.body.data.id+'/serve',{revision:edited.body.data.revision,operationId:'bar-service-fixture-03'});
  expect(servedThird.status).toBe(201);expect(Number((await item.reload()).stock)).toBe(1);
  const cancel={revision:servedThird.body.data.revision,reason:'Offert après service'};
  expect((await call('post','/bar/tickets/'+third.body.data.id+'/cancel',cancel)).status).toBe(409);
  expect((await call('post','/bar/tickets/'+third.body.data.id+'/cancel',{...cancel,confirmLoss:true})).status).toBe(200);
  expect(Number((await item.reload()).stock)).toBe(1);
  const loss=await JournalEntry.findOne({where:{userId:owner.id,event:'BAR_SERVICE_LOSS',reference:String(third.body.data.id)}});
  expect(Number(loss.amount)).toBe(1500);expect(loss.debitAccount).toBe('INVENTORY_LOSS');
  expect(await Sale.count({where:{userId:owner.id}})).toBe(1);
 });

 test('bar opens sealed stock exactly once and tracks liquid loss at cumulative historical cost',async()=>{
  const {BarBottle,BarLiquidMovement}=require('../models');
  const modules=require('../utils/workspaceModules');
  const make=async(tag)=>User.create({nom:tag,email:tag+'@example.invalid',motDePasse:'TestOnlyPassword123!',isVerified:true,isAdminValidated:true,role:'admin',typeActivite:'bar',activeSessions:[{sessionId:'liquid-session'}],entreprise:{nom:tag,devise:'USD'},preferences:{exchangeRate:2500}});
  const owner=await make('liquid-qa-owner'),other=await make('liquid-qa-other');
  const auth=generateToken(owner.id,'liquid-session').accessToken,foreign=generateToken(other.id,'liquid-session').accessToken;
  const call=(method,url,body,token=auth)=>{const r=request(app)[method](url).set('Authorization','Bearer '+token);return body===undefined?r:r.send(body);};
  for(const u of [owner,other])expect((await modules.change(u.id,{id:'bar',enabled:true,revision:0})).error).toBe('INVALID_MODULE');
  const item=await Product.create({nom:'Bouteille fictive 750',prix:15,prixAchat:10.01,devise:'USD',stock:2,userId:owner.id,metadata:{volumeMl:750}});
  const raw={productId:item.id,volumeMl:750,confirmedFull:true,operationId:'bar-open-fixture-0001'};
  expect((await call('post','/bar/liquid/open',raw,foreign)).status).toBe(404);
  expect((await call('post','/bar/liquid/open',{...raw,volumeMl:700})).status).toBe(409);
  expect((await call('post','/bar/liquid/open',{...raw,confirmedFull:false})).status).toBe(400);
  const opened=await Promise.all([call('post','/bar/liquid/open',raw),call('post','/bar/liquid/open',raw)]);
  expect(opened.map(r=>r.status).sort()).toEqual([200,201]);
  const b=opened.find(r=>r.status===201).body.data;
  expect(Number((await item.reload()).stock)).toBe(1);
  expect(Number(b.remainingMl)).toBe(750);expect(Number(b.costMinor)).toBe(1001);
  expect(await JournalEntry.count({where:{userId:owner.id}})).toBe(0);
  expect((await call('get','/bar/liquid',undefined,foreign)).body.data.bottles).toEqual([]);
  expect((await modules.change(owner.id,{id:'bar',enabled:false,revision:1})).error).toBe('INVALID_MODULE');
  const waste={revision:1,quantityMl:50,reason:'Perte fictive',confirmLoss:true,operationId:'bar-waste-fixture-0001'};
  expect((await call('post','/bar/liquid/'+b.id+'/waste',waste,foreign)).status).toBe(404);
  expect((await call('post','/bar/liquid/'+b.id+'/waste',{...waste,quantityMl:751})).status).toBe(409);
  const first=await Promise.all([call('post','/bar/liquid/'+b.id+'/waste',waste),call('post','/bar/liquid/'+b.id+'/waste',waste)]);
  expect(first.map(r=>r.status).sort()).toEqual([200,201]);
  expect(Number((await BarBottle.findByPk(b.id)).remainingMl)).toBe(700);
  expect((await call('post','/bar/liquid/'+b.id+'/waste',{...waste,operationId:'bar-waste-fixture-0002'})).status).toBe(409);
  await item.update({prixAchat:20});
  const final=await call('post','/bar/liquid/'+b.id+'/waste',{revision:2,quantityMl:700,reason:'Fin de bouteille fictive',confirmLoss:true,operationId:'bar-waste-fixture-0003'});
  expect(final.status).toBe(201);expect(Number((await BarBottle.findByPk(b.id)).remainingMl)).toBe(0);
  expect(Number((await item.reload()).stock)).toBe(1);
  const movements=await BarLiquidMovement.findAll({where:{bottleId:b.id,userId:owner.id,kind:'WASTE'}});
  expect(movements.reduce((a,m)=>a+Number(m.costMinor),0)).toBe(1001);
  const costEntries=await JournalEntry.findAll({where:{userId:owner.id,event:'BAR_LIQUID_LOSS'}});
  expect(costEntries.length).toBe(2);
  expect(Math.round(costEntries.reduce((sum,r)=>sum+Number(r.amount),0)*100)).toBe(1001);
  expect(await Sale.count({where:{userId:owner.id}})).toBe(0);
  expect((await call('get','/bar/liquid')).body.data.count).toBe(0);
 });

 test('bar recipe versions consume opened ingredients exactly once at service and settle at actual cost',async()=>{
  const {BarBottle,BarLiquidMovement,BarRecipeRevision,BarTicket}=require('../models');
  const modules=require('../utils/workspaceModules');
  const owner=await User.create({nom:'Recipe owner',email:'recipe-bar-owner@example.invalid',motDePasse:'TestOnlyPassword123!',isVerified:true,isAdminValidated:true,role:'admin',typeActivite:'bar',activeSessions:[{sessionId:'recipe-session'}],entreprise:{nom:'Recipe',devise:'USD'},preferences:{exchangeRate:2500}});
  const auth=generateToken(owner.id,'recipe-session').accessToken;
  const call=(method,url,body)=>{const r=request(app)[method](url).set('Authorization','Bearer '+auth);return body===undefined?r:r.send(body);};
  expect((await modules.change(owner.id,{id:'bar',enabled:true,revision:0})).error).toBe('INVALID_MODULE');
  const make=(name,price,volume)=>Product.create({nom:name,prix:20,prixAchat:price,devise:'USD',stock:1,userId:owner.id,metadata:{volumeMl:volume}});
  const a=await make('Liquide A',10.01,750),b=await make('Liquide B',3,500);
  const open=async(p,v,key)=>call('post','/bar/liquid/open',{productId:p.id,volumeMl:v,confirmedFull:true,operationId:key});
  const ba=(await open(a,750,'recipe-open-bottle-01')).body.data,bb=(await open(b,500,'recipe-open-bottle-02')).body.data;
  const body={name:'Cocktail QA',price:5,ingredients:[{productId:a.id,ml:50},{productId:b.id,ml:100}],operationId:'recipe-create-000001'};
  const result=await call('post','/bar/recipes',body);expect(result.status).toBe(201);const recipe=result.body.data;
  expect((await call('post','/bar/recipes',body)).status).toBe(200);
  const ref=await Product.findByPk(recipe.productId);expect(Number(ref.stock)).toBe(0);expect(ref.metadata.barRecipe).toBe(true);
  expect((await call('get','/test-products')).body.data.data.some(p=>p.id===ref.id)).toBe(false);
  expect((await call('get','/test-products?includeBarRecipes=1')).body.data.data.some(p=>p.id===ref.id)).toBe(true);
  await expect(ref.update({stock:1})).rejects.toThrow(/virtual/i);
  await ref.reload();
  const table=(await call('post','/bar/tables',{name:'Cocktail 1',zone:'Salle',capacity:4})).body.data;
  const draft=await call('post','/bar/tickets',{tableId:table.id,lines:[{productId:ref.id,quantity:2}]});
  expect(draft.status).toBe(201);const t=draft.body.data;
  expect(t.lines[0].recipeVersion).toBe(1);
  const revised=await call('put','/bar/recipes/'+recipe.id,{...body,version:1,active:true,operationId:'recipe-revise-000001'});
  expect(revised.status).toBe(200);expect(revised.body.data.version).toBe(2);
  expect(await BarRecipeRevision.count({where:{recipeId:recipe.id,userId:owner.id}})).toBe(2);
  expect((await call('post','/bar/tickets/'+t.id+'/serve',{revision:1,operationId:'recipe-serve-stale01'})).status).toBe(409);
  const oversized=await call('put','/bar/tickets/'+t.id,{revision:1,lines:[{productId:ref.id,quantity:6}]});
  expect(oversized.status).toBe(200);
  expect((await call('post','/bar/tickets/'+t.id+'/serve',{revision:oversized.body.data.revision,operationId:'recipe-serve-oversize'})).status).toBe(409);
  expect((await BarBottle.findByPk(ba.id)).remainingMl).toBe(750);
  expect((await BarBottle.findByPk(bb.id)).remainingMl).toBe(500);
  const corrected=await call('put','/bar/tickets/'+t.id,{revision:oversized.body.data.revision,lines:[{productId:ref.id,quantity:2}]});
  expect(corrected.status).toBe(200);
  const serv={revision:corrected.body.data.revision,operationId:'recipe-serve-valid01'};
  const services=await Promise.all([call('post','/bar/tickets/'+t.id+'/serve',serv),call('post','/bar/tickets/'+t.id+'/serve',serv)]);
  expect(services.map(r=>r.status).sort()).toEqual([200,201]);const served=services.find(r=>r.status===201).body.data;
  expect((await BarBottle.findByPk(ba.id)).remainingMl).toBe(650);
  expect((await BarBottle.findByPk(bb.id)).remainingMl).toBe(300);
  expect(Number(served.serviceSnapshot.cost)).toBe(2.53);
  expect(await BarLiquidMovement.count({where:{userId:owner.id,ticketId:t.id,kind:'SERVICE'}})).toBe(2);
  expect(await Sale.count({where:{userId:owner.id}})).toBe(0);
  expect((await call('post','/cash/open',{openingBalance:20})).status).toBe(201);
  const saleBody={items:[{id:ref.id,nom:ref.nom,prix:5,quantite:2}],montantTotal:10,devise:'USD',methodePaiement:'Espèces',montantRecu:10,operationId:'recipe-cash-payment1'};
  expect((await call('post','/sales',saleBody)).status).toBe(409);
  const paid=await call('post','/sales',{...saleBody,barTicketId:t.id,barRevision:served.revision});
  expect(paid.status).toBe(201);expect(Number(paid.body.data.profitNet)).toBe(7.47);expect(paid.body.data.articles[0].barRecipeVersion).toBe(2);
  expect((await BarTicket.findByPk(t.id)).status).toBe('PAID');
  expect(Number((await ref.reload()).stock)).toBe(0);
  expect(await JournalEntry.count({where:{userId:owner.id,event:'SALE_COST'}})).toBe(0);
  expect(Number((await CashSession.findOne({where:{userId:owner.id,status:'OPEN'}})).expectedBalance)).toBe(30);
  expect((await BarBottle.findByPk(ba.id)).remainingMl).toBe(650);
  expect((await BarBottle.findByPk(bb.id)).remainingMl).toBe(300);
 });

});
