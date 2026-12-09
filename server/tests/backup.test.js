const express=require('express');
const request=require('supertest');
const {randomBytes}=require('node:crypto');
const {resetLocalTestDatabase}=require('./fixtures/localTestDb');
const suite=process.env.LUMO_RUN_INTEGRATION==='1'?describe:describe.skip;
suite('Backup preview only accepts authenticated archives',()=>{
 let app,sequelize,User,Product,Client;
 beforeAll(async()=>{
  ({sequelize}=require('../config/database'));
  ({User,Product,Client}=require('../models'));
  await resetLocalTestDatabase(sequelize);
  app=express();app.use(express.json());app.use('/backup',require('../routes/backupRoutes'));
  app.use(require('../middleware/errorHandler'));
 });
 afterAll(async()=>{if(sequelize)await sequelize.close();});
 test('rejects legacy JSON and accepts only an authenticated archive from this shop',async()=>{
  const user=await User.create({nom:'Backup owner',email:'recette-backup@example.com',motDePasse:'StrongPassword123!',
    role:'admin',isVerified:true,isAdminValidated:true,activeSessions:[{sessionId:'backup-regression'}]});
  await Product.create({nom:'Test product',prix:10,stock:5,userId:user.id});
  await Client.create({nom:'Fictitious buyer',userId:user.id});
  const token=require('../utils/generateToken')(user.id,'backup-regression').accessToken;
  jest.replaceProperty(process,'env',{...process.env,LUMO_BACKUP_KEY_HEX:randomBytes(32).toString('hex'),
    LUMO_BACKUP_KEYS_JSON:'',LUMO_BACKUP_ACTIVE_KEY_ID:''});
  try{
   const preview=body=>request(app).post('/backup/preview').set('Authorization','Bearer '+token).send(body);
   expect((await preview({version:'1.2',user:user.id,data:{products:[]}})).status).toBe(400);
   expect((await preview({encryptedData:'legacy-unverified'})).status).toBe(400);
   const archive=await request(app).get('/backup/export').set('Authorization','Bearer '+token);
   expect(archive.status).toBe(200);
   expect(archive.body.format).toBe('LUMO-ARCHIVE-2');
   const verified=await preview(archive.body);
   expect(verified.status).toBe(200);
   expect(verified.body.counts).toMatchObject({products:1,clients:1});
   const tag=Buffer.from(archive.body.tag,'base64');tag[0]^=1;
   expect((await preview({...archive.body,tag:tag.toString('base64')})).status).toBe(400);
   expect((await Product.count({where:{userId:user.id}}))).toBe(1);
  }finally{jest.restoreAllMocks();}
 });
});
