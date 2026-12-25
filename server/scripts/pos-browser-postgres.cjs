// Isolated browser acceptance: no mock responses for authentication, POS or documents.
'use strict';
const assert = require('node:assert/strict');
const {spawn}=require('node:child_process');
const {randomBytes}=require('node:crypto');
const {mkdtemp,readFile,rm}=require('node:fs/promises');
const {tmpdir}=require('node:os');
const path=require('node:path');
const {once}=require('node:events');
const env=process.env;
if(env.NODE_ENV!=='test'||env.LUMO_RUN_BROWSER_POSTGRES!=='1'||env.DB_HOST!=='127.0.0.1'||
   env.DB_NAME_TEST!=='lumo_browser_qa'||env.DB_USER!=='lumo_browser_qa'||env.DATABASE_URL||
   typeof env.JWT_SECRET!=='string'||!env.JWT_SECRET.startsWith('lumo-test-only-')){
 throw Error('Dedicated, disposable localhost PostgreSQL fixture required');
}
const express=require('express');
const {sequelize}=require('../config/database');
if(sequelize.config.host!=='127.0.0.1'||sequelize.config.database!=='lumo_browser_qa'||sequelize.config.username!=='lumo_browser_qa'){
 throw Error('Database configuration changed after environment loading');
}
const {User,Product,Sale,CommercialDocument,DocumentEvent,JournalEntry,Notification,InventoryLot,CashSession}=require('../models');
const email='browser-recette@example.com',password='Lumo-QA-Only!2026';
const name='Article recette navigateur';
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function wait(label,check){
 const until=Date.now()+15000;let error;
 while(Date.now()<until){try{const value=await check();if(value)return value;}catch(e){error=e;}await pause(100);}
 throw Error('Étape non confirmée : '+label+(error?' ('+error.message+')':''));
}
async function main(){
 let chrome,ws,server,profile;
 try{
  const [relations]=await sequelize.query("SELECT count(*)::int AS count FROM pg_tables WHERE schemaname='public'");
  assert.equal(relations[0].count,0,'Fixture database must start empty');
  await sequelize.sync();
  await require('../migrations/run')();
  const owner=await User.create({nom:'Recette navigateur',email,motDePasse:password,role:'admin',
   isVerified:true,isAdminValidated:true,entreprise:{nom:'Boutique fictive',devise:'CDF'},preferences:{language:'fr',currency:'CDF',exchangeRate:2500}});
  const product=await Product.create({nom:name,prix:7500,prixAchat:5000,devise:'CDF',stock:3,userId:owner.id});
  const token=require('../utils/generateToken');
  // Fixture setup only. The browser will authenticate through the real login route.
  const sessionId=randomBytes(16).toString('hex');
  await owner.update({activeSessions:[{sessionId}]});
  const auth=token(owner.id,sessionId).accessToken;
  const app=express(), api=express.Router();
  app.use((_req,res,next)=>{
   res.set('Content-Security-Policy',"connect-src 'self'; img-src 'self' data: blob:; form-action 'self'");
   next();
  });
  app.use(express.json(),require('cookie-parser')());
  api.use((req,res,next)=>{
   if(req.path.startsWith('/auth/')&&!['/auth/login','/auth/profile','/auth/refresh'].includes(req.path)){
    return res.sendStatus(404);
   }
   next();
  });
  for(const [prefix,file] of Object.entries({
   auth:'authRoutes',products:'productRoutes',sales:'SaleRoutes',clients:'clientRoutes',
   bar:'barRoutes',cash:'cashRoutes',finance:'financeRoutes',workspace:'workspaceRoutes',inventory:'inventoryRoutes',
   documents:'documentRoutes',notifications:'notificationRoutes',ux:'uxRoutes',stats:'statsRoutes',
  })) api.use('/'+prefix,require('../routes/'+file));
  let cutNextSale=false, salePosts=0, lostSaleId=null, receiptReads=0, interceptionError=null,heldRefund=null;
  app.use('/api/sales',(req,_res,next)=>{
   if(req.method==='POST'&&req.path==='/')salePosts++;
   next();
  });
  app.use('/api/finance/operations/sale.create',(req,_res,next)=>{
   if(req.method==='GET')receiptReads++;
   next();
  });
  let cashClosePosts=0;
  app.use('/api/cash/close',(req,_res,next)=>{
   if(req.method==='POST')cashClosePosts++;
   next();
  });
  app.use('/api',api);
  app.use('/api',(_req,res)=>res.sendStatus(404));
  app.use(require('../middleware/errorHandler'));
  app.use(express.static(path.resolve(__dirname,'../../client/build')));
  app.get('*',(_req,res)=>res.sendFile(path.resolve(__dirname,'../../client/build/index.html')));
  server=app.listen(0,'127.0.0.1');await once(server,'listening');
  const base='http://127.0.0.1:'+server.address().port;
  env.CLIENT_URL=base;
  const opened=await fetch(base+'/api/cash/open',{method:'POST',headers:{Authorization:'Bearer '+auth,'Content-Type':'application/json'},body:JSON.stringify({openingBalance:10000})});
  assert.equal(opened.status,201,'Cash register setup');
  profile=await mkdtemp(path.join(tmpdir(),'lumo-pos-pg-chromium-'));
  chrome=spawn(env.CHROME_BIN||'google-chrome',['--headless=new','--no-sandbox','--disable-dev-shm-usage','--no-first-run','--no-proxy-server','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});
  const port=await wait('démarrage de Chromium',async()=>Number((await readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]));
  const [target]=(await (await fetch('http://127.0.0.1:'+port+'/json/list')).json()).filter(t=>t.type==='page');
  ws=new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
  let seq=0;const calls=new Map();
  ws.addEventListener('message',({data})=>{const m=JSON.parse(data),p=calls.get(m.id);if(p){calls.delete(m.id);clearTimeout(p.timer);m.error?p.reject(Error(m.error.message)):p.resolve(m.result);}});
  const cdp=(method,params={})=>new Promise((resolve,reject)=>{
   const id=++seq,timer=setTimeout(()=>{calls.delete(id);reject(Error(method+' expiré'));},10000);
   calls.set(id,{resolve,reject,timer});ws.send(JSON.stringify({id,method,params}));
  });
  const run=async expression=>{const r=await cdp('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.text);return r.result.value;};
  const select=(selector,value,kind='HTMLInputElement')=>run(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});if(!el)return false;Object.getOwnPropertyDescriptor(${kind}.prototype,'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event(${kind==='HTMLSelectElement'?"'change'":"'input'"},{bubbles:true}));return true})()`);
  const click=label=>run(`(()=>{const el=[...document.querySelectorAll('button')].find(b=>b.offsetWidth&&!b.disabled&&b.textContent.trim()===${JSON.stringify(label)});if(!el)return false;el.click();return true})()`);
  const navigate=route=>cdp('Page.navigate',{url:base+route});
  // Drop the response inside Chromium, after Express has committed it.
  // A server-side socket reset can make Chromium transparently resend.
  ws.addEventListener('message',({data})=>{
   const m=JSON.parse(data);
   if(m.method!=='Fetch.requestPaused')return;
   const p=m.params;
   void (async()=>{
    if(p.request.url.endsWith('/refund')&&p.request.method==='POST'&&p.responseStatusCode===200){heldRefund=p.requestId;return;}
    if(cutNextSale&&p.request.method==='POST'&&p.responseStatusCode===201){
     const body=await cdp('Fetch.getResponseBody',{requestId:p.requestId});
     const saleId=JSON.parse(body.base64Encoded?Buffer.from(body.body,'base64').toString('utf8'):body.body).data.id;
     await wait('encaissement en cours sans confirmation prématurée',()=>run("document.querySelector('.pc-checkout-progress')?.textContent.includes('Enregistrement de la vente') && document.querySelectorAll('.pc-checkout-actions button[aria-busy=true]:disabled').length===2 && !document.querySelector('.pc-sale-success')"));
     await cdp('Fetch.failRequest',{requestId:p.requestId,errorReason:'BlockedByClient'});
     cutNextSale=false;lostSaleId=saleId;
    }else await cdp('Fetch.continueRequest',{requestId:p.requestId});
   })().catch(error=>{interceptionError=error;});
  });
  await cdp('Page.enable');await cdp('Network.enable');
  await cdp('Network.setBlockedURLs',{urls:['https://*']});
  await cdp('Emulation.setDeviceMetricsOverride',{width:412,height:850,deviceScaleFactor:1,mobile:true});
  await navigate('/login');
  await wait('formulaire de connexion',()=>select('#login-email',email));
  assert(await select('input[type=password]',password));
  await wait('bouton de connexion',()=>click('Se connecter'));
  await wait('connexion réelle à LUMO',()=>run("location.pathname!=='/login'"));
  await navigate('/pos');
  await wait('article et caisse ouverte',()=>run(`document.body.innerText.includes(${JSON.stringify(name)})&&document.body.innerText.includes('Caisse ouverte')&&!!document.querySelector('.lumo-pos-product')`));
  assert(await run("document.querySelector('.lumo-pos-product').click();true"));
  await wait('validation du panier',()=>click('Finaliser la vente'));
  await wait('validation client de passage',()=>click('Client de passage'));
  const sale=await wait('vente dans PostgreSQL',()=>Sale.findOne({where:{userId:owner.id}}));
  await wait('aperçu ticket',()=>click('Aperçu du ticket'));
  const ticketCheck=width=>run(`(()=>{ const html=document.querySelector('.lumo-ticket-paper')?.srcdoc||'';return html.includes('#${sale.id}')&&html.includes(${JSON.stringify(name)})&&html.includes('7,500 CDF')&&html.includes('--ticket-width: ${width}mm')&&!html.includes('SANS VALEUR');})()`);
  await wait('ticket 80 mm',()=>ticketCheck(80));
  assert(await select('.lumo-ticket-panel select','58','HTMLSelectElement'));
  await wait('ticket 58 mm',()=>ticketCheck(58));
  const ledgerCount=await JournalEntry.count({where:{userId:owner.id}});
  assert(ledgerCount>0,'Sale must post journal rows');
  await owner.reload();
  await owner.update({preferences:{...owner.preferences,exchangeRate:3200}});
  await navigate('/documents');
  if(!await click('Émettre un document')){
   await wait('onglet Facture',()=>click('Facture commerciale'));
   await wait('ouvrir la création de facture',()=>click('Émettre un document'));
  }
  const saleSelect='select:has(option[value="'+sale.id+'"]):not(:has(option[value="INVOICE"]))';
  await wait('vente liée disponible',()=>select(saleSelect,String(sale.id),'HTMLSelectElement'));
  await wait('enregistrer la facture',()=>click('Enregistrer'));
  const doc=await wait('facture PostgreSQL',()=>CommercialDocument.findOne({where:{userId:owner.id,type:'INVOICE',saleId:sale.id}}));
  await wait('facture affichée',()=>run(`document.body.innerText.includes(${JSON.stringify(doc.number)})&&document.body.innerText.includes('Vente #${sale.id}')`));
  assert.equal(doc.currency,'CDF');
  assert.equal(Number(doc.rate),2500,'Invoice must retain the original sale exchange rate');
  assert.equal(Number(doc.total),7500);
  assert.equal(doc.lines[0].name,name);
  assert.equal(await CommercialDocument.count({where:{userId:owner.id,type:'INVOICE',saleId:sale.id}}),1);
  assert.equal(await DocumentEvent.count({where:{documentId:doc.id,kind:'ISSUED'}}),1);
  assert.equal(await Sale.count({where:{userId:owner.id}}),1);
  assert.equal(Number((await product.reload()).stock),2);
  assert.equal(await JournalEntry.count({where:{userId:owner.id}}),ledgerCount);
  console.log('Chromium → API → PostgreSQL : 1 vente, stock 3 → 2, tickets 58/80 mm, 1 facture à 7 500 CDF au taux historique et aucune nouvelle écriture de caisse.');
  await navigate('/pos');
  await wait('caisse prête pour la deuxième vente',()=>run(
   `document.body.innerText.includes(${JSON.stringify(name)})&&!!document.querySelector('.lumo-pos-product')`));
  assert(await run("document.querySelector('.lumo-pos-product').click();true"));
  await wait('deuxième panier',()=>click('Finaliser la vente'));
  await cdp('Fetch.enable',{patterns:[{urlPattern:base+'/api/sales',requestStage:'Response'}]});
  cutNextSale=true;
  await wait('deuxième client de passage',()=>click('Client de passage'));
  const lostId=await wait('réponse 201 perdue après validation',()=>{if(interceptionError)throw interceptionError;return lostSaleId;});
  await cdp('Fetch.disable');
  assert.notEqual(lostId,sale.id);
  const storedSale=await Sale.findOne({where:{id:lostId,userId:owner.id}});
  assert(storedSale,'The sale must already exist when the response is lost');
  assert.equal(Number(storedSale.montantTotal),7500);
  const postings=await JournalEntry.count({where:{userId:owner.id,reference:String(lostId),event:'SALE'}});
  assert.equal(postings,1,'The second sale must post exactly one cash sale journal entry');
  const journalAfterSale=await JournalEntry.count({where:{userId:owner.id}});
  assert(await run(`sessionStorage.getItem('lumo-financial:'+${owner.id}+':sale.create')!==null`), 'Pending sale receipt key must survive the lost response');
  const previousDocument=await run('performance.timeOrigin');
  await cdp('Page.reload');
  await wait('nouveau document après rechargement',async()=>await run('performance.timeOrigin')!==previousDocument);
  await wait('vérifier la dernière vente après rechargement',()=>click('Vérifier la dernière vente'));
  await wait('confirmation de la vente par sa référence',()=>run(
   `document.querySelector('.pc-pending-sale [role="status"]')?.textContent.includes(${JSON.stringify('Vente enregistrée (#'+lostId+')')})`));
  assert.equal(receiptReads,1,'The reconciliation must use the read-only receipt endpoint');
  await navigate('/sales');
  await wait('vente retrouvée dans l’historique',()=>run(
   `[...document.querySelectorAll('tbody tr')].some(r=>r.innerText.includes(${JSON.stringify('#'+String(lostId).slice(-6).toUpperCase())}))`));
  assert.equal(salePosts,2,'Recovery must not submit another sale');
  assert.equal(await Sale.count({where:{userId:owner.id}}),2);
  assert.equal(Number((await product.reload()).stock),1);
  assert.equal(await JournalEntry.count({where:{userId:owner.id}}),journalAfterSale);
  console.log('Reprise après perte de réponse : 201 coupée après commit, reçu retrouvé après rechargement, aucune seconde écriture.');

  // Read the same analytics period before and after the refund, through Chromium.
  const checkStats=async(quantity,revenue)=>{
   await navigate('/stats');
   await wait('classement réel après les écritures de caisse',()=>run(`(()=>{
    const row=[...document.querySelectorAll('.lumo-stats-ranked')].find(r=>r.querySelector('strong')?.textContent===${JSON.stringify(name)});
    const label=row?.querySelector('.lumo-stats-ranked-label p')?.textContent.trim();
    const amount=row?.querySelector('.lumo-stats-ranked-amount > div')?.textContent.replace(/[^0-9]/g,'');
    return label?.startsWith(${JSON.stringify(String(quantity)+' ')}) && amount===${JSON.stringify(String(revenue))};
   })()`));
  };
  await checkStats(2,15000);

  // Exercise the real inbox, not the test doubles used by the UI unit tests.
  await navigate('/notifications');
  await wait('envoi du test de la boîte interne',()=>click('Tester la boîte'));
  const noticeWhere={userId:owner.id,titre:'Notification de test'};
  const notice=await wait('notification persistée non lue',async()=>{
   const n=await Notification.findOne({where:noticeWhere});
   return n && n.lu===false && !n.archivedAt && n;
  });
  const inbox=fragment=>run(`[...document.querySelectorAll('.service-console article')].some(r=>{
   const label=r.querySelector('strong')?.textContent;
   return label==='Notification de test'&&r.textContent.includes(${JSON.stringify(fragment)});
  })`);
  await wait('notification non lue affichée',()=>inbox('· Non lue'));
  await wait('deuxième demande du même test',()=>click('Tester la boîte'));
  await wait('le test n’est pas recréé',()=>run("document.body.innerText.includes('Le test du jour est déjà dans votre boîte.')"));
  assert.equal(await Notification.count({where:noticeWhere}),1);
  await wait('marquer la notification lue',()=>click('Marquer lue'));
  await wait('lecture persistée',async()=>(await notice.reload()).lu===true);
  const inboxBeforeReload=await run('performance.timeOrigin');
  await cdp('Page.reload');
  await wait('boîte rechargée',async()=>await run('performance.timeOrigin')!==inboxBeforeReload);
  await wait('notification encore lue',()=>inbox('· Lue'));
  await wait('ouvrir la confirmation d’archivage',()=>click('Archiver'));
  await wait('archiver la notification',()=>click('Confirmer l’archivage'));
  await wait('archivage persisté',async()=>(await notice.reload()).archivedAt instanceof Date);
  await wait('notification retirée de la boîte après archivage',async()=>await run("!!document.querySelector('.service-console .sa-pager')")&&!await inbox('Notification de test'));
  await wait('relancer le test après archivage',()=>click('Tester la boîte'));
  await wait('le test archivé n’est pas recréé',()=>run("document.body.innerText.includes('Le test du jour a déjà été archivé.')"));
  assert.equal(await Notification.count({where:noticeWhere}),1);
  assert((await notice.reload()).archivedAt instanceof Date);
  console.log('Notifications internes : création unique, état lu après rechargement, archivage persistant, aucun renvoi après archivage.');

  await navigate('/sales');
  const openSaleActions=()=>run(`(()=>{
   const b=document.querySelector('[data-sale-actions="${sale.id}"]');if(!b)return false;b.click();return true;
  })()`);
  await wait('actions de la vente',openSaleActions);
  await wait('ouvrir le remboursement',()=>click('Rembourser'));
  await wait('validation initiale bloquée',()=>run("document.querySelector('.sale-refund-form button[type=submit]')?.disabled===true"));
  await wait('saisir un motif fictif',()=>run(`(()=>{
   const el=document.querySelector('.sale-refund-form textarea');if(!el)return false;
   Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,'Retour fictif de recette');
   el.dispatchEvent(new Event('input',{bubbles:true}));return true;
  })()`));
  assert(await run("document.querySelector('.sale-refund-form button[type=submit]').disabled"));
  assert(await run("document.querySelector('.sale-refund-form input[type=checkbox]').click();true"));
  const register=await CashSession.findByPk(sale.cashSessionId);
  const beforeBalance=Number(register.expectedBalance);
  await cdp('Fetch.enable',{patterns:[{urlPattern:base+'/api/sales/'+sale.id+'/refund',requestStage:'Response'}]});
  await wait('enregistrer le remboursement',()=>click('Enregistrer le remboursement'));
  await wait('réponse du remboursement retenue',()=>heldRefund);
  await wait('état en cours visible sans faux succès',()=>run(`(()=>{
   const b=document.querySelector('.sale-refund-form button[type=submit]');
   return b?.disabled&&b.getAttribute('aria-busy')==='true'&&b.textContent.includes('Enregistrement')&&b.querySelector('.lumo-action-spinner')
    &&!document.body.innerText.includes('Vente remboursée avec succès');
  })()`));
  await cdp('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  assert.equal(await run("getComputedStyle(document.querySelector('.sale-refund-form .lumo-action-spinner')).animationName"),'none');
  await cdp('Fetch.continueRequest',{requestId:heldRefund});
  await cdp('Fetch.disable');
  const refundedRow=()=>run(`document.querySelector('[data-sale-actions="${sale.id}"]')?.closest('tr')?.innerText.includes('Remboursée')`);
  await wait('remboursement confirmé dans l’historique',refundedRow);
  assert.equal((await sale.reload()).statut,'Remboursée');
  assert.equal(Number((await product.reload()).stock),2);
  assert.equal(Number((await register.reload()).expectedBalance),beforeBalance-7500);
  const reversals=await JournalEntry.findAll({where:{userId:owner.id,reference:String(sale.id),event:'REFUND_SALE'}});
  assert.equal(reversals.length,1);assert.equal(Number(reversals[0].amount),7500);assert.equal(Number(reversals[0].rate),2500);
  assert.equal(Number((await doc.reload()).total),7500);
  const beforeRefundReload=await run('performance.timeOrigin');
  await cdp('Page.reload');
  await wait('historique du remboursement rechargé',async()=>await run('performance.timeOrigin')!==beforeRefundReload);
  await wait('remboursement reste marqué',refundedRow);
  await wait('rouvrir les actions de la vente remboursée',openSaleActions);
  await wait('menu de la vente remboursée affiché',()=>run(`document.querySelector('[data-sale-actions="${sale.id}"]')?.getAttribute('aria-expanded')==='true'`));
  assert.equal(await click('Rembourser'),false,'Already refunded sale must not offer a second refund');
  await cdp('Emulation.setEmulatedMedia',{features:[]});
  console.log('Remboursement : motif et confirmation requis, attente accessible, stock et caisse rapprochés, pas de seconde action.');
  await checkStats(1,7500);
  console.log('Statistiques CDF : 2 articles / 15 000 CDF avant remboursement, 1 article / 7 500 CDF après, sans API simulée.');
  await navigate('/notifications');


  // Save a real preference, run the expiry worker and follow its links in Chromium.
  await wait('ouvrir les préférences d’alertes',()=>click('Préférences'));
  const expirySelect='.lumo-expiry-notice-setting select';
  await wait('choisir le délai de sept jours',()=>select(expirySelect,'7','HTMLSelectElement'));
  await wait('enregistrer les préférences',()=>click('Enregistrer'));
  await wait('délai enregistré dans PostgreSQL',async()=>(await owner.reload()).preferences.expiryNoticeDays===7);
  const beforePrefsReload=await run('performance.timeOrigin');
  await cdp('Page.reload');
  await wait('préférences rechargées',async()=>await run('performance.timeOrigin')!==beforePrefsReload);
  await wait('rouvrir les préférences',()=>click('Préférences'));
  await wait('sept jours toujours sélectionnés',()=>run("document.querySelector('.lumo-expiry-notice-setting select')?.value==='7'"));

  const today=require('../utils/lotService').today();
  const after=n=>new Date(Date.parse(today)+n*86400000).toISOString().slice(0,10);
  const datedProduct=await Product.create({nom:'Produit daté fictif',prix:1000,devise:'CDF',stock:4,userId:owner.id});
  await InventoryLot.bulkCreate([
   ['QA-PERIME',-1,1],['QA-AUJOURDHUI',0,1],['QA-JOUR-7',7,1],['QA-JOUR-8',8,1],['QA-VIDE',0,0],
  ].map(([code,n,quantity])=>({code,expiresOn:after(n),quantity,userId:owner.id,productId:datedProduct.id,locationKey:0})));
  const worker=require('../cron/notificationCron');
  await worker.run('expiry');await worker.run('expiry');
  const expiryWhere={userId:owner.id,category:'EXPIRY'};
  assert.equal(await Notification.count({where:expiryWhere}),3);
  for(const [stage,title,expectedCode,suffix] of [
   ['expired','Lots périmés','QA-PERIME',''],
   ['today','Lots qui expirent aujourd’hui','QA-AUJOURDHUI',''],
   ['near','Lots proches de la péremption','QA-JOUR-7','&days=7'],
  ]){
   const target='/inventory?tab=lots&expiry='+stage+suffix;
   const alert=await Notification.findOne({where:{...expiryWhere,titre:title}});
   assert.equal(alert?.targetPath,target);
   assert.equal(alert.lu,false);
   await navigate('/notifications');
   await wait('ouvrir '+title,()=>run(`(()=>{
    const r=[...document.querySelectorAll('.service-console article')].find(a=>a.querySelector('strong')?.textContent===${JSON.stringify(title)});
    const b=[...r?.querySelectorAll('button')??[]].find(x=>!x.disabled&&x.textContent.trim()==='Voir les lots concernés');
    if(!b)return false;b.click();return true;
   })()`));
   await wait('filtre exact '+stage,()=>run(`location.pathname+location.search===${JSON.stringify(target)}`));
   await wait('seul le lot concerné apparaît : '+expectedCode,()=>run(`(()=>{
    const rows=[...document.querySelectorAll('.sa-table tbody tr')];
    return rows.length===1&&rows[0].innerText.includes(${JSON.stringify(expectedCode)});
   })()`));
   assert.equal((await alert.reload()).lu,true);
  }
  console.log('Péremption : délai de 7 jours conservé, deux scans sans doublon, trois liens ouvrent chacun le lot attendu.');

  // Exercise the actual 409 against PostgreSQL, not a browser response fixture.
  const billingUrl=base+'/api/documents/billing-profile';
  const billingHeaders={Authorization:'Bearer '+auth,'Content-Type':'application/json'};
  const [externalRead,externalWrite]=['GET','PUT'].map(method=>async body=>{
   const response=await fetch(billingUrl,{method,headers:billingHeaders,body:body?JSON.stringify(body):undefined});
   assert.equal(response.status,200,'Billing profile '+method+' from a separate session');
   return (await response.json()).data;
  });
  const beforeBilling=await externalRead();
  const nameInput='.lumo-modal form input';
  await navigate('/documents');
  await wait('ouvrir le profil de facturation',()=>click('Profil de facturation'));
  await wait('saisir le brouillon de facturation',()=>select(nameInput,'Brouillon local QA'));
  const concurrent=await externalWrite({revision:beforeBilling.revision,fields:{...beforeBilling.fields,name:'Profil concurrent QA'}});
  assert.equal(concurrent.revision,beforeBilling.revision+1);
  const submitBilling=()=>run("(()=>{const b=document.querySelector('.lumo-modal form button.sa-primary');if(!b||b.disabled)return false;b.click();return true})()");
  await wait('soumettre le brouillon devenu obsolète',submitBilling);
  await wait('conflit réel, brouillon intact et saisie bloquée',()=>run(`(()=>{
   const input=document.querySelector(${JSON.stringify(nameInput)});
   return document.querySelector('.lumo-modal [role=alert]')?.textContent.includes('modifié ailleurs')
    &&input?.value==='Brouillon local QA'&&input.readOnly
    &&document.querySelector('.lumo-modal form button.sa-primary')?.disabled
    &&!document.querySelector('.lumo-modal form [role=status]');
  })()`));
  assert.deepEqual(await externalRead(),concurrent,'Stale draft must not overwrite the persisted revision');
  await wait('recharger la dernière révision',()=>run("(()=>{const b=document.querySelector('.lumo-modal [role=alert] button');if(!b||b.disabled)return false;b.click();return true})()"));
  await wait('version concurrente chargée et modifiable',()=>run("document.querySelector('.lumo-modal form input')?.value==='Profil concurrent QA' && !document.querySelector('.lumo-modal form input')?.readOnly"));
  assert(await select(nameInput,'Profil réconcilié QA'));
  await wait('enregistrer sur la révision actualisée',submitBilling);
  await wait('confirmation affichée après enregistrement',()=>run("document.querySelector('.lumo-modal [role=status]')?.textContent.includes('enregistré')"));
  const reconciled=await externalRead();
  assert.equal(reconciled.revision,concurrent.revision+1);
  assert.equal(reconciled.fields.name,'Profil réconcilié QA');
  const persisted=await require('../models').GlobalSetting.findOne({where:{key:'document_issuer_v1:'+owner.id}});
  assert.deepEqual(JSON.parse(persisted.value),{revision:reconciled.revision,fields:reconciled.fields});
  console.log('Facturation : écriture concurrente conservée, brouillon bloqué puis réconcilié dans PostgreSQL.');

  // One real XLSX passes through the Catalogue UI, Express and the same
  // disposable database. Configurations are independent stock items.
  const XLSX=require('../../client/node_modules/xlsx');
  const workbook=XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook,XLSX.utils.aoa_to_sheet([
   ['Nom','CodeBarre','PrixVente','Stock','Devise','Metadata'],
   ['Portable QA','00123','12,50',5,'USD',JSON.stringify({RAM:'8 Go',posFamilyName:'Portable QA'})],
   ['Portable QA','123',15,3,'USD',JSON.stringify({RAM:'3 Go',posFamilyName:'Portable QA'})],
   ['Cellule numérique',555,12,3,'USD'],
   ['Tentative de remplacement','00099',99,99,'CDF'],
  ]),'Produits');
  const bytes=XLSX.write(workbook,{bookType:'xlsx',type:'base64'});
  const where={userId:owner.id};
  const existing=await Product.create({nom:'Produit historique QA',codeBarre:'00099',stock:11,prix:10,devise:'CDF',...where});
  const beforeCount=await Product.count({where});
  await navigate('/products');
  await wait('catalogue et sélecteur XLSX en place',()=>run(`!!document.querySelector('input[accept=".xlsx,.xls"]')&&document.body.innerText.includes('Produit historique QA')`));
  const upload=()=>run(`(()=>{const el=document.querySelector('input[accept=".xlsx,.xls"]');const dt=new DataTransfer();dt.items.add(new File([Uint8Array.from(atob(${JSON.stringify(bytes)}),c=>c.charCodeAt(0))],'Catalogue-fictif.xlsx'));el.files=dt.files;el.dispatchEvent(new Event('change',{bubbles:true}));return true})()`);
  const preview=()=>run(`(()=>{const pane=document.querySelector('.ic-import-review');return pane?.textContent.includes('00123')&&pane.textContent.includes('Code-barres numérique')&&!!pane.querySelector('input[aria-label="Importer la ligne 3"]')&&!pane.querySelector('input[aria-label="Importer la ligne 4"],input[aria-label="Importer la ligne 5"]')&&[...pane.querySelectorAll('input[type=checkbox]')].every(input=>!input.checked)})()`);
  assert(await upload());
  await wait('aperçu sans présélection ni lignes invalides sélectionnables',preview);
  assert.equal(await Product.count({where}),beforeCount,'Preview must not write');
  assert(await click('Annuler'));
  await wait('annulation sans aperçu',()=>run("!document.querySelector('.ic-import-review')"));
  assert.equal(await Product.count({where}),beforeCount,'Cancel must not write');
  assert(await upload());
  await wait('nouvel aperçu sans présélection',preview);
  assert(await run(`document.querySelector('input[aria-label="Importer la ligne 2"]').click();true`));
  await wait('créer seulement la ligne choisie',()=>click('Créer 1 produit(s)'));
  await wait('fin de la confirmation',()=>run("!document.querySelector('.ic-import-review')"));
  const saved=await Product.findOne({where:{...where,codeBarre:'00123'}});
  assert(saved,'The exact text barcode must reach PostgreSQL');
  assert.equal(saved.nom,'Portable QA');
  assert.equal(saved.devise,'USD');
  assert.equal(Number(saved.prix),12.5);
  assert.equal(Number(saved.stock),5);
  assert.equal(saved.metadata.RAM,'8 Go');
  assert.equal(saved.metadata.posFamilyName,'Portable QA');
  assert.equal(await Product.count({where:{...where,codeBarre:'123'}}),0);
  assert.equal(await Product.count({where}),beforeCount+1);
  await existing.reload();
  assert.equal(existing.nom,'Produit historique QA');
  assert.equal(Number(existing.stock),11);
  assert.equal(Number(existing.prix),10);
  console.log('Import Excel : zéros initiaux, configuration, sélection explicite et intégrité du catalogue confirmés en PostgreSQL.');

  // Finish the same real POS session from the cash screen, with a counted discrepancy.
  const unchangedJournal=await JournalEntry.count({where:{userId:owner.id}});
  assert.equal(Number((await register.reload()).expectedBalance),17500);
  await navigate('/cash?branchKey=0');
  await wait('ouvrir la clôture de la caisse centrale',()=>click('Clôturer'));
  await wait('montant compté',()=>select('.sa-form input[type=number]','17400'));
  assert(await run("document.querySelector('.sa-form .sa-check input').click();true"));
  await wait('justification obligatoire pour un écart',()=>run(
   "document.querySelector('.sa-form .pc-difference strong')?.textContent.includes('-100') && document.querySelector('.sa-form textarea')?.validity.valueMissing"));
  assert(await click('Confirmer'));
  assert.equal(cashClosePosts,0,'Unjustified discrepancy must not submit');
  assert.equal((await register.reload()).status,'OPEN');
  const reason='Écart fictif de comptage';
  assert(await select('.sa-form textarea',reason,'HTMLTextAreaElement'));
  await wait('confirmer la clôture justifiée',()=>click('Confirmer'));
  await wait('session clôturée dans PostgreSQL',async()=>(await register.reload()).status==='CLOSED');
  assert.equal(Number(register.expectedBalance),17500);
  assert.equal(Number(register.closingBalance),17400);
  assert.equal(Number(register.closedBy),Number(owner.id));
  assert.equal(register.note,reason);
  assert.equal(cashClosePosts,1);
  const historyShowsClose=()=>run(`[...document.querySelectorAll('.pc-cash tbody tr')].some(r=>{
   const digits=(i)=>r.cells[i]?.textContent.replace(/[^0-9-]/g,'');
   return r.cells[0]?.querySelector('strong')?.textContent==='#'+${register.id}
     && r.cells[1]?.textContent.includes('Clôturée') && digits(3)==='17500'
     && digits(4)==='17400' && digits(5)==='-100';
  })`);
  await wait('clôture et écart dans l’historique',historyShowsClose);
  const beforeCloseReload=await run('performance.timeOrigin');
  await cdp('Page.reload');
  await wait('document de clôture rechargé',async()=>await run('performance.timeOrigin')!==beforeCloseReload);
  await wait('historique de clôture persistant',historyShowsClose);
  assert.equal(await JournalEntry.count({where:{userId:owner.id}}),unchangedJournal);
  console.log('Clôture de caisse : écart de -100 CDF justifié, 17 500 CDF attendus / 17 400 comptés, historique persistant et journal inchangé.');

  // A second independent merchant logs in normally on a fresh browser origin.
  // Reuse the same disposable database, never the production or Render pilot.
  const usdEmail='browser-recette-usd@example.com';
  const usdName='Article exclusif USD QA';
  const usdOwner=await User.create({nom:'Recette USD',email:usdEmail,motDePasse:password,role:'admin',typeActivite:'bar',
   isVerified:true,isAdminValidated:true,entreprise:{nom:'Boutique fictive USD',devise:'USD'},
   preferences:{language:'fr',currency:'USD',exchangeRate:2500}});
  const usdProduct=await Product.create({nom:usdName,prix:10,prixAchat:4,devise:'USD',stock:2,userId:usdOwner.id});
  const usdSessionId=randomBytes(16).toString('hex');
  await usdOwner.update({activeSessions:[{sessionId:usdSessionId}]});
  const usdAuth=token(usdOwner.id,usdSessionId).accessToken;
  const usdOpened=await fetch(base+'/api/cash/open',{method:'POST',
   headers:{Authorization:'Bearer '+usdAuth,'Content-Type':'application/json'},
   body:JSON.stringify({openingBalance:20})});
  assert.equal(usdOpened.status,201);
  const usdRegister=await CashSession.findOne({where:{userId:usdOwner.id,status:'OPEN'}});
  assert(usdRegister);
  assert.equal(usdRegister.currency,'USD');
  assert.equal(Number(usdRegister.expectedBalance),20);
  const snapshot=async()=>{
   const where={userId:owner.id};
   return {
    sales:await Sale.findAll({where,order:[['id','ASC']],raw:true}),
    journal:await JournalEntry.findAll({where,order:[['id','ASC']],raw:true}),
    products:await Product.findAll({where,order:[['id','ASC']],raw:true}),
    sessions:await CashSession.findAll({where,order:[['id','ASC']],raw:true}),
   };
  };
  const cdfBefore=await snapshot();

  await cdp('Page.navigate',{url:'about:blank'});
  await wait('quitter le document CDF',()=>run("location.href==='about:blank'"));
  await cdp('Storage.clearDataForOrigin',{origin:base,storageTypes:'all'});
  await cdp('Network.clearBrowserCookies');
  await navigate('/login');
  await wait('formulaire de connexion USD',()=>select('#login-email',usdEmail));
  assert(await select('input[type=password]',password));
  await wait('connexion de la boutique USD',()=>click('Se connecter'));
  await wait('authentification USD',()=>run("location.pathname!=='/login'"));
  await navigate('/pos');
  await wait('uniquement le catalogue USD',()=>run(`(()=>{
   const cards=[...document.querySelectorAll('.lumo-pos-product')];
   return cards.length===1&&cards[0].textContent.includes(${JSON.stringify(usdName)})
    &&!document.body.innerText.includes(${JSON.stringify(name)})
    &&document.body.innerText.includes('Caisse ouverte');
  })()`));
  assert(await run("document.querySelector('.lumo-pos-product').click();true"));
  await wait('finaliser la vente USD',()=>click('Finaliser la vente'));
  await wait('client de passage USD',()=>click('Client de passage'));
  const usdSale=await wait('vente USD persistée',()=>Sale.findOne({where:{userId:usdOwner.id}}));
  assert.equal(usdSale.devise,'USD');
  assert.equal(Number(usdSale.montantTotal),10);
  assert.equal(Number(usdSale.cashSessionId),Number(usdRegister.id));
  assert.equal(Number((await usdProduct.reload()).stock),1);
  assert.equal(Number((await usdRegister.reload()).expectedBalance),30);
  const usdPostings=await JournalEntry.findAll({where:{userId:usdOwner.id,event:'SALE',reference:String(usdSale.id)}});
  assert.equal(usdPostings.length,1);
  assert.equal(Number(usdPostings[0].amount),10);
  assert.equal(usdPostings[0].currency,'USD');
  assert.equal(usdPostings[0].debitAccount,'CASH');
  assert.equal(salePosts,3);
  await navigate('/sales');
  await wait('historique USD sans les ventes CDF',()=>run(`(()=>{
   const rows=[...document.querySelectorAll('tbody tr')];
   return rows.length===1&&rows[0].innerText.includes('#'+${JSON.stringify(String(usdSale.id).slice(-6).toUpperCase())})
    &&rows[0].innerText.includes('USD');
  })()`));
  assert.deepEqual(await snapshot(),cdfBefore,'USD sale must not alter any CDF data');
  console.log('Deux boutiques : catalogue et historique USD isolés, 10 USD encaissés, stock 2 → 1, caisse 20 → 30 USD ; ventes, stock, clôture et journal CDF inchangés.');

  // The Bar workspace is intrinsic to the new USD Bar sector.
  await navigate('/settings#modules');
  await wait('configuration chargée',()=>run(`!!document.querySelector('.lumo-module-settings .lumo-module-core')`));
  assert.equal(await run(`!!document.querySelector('button[role=switch][aria-label="Service Bar"]')`),false);
  await navigate('/settings#profile');
  await wait('type de commerce non modifiable',()=>run(`document.querySelector('.lumo-business-type-locked')?.textContent.includes('Bar & lounge')`));
  await navigate('/bar');
  await wait('créer la table du bar',()=>click('Nouvelle table'));
  await wait('nom de table',()=>select('.bar-form label input','T1 QA'));
  await wait('enregistrer la table',()=>click('Enregistrer'));
  await wait('ouvrir la commande de table',()=>click('Nouvelle commande'));
  await wait('ajouter un article USD au brouillon',()=>run(`(()=>{const b=[...document.querySelectorAll('.bar-product-list button')].find(x=>x.textContent.includes(${JSON.stringify(usdName)}));if(!b)return false;b.click();return true})()`));
  await wait('enregistrer le brouillon Bar',()=>click('Enregistrer / actualiser les prix'));
  const {BarTicket}=require('../models');
  const barDraft=await wait('commande Bar enregistrée',()=>BarTicket.findOne({where:{userId:usdOwner.id,status:'OPEN'}}).then(r=>r&&Number(r.total)===10?r:null));
  assert.equal(Number((await usdProduct.reload()).stock),1,'Draft must not deduct stock');
  await wait('marquer la commande servie',()=>click('Marquer servie'));
  await wait('confirmer service physique',()=>click('Confirmer le service'));
  await wait('service physique confirmé',async()=>!!(await barDraft.reload()).servedAt);
  assert.equal(Number((await usdProduct.reload()).stock),0);
  assert.equal(Number((await usdRegister.reload()).expectedBalance),30);
  assert.equal(await Sale.count({where:{userId:usdOwner.id}}),1);
  await wait('ouvrir confirmation de règlement Bar',()=>click('Régler exactement'));
  await wait('régler la commande Bar',()=>click('Confirmer l’encaissement'));
  await wait('commande Bar réglée',async()=>(await barDraft.reload()).status==='PAID');
  assert.equal(Number((await usdRegister.reload()).expectedBalance),40);
  assert.equal(Number((await usdProduct.reload()).stock),0);
  assert.equal(await Sale.count({where:{userId:usdOwner.id}}),2);
  assert.deepEqual(await snapshot(),cdfBefore);
  console.log('Bar : brouillon stock intact, service stock 1 → 0 sans encaissement, règlement POS (10 USD) caisse 30 → 40 sans second décrément ; CDF intact.');
  const liquidItem=await Product.create({nom:'Bouteille QA liquide',prix:15,prixAchat:10.01,devise:'USD',stock:1,userId:usdOwner.id,metadata:{volumeMl:750}});
  await require('../utils/cache').invalidateCache('products');
  await navigate('/bar');
  await wait('sélection liquide disponible',()=>run(`(()=>{const s=document.querySelector('.bar-liquid select');return !!s&&[...s.options].some(o=>o.value===${JSON.stringify(String(liquidItem.id))})})()`));
  await wait('choisir bouteille physique',()=>select('.bar-liquid select',String(liquidItem.id),'HTMLSelectElement'));
  await wait('confirmer bouteille pleine',()=>run(`(()=>{const b=document.querySelector('.bar-liquid input[type=checkbox]');if(!b)return false;if(!b.checked)b.click();return b.checked})()`));
  await wait('ouvrir bouteille scellée',()=>click('Confirmer l’ouverture'));
  const {BarBottle}=require('../models');
  const bottle=await wait('stock liquide 750 ml',()=>BarBottle.findOne({where:{userId:usdOwner.id,productId:liquidItem.id}}));
  assert.equal(bottle.remainingMl,750);assert.equal(Number((await liquidItem.reload()).stock),0);
  await wait('ouvrir formulaire perte',()=>click('Enregistrer une perte'));
  await wait('volume perdu',()=>select('.bar-liquid form:last-of-type input[type=number]','50'));
  await wait('motif perte',()=>select('.bar-liquid form:last-of-type input[maxlength="250"]','Perte test navigateur'));
  await wait('confirmer perte physique',()=>run(`(()=>{const b=document.querySelector('.bar-liquid form:last-of-type input[type=checkbox]');if(!b)return false;if(!b.checked)b.click();return b.checked})()`));
  await wait('enregistrer perte 50 ml',()=>click('Confirmer la perte'));
  await wait('volume 700 ml après perte',async()=>(await bottle.reload()).remainingMl===700);
  assert.equal(Number((await usdRegister.reload()).expectedBalance),40);assert.equal(Number((await liquidItem.reload()).stock),0);assert.deepEqual(await snapshot(),cdfBefore);
  console.log('Stock liquide : bouteille 750 ml ouverte, stock scellé 1 → 0, perte 50 ml, reste 700 ml ; caisse USD et boutique CDF intactes.');
  await wait('ouvrir formulaire recette',()=>click('Nouvelle recette'));
  await wait('nom de recette',()=>select('.bar-recipes form input[maxlength="120"]','Verre QA 50 ml'));
  await wait('prix recette',()=>select('.bar-recipes form input[step="0.01"]','5'));
  await wait('ingrédient disponible',()=>run(`(()=>{const s=document.querySelector('.bar-recipes form select');return !!s&&[...s.options].some(o=>o.value===${JSON.stringify(String(liquidItem.id))})})()`));
  await wait('sélection ingrédient',()=>select('.bar-recipes form select',String(liquidItem.id),'HTMLSelectElement'));
  await wait('enregistrer recette',()=>click('Enregistrer la recette'));
  const {BarRecipe}=require('../models');const recipe=await wait('recette enregistrée',()=>BarRecipe.findOne({where:{userId:usdOwner.id,name:'Verre QA 50 ml'}}));
  await wait('nouvelle commande recette',()=>click('Nouvelle commande'));
  await wait('choisir recette dans carte',()=>run(`(()=>{const b=[...document.querySelectorAll('.bar-product-list button')].find(x=>x.textContent.includes('Verre QA 50 ml'));if(!b)return false;b.click();return true})()`));
  await wait('enregistrer commande recette',()=>click('Enregistrer / actualiser les prix'));
  const recipeTicket=await wait('brouillon recette enregistré',()=>BarTicket.findOne({where:{userId:usdOwner.id,status:'OPEN'}}).then(r=>r&&Number(r.total)===5?r:null));
  await wait('marquer recette servie',()=>click('Marquer servie'));
  await wait('confirmer service recette',()=>click('Confirmer le service'));
  await wait('ingrédient consommé',async()=>(await bottle.reload()).remainingMl===650);
  assert.equal(Number((await usdRegister.reload()).expectedBalance),40);
  await wait('règlement recette',()=>click('Régler exactement'));await wait('confirmer règlement recette',()=>click('Confirmer l’encaissement'));
  await wait('recette réglée',async()=>(await recipeTicket.reload()).status==='PAID');
  assert.equal(Number((await usdRegister.reload()).expectedBalance),45);assert.equal((await bottle.reload()).remainingMl,650);
  assert.equal(Number((await Product.findByPk(recipe.productId)).stock),0);assert.deepEqual(await snapshot(),cdfBefore);
  console.log('Recette Bar : 50 ml servis (700 → 650 ml), caisse 40 → 45 USD uniquement au paiement, aucune unité virtuelle créée ; CDF intact.');








 } finally {
  ws?.close();
  if(chrome&&chrome.exitCode===null){chrome.kill();await Promise.race([once(chrome,'exit').catch(()=>{}),pause(1000)]);if(chrome.exitCode===null&&chrome.signalCode===null)chrome.kill('SIGKILL');}
  if(server){server.closeAllConnections();await new Promise(r=>server.close(r));}
  await sequelize.close();
  if(profile)await rm(profile,{recursive:true,force:true,maxRetries:3});
 }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
