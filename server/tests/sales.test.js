const express=require('express');
const request=require('supertest');
const {resetLocalTestDatabase}=require('./fixtures/localTestDb');
const suite=process.env.LUMO_RUN_INTEGRATION==='1'?describe:describe.skip;
suite('Sales route and stock movements',()=>{
 let app,sequelize,User,Product,Client;
 beforeAll(async()=>{
  ({sequelize}=require('../config/database'));
  ({User,Product,Client}=require('../models'));
  await resetLocalTestDatabase(sequelize);
  app=express();app.use(express.json());
  app.use('/sales',require('../routes/SaleRoutes'));
  app.use('/cash',require('../routes/cashRoutes'));
  app.use(require('../middleware/errorHandler'));
 });
 afterAll(async()=>{if(sequelize)await sequelize.close();});
 test('an open till permits a cash sale, and a credit sale updates the customer debt',async()=>{
  const user=await User.create({nom:'Sales owner',email:'recette-sales@example.com',motDePasse:'StrongPassword123!',
    role:'admin',isVerified:true,isAdminValidated:true,activeSessions:[{sessionId:'sales-regression'}],
    entreprise:{nom:'Test Sales',devise:'USD'},preferences:{exchangeRate:2500}});
  const p=await Product.create({nom:'Laptop',prix:1000,devise:'USD',stock:10,userId:user.id});
  const c=await Client.create({nom:'Fictitious buyer',userId:user.id});
  const token=require('../utils/generateToken')(user.id,'sales-regression').accessToken;
  const post=(path,data)=>request(app).post(path).set('Authorization','Bearer '+token).send(data);
  const line=(quantite,methodePaiement)=>({clientId:c.id,
    items:[{id:p.id,nom:p.nom,quantite,prix:1000}],montantTotal:quantite*1000,methodePaiement,devise:'USD'});
  expect((await post('/cash/open',{openingBalance:0})).status).toBe(201);
  expect((await post('/sales',line(2,'Cash'))).status).toBe(201);
  expect((await p.reload()).stock).toBe(8);
  expect((await post('/sales',line(1,'Crédit'))).status).toBe(201);
  expect((await p.reload()).stock).toBe(7);
  expect(Number((await c.reload()).detteTotale)).toBe(1000);
 });
});
