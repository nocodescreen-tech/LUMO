// Test the installed Resend SDK without real credentials or network requests.
'use strict';
const assert = require('node:assert/strict');
const {test} = require('node:test');

test('Resend email service preserves HTML, text, attachment and failure semantics', async () => {
 const savedEnv = {...process.env};
 const savedFetch = global.fetch;
 const calls = [];
 let status=200;
 try {
  process.env.LUMO_EMAIL_PROVIDER='resend';
  process.env.RESEND_API_KEY='re_fixture_never_real';
  process.env.FROM_EMAIL='LUMO <sender@example.invalid>';
  global.fetch=async(url,options)=>{
   calls.push({url:String(url),body:JSON.parse(options.body),method:options.method});
   return new Response(JSON.stringify(status===200?{id:'fixture-id'}:{name:'validation_error',message:'fixture rejection'}),{
    status,headers:{'Content-Type':'application/json'}
   });
  };
  const {sendEmail}=require('../utils/emailService');
  const input={email:'recipient@example.invalid',subject:'Test LUMO',html:'<p>Bonjour</p>',text:'Bonjour',
   attachments:[{filename:'test.txt',content:Buffer.from('fixture')}]};
  assert.equal(await sendEmail(input),true);
  assert.equal(calls.length,1);
  assert.equal(new URL(calls[0].url).pathname,'/emails');
  assert.equal(calls[0].method,'POST');
  assert.equal(calls[0].body.from,'LUMO <sender@example.invalid>');
  assert.deepEqual(calls[0].body.to,['recipient@example.invalid']);
  assert.equal(calls[0].body.subject,input.subject);
  assert.equal(calls[0].body.html,input.html);
  assert.equal(calls[0].body.text,input.text);
  assert.deepEqual(calls[0].body.attachments,[{filename:'test.txt',content:Buffer.from('fixture').toString('base64')}]);
  status=422;
  await assert.rejects(sendEmail(input),/Service email indisponible/);
  assert.equal(calls.length,2,'No hidden retry after provider rejection');
  await assert.rejects(sendEmail({...input,email:'invalid'}),/Email invalide/);
  assert.equal(calls.length,2,'Invalid recipient must not reach SDK');
 } finally {
  global.fetch=savedFetch;
  for(const key of Object.keys(process.env))if(!(key in savedEnv))delete process.env[key];
  Object.assign(process.env,savedEnv);
 }
});
