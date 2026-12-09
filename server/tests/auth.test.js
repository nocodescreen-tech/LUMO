const express = require('express');
const request = require('supertest');
const {resetLocalTestDatabase} = require('./fixtures/localTestDb');
jest.mock('../utils/emailService', () => ({
  sendEmail: jest.fn().mockResolvedValue(true),
  getVerificationTemplate: jest.fn(code => '<p>Code: '+code+'</p>'),
  getResetPasswordTemplate: jest.fn(() => '<html></html>'),
}));
const suite=process.env.LUMO_RUN_INTEGRATION==='1'?describe:describe.skip;
suite('Auth registration and email verification',()=>{
  let app,sequelize,User;
  const form={nom:'Test User',email:'recette-auth@example.com',motDePasse:'StrongPassword123!',entrepriseNom:'Test Enterprise',typeActivite:'commerce-general'};
  beforeAll(async()=>{
    ({sequelize}=require('../config/database'));
    ({User}=require('../models'));
    await resetLocalTestDatabase(sequelize);
    app=express();
    app.use(express.json());
    app.use('/auth',require('../routes/authRoutes'));
    app.use(require('../middleware/errorHandler'));
  });
  afterAll(async()=>{if(sequelize)await sequelize.close();});

  test('new owner cannot sign in before verifying the emailed code',async()=>{
    const reg=await request(app).post('/auth/register').send(form);
    expect(reg.status).toBe(201);
    expect(reg.body).toMatchObject({email:form.email,role:'admin',isVerified:false,isAdminValidated:false,token:null});
    expect((await request(app).post('/auth/register').send(form)).status).toBe(400);
    const login={email:form.email,motDePasse:form.motDePasse};
    expect((await request(app).post('/auth/login').send(login)).status).toBe(401);
    const template=require('../utils/emailService').getVerificationTemplate;
    expect(template).toHaveBeenCalledTimes(1);
    const code=template.mock.calls[0][0];
    expect(code).toMatch(/^\d{6}$/);
    const user=await User.findByPk(reg.body.id);
    expect(user.verificationCode).not.toBe(code);
    expect((await request(app).post('/auth/verify-email').send({email:form.email,code:code==='000000'?'000001':'000000'})).status).toBe(400);
    expect((await user.reload()).isVerified).toBe(false);
    expect((await request(app).post('/auth/verify-email').send({email:form.email,code})).status).toBe(200);
    expect((await user.reload()).isVerified).toBe(true);
    expect(user.isAdminValidated).toBe(true);
    expect((await request(app).post('/auth/login').send({...login,motDePasse:'wrongpassword'})).status).toBe(401);
    const session=await request(app).post('/auth/login').send(login);
    expect(session.status).toBe(200);
    expect(session.body.token).toEqual(expect.any(String));
    expect((await request(app).get('/auth/profile')).status).toBe(401);
    const loggedIn=await request(app).get('/auth/profile').set('Authorization','Bearer '+session.body.token);
    expect(loggedIn.body.user).toMatchObject({email:form.email});
  });
});
