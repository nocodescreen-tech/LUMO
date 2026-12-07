const {EventEmitter}=require('events');
const {postgresTls}=require('../config/postgresTls');
const {safeEmailPayload,streamBudget,escapeHtml}=require('../utils/providerSafety');
describe('provider safety',()=>{
 const mail={email:'fixture@example.invalid',subject:'Test',html:'<p>Test</p>'};
 test('single recipient, bounded in-memory attachments only',()=>{
  expect(safeEmailPayload({...mail,attachments:[{filename:'archive.json',content:Buffer.from('safe'),path:'/ignored'}]}).attachments[0]).toEqual({filename:'archive.json',content:Buffer.from('safe')});
  expect(()=>safeEmailPayload({...mail,email:'a@example.invalid,b@example.invalid'})).toThrow();
  expect(()=>safeEmailPayload({...mail,subject:'Test\r\nBcc: x'})).toThrow();
  expect(()=>safeEmailPayload({...mail,attachments:[{filename:'archive.json',path:'/tmp/test'}]})).toThrow();
  expect(()=>safeEmailPayload({...mail,attachments:[{filename:'archive.json',content:Buffer.alloc(8*1024*1024+1)}]})).toThrow();
  expect(escapeHtml('<img src="x">')).toBe('&lt;img src=&quot;x&quot;&gt;');
 });
 test('contact notices may be plain text without an HTML body',()=>{
  const text='Nom : Client de test\nMessage de recette';
  expect(safeEmailPayload({email:mail.email,subject:mail.subject,text})).toEqual({email:mail.email,subject:mail.subject,text,attachments:[]});
  expect(()=>safeEmailPayload({email:mail.email,subject:mail.subject})).toThrow();
  expect(()=>safeEmailPayload({...mail,text:Buffer.alloc(5)})).toThrow();
 });
 test('PostgreSQL TLS verifies the server with a system or dedicated CA',()=>{
  expect(postgresTls('')).toEqual({require:true,rejectUnauthorized:true,minVersion:'TLSv1.2'});
  const testPem='-----BEGIN CERTIFICATE-----\\nTESTVALUE\\n-----END CERTIFICATE-----';
  expect(postgresTls(testPem)).toMatchObject({rejectUnauthorized:true,ca:testPem.replace(/\\n/g,'\n')});
  expect(()=>postgresTls('invalid')).toThrow(/PEM/);
 });
 test('stream budget bounds text and aborts disconnected clients',()=>{
  const res=new EventEmitter(),budget=streamBudget(res,{maxChars:4});
  expect(budget.take('abc')).toBe('abc');expect(budget.take('def')).toBe('d');expect(budget.full).toBe(true);res.emit('close');expect(budget.signal.aborted).toBe(true);expect(budget.take('x')).toBe('');budget.close();expect(res.listenerCount('close')).toBe(0);
 });
});
