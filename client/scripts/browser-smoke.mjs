// Real browser, local static build and synthetic public/role API fixtures.
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {mkdtemp,readFile,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {performance} from 'node:perf_hooks';
import * as XLSX from 'xlsx';
const root=path.resolve('build'),out=path.resolve('browser-evidence');
await mkdir(out,{recursive:true});
const profile=await mkdtemp(path.join(tmpdir(),'lumo-chrome-'));
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.json':'application/json','.webmanifest':'application/manifest+json','.woff2':'font/woff2'};
const reportsOnly=process.env.LUMO_REPORTS_SMOKE_ONLY==='1';
let barScenario=false;
let role=null, backupScenario='demo', successfulCheckout=false, purchaseCurrencyScenario=false;const requests=[];
let scheduleFixture={enabled:false,time:'00:00',timezone:'Africa/Kinshasa',available:true},scheduleWrites=0;
const moduleCatalog={pos:['products','sales'],barcode:['pos'],purchases:['products'],suppliers:[],documents:['clients'],analytics:[],ai:['analytics'],crm:['clients'],budgets:[],expenseApprovals:[],accounting:[],receivables:['clients'],treasury:['accounting'],hr:[],staffAssignments:['hr'],leave:['hr'],payroll:['hr']};
const moduleDefaults=['pos','purchases','documents','crm','budgets','expenseApprovals','accounting','receivables','treasury','hr','staffAssignments','leave','payroll'];
const profileKeys=['name','address','phone','email','registration','taxId','footer'];
let billingFixture={revision:0,fields:Object.fromEntries(profileKeys.map(k=>[k,''])),issuer:{name:'Synthetic company'}};
let modulePlan={revision:0,enabled:[...moduleDefaults],configured:false};
let notificationTest=false;
let sessionFixture=[
 {id:'a'.repeat(64),current:true,device:'Android',browser:'Chrome',createdAt:'2026-12-08T12:00:00Z'},
 {id:'b'.repeat(64),current:false,device:'Windows',browser:'Firefox',createdAt:'2026-12-08T09:00:00Z'},
];
let refundWrites=0;
const historicalRefundSale={id:7701,devise:'USD',montantTotal:10,tauxChange:2500,methodePaiement:'Espèces',statut:'Complétée',createdAt:'2026-12-08T12:00:00Z',articles:[{nom:'Article de recette',prixUnitaire:10,quantite:1}]};
let onboardingScenario=false,onboardingRecordedSales=0,cashCheckFixtureFailed=false,statsScenario=false;
const longProductName='Café de Matadi torréfié, paquet familial 500 grammes — RéférenceEXTRALONGUE123456789';
const saleFixture={attempts:0,checks:0,stock:3,recorded:null,visible:false};
let slowPos=null;
let importPreviews=0, importWrites=0;
let familyScenario=false,familyWrites=0,expiryScenario=false,expiryMarkRead=0,expiryWindowDays=30,expiryPrefWrites=0;
const familyRows=[
 {id:41,nom:'Portable 3 Go Intel',categorie:'Informatique',codeBarre:'000410',devise:'CDF',prix:180000,stock:4,metadata:{posFamilyName:'Pavilion Recette'},variantes:[]},
 {id:42,nom:'Portable 8 Go NVIDIA GTX 1650',categorie:'Informatique',codeBarre:'000420',devise:'CDF',prix:290000,stock:1,metadata:{posFamilyName:'Pavilion Recette'},variantes:[]},
 {id:43,nom:'Portable 16 Go RTX',categorie:'Informatique',codeBarre:'000430',devise:'CDF',prix:340000,stock:0,metadata:{posFamilyName:'Pavilion Recette'},variantes:[]}
];
const server=createServer(async(req,res)=>{
 try{
 const pathname=new URL(req.url,'http://127.0.0.1').pathname;
 if(pathname.startsWith('/api/')){
  const send=(status,body)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(body))};
  const endpoint=pathname.replace(/^\/api\//,'');requests.push({role,endpoint,method:req.method,clientHeader:req.headers['x-lumo-client']||null,bearer:!!req.headers.authorization});
  if(endpoint==='auth/login'&&req.method==='POST')return send(400,{message:'"email" must be a valid email'});
  if(!role)return send(401,{message:'Synthetic unauthenticated API'});
  if(endpoint==='auth/refresh')return req.headers['x-lumo-client']==='1'?send(200,{token:'synthetic-browser-token-'+role}):send(403,{message:'Missing client header'});
  if(req.headers.authorization!=='Bearer synthetic-browser-token-'+role)return send(401,{message:'Synthetic token required'});
  const user={typeActivite:barScenario?'bar':'commerce-general',id:role==='admin'?101:role==='caissier'?103:102,nom:'CI '+role,email:role+'@example.invalid',role,permissions:role==='admin'?[]:role==='caissier'?['pos','sales.add','products','cash']:['products'],entreprise:{nom:'Synthetic company',devise:'CDF'},preferences:{theme:'light',language:'fr',currency:statsScenario?'USD':'CDF',exchangeRate:2500,enabledModules:['products','cash']}};
  if(barScenario&&endpoint==='bar')return send(200,{data:{tables:[{id:801,name:'Table Terrasse QA',zone:'Terrasse',capacity:4,active:true,revision:1}],open:[],recent:[{id:800,tableId:801,status:'PAID',currency:'CDF',total:1000,lines:[],saleId:701,revision:3}]}});
  if(barScenario&&endpoint==='bar/recipes')return send(200,{data:{recipes:[{id:802,productId:803,name:'Boisson fraîche QA — recette de 50 ml',price:1000,currency:'CDF',version:1,active:true,ingredients:[{productId:804,ml:50}]}],pages:1,count:1}});
  if(barScenario&&endpoint==='bar/liquid')return send(200,{data:{bottles:[{id:805,productName:'Bouteille fictive QA',volumeMl:750,remainingMl:700,revision:2,currency:'CDF',costMinor:'750000'}],recent:[{id:806,bottleId:805,kind:'SERVICE',quantityMl:50,reason:'Recette fictive'}],pages:1,page:1,count:1}});
  if(barScenario&&endpoint==='products')return send(200,{data:{data:[{id:804,nom:'Bouteille fictive QA',prix:12000,devise:'CDF',availableStock:1,variantes:[],metadata:{volumeMl:750}}],pagination:{pages:1}}});
  if(endpoint==='auth/profile')return send(200,{user:{...user,workspaceModules:modulePlan.configured?modulePlan.enabled:null}});
  if(endpoint==='workspace/module-settings'&&role==='admin'){
   if(req.method==='GET')return send(200,{data:{plan:modulePlan,catalog:moduleCatalog,core:['products','sales','clients']}});
   const chunks=[];for await(const chunk of req)chunks.push(chunk);
   const patch=JSON.parse(Buffer.concat(chunks).toString());
   if(patch.revision!==modulePlan.revision)return send(409,{error:'MODULE_PLAN_CHANGED',plan:modulePlan});
   const before=modulePlan.enabled;
   const requires=(id,dep)=>moduleCatalog[id]?.some(next=>next===dep||requires(next,dep));
   const blockers=before.filter(id=>id!==patch.id&&requires(id,patch.id));
   if(!patch.enabled&&blockers.length)return send(409,{error:'MODULE_REQUIRED',blockers});
   const next=new Set(before);
   const add=id=>{if(Object.hasOwn(moduleCatalog,id)&&!next.has(id)){next.add(id);moduleCatalog[id].forEach(add);}};
   if(patch.enabled)add(patch.id);else next.delete(patch.id);
   const enabled=Object.keys(moduleCatalog).filter(id=>next.has(id));
   modulePlan={revision:modulePlan.revision+1,enabled,configured:true};
   return send(200,{data:{plan:modulePlan,added:enabled.filter(x=>!before.includes(x))}});
  }
  if(endpoint==='documents/billing-profile'&&role==='admin'){
   if(req.method==='PUT'){
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    const next=JSON.parse(Buffer.concat(chunks).toString());
    if(next.revision!==billingFixture.revision)return send(409,{message:'Conflict'});
    billingFixture={revision:next.revision+1,fields:next.fields,issuer:{name:next.fields.name}};
   }
   return send(200,{data:billingFixture});
  }
  if(endpoint==='backup/history'&&role==='admin'){
   if(backupScenario==='demo')return send(403,{code:'PILOT_FEATURE_DISABLED'});
   if(backupScenario==='denied')return send(403,{message:'No access'});
   if(backupScenario==='temporary')return send(503,{message:'Temporary failure'});
   const rows=backupScenario==='proof'?[{
    id:991,ownerId:101,mode:'SCHEDULED',status:'RUNNING',archiveId:'01f00000-2be0-4000-8000-000000000004',digest:'a'.repeat(64),
    bytes:1104,createdAt:'2025-01-01T03:30:00Z',finishedAt:null,
   },{id:992,ownerId:101,mode:'DOWNLOAD',status:'GENERATED',archiveId:'01f00000-2be0-4000-8000-000000000005',digest:'b'.repeat(64),createdAt:'2025-01-01T06:00:00Z'}]:[];
   return send(200,{data:{ready:true,rows,total:rows.length,schedule:scheduleFixture,lastSuccess:{mode:'DOWNLOAD',status:'GENERATED',finishedAt:'2026-12-08T06:00:00Z'}}});
  }
  if(endpoint==='backup/schedule'&&role==='admin'&&req.method==='PUT'){
   if(backupScenario!=='ready')return send(403,{code:'PILOT_FEATURE_DISABLED'});
   const chunks=[];for await(const chunk of req)chunks.push(chunk);const prefs=JSON.parse(Buffer.concat(chunks));
   if(typeof prefs.enabled!=='boolean'||prefs.time!=='20:30'||Object.keys(prefs).length!==2)return send(400,{message:'Wrong schedule'});
   scheduleWrites++;scheduleFixture={...scheduleFixture,...prefs};
   return send(200,{data:scheduleFixture});
  }
  if(endpoint==='auth/sessions'&&role==='admin')return send(200,{data:{sessions:sessionFixture}});
  if(endpoint==='auth/sessions/'+'b'.repeat(64)&&req.method==='DELETE'&&role==='admin'){
   sessionFixture=sessionFixture.filter(x=>x.current);
   return send(200,{data:{sessions:sessionFixture,revoked:1}});
  }
  if(endpoint==='notifications/test'&&role==='admin'&&req.method==='POST'){
   const created=!notificationTest;notificationTest=true;
   return send(200,{data:{created,available:true}});
  }
  if(expiryScenario&&role==='admin'){
   if(endpoint==='notifications/preferences'){
    if(req.method==='PUT'){const items=[];for await(const chunk of req)items.push(chunk);const body=JSON.parse(Buffer.concat(items));if(body.expiryNoticeDays!==7||!Array.isArray(body.muted))return send(400,{});expiryWindowDays=7;expiryPrefWrites++;}
    return send(200,{data:{muted:[],categories:[{key:'EXPIRY',label:'Péremption des lots'}],lastScanAt:null,expiryNoticeDays:expiryWindowDays,expiryNoticeOptions:[7,14,30]}});
   }
   if(endpoint==='notifications/center'&&expiryWindowDays===7)return send(200,{data:{rows:[{id:9002,titre:'Lots proches de la péremption',contenu:'Lot à échéance dans les 7 jours.',category:'EXPIRY',type:'WARNING',lu:false,targetPath:'/inventory?tab=lots&expiry=near&days=7',createdAt:'2026-12-08T12:00:00Z'}],total:1,unread:1}});
   if(endpoint==='notifications/center')return send(200,{data:{rows:[{id:9001,titre:'Lots qui expirent aujourd’hui',contenu:'Le lot EXPIRE-MAINTENANT a une unité restante.',category:'EXPIRY',type:'ERROR',lu:false,targetPath:'/inventory?tab=lots&expiry=today',createdAt:'2026-12-08T12:00:00Z'}],total:1,unread:1}});
   if(['notifications/9001/read','notifications/9002/read'].includes(endpoint)&&req.method==='PUT'){expiryMarkRead++;return send(200,{data:{updated:1}});}
   if(endpoint==='workspace/context')return send(200,{data:{organization:{id:1,name:'Synthétique'}}});
   if(endpoint==='workspace/branches'||endpoint==='workspace/warehouses')return send(200,{data:[]});
   if(endpoint==='inventory/lots'){
    const url=new URL(req.url,'http://127.0.0.1'),filter=url.searchParams.get('expiry'),days=Number(url.searchParams.get('days')||30);
    const rows=filter==='near'?[{id:901,productId:1,productName:'Lait fictif',code:'EXPIRE-BIENTÔT',locationKey:0,quantity:3,expiresOn:'2026-12-11'}]:
     [{id:900,productId:1,productName:'Lait fictif',code:'EXPIRE-MAINTENANT',locationKey:0,quantity:1,expiresOn:'2026-12-08'}];
    if(!['near','today'].includes(filter))return send(400,{message:'Unexpected filter'});
    return send(200,{data:{rows,total:1,page:1,today:'2026-12-08',expiryUntil:days===7?'2026-12-15':'2027-01-07',noticeDays:days}});
   }
  }
  if(endpoint==='notifications/center'&&role==='admin'){
   const rows=notificationTest?[{id:2001,titre:'Notification de test',contenu:'Essai interne',type:'INFO',lu:false,createdAt:'2026-12-08T12:00:00Z'}]:[];
   return send(200,{data:{rows,total:rows.length,unread:rows.length}});
  }
  if(endpoint==='notifications/preferences'&&role==='admin')return send(200,{data:{muted:[],categories:[],lastScanAt:null}});
  if(role==='admin'&&endpoint==='finance/accounting/accounts')return send(200,{data:{accounts:[{code:'CASH',label:'Caisse'}]}});
  if(role==='admin'&&endpoint==='finance/accounting/balance')return send(200,{data:{rows:[]}});
  if(role==='admin'&&endpoint==='finance/journal'){
   const params=new URL(req.url,'http://127.0.0.1').searchParams,all=params.get('scope')==='all';
   const item=(id,reference)=>({id,reference,event:'VENTE',createdAt:'2026-12-08T03:00:00Z',debitAccount:'CASH',creditAccount:'REVENUE',amount:25,currency:'CDF'});
   if(params.get('currency')!=='CDF'&&all)return send(400,{message:'Missing currency filter'});
   const rows=all?[item(10,'PAGE-COURANTE'),item(5,'HORS-PAGE')]:[item(10,'PAGE-COURANTE')];
   return send(200,{data:{rows,timezone:'UTC',total:2,...(all?{allRows:true}:{})}});
  }
  if(role==='admin'&&endpoint==='purchases')return send(200,{success:true,data:{purchaseExchangeRate:2500,data:[{id:71,numeroFacture:'000071',devise:'USD',montantTotal:42,statut:'Reçu',approvalState:'APPROVED',createdAt:'2026-12-08T10:00:00Z',articles:[]}]}});
  if(purchaseCurrencyScenario&&role==='admin'&&endpoint==='products'&&req.method==='GET')
   return send(200,{success:true,data:{data:[{id:82,nom:'Article QA CDF',prixAchat:4000,devise:'CDF'}]}});
  if(role==='admin'&&endpoint==='purchases/export'){
   const params=new URL(req.url,'http://127.0.0.1').searchParams;
   if(params.get('approval')!=='APPROVED'||params.get('status')!=='ALL'||params.get('search')!=='')return send(400,{message:'Missing purchase filters'});
   const rows=[{id:71,numeroFacture:'000071',devise:'USD',montantTotal:'42.00',statut:'Reçu',approvalState:'APPROVED',createdAt:'2026-12-08T10:00:00Z',tauxChange:null},
    {id:50,numeroFacture:'000050',supplierName:'Fournisseur hors page',devise:'CDF',montantTotal:'125000.00',statut:'Reçu',approvalState:'APPROVED',createdAt:'2026-12-08T09:00:00Z',tauxChange:'2500'}];
   return send(200,{data:{allRows:true,total:rows.length,rows,locationScope:'all',warehouseName:null}});
  }
  if(endpoint==='sales/export'&&role==='admin'&&req.method==='GET'){
   const rows=[historicalRefundSale,{id:7702,devise:'USD',montantTotal:42,methodePaiement:'Espèces',statut:'Complétée',createdAt:'2026-12-08T11:00:00Z'},{id:7600,devise:'CDF',montantTotal:250,methodePaiement:'Espèces',statut:'Complétée',createdAt:'2026-12-08T02:00:00Z'}];
   return send(200,{data:{rows:rows.map(r=>({id:r.id,devise:r.devise,montantTotal:r.montantTotal,methodePaiement:r.methodePaiement,statut:r.statut,createdAt:r.createdAt,tauxChange:r.tauxChange,lineCount:r.articles?.length??null})),complete:true,total:3,timeZone:'Africa/Kinshasa'}});
  }
  if(endpoint==='sales'&&role==='admin'&&req.method==='GET')return send(200,{success:true,data:{data:[historicalRefundSale,{id:7702,devise:'USD',montantTotal:42,methodePaiement:'Espèces',statut:'Complétée',createdAt:'2026-12-08T11:00:00Z',articles:[]}]}});
  if(endpoint==='sales/7701/refund'&&role==='admin'&&req.method==='POST'){
   const chunks=[];for await(const chunk of req)chunks.push(chunk);
   const body=JSON.parse(Buffer.concat(chunks).toString());refundWrites++;
   if(!body.operationId||body.reason!=='Retour accepté' || body.confirmLateRefund!==true)return send(409,{message:'Confirmation manquante'});
   historicalRefundSale.statut='Remboursée';
   return send(200,{success:true,data:historicalRefundSale});
  }
  if(statsScenario&&role==='admin'&&endpoint==='stats/analytics'){
   const period=new URL(req.url,'http://127.0.0.1').searchParams.get('period');
   return send(200,{success:true,data:{
    periodData:period==='today'?[{date:'2026-12-08',revenue:8125}]:[{date:'2026-12-07',revenue:47000},{date:'2026-12-08',revenue:8125}],
    stockByCategory:[{id:1,label:'Accessoires et pièces de rechange',value:9},{id:2,label:'Papeterie',value:24},{id:3,label:'Électronique',value:30}],
    topProducts:[{nom:longProductName,quantite:900,revenu:880000000}],
    monthlyRevenue:{labels:['Juil.','Août','Sept.','Oct.','Nov.','Déc.'],values:[80000,43000,49000,200000000,-15000,127000]}
   }});
  }
  if(onboardingScenario&&role==='admin'){
   if(endpoint==='stats/dashboard')return send(200,{success:true,data:{summary:{totalSales:onboardingRecordedSales,totalProducts:0},recentSales:[]}});
   if(endpoint==='stats/sales-chart')return send(200,{success:true,data:[]});
   if(endpoint==='stats/analytics')return send(200,{success:true,data:{topProducts:[]}});
   if(endpoint==='finance/treasury/accounts')return send(200,{success:true,data:{rows:[],cash:null,accountingCurrency:'CDF'}});
  }
  if(endpoint==='auth/logout'){role=null;return send(200,{success:true})}
  if(endpoint==='notifications/summary')return send(200,{success:true,data:{unread:role==='admin'?3:0}});
  if(endpoint==='notifications/refresh')return send(200,{success:true,data:{created:0}});
  if(reportsOnly&&role==='admin'){
   const params=new URL(req.url,'http://127.0.0.1').searchParams;
   const date='2026-12-09T23:15:30Z';
   if(endpoint==='activites'){
    const filtered=params.get('date')==='2026-12-10';
    if(filtered)await new Promise(resolve=>setTimeout(resolve,450));
    return send(200,{success:true,data:{total:1,pages:1,activities:[{id:1,type:'PRODUIT',description:filtered?'Activité filtrée':'Activité initiale',createdAt:date,source:'META-A-EXCLURE'}]}});
   }
   if(endpoint==='products/all/history')return send(200,{success:true,data:[
    {id:1,type:'SORTIE',createdAt:date,product:{nom:'Article retenu'},quantite:-2,ancienStock:14,nouveauStock:12,raison:'Vente'},
    {id:2,type:'ENTREE',createdAt:'2026-12-09T18:00:00Z',product:{nom:'Article à exclure'},quantite:2,ancienStock:2,nouveauStock:4},
   ]});
   const contact={id:1,nom:'Client de recette',email:'client@example.invalid',telephone:'000142',adresse:'Adresse fictive',noteInterne:'META-A-EXCLURE'};
   if(endpoint==='clients')return send(200,{success:true,data:{data:[contact],pagination:{total:1,pages:1}}});
   if(endpoint==='fournisseurs')return send(200,{success:true,data:[{...contact,nom:'Fournisseur de recette',telephone:'000243',categorie:'Informatique'}]});
  }
  if(endpoint==='activites'&&role==='admin')return send(200,{success:true,data:{activities:[],total:0,pages:1,currentPage:1}});
  if(role==='admin'&&req.method==='POST'&&endpoint.startsWith('products/bulk')){
   const chunks=[];for await(const chunk of req)chunks.push(chunk);
   const body=JSON.parse(Buffer.concat(chunks).toString());
   if(endpoint==='products/bulk/preview'){
    importPreviews++;
    if(JSON.stringify(body.rows.map(r=>[r.line,r.product.codeBarre,r.product.prix,r.problem||null]))!==JSON.stringify([[2,'00123',12.5,null],[4,'00124',15,null],[5,null,12,'barcode_as_number']]))return send(400,{message:'Invalid spreadsheet parsing'});
    return send(200,{data:{token:'preview-fixture',rows:body.rows.map(r=>({line:r.line,name:r.product.nom,barcode:r.product.codeBarre,code:r.problem||'ready',price:r.product.prix,currency:r.product.devise,stock:r.product.stock}))}});
   }
   if(endpoint==='products/bulk/confirm'&&body.token==='preview-fixture'&&JSON.stringify(body.selectedLines)==='[4]'){
    importWrites++;
    return send(201,{data:{createdCount:1}});
   }
   throw Error('Unexpected bulk product write');
  }
  if(familyScenario&&role==='admin'&&endpoint==='products/export'&&req.method==='GET'){
   const filters=new URL(req.url,'http://127.0.0.1').searchParams;
   if(filters.get('category')!=='Informatique'||filters.get('stock')!=='ALL'||filters.get('sort')!=='name')
    return send(400,{message:'Catalogue filters not preserved'});
   const rows=[...familyRows.map(r=>({...r,family:r.metadata.posFamilyName})),{...familyRows[0],id:99,codeBarre:'000099',nom:'Hors page export catalogue',devise:'USD'}];
   return send(200,{data:{allRows:true,rows,total:rows.length,includesCost:true,stockScope:'recorded-global',warehouseName:null}});
  }
  if(familyScenario&&['admin','caissier'].includes(role)&&endpoint==='products'&&req.method==='GET')
   return send(200,{success:true,data:{data:familyRows,branchKey:0,warehouseId:null,pagination:{pages:1}}});
  if(familyScenario&&role==='admin'&&endpoint==='products/42'&&req.method==='PUT'){
   const chunks=[];for await(const chunk of req)chunks.push(chunk);
   const body=Buffer.concat(chunks).toString();
   if(!body.includes('"posFamilyName":"Pavilion Recette Édition"')||!body.includes('000420')||!body.includes('290000'))return send(400,{message:'Unexpected family update'});
   familyWrites++;familyRows[1].metadata.posFamilyName='Pavilion Recette Édition';
   return send(200,familyRows[1]);
  }
  if(slowPos&&role==='caissier'&&endpoint==='products'&&req.method==='GET'){
   const fixture=slowPos,index=Number(new URL(req.url,'http://127.0.0.1').searchParams.get('page')),total=701;
   if(!fixture.pages.length)fixture.start=performance.now();
   fixture.pages.push(index);
   fixture.peak=Math.max(fixture.peak,++fixture.active);
   await new Promise(resolve=>setTimeout(resolve,180));
   fixture.active--;
   fixture.last=performance.now();
   const start=(index-1)*100;
   const data=Array.from({length:Math.min(100,total-start)},(_,i)=>{
    const id=start+i+1;
    return {id,nom:id===total?'Article dernière page':'Article lent '+id,codeBarre:id===total?'0000701':String(id),prix:5000,devise:'CDF',stock:1,variantes:[]};
   });
   return send(200,{data:{data,branchKey:fixture.fail&&index===3?98:0,warehouseId:null,pagination:{total,pages:8,page:index}}});
  }
  if(role==='caissier'&&endpoint==='products'&&req.method==='GET')return send(200,{data:{data:[{id:1,nom:'Article de recette',categorie:'Démo',codeBarre:'00123',devise:'CDF',prixVente:125000,stock:saleFixture.stock,variantes:[]},{id:2,nom:longProductName,categorie:'Épicerie',codeBarre:'00077',image:'/landing/pilot-pos.webp',devise:'CDF',prixVente:25000,stock:8,metadata:{posVariantMode:'options'},variantes:[{nom:'Format',valeur:'Petit, Familial'},{nom:'Mouture',valeur:'Fine, Grosse'}]}],branchKey:0,warehouseId:null,pagination:{pages:1}}});
  if(role==='caissier'&&endpoint==='clients'&&req.method==='GET')return send(200,[]);
  if(role==='caissier'&&endpoint==='cash/current'&&req.method==='GET')return cashCheckFixtureFailed?send(503,{message:'Unavailable'}):send(200,{id:201,status:'open',openingBalance:50000});
  if(role==='caissier'&&endpoint==='sales'&&req.method==='POST'){
   saleFixture.attempts++;
   const chunks=[];for await(const chunk of req)chunks.push(chunk);
   const body=JSON.parse(Buffer.concat(chunks).toString());
   if(successfulCheckout&&body.operationId&&body.devise==='CDF'&&body.montantTotal===125000&&body.items?.length===1){
    saleFixture.stock--;
    return send(201,{success:true,data:{id:702,createdAt:'2026-12-08T12:00:00Z',devise:body.devise,montantTotal:body.montantTotal,montantRecu:body.montantRecu,methodePaiement:body.methodePaiement,items:body.items.map(line=>({...line,metadata:{RAM:'8 Go',CPU:'Core i5',GPU:'Intel UHD'},serialUnits:[{serial:'000ABC'}]}))}});
   }
   if(saleFixture.recorded||!body.operationId||body.devise!=='CDF'||body.montantTotal!==125000||body.items?.length!==1||body.items[0].quantite!==1||req.headers['x-lumo-client']!=='1')return send(409,{message:'Unexpected synthetic checkout'});
   saleFixture.recorded={operationId:body.operationId,id:701};
   saleFixture.stock--;
   // Start a reply so Chromium cannot transparently retry an unopened response.
   // Drop the connection before a complete JSON acknowledgement reaches the app.
   res.writeHead(201,{'Content-Type':'application/json','Content-Length':'256','Cache-Control':'no-store'});
   res.write('{"success":');
   setTimeout(()=>res.destroy(),120);
   return;
  }
  if(role==='caissier'&&req.method==='GET'&&endpoint.startsWith('finance/operations/sale.create/')){
   saleFixture.checks++;
   const key=decodeURIComponent(endpoint.split('/').at(-1));
   const committed=saleFixture.visible&&!!saleFixture.recorded&&saleFixture.recorded.operationId===key;
   return send(200,{data:{committed,resourceId:committed?saleFixture.recorded.id:null}});
  }
  return send(403,{message:'Synthetic route not enabled'});
 }
 const file=path.resolve(root,'.'+pathname);if(!file.startsWith(root+path.sep)&&file!==root){res.writeHead(403);return res.end()}
 const asset=path.extname(file)?file:path.join(root,'index.html');
 const body=await readFile(asset);res.writeHead(200,{'Content-Type':mime[path.extname(asset)]||'application/octet-stream'});res.end(body);
 }catch{res.writeHead(404);res.end()}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const chrome=spawn(process.env.CHROME_BIN||'google-chrome',['--headless=new','--no-sandbox','--disable-dev-shm-usage','--no-first-run','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function wait(fn,limit=20000){const end=Date.now()+limit;let last;while(Date.now()<end){try{last=await fn();if(last)return last}catch{}await sleep(100)}throw Error('Timeout waiting for browser state: '+String(last))}
const results=[],exceptions=[];let ws;
try{
 const port=await wait(async()=>Number((await readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]));
 const targets=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json(),target=targets.find(t=>t.type==='page');
 ws=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
 let seq=0;const pending=new Map();
 ws.addEventListener('message',event=>{const m=JSON.parse(event.data);if(m.id){const p=pending.get(m.id);if(p){pending.delete(m.id);clearTimeout(p.timer);m.error?p.reject(Error(m.error.message)):p.resolve(m.result)}}if(m.method==='Runtime.exceptionThrown')exceptions.push(m.params.exceptionDetails.text+': '+(m.params.exceptionDetails.exception?.description||''))});
 const call=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(Error('CDP timeout '+method))},15000);pending.set(id,{resolve,reject,timer});ws.send(JSON.stringify({id,method,params}))});
 const evaluate=async expression=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.text);return r.result.value};
 await call('Page.enable');await call('Runtime.enable');await call('Network.enable');
 await call('Network.setBlockedURLs',{urls:['https://fonts.googleapis.com/*','https://fonts.gstatic.com/*']});
 await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 if(reportsOnly){
  const reportWidth=Number(process.env.LUMO_REPORTS_SMOKE_WIDTH||360);
  if(![320,360,412,768,1440].includes(reportWidth)) throw Error('Unsupported report smoke viewport');
  role='admin';modulePlan={...modulePlan,configured:true,enabled:[...modulePlan.enabled,'suppliers']};
  const cases=[
    {route:'/activities',record:'Activité initiale',expected:'Activité filtrée',excluded:'Activité initiale',table:'Activités',cell:'A6',value:'2026-12-10 00:15:30',filter:true},
    {route:'/stock-history',record:'Article retenu',expected:'Article retenu',excluded:'Article à exclure',table:'Mouvements',cell:'D6',value:-2,filter:true},
    {route:'/clients',record:'Client de recette',expected:'Client de recette',table:'Clients',cell:'B6',value:'000142'},
    {route:'/fournisseurs',record:'Fournisseur de recette',expected:'Fournisseur de recette',table:'Fournisseurs',cell:'B6',value:'000243'},
  ];
  const group='.ic-directory-exports';
  const bounds=()=>evaluate('({overflow:document.documentElement.scrollWidth>innerWidth+2,buttons:[...document.querySelectorAll(".ic-directory-exports button")].map(b=>{const r=b.getBoundingClientRect();return {height:r.height,left:r.left,right:r.right};}),width:innerWidth})');
  for(const recipe of cases){
   const {route,record,expected,excluded,table,cell,value,filter}=recipe;
   try{
    await call('Emulation.setDeviceMetricsOverride',{width:reportWidth,height:850,deviceScaleFactor:1,mobile:reportWidth<600});
    await call('Page.navigate',{url:origin+route+'?recette=reports'});
    await wait(()=>evaluate('location.pathname==='+JSON.stringify(route)+'&&document.body.innerText.includes('+JSON.stringify(record)+')&&!!document.querySelector('+JSON.stringify(group+' button:not(:disabled)')+')'));
    if(filter){
     const pending=await evaluate(`(()=>{const date=document.querySelector('input[type=date]');
      const {set}=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value');
      set.call(date,'2026-12-10'); date.dispatchEvent(new Event('input',{bubbles:true}));date.dispatchEvent(new Event('change',{bubbles:true}));
      return [...document.querySelectorAll('.ic-directory-exports button')].every(b=>b.disabled);
     })()`);
     if(route==='/activities'&&!pending)throw Error('Previous activity rows could be exported while the new request was pending');
     await wait(()=>evaluate('document.body.innerText.includes('+JSON.stringify(expected)+')&&!document.body.innerText.includes('+JSON.stringify(excluded)+')&&!!document.querySelector('+JSON.stringify(group+' button:not(:disabled)')+')'));
    }
    if(route==='/activities'&&reportWidth<600){
      const clipped=await evaluate(`(()=>{const card=document.querySelector('.ic-activity-list').getBoundingClientRect();
        const search=document.querySelector('.ic-activity-search input').getBoundingClientRect();
        return search.width<170||['.ic-activity-date','.ic-activity-description'].some(sel=>{
          const el=document.querySelector(sel),b=el.getBoundingClientRect();
          return b.right>card.right+1||b.left<card.left-1||el.scrollWidth>el.clientWidth+2;
        });
      })()`);
      if(clipped)throw Error('Activity description, date or search field clipped');
    }
    const b=await bounds();
    if(b.overflow||b.buttons.length!==2||b.buttons.some(x=>x.height<44||x.left<0||x.right>b.width+1))
      throw Error('Mobile export menu clipped: '+JSON.stringify(b));
    const output=await evaluate(`(async()=>{
      const buttons=[...document.querySelectorAll('.ic-directory-exports button')];
      document.querySelectorAll('iframe[title=print]').forEach(e=>e.remove());
      buttons[0].click();
      let print='';
      for(let i=0;i<50&&!print;i++){
        const frame=document.querySelector('iframe[title=print]');
        if(frame?.contentDocument?.body?.textContent){print=frame.contentDocument.body.textContent;frame.remove();}
        else await new Promise(r=>setTimeout(r,50));
      }
      let file=null,name='';
      const create=URL.createObjectURL,click=HTMLAnchorElement.prototype.click;
      URL.createObjectURL=function(blob){file=blob;return create.call(URL,blob);};
      HTMLAnchorElement.prototype.click=function(){if(this.download)name=this.download;else click.call(this);};
      try{
        buttons[1].click();
        for(let i=0;i<80&&!name;i++)await new Promise(r=>setTimeout(r,50));
        return {print,name,bytes:file?Array.from(new Uint8Array(await file.arrayBuffer())):[]};
      } finally {URL.createObjectURL=create;HTMLAnchorElement.prototype.click=click;}
    })()`);
    if(!output.print.includes(expected)||output.print.split('Synthetic company').length!==2||
       output.print.includes('META-A-EXCLURE')||(excluded&&output.print.includes(excluded))||!output.name.endsWith('.xlsx'))throw Error('Incorrect print preview or file extension');
    const book=XLSX.read(Uint8Array.from(output.bytes),{type:'array'});
    const sheet=book.Sheets[table],values=XLSX.utils.sheet_to_json(sheet,{header:1}).flat();
    if(sheet[cell]?.v!==value||!values.includes(expected)||(excluded&&values.includes(excluded))||
      values.includes('META-A-EXCLURE')||values.filter(x=>x==='Synthetic company').length!==1) throw Error('Downloaded workbook has incorrect rows or types');
    const capture=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
    await writeFile(path.join(out,'reports-'+route.slice(1)+'-'+reportWidth+'.png'),Buffer.from(capture.data,'base64'));
    results.push({route,width:reportWidth,checks:'visible mobile controls, matching PDF preview and downloaded XLSX, safe scope',synthetic:true});
   }catch(error){
    throw Error(route+': '+error.message+' '+JSON.stringify(await evaluate('({path:location.pathname,text:document.body.innerText.slice(-1000)})')));
   }
  }
  if(exceptions.length)throw Error('Uncaught browser exceptions: '+exceptions.join('; ').slice(0,1000));
  console.log('LUMO_REPORTS_SMOKE '+JSON.stringify(results));
 }else{
 for(const width of [360,768,1440]){
  const height=width===1440?900:850;
  await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
  if(width===360)await call('Network.emulateNetworkConditions',{offline:false,latency:150,downloadThroughput:125000,uploadThroughput:62500});
  else await call('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
  for(const [route,selector] of [['/','.lc-hero h1'],['/login','input[type=email]'],['/register','.ac-steps']]){
   const start=performance.now();
   await call('Page.navigate',{url:origin+route});
   try{await wait(()=>evaluate('location.pathname==='+JSON.stringify(route)+'&&!!document.querySelector('+JSON.stringify(selector)+')'),45000)}catch(e){const state=await evaluate('({url:location.href,text:document.body.innerText.slice(0,400)})');throw Error('Route '+route+' width '+width+': '+JSON.stringify(state)+' '+e.message)}
   await sleep(250);
   if(route==='/register'){
    const choices=await evaluate(`Array.from(document.querySelectorAll('.ac-options button')).map(el=>el.querySelector('strong')?.textContent)`);
    const expected=['Commerce général','Bar & lounge','Pharmacie & santé','Quincaillerie & BTP','Boutique de mode'];
    if(expected.some(x=>!choices.includes(x))||choices.length!==expected.length)throw Error('Registration business types incoherent: '+JSON.stringify(choices));
    if(!await evaluate(`document.body.innerText.includes('Ce choix ne pourra pas être modifié')`))throw Error('Immutable business choice not explained');
   }
   const metrics=await evaluate('({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,heading:document.querySelector("h1")?.textContent||"",title:document.title})');
   const capture=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
   const name=(route==='/'?'landing':route.slice(1))+'-'+width;
   await writeFile(path.join(out,name+'.png'),Buffer.from(capture.data,'base64'));
   results.push({route,width,elapsedMs:Math.round(performance.now()-start),...metrics,horizontalOverflow:metrics.scrollWidth>metrics.width+2});
  }
 }
 // The visible wordmark, heading and description share the form's middle axis.
 for(const width of [360,412,768,1440]){
  await call('Emulation.setDeviceMetricsOverride',{width,height:884,deviceScaleFactor:1,mobile:false});
  await call('Page.navigate',{url:origin+'/login?alignment='+width});
  await wait(()=>evaluate(`!!document.querySelector('.ac-login-heading .ac-login-mark')`));
  const delta=await evaluate(`(() => {
    const center=e=>{const r=e.getBoundingClientRect();return r.width ? r.left+r.width/2 : Infinity;};
    const axis=center(document.querySelector('.ac-login-form'));
    return Math.max(...[...document.querySelectorAll('.ac-login-mark,.ac-login-heading h1,.ac-login-heading .ac-description')].map(e=>Math.abs(center(e)-axis)));
  })()`);
  if(!Number.isFinite(delta)||delta>1)throw Error('Off-center login header at '+width+' px: '+delta);
  results.push({route:'/login',width,checks:'centered wordmark, title and description'});
 }
 // The API's implementation message must not appear as a global toast.
 await call('Emulation.setDeviceMetricsOverride',{width:360,height:850,deviceScaleFactor:1,mobile:false});
 await call('Page.navigate',{url:origin+'/login?test=inline-error'});
 await wait(()=>evaluate(`!!document.querySelector('input#login-email')`));
 await evaluate(`(() => {
   const put=(selector,value)=>{const input=document.querySelector(selector);
     Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,value);
     input.dispatchEvent(new Event('input',{bubbles:true}));};
   put('#login-email','demo@lumo.example.com');
   put('input[type=password]','fixture-password');
 })()`);
 await evaluate(`document.querySelector('.ac-login-form button[type=submit]').click()`);
 await wait(()=>evaluate(`document.querySelector('.ac-login-form [role=alert]')?.textContent.includes('Connexion refusée')`));
 if(await evaluate(`document.body.innerText.includes('must be a valid email') || document.documentElement.scrollWidth>innerWidth+2`))throw Error('Raw or overflowing login error');
 const loginError=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
 await writeFile(path.join(out,'login-inline-error-360.png'),Buffer.from(loginError.data,'base64'));
 results.push({route:'/login',width:360,checks:'localized inline login error'});
 // Verify the actual public product preview on a compact viewport.
 await call('Emulation.setDeviceMetricsOverride',{width:360,height:850,deviceScaleFactor:1,mobile:false});
 await call('Page.navigate',{url:origin+'/?test=landing-preview'});
 await wait(()=>evaluate('document.querySelector(".lc-hero img")?.naturalWidth===1440'));
 await evaluate(`document.querySelector('.lc-consent .secondary')?.click(); document.querySelector('.lc-menu')?.click()`);
 await wait(()=>evaluate(`document.querySelector('.lc-menu')?.getAttribute('aria-expanded')==='true'`));
 await evaluate(`document.querySelector('#lc-navigation a[href="#apercu"]')?.click()`);
 await wait(()=>evaluate(`document.querySelector('.lc-menu')?.getAttribute('aria-expanded')==='false' && location.hash==='#apercu'`));
 for(const [index,image] of [[0,'dashboard'],[1,'pos'],[2,'mobile']]){
   await evaluate(`document.querySelectorAll('.lc-show-nav button')[${index}].click()`);
   await wait(()=>evaluate(`(() => {
     const img=document.querySelector('#lc-preview img');
     const current=document.querySelectorAll('.lc-show-nav button')[${index}];
     return img?.naturalWidth>0 && img.getAttribute('src')==='/landing/pilot-${image}.webp' &&
       current?.getAttribute('aria-pressed')==='true' &&
       document.querySelector('#lc-preview a')?.getAttribute('href')===img.getAttribute('src') &&
       document.documentElement.scrollWidth<=innerWidth+2;
   })()`));
 }
 await evaluate(`document.querySelector('.lc-nav button[aria-label="Passer en anglais"]').click()`);
 await wait(()=>evaluate(`document.querySelector('.lc')?.lang==='en' && document.querySelector('.lc-hero h1')?.textContent.includes('Manage your sales.')`));
 await evaluate(`document.querySelector('.lc-nav button[aria-label="Switch to French"]').click()`);
 await wait(()=>evaluate(`document.querySelector('.lc')?.lang==='fr'`));
 results.push({route:'/',width:360,checks:'product captures, accessible selections, mobile navigation and FR/EN passed'});
 // Exercise the real router and in-memory auth hydration against a mock API.
 await call('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
 for(const scenario of [{role:'admin',route:'/activities',expected:'/activities',selector:'.lumo-sidebar'},{role:'vendeur',route:'/accounting',expected:'/',selector:'.dc h1'}]){
  role=scenario.role;const offset=requests.length,start=performance.now();
  await call('Page.navigate',{url:origin+scenario.route+'?browserRole='+role});
  await wait(()=>evaluate('location.pathname==='+JSON.stringify(scenario.expected)+'&&!!document.querySelector('+JSON.stringify(scenario.selector)+')'),45000);
  await wait(async()=>requests.slice(offset).some(x=>x.endpoint==='auth/profile'&&x.bearer));
  if(role==='admin')await wait(async()=>requests.slice(offset).some(x=>x.endpoint==='activites'&&x.bearer));
  if(role==='admin'){
   await wait(()=>evaluate(`document.querySelector('button[aria-label="Notifications"]')?.innerText.trim()==='3'`));
   const updates=requests.filter(x=>x.role===role&&x.endpoint==='notifications/summary'&&x.bearer).length;
   await evaluate(`window.dispatchEvent(new Event('lumo-notifications-change'))`);
   await wait(()=>requests.filter(x=>x.role===role&&x.endpoint==='notifications/summary'&&x.bearer).length>updates);
  }
  await sleep(300);
  const state=await evaluate('({path:location.pathname,keys:Object.keys(localStorage),privateLink:!!document.querySelector("a[href=\\\"/accounting\\\"]"),width:innerWidth,scrollWidth:document.documentElement.scrollWidth})');
  if(state.keys.some(k=>['lumo-token','lumo-token-superadmin','lumo-auth','token','refreshToken'].includes(k)))throw Error('Auth persisted to localStorage');
  const calls=requests.slice(offset);
  if(!calls.some(x=>x.endpoint==='auth/refresh'&&x.clientHeader==='1'))throw Error('Refresh client header missing');
  if(role==='vendeur'&&(state.privateLink||calls.some(x=>x.endpoint.startsWith('finance/')||x.endpoint.startsWith('stats/'))))throw Error('Staff attempted owner-only routes');
  const capture=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
  await writeFile(path.join(out,'authenticated-'+role+'.png'),Buffer.from(capture.data,'base64'));
  results.push({role,route:scenario.route,expectedPath:scenario.expected,actualPath:state.path,elapsedMs:Math.round(performance.now()-start),horizontalOverflow:state.scrollWidth>state.width+2,checks:'passed'});
 }
 // Real browser: desktop/mobile page fades and accessible menu exit.
 role='admin';
 await call('Emulation.setDeviceMetricsOverride',{width:412,height:884,deviceScaleFactor:1,mobile:false});
 await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
 await call('Page.navigate',{url:origin+'/activities?browserMotion=1'});
 await wait(()=>evaluate(`!!document.querySelector('.lumo-mobile-nav button') && !!document.querySelector('.lumo-main .lumo-route-enter')`));
 if(!await evaluate(`getComputedStyle(document.querySelector('.lumo-main .lumo-route-enter')).animationName==='lumo-crossfade'`))throw Error('Workspace page has no motion');
 await evaluate(`document.querySelector('.lumo-mobile-nav button').click()`);
 await wait(()=>evaluate(`document.querySelector('.lumo-mobile-scrim') && document.querySelector('#lumo-nav-drawer').getAttribute('aria-hidden')!=='true'`));
 await wait(()=>evaluate(`Number(getComputedStyle(document.querySelector('.lumo-mobile-scrim')).opacity)>.95`));
 await evaluate(`window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}))`);
 await wait(()=>evaluate(`!document.querySelector('.lumo-mobile-scrim') && document.querySelector('#lumo-nav-drawer').getAttribute('aria-hidden')==='true' && !!document.activeElement.closest('.lumo-mobile-nav')`));
 await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 await wait(()=>evaluate(`getComputedStyle(document.querySelector('.lumo-main .lumo-route-enter')).animationName==='none'`));
 results.push({route:'/activities',width:412,checks:'page fade, drawer fade and Escape, focus restoration and reduced motion passed'});
 // Statistics: readable phone cards, period changes and visible export actions.
 const beforeStatsModules=modulePlan;
 modulePlan={...modulePlan,configured:true,enabled:[...new Set([...modulePlan.enabled,'analytics'])]};
 statsScenario=true;
 await call('Page.navigate',{url:origin+'/stats'});
 await wait(()=>evaluate(`document.querySelectorAll('.lumo-stats-card h2').length===4 && !!document.querySelector('.lumo-stats-chart svg')`)).catch(async error=>{throw Error(error.message+' '+JSON.stringify(await evaluate(`({path:location.pathname, headings:[...document.querySelectorAll('h1,h2')].map(el=>el.textContent), text:document.body.innerText.slice(-600)})`))+' '+JSON.stringify(requests.slice(-12)))});
 for(const width of [320,360,412,768,1440]){
  await call('Emulation.setDeviceMetricsOverride',{width,height:884,deviceScaleFactor:1,mobile:width<600});
  await wait(()=>evaluate(`innerWidth===${width} && Math.abs(document.querySelector('.lumo-stats-chart svg').viewBox.baseVal.width-document.querySelector('.lumo-stats-chart svg').getBoundingClientRect().width)<2`));
  const error=await evaluate(`(() => {
    const root=document.querySelector('.lumo-stats');
    if(document.documentElement.scrollWidth>innerWidth+2 || root.scrollWidth>root.clientWidth+2) return 'Statistics overflow';
    const boxes=[...root.querySelectorAll('.lumo-stats-card')].map(el=>el.getBoundingClientRect());
    const controls=[...root.querySelectorAll('.lumo-stats-actions button,.lumo-stats-actions select')];
    if(controls.length!==4||controls.some(el=>{const b=el.getBoundingClientRect();return b.left<0||b.right>innerWidth+1||b.height<44||el.disabled}))return 'Statistics control clipped or disabled';
    if(boxes.some(b=>b.left<0||b.right>innerWidth+1))return 'Statistics card clipped';
    if(${width}<=768 && boxes.some((b,i)=>i>0&&b.top<boxes[i-1].bottom-1))return 'Mobile cards do not stack';
    if(${width}===1440 && boxes[0].top!==boxes[1].top)return 'Desktop statistics grid missing';
    if(!root.querySelector('.lumo-stats-ranked-label').textContent.includes('EXTRALONGUE') || !root.querySelector('.lumo-stats-months .is-negative'))return 'Sample results missing';
    const chart=root.querySelector('.lumo-stats-chart svg'), rect=chart.getBoundingClientRect();
    if(${width}<=412 && (rect.height<195 || Math.abs(chart.viewBox.baseVal.width-rect.width)>2)) return 'Chart still scales down its labels';
    return '';
  })()`);
  if(error)throw Error(error+' at '+width+'px');
  if(width===360||width===1440){
   const capture=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
   await writeFile(path.join(out,'stats-'+width+'.png'),Buffer.from(capture.data,'base64'));
  }
  results.push({route:'/stats',width,checks:'cards, report actions, readable date chart, and no horizontal clipping',synthetic:true});
 }
 await evaluate(`(()=>{const select=document.querySelector('.lumo-stats-actions select');select.value='today';select.dispatchEvent(new Event('change',{bubbles:true}));})()`);
 await wait(()=>evaluate(`document.querySelector('.lumo-stats .dc-chart-detail select')?.options.length===2`));
 const statsOutput=await evaluate(`(async()=>{
   const getPrint=(button)=>{
     document.querySelectorAll('iframe[title="print"]').forEach(e=>e.remove());
     button.click();
     return document.querySelector('iframe[title="print"]')?.contentDocument?.body?.textContent || '';
   };
   const simple=getPrint(document.querySelector('[aria-label="Exporter les statistiques en PDF"]'));
   const detailed=getPrint(document.querySelector('.lumo-stats-actions .primary'));
   document.querySelectorAll('iframe[title="print"]').forEach(e=>e.remove());
   let filename='', blobFile;
   const create=URL.createObjectURL, click=HTMLAnchorElement.prototype.click;
   URL.createObjectURL=function(blob) { blobFile=blob; return create.call(URL,blob); };
   HTMLAnchorElement.prototype.click=function(){ if(this.download)filename=this.download; else click.call(this); };
   try {
      document.querySelector('[aria-label="Exporter les statistiques en Excel"]').click();
      for(let i=0;i<60&&!filename;i++)await new Promise(resolve=>setTimeout(resolve,100));
      const magic=blobFile?Array.from(new Uint8Array(await blobFile.arrayBuffer()).slice(0,2)).join(','):'';
      return {simple,detailed,filename,magic};
   } finally { URL.createObjectURL=create; HTMLAnchorElement.prototype.click=click; }
 })()`);
 const hasValue=text=>/3[.,]25\s*USD/.test(text);
 if(!hasValue(statsOutput.simple)||!hasValue(statsOutput.detailed)||statsOutput.simple.split('Synthetic company').length!==2||
    statsOutput.detailed.split('Synthetic company').length!==2||!statsOutput.filename.endsWith('.xlsx')||statsOutput.magic!=='80,75')
    throw Error('Stats PDF or Excel output mismatch: '+JSON.stringify(statsOutput).slice(0,500));
 results.push({route:'/stats',checks:'both PDF buttons convert 8,125 CDF to 3.25 USD; merchant once; Excel button produces an XLSX',synthetic:true});
 statsScenario=false;modulePlan=beforeStatsModules;
 // A direct browser load must include shared console CSS before any other
 // lazy route has loaded it. This catches the previously bare HTML Bar UI.
 barScenario=true;role='admin';
 const beforeBarModules=modulePlan;
 modulePlan={...modulePlan,configured:true,enabled:[...new Set([...modulePlan.enabled,'pos'])]};
 for(const width of [320,360,412,768,1440]){
  await call('Emulation.setDeviceMetricsOverride',{width,height:884,deviceScaleFactor:1,mobile:width<600});
  await call('Page.navigate',{url:origin+'/bar'});
  await wait(()=>evaluate(`innerWidth===${width} && !!document.querySelector('.bar-seat') && !!document.querySelector('.bar-liquid progress') && document.body.innerText.includes('Boisson fraîche QA')`));
  const error=await evaluate(`(()=>{
    const root=document.querySelector('.bar-workspace'), button=root.querySelector('.sa-primary'),metrics=root.querySelector('.bar-metrics'), panel=root.querySelector('.bar-section');
    const style=getComputedStyle(button), panelStyle=getComputedStyle(panel), grid=getComputedStyle(metrics);
    if(!['inline-flex','flex'].includes(style.display)||parseFloat(style.borderRadius)<6||button.getBoundingClientRect().height<43||style.backgroundColor==='rgba(0, 0, 0, 0)')return 'Unstyled primary action '+JSON.stringify({display:style.display,radius:style.borderRadius,height:button.getBoundingClientRect().height,background:style.backgroundColor});
    if(grid.display!=='grid'||parseFloat(grid.gap)<6||parseFloat(panelStyle.borderRadius)<8)return 'Shared console style missing';
    if(document.documentElement.scrollWidth>innerWidth+2||root.scrollWidth>root.clientWidth+2)return 'Horizontal overflow';
    if([...root.querySelectorAll('.bar-grid article,.bar-section,.bar-jump a')].some(el=>{const b=el.getBoundingClientRect();return b.left<-1||b.right>innerWidth+1;}))return 'Bar card clipped';
    if([...root.querySelectorAll('.sa-button:not(:disabled),.bar-jump a')].some(el=>el.getBoundingClientRect().height<43))return 'Touch target too small';
    return '';
  })()`);
  if(error)throw Error(error+' at '+width+'px');
  if(width===360||width===1440){
   const capture=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
   await writeFile(path.join(out,'bar-refonte-'+width+'.png'),Buffer.from(capture.data,'base64'));
  }
  results.push({route:'/bar',width,checks:'fresh deep link, primary button styled, metrics grid, real LUMO tokens, touch targets, no overflow'});
 }
 await evaluate(`document.documentElement.setAttribute('data-theme','dark')`);
 const dark=await evaluate(`(()=>{const root=document.querySelector('.bar-workspace'),card=root.querySelector('.sa-panel'),btn=root.querySelector('.sa-primary');return getComputedStyle(card).backgroundColor!==getComputedStyle(btn).backgroundColor&&getComputedStyle(card).backgroundColor==='rgb(32, 32, 34)'})()`);
 if(!dark)throw Error('Dark Bar theme does not use shared tokens');
 const darkShot=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
 await writeFile(path.join(out,'bar-refonte-dark.png'),Buffer.from(darkShot.data,'base64'));
 await evaluate(`document.documentElement.setAttribute('data-theme','light')`);
 barScenario=false;modulePlan=beforeBarModules;

 // Direct Settings links must honor their destination and device display toggles must persist.
 role='admin';
 await call('Emulation.setDeviceMetricsOverride',{width:412,height:884,deviceScaleFactor:1,mobile:false});
 await call('Page.navigate',{url:origin+'/settings#appearance'});
 await wait(()=>evaluate(`!!document.querySelector('select[aria-label="Taille du texte"]') && document.querySelector('.settings-section-button[aria-current="page"]')?.textContent.includes('Apparence')`));
 const icons=await evaluate(`(() => {
   const nodes=[...document.querySelectorAll('.lumo-sidebar [data-workspace-module] svg')];
   return {count:nodes.length,distinct:new Set(nodes.map(x=>x.innerHTML)).size};
 })()`);
 if(icons.count<15||icons.count!==icons.distinct)throw Error('Navigation destination icons are missing or repeated: '+JSON.stringify(icons));
 await evaluate(`(() => {const select=document.querySelector('select[aria-label="Taille du texte"]');select.value='large';select.dispatchEvent(new Event('change',{bubbles:true}));})()`);
 await wait(()=>evaluate(`document.documentElement.dataset.lumoText==='large'`));
 await call('Page.reload');
 await wait(()=>evaluate(`document.documentElement.dataset.lumoText==='large' && document.querySelector('select[aria-label="Taille du texte"]')?.value==='large'`));
 if(await evaluate(`document.documentElement.scrollWidth>innerWidth+2`))throw Error('Large text causes horizontal overflow on Settings');
 await evaluate(`(() => {const select=document.querySelector('select[aria-label="Taille du texte"]');select.value='standard';select.dispatchEvent(new Event('change',{bubbles:true}));})()`);
 await wait(()=>evaluate(`document.documentElement.dataset.lumoText==='standard'`));
 results.push({route:'/settings#appearance',width:412,checks:'unique module icons, deep-link selection, persistent reading preference',icons:icons.count});
 await evaluate(`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Tester l’impression').click()`);
 await wait(()=>evaluate(`document.querySelector('.lumo-ticket-paper')?.srcdoc.includes('SANS VALEUR')`));
 await evaluate(`(() => {const el=document.querySelector('.lumo-ticket-panel select');el.value='58';el.dispatchEvent(new Event('change',{bubbles:true}));})()`);
 await wait(()=>evaluate(`document.querySelector('.lumo-ticket-paper')?.srcdoc.includes('--ticket-width: 58mm')`));
 await call('Page.reload');
 await wait(()=>evaluate(`[...document.querySelectorAll('button')].some(b=>b.textContent.trim()==='Tester l’impression')`));
 await evaluate(`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Tester l’impression').click()`);
 await wait(()=>evaluate(`document.querySelector('.lumo-ticket-panel select')?.value==='58'`));
 await evaluate(`document.querySelector('.lumo-modal-close').click()`);
 await wait(()=>evaluate(`!document.querySelector('.lumo-ticket-paper')`));
 await call('Page.navigate',{url:origin+'/settings#security'});
 await wait(()=>evaluate(`document.querySelector('.settings-account-sessions li:nth-child(2)')?.textContent.includes('Windows')`));
 await evaluate(`document.querySelector('.settings-account-sessions li:nth-child(2) button').click()`);
 await wait(()=>evaluate(`!!document.querySelector('.lumo-modal button.sa-primary')`));
 await evaluate(`document.querySelector('.lumo-modal button.sa-primary').click()`);
 await wait(()=>evaluate(`document.querySelectorAll('.settings-account-sessions li').length===1 && document.querySelector('.settings-current-session')?.textContent==='Session actuelle'`));
 await call('Page.navigate',{url:origin+'/settings#profile'});

 // Each related screen must open from the phone selector and keep one shared heading.
 const destinations=[['/notifications','Notifications'],['/subscription','Abonnement'],['/support','Assistance'],['/access-governance','Accès et permissions'],['/documents','Documents commerciaux']];
 const pickSetting=async value=>evaluate(`(() => {
   const select=document.querySelector('.settings-mobile-picker select');
   select.value=${JSON.stringify(value)};
   select.dispatchEvent(new Event('change',{bubbles:true}));
 })()`);
 for(const [path,title] of destinations){
  await wait(()=>evaluate(`!!document.querySelector('.settings-mobile-picker select')`));
  await pickSetting(path);
  await wait(()=>evaluate(`location.pathname===${JSON.stringify(path)} && document.querySelector('.settings-linked-header h1')?.textContent===${JSON.stringify(title)}`));
  if(await evaluate(`document.documentElement.scrollWidth>innerWidth+2`))throw Error('Horizontal overflow on '+path);
  if(path==='/notifications'){
   await wait(()=>evaluate(`[...document.querySelectorAll('button')].some(b=>b.textContent.trim()==='Tester la boîte'&&!b.disabled)`));
   await evaluate(`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Tester la boîte').click()`);
   await wait(()=>evaluate(`document.body.innerText.includes('Notification de test')`));
   results.push({route:'/notifications',width:412,checks:'test notice in the inbox and session closure in Settings without signing out current device'});
  }
  if(path==='/documents'){
   await evaluate(`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Profil de facturation').click()`);
   await wait(()=>evaluate(`!!document.querySelector('.lumo-modal form input')`));
   await evaluate(`(() => {
    const input=document.querySelector('.lumo-modal form input');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'Boutique de recette');
    input.dispatchEvent(new Event('input',{bubbles:true}));
   })()`);
   await wait(()=>evaluate(`!document.querySelector('.lumo-modal form button[type="submit"], .lumo-modal form button.sa-primary')?.disabled`));
   await evaluate(`document.querySelector('.lumo-modal form button.sa-primary').click()`);
   await wait(()=>evaluate(`document.querySelector('.lumo-modal [role=status]')?.textContent.includes('enregistré')`));
   if(billingFixture.fields.name!=='Boutique de recette'||billingFixture.revision!==1)throw Error('Billing profile did not persist through API');
   const editBillingName=async name=>evaluate(`(() => {
     const input=document.querySelector('.lumo-modal form input');
     Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(name)});
     input.dispatchEvent(new Event('input',{bubbles:true}));
   })()`);
   await editBillingName('Brouillon local');
   billingFixture={revision:2,fields:{...billingFixture.fields,name:'Profil modifié ailleurs'},issuer:{name:'Profil modifié ailleurs'}};
   await evaluate(`document.querySelector('.lumo-modal form button.sa-primary').click()`);
   await wait(()=>evaluate(`document.querySelector('.lumo-modal [role=alert]')?.textContent.includes('modifié ailleurs')`));
   if(!await evaluate(`document.querySelector('.lumo-modal form input').value==='Brouillon local' &&
    document.querySelector('.lumo-modal form input').readOnly &&
    document.querySelector('.lumo-modal form button.sa-primary').disabled &&
    !document.querySelector('.lumo-modal form [role=status]')`))throw Error('Conflict must preserve the draft and lock edits until reload');
   if(billingFixture.revision!==2||billingFixture.fields.name!=='Profil modifié ailleurs')throw Error('A stale update overwrote newer billing settings');
   await evaluate(`document.querySelector('.lumo-modal [role=alert] button').click()`);
   await wait(()=>evaluate(`document.querySelector('.lumo-modal form input')?.value==='Profil modifié ailleurs' && !document.querySelector('.lumo-modal form input')?.readOnly`));
   await editBillingName('Profil réconcilié');
   await evaluate(`document.querySelector('.lumo-modal form button.sa-primary').click()`);
   await wait(()=>evaluate(`document.querySelector('.lumo-modal [role=status]')?.textContent.includes('enregistré')`));
   if(billingFixture.revision!==3||billingFixture.fields.name!=='Profil réconcilié')throw Error('Could not save against the latest revision');
   results.push({route:'/documents',width:412,checks:'billing conflict preserves the local draft and prevents stale edits until refreshing the newer revision',synthetic:true});

   await evaluate(`document.querySelector('.lumo-modal-close').click()`);
   await wait(()=>evaluate(`!document.querySelector('.lumo-modal')`));
  }
  await evaluate(`document.querySelector('.settings-back-link').click()`);
 }
 await wait(()=>evaluate(`!!document.querySelector('.settings-mobile-picker select')`));
 await pickSetting('#backup');
 await wait(()=>evaluate(`document.querySelector('.settings-backup-notice h3')?.textContent==='Sauvegardes désactivées dans la démo'`));
 if(await evaluate(`document.querySelector('.settings-backup-content button')!==null`))throw Error('A disabled demo feature must not show a retry');
 const pilotBackup=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
 await writeFile(path.join(out,'settings-backups-mobile.png'),Buffer.from(pilotBackup.data,'base64'));
 await call('Emulation.setDeviceMetricsOverride',{width:980,height:900,deviceScaleFactor:1,mobile:false});
 await wait(()=>evaluate(`getComputedStyle(document.querySelector('.settings-mobile-picker')).display!=='none' && document.documentElement.scrollWidth<=innerWidth+2`));
 await call('Emulation.setDeviceMetricsOverride',{width:412,height:884,deviceScaleFactor:1,mobile:false});

 backupScenario='denied';
 await call('Page.reload');
 await wait(()=>evaluate(`document.querySelector('.settings-backup-notice h3')?.textContent==='Accès aux sauvegardes refusé'`));
 backupScenario='temporary';
 await call('Page.reload');
 await wait(()=>evaluate(`document.querySelector('.lumo-error-compact h3')?.textContent==='Historique des sauvegardes indisponible'`));
 if(await evaluate(`document.querySelectorAll('.settings-backup-content button').length!==1`))throw Error('Backup error must have only one recovery action');
 backupScenario='ready';
 await evaluate(`document.querySelector('.lumo-error-compact button').click()`);
 await wait(()=>evaluate(`document.querySelector('.settings-backup-content .sa-empty')?.textContent.includes('Aucune opération')`));
 await wait(()=>evaluate(`!!document.querySelector('.settings-backup-content time') &&
   document.querySelector('.settings-backup-content').textContent.includes('restauration non vérifiées')`));
 await call('Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false});
 const consistent=await evaluate(`(() => {
  const a=document.querySelector('.settings-sections button strong');
  const b=document.querySelector('.settings-related a strong');
  return getComputedStyle(a).fontSize===getComputedStyle(b).fontSize &&
    getComputedStyle(a).fontWeight===getComputedStyle(b).fontWeight &&
    document.querySelectorAll('.settings-related a small').length===5;
 })()`);
 if(!consistent)throw Error('Settings and related links do not share typography and descriptions');
 await call('Emulation.setDeviceMetricsOverride',{width:412,height:884,deviceScaleFactor:1,mobile:false});
 results.push({route:'/settings#backup',width:412,checks:'five linked pages and return, desktop typography, demo/denied/temporary states and successful retry'});
 const scheduleInput='.lumo-backup-schedule input[type=time]',scheduleToggle='.lumo-backup-schedule input[type=checkbox]';
 await wait(()=>evaluate(`document.querySelector('${scheduleInput}')?.disabled === true`));
 await evaluate(`document.querySelector('${scheduleToggle}').click()`);
 await evaluate(`(()=>{const input=document.querySelector('${scheduleInput}'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'20:30');input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));})()`);
 await wait(()=>evaluate(`document.querySelector('.lumo-backup-schedule button')?.disabled===false`));
 await evaluate(`document.querySelector('.lumo-backup-schedule').requestSubmit()`);
 await wait(()=>scheduleWrites===1);
 await wait(()=>evaluate(`document.querySelector('.lumo-backup-schedule [role=status]')?.textContent==='Planification enregistrée.'`));
 await call('Page.reload');
 await wait(()=>evaluate(`document.querySelector('${scheduleInput}')?.value==='20:30' && document.querySelector('${scheduleToggle}')?.checked`));
 if(await evaluate(`document.documentElement.scrollWidth>innerWidth+2`))throw Error('Schedule overflows on mobile');
 scheduleFixture={...scheduleFixture,available:false};
 await call('Page.reload');
 await wait(()=>evaluate(`document.querySelector('.lumo-backup-schedule-state')?.textContent.includes('pas disponible')`));
 if(!await evaluate(`document.querySelector('${scheduleInput}').disabled && !document.querySelector('${scheduleToggle}').disabled`))throw Error('Cannot pause a schedule when storage is unavailable');
 await evaluate(`document.querySelector('${scheduleToggle}').click()`);
 await wait(()=>evaluate(`document.querySelector('.lumo-backup-schedule button')?.disabled===false`));
 await evaluate(`document.querySelector('.lumo-backup-schedule').requestSubmit()`);
 await wait(()=>scheduleWrites===2&&!scheduleFixture.enabled);
 results.push({route:'/settings#backup',width:412,checks:'schedule opts in explicitly, saves and reloads Kinshasa time; owner can disable it when storage is unavailable',synthetic:true});
 backupScenario='proof';
 await call('Page.reload');
 await wait(()=>evaluate(`document.querySelectorAll('.lumo-backup-proof-trigger').length===1 && document.querySelector('.lumo-backup-runs').textContent.includes('Résultat à vérifier')`));
 await evaluate(`document.querySelector('.lumo-backup-proof-trigger').click()`);
 await wait(()=>evaluate(`document.querySelector('[role=dialog] textarea')?.value.includes('--owner-id 101 --archive-id 01f00000-2be0-4000-8000-000000000004 --sha256 '+'a'.repeat(64))`));
 if(await evaluate(`!document.querySelector('[role=dialog] textarea').readOnly || document.querySelector('[role=dialog]').getBoundingClientRect().right>innerWidth+1`))throw Error('Unprotected or overflowing verification reference');
 await evaluate(`document.querySelector('.lumo-modal-close').click()`);
 await wait(()=>evaluate(`!document.querySelector('[role=dialog] .lumo-backup-proof')`));
 results.push({route:'/settings#backup',width:412,checks:'owner can inspect a read-only command for an old scheduled attempt; no metadata action for manual download',synthetic:true});
 backupScenario='ready';
 // Optional workspaces: remove a module, enable its dependency together, block removal if required.
 await call('Page.navigate',{url:origin+'/settings#modules'});
 const moduleButton=(name)=>`document.querySelector('.lumo-module-settings [role="switch"][aria-label="${name}"]')`;
 await wait(()=>evaluate(`!!${moduleButton('Point de vente')}`));
 await evaluate(`${moduleButton('Point de vente')}.click()`);
 await wait(()=>evaluate(`${moduleButton('Point de vente')}?.getAttribute('aria-checked')==='false' && !document.querySelector('[data-workspace-module="/pos"]')`));
 await evaluate(`${moduleButton('Lecteur de codes-barres')}.click()`);
 await wait(()=>evaluate(`${moduleButton('Lecteur de codes-barres')}?.getAttribute('aria-checked')==='true' &&
   ${moduleButton('Point de vente')}?.getAttribute('aria-checked')==='true' && !!document.querySelector('[data-workspace-module="/pos"]')`));
 await evaluate(`${moduleButton('Point de vente')}.click()`);
 await wait(()=>evaluate(`document.querySelector('.lumo-module-settings [role=alert]')?.textContent.includes('Désactivez d’abord')`));
 await call('Page.reload');
 await wait(()=>evaluate(`${moduleButton('Lecteur de codes-barres')}?.getAttribute('aria-checked')==='true'`));
 const financeProof=await evaluate(`(() => {
  const family=document.querySelector('[aria-labelledby=module-family-finance]');
  const switches=[...family.querySelectorAll('[role=switch]')].map(x=>x.getAttribute('aria-label'));
  return {switches,treasuryNav:[...document.querySelectorAll('.lumo-sidebar [data-workspace-module]')].filter(x=>x.getAttribute('aria-label')==='Trésorerie').length};
 })()`);
 if(financeProof.switches.join('|')!=='Budgets et engagements|Approbations de dépenses|Comptabilité|Créances et échéances|Trésorerie'||financeProof.treasuryNav!==1)throw Error('Finance module grouping or duplicate Treasury label: '+JSON.stringify(financeProof));
 if(await evaluate(`document.documentElement.scrollWidth>innerWidth+2`))throw Error('Modules overflow the phone viewport');
 await evaluate(`${moduleButton('Trésorerie')}.click()`);
 await wait(()=>evaluate(`${moduleButton('Trésorerie')}?.getAttribute('aria-checked')==='false' && !document.querySelector('[data-workspace-module="/treasury"]')`));
 await call('Page.navigate',{url:origin+'/treasury'});
 await wait(()=>evaluate(`location.pathname==='/treasury' && document.querySelector('.lumo-disabled-module h1')?.textContent==='Module désactivé'`));
 await evaluate(`document.querySelector('.lumo-disabled-module a').click()`);
 await wait(()=>evaluate(`!!${moduleButton('Comptabilité')}`));
 await evaluate(`${moduleButton('Comptabilité')}.click()`);
 await wait(()=>evaluate(`${moduleButton('Comptabilité')}?.getAttribute('aria-checked')==='false'`));
 await evaluate(`${moduleButton('Trésorerie')}.click()`);
 await wait(()=>evaluate(`${moduleButton('Trésorerie')}?.getAttribute('aria-checked')==='true' && ${moduleButton('Comptabilité')}?.getAttribute('aria-checked')==='true'`));
 await evaluate(`document.querySelector('[aria-labelledby=module-family-finance]').scrollIntoView({block:'center'})`);
 const financeImage=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
 await writeFile(path.join(out,'settings-finance-modules.png'),Buffer.from(financeImage.data,'base64'));
 results.push({route:'/settings#modules',width:412,checks:'module visibility, automatic dependency, safe removal block and persistence'});
 modulePlan={revision:0,enabled:[...moduleDefaults],configured:false};
 // Mobile-size checkout with a synthetic API. No production routes or real payments.
 role='caissier';
 await call('Emulation.setDeviceMetricsOverride',{width:412,height:884,deviceScaleFactor:1,mobile:false});
 await call('Page.navigate',{url:origin+'/pos?browserRecovery=1'});
 const clickText=async label=>evaluate(`(() => {
   const button=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(label)});
   if(!button||button.disabled)return false;
   button.click();return true;
 })()`);
 await wait(()=>evaluate(`document.body.innerText.includes('Article de recette') && document.body.innerText.includes('Caisse ouverte')`));
 for(const width of [320,360,412,1280]){
  await call('Emulation.setDeviceMetricsOverride',{width,height:884,deviceScaleFactor:1,mobile:width<600});
  const error=await evaluate(`(() => {
   const cards=[...document.querySelectorAll('.lumo-pos-product')];
   if(cards.length!==2 || innerWidth!==${width}) return 'Unexpected catalog or viewport';
   const expected=['Article de recette', ${JSON.stringify(longProductName)}];
   for(const [index,card] of cards.entries()){
    const label=[...card.querySelectorAll('span,h3')].find(el=>el.textContent===expected[index]);
    if(!label) return 'Missing product name';
    const range=document.createRange();range.selectNodeContents(label);
    const lines=[...range.getClientRects()];
    const box=label.getBoundingClientRect(), outer=card.getBoundingClientRect();
    const style=getComputedStyle(label);
    if(!lines.length || style.visibility!=='visible' || style.opacity==='0' || box.height<14 ||
       lines.some(line=>line.x<Math.max(box.x,outer.x)-1 || line.right>Math.min(box.right,outer.right)+1 ||
       line.y<box.y-1 || line.bottom>Math.min(box.bottom,outer.bottom)+1)) return 'Clipped product name at ${width}px';
    if(index===1 && ${width}===360 && lines.length<2) return 'Long product name did not wrap';
   }
   if(document.documentElement.scrollWidth>innerWidth+2) return 'Horizontal overflow';
   return null;
  })()`);
  if(error) throw Error(error);
 }
 await call('Emulation.setDeviceMetricsOverride',{width:412,height:884,deviceScaleFactor:1,mobile:false});
 await evaluate(`document.querySelector('.lumo-pos-toolbar input[type=search]').focus()`);
 await call('Input.insertText',{text:'mouture fine'});
 await wait(()=>evaluate(`document.querySelectorAll('.lumo-pos-product').length===1 && document.querySelector('.lumo-pos-product').innerText.includes('Café de Matadi')`));
 await evaluate(`document.querySelector('.lumo-pos-product').click()`);
 await wait(()=>evaluate(`!!document.querySelector('.pos-variant-picker')`));
 if(!await evaluate(`document.querySelector('.pos-variant-footer button').disabled`))throw Error('Incomplete variant can be added');
 await evaluate(`document.querySelector('.pos-variant-choice input[value="Familial"]').click()`);
 if(!await evaluate(`document.querySelector('.pos-variant-footer button').disabled`))throw Error('Partial variant can be added');
 await evaluate(`document.querySelector('.pos-variant-choice input[value="Fine"]').click()`);
 await wait(()=>evaluate(`!document.querySelector('.pos-variant-footer button').disabled`));
 if(!await evaluate(`document.querySelector('.pos-variant-picker').getBoundingClientRect().right <= innerWidth`))throw Error('Variant picker overflows on mobile');
 await evaluate(`document.querySelector('.pos-variant-footer button').click()`);
 await wait(()=>evaluate(`document.querySelector('.pc-cart').innerText.includes('Familial') && document.querySelector('.pc-cart').innerText.includes('Fine')`));
 results.push({route:'/pos',width:412,scenario:'attribute search, complete variant selection, no overflow, selection retained in cart',synthetic:true});
 await evaluate(`document.querySelector('.lumo-pos-product').click()`);
 await wait(()=>evaluate(`!!document.querySelector('.pos-variant-picker')`));
 await evaluate(`document.querySelector('.pos-variant-choice input[value="Familial"]').click()`);
 await evaluate(`document.querySelector('.pos-variant-choice input[value="Grosse"]').click()`);
 await wait(()=>evaluate(`!document.querySelector('.pos-variant-footer button').disabled`));
 await evaluate(`document.querySelector('.pos-variant-footer button').click()`);
 await wait(()=>evaluate(`document.querySelectorAll('.pos-cart-config-edit').length===2`));
 await evaluate(`document.querySelector('.pos-cart-config-edit').click()`);
 await wait(()=>evaluate(`document.querySelector('.pos-variant-choice input[value="Fine"]')?.checked`));
 await evaluate(`document.querySelector('.pos-variant-choice input[value="Grosse"]').click()`);
 await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape'});
 await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape'});
 await wait(()=>evaluate(`!document.querySelector('.pos-variant-picker') && document.querySelector('.pc-cart').innerText.includes('Fine')`));
 await evaluate(`document.querySelector('.pos-cart-config-edit').click();`);
 await wait(()=>evaluate(`document.querySelector('.pos-variant-choice input[value="Fine"]')?.checked`));
 await evaluate(`document.querySelector('.pos-variant-choice input[value="Grosse"]').click()`);
 await evaluate(`document.querySelector('.pos-variant-footer button').click()`);
 await wait(()=>evaluate(`!document.querySelector('.pos-variant-picker') && document.querySelectorAll('.pos-cart-config-edit').length===1`));
 const edited=await evaluate(`(() => {const cart=document.querySelector('.pc-cart');return cart.innerText.includes('Grosse') && !cart.innerText.includes('Fine') && [...cart.querySelectorAll('span')].some(el=>el.innerText==='2') && document.documentElement.scrollWidth <= innerWidth+2;})()`);
 if(!edited)throw Error('Variant edit lost quantity, selected options, or mobile layout');
 results.push({route:'/pos',width:412,scenario:'edit basket configuration, prefill, cancel without changes, and merge quantity',synthetic:true});
 await call('Page.reload');
 await wait(()=>evaluate(`document.body.innerText.includes('Article de recette') && document.body.innerText.includes('Caisse ouverte')`));
 await evaluate(`document.querySelector('.lumo-pos-product').click()`);
 if(!await clickText('Finaliser la vente'))throw Error('No checkout button');
 await wait(()=>evaluate(`[...document.querySelectorAll('button')].some(b=>b.textContent.trim()==='Client de passage')`));
 await call('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
 await wait(()=>evaluate(`!navigator.onLine && document.body.innerText.includes('Connexion requise pour encaisser')`));
 const walkInDisabled=`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Client de passage')?.disabled`;
 if(!await evaluate(walkInDisabled))throw Error('Offline confirmation still enabled');
 if(saleFixture.attempts!==0||saleFixture.stock!==3)throw Error('Offline checkout attempted a write');
 const cashChecks=()=>requests.filter(r=>r.endpoint==='cash/current'&&r.method==='GET').length;
 const checksBeforeReconnect=cashChecks();
 await call('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
 await wait(()=>evaluate(`navigator.onLine && (${walkInDisabled})===false && document.body.innerText.includes('Caisse ouverte')`));
 if(cashChecks()<=checksBeforeReconnect||saleFixture.attempts!==0||saleFixture.stock!==3)throw Error('Reconnect failed to recheck register without writing');
 if(!await clickText('Client de passage'))throw Error('Checkout was lost before reconnecting');
 await wait(()=>saleFixture.recorded&&saleFixture.stock===2);
 await wait(()=>evaluate(`document.body.innerText.includes('Résultat incertain') && !!document.querySelector('.pc-pending-sale')`));
 const persisted=await evaluate(`JSON.parse(sessionStorage.getItem('lumo-financial:103:sale.create'))`);
 if(persisted?.key!==saleFixture.recorded.operationId||Object.keys(persisted).sort().join(',')!=='hash,key'||!/^[a-f0-9]{64}$/.test(persisted.hash))throw Error('Unexpected data persisted for recovery');
 await call('Page.reload');
 await wait(()=>evaluate(`!!document.querySelector('.pc-pending-sale')`));
 if(!await clickText('Vérifier la dernière vente'))throw Error('Missing recovery button');
 await wait(()=>evaluate(`document.querySelector('.pc-pending-sale [role=status]')?.textContent.includes('Aucune confirmation pour le moment')`));
 saleFixture.visible=true;
 if(!await clickText('Vérifier la dernière vente'))throw Error('Could not repeat read-only recovery');
 await wait(()=>evaluate(`document.querySelector('.pc-pending-sale [role=status]')?.textContent.includes('Vente enregistrée (#701)')`));
 if(saleFixture.attempts!==1||saleFixture.checks!==2||saleFixture.stock!==2)throw Error('Recovery performed an unexpected write or stock change');
 const receipt=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
 await writeFile(path.join(out,'pos-mobile-recovery.png'),Buffer.from(receipt.data,'base64'));
 results.push({route:'/pos',width:412,scenario:'offline disabled, reconnect revalidates with no write, lost response reconciled after same-tab reload',saleWrites:saleFixture.attempts,recoveryReads:saleFixture.checks,initialStock:3,finalStock:saleFixture.stock,synthetic:true});
 successfulCheckout=true;
 await call('Page.navigate',{url:origin+'/pos'});
 await wait(()=>evaluate(`document.body.innerText.includes('Article de recette') && document.body.innerText.includes('Caisse ouverte')`));
 await evaluate(`document.querySelector('.lumo-pos-product').click()`);
 const fillTender=async value=>evaluate(`(()=>{const el=document.querySelector('#pos-cash-tender');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event('input',{bubbles:true}));})()`);
 const canCheckout=()=>evaluate(`![...document.querySelectorAll('button')].find(el=>el.textContent.trim()==='Finaliser la vente')?.disabled`);
 await fillTender('124999');
 await wait(()=>evaluate(`document.querySelector('#pos-cash-feedback')?.dataset.state==='short'`));
 if(await canCheckout()||saleFixture.attempts!==1)throw Error('POS allowed a short cash payment');
 await fillTender('150000,50');
 await wait(()=>evaluate(`document.querySelector('#pos-cash-feedback')?.dataset.state==='invalid'`));
 if(await canCheckout())throw Error('POS allowed fractional francs');
 await fillTender('150000');
 await wait(()=>evaluate(`document.querySelector('#pos-cash-feedback')?.innerText.replace(/\\s/g,'').includes('25000CDF')`));
 if(!await clickText('Finaliser la vente'))throw Error('Checkout missing in receipt validation');
 await wait(()=>evaluate(`[...document.querySelectorAll('button')].some(b=>b.textContent.trim()==='Client de passage')`));
 if(!await clickText('Client de passage'))throw Error('Missing customer selection in receipt validation');
 // A different tender is a new payload. Acknowledge the earlier committed sale before a new submit.
 await wait(()=>evaluate(`document.body.innerText.includes('La transaction précédente est déjà enregistrée')`));
 if(saleFixture.attempts!==1)throw Error('Reconciliation unexpectedly wrote another sale');
 await wait(()=>evaluate(`document.querySelector('#pos-cash-tender')?.value==='150000'`));
 if(!await clickText('Client de passage'))throw Error('New sale could not be submitted after reconciliation');
 await wait(()=>evaluate(`[...document.querySelectorAll('button')].some(b=>b.textContent.trim()==='Aperçu du ticket')`));
 if(!await clickText('Aperçu du ticket'))throw Error('Missing receipt preview button');
 await wait(()=>evaluate(`(() => {
  const frame=document.querySelector('.lumo-ticket-paper');
  return frame?.srcdoc.includes('#702')&&frame.srcdoc.includes('125,000 CDF')&&frame.srcdoc.includes('150,000 CDF')&&frame.srcdoc.includes('>25,000 CDF<')&&frame.srcdoc.includes('--ticket-width: 58mm')&&!frame.srcdoc.includes('SANS VALEUR')&&frame.srcdoc.includes('RAM : 8 Go')&&frame.srcdoc.includes('GPU : Intel UHD')&&frame.srcdoc.includes('N° de série : 000ABC');
 })()`));
 if(!await evaluate(`document.querySelector('#pos-cash-tender')?.value===''`))throw Error('Cash tender from previous basket was retained');
 results.push({route:'/pos',width:412,checks:'cash underpayment and fractional francs blocked, change printable, tender cleared after checkout',synthetic:true});
 if(saleFixture.attempts!==2||saleFixture.stock!==1)throw Error('Preview changed stock or wrote another sale');
 const paper=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
 await writeFile(path.join(out,'pos-ticket-preview-58mm.png'),Buffer.from(paper.data,'base64'));
 await evaluate(`(()=>{const s=document.querySelector('.lumo-ticket-panel select');s.value='80';s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
 await wait(()=>evaluate(`document.querySelector('.lumo-ticket-paper')?.srcdoc.includes('--ticket-width: 80mm') && document.querySelector('.lumo-ticket-paper').srcdoc.includes('CPU : Core i5')`));
 results.push({route:'/pos',width:412,checks:'sample print test, device-local 58 mm persistence, saved specifications and serial in both POS receipt widths, no extra write'});
 role='admin';
 await call('Page.navigate',{url:origin+'/sales'});
 await wait(()=>evaluate(`!!document.querySelector('[data-sale-actions="7701"]')`));
 await wait(()=>evaluate(`document.querySelector('[data-sales-fx-warning]')?.textContent.includes('1 vente') && document.querySelector('[data-sale-actions="7702"]')?.closest('tr')?.querySelector('[data-sale-fx-missing]')?.textContent==='Conversion indisponible'`));
 if(!await evaluate(`document.querySelector('[data-sale-actions="7701"]').closest('tr').innerText.includes('25,000 CDF') && document.querySelector('[data-sale-actions="7702"]').closest('tr').innerText.includes('42 USD')`))throw Error('Historical sale lost its native amount or original rate');
 const captureSalesXlsx=async mode=>evaluate(`(async()=>{
  let blob;const create=URL.createObjectURL,click=HTMLAnchorElement.prototype.click;
  URL.createObjectURL=function(value){blob=value;return create.call(URL,value);};
  HTMLAnchorElement.prototype.click=function(){if(!this.download)click.call(this);};
  try{
   const button=[...document.querySelectorAll('.service-sales button')].find(b=>b.textContent.trim()==='Excel');
   if(!button)return '';
   button.click();
   for(let i=0;i<40&&!document.querySelector('[data-sales-export-'+${JSON.stringify(mode)}+']');i++)await new Promise(resolve=>setTimeout(resolve,50));
   document.querySelector('[data-sales-export-'+${JSON.stringify(mode)}+']')?.click();
   for(let i=0;i<50&&!blob;i++)await new Promise(resolve=>setTimeout(resolve,100));
   return blob?btoa(String.fromCharCode(...new Uint8Array(await blob.arrayBuffer()))):'';
  }finally{URL.createObjectURL=create;HTMLAnchorElement.prototype.click=click;}
 })()`);
 const salesXlsx=await captureSalesXlsx('all');
 if(!salesXlsx)throw Error('Sales workbook not produced');
 const XLSX=await import('xlsx');
 const salesBook=XLSX.read(Buffer.from(salesXlsx,'base64'),{type:'buffer'});
 const salesRows=XLSX.utils.sheet_to_json(salesBook.Sheets.Ventes,{header:1,defval:null}).slice(5);
 const normal=salesRows.find(r=>r[0]===7701),legacy=salesRows.find(r=>r[0]===7702);
 if(normal?.[5]!==10||normal[6]!=='USD'||normal[7]!==25000||normal[8]!=='CDF'||normal[9]!==2500||
    legacy?.[5]!==42||legacy[6]!=='USD'||legacy[7]!==null||legacy[8]!==null||legacy[9]!==null)
   throw Error('Workbook did not preserve numeric original amounts and blank legacy conversions');
 if(!salesRows.some(r=>r[0]===7600))throw Error('Complete spreadsheet omitted a sale not present in the list');
 await wait(()=>evaluate(`!document.querySelector('[data-sales-export-all]')`));
 const pageXlsx=await captureSalesXlsx('page');
 const pageRows=XLSX.utils.sheet_to_json(XLSX.read(Buffer.from(pageXlsx,'base64'),{type:'buffer'}).Sheets.Ventes,{header:1}).slice(5);
 if(pageRows.length!==2||pageRows.some(r=>r[0]===7600))throw Error('Visible-page export included an off-page sale');
 results.push({route:'/sales',width:412,checks:'full period includes off-page data; current page stays limited; original FX and missing conversions preserved in XLSX',synthetic:true});


 await evaluate(`document.querySelector('[data-sale-actions="7701"]').click()`);
 await wait(()=>evaluate(`[...document.querySelectorAll('button')].some(b=>b.textContent.trim()==='Rembourser')`));
 if(!await clickText('Rembourser'))throw Error('Refund dialog was not reachable');
 await wait(()=>evaluate(`document.querySelector('.sale-refund-form button[type=submit]')?.disabled===true`));
 await evaluate(`(() => {
   const reason=document.querySelector('.sale-refund-form textarea');
   Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(reason,'Retour accepté');
   reason.dispatchEvent(new Event('input',{bubbles:true}));
   document.querySelector('.sale-refund-form input[type=checkbox]').click();
 })()`);
 await wait(()=>evaluate(`document.querySelector('.sale-refund-form button[type=submit]')?.disabled===false`));
 if(!await clickText('Enregistrer le remboursement'))throw Error('Could not confirm the cash refund');
 await wait(()=>evaluate(`!document.querySelector('.sale-refund-form') && document.body.innerText.includes('Remboursée')`));
 if(refundWrites!==1)throw Error('Duplicate or missing cash refund request');
 results.push({route:'/sales',width:412,checks:'refund confirmation and reason, one write; history shows refunded'});
 onboardingScenario=true;
 modulePlan={revision:1,enabled:[],configured:true};
 await call('Page.navigate',{url:origin+'/'});
 await wait(()=>evaluate(`document.querySelector('[data-setup=workspace] a[href="/settings#modules"]')!==null`));
 if(await evaluate(`document.documentElement.scrollWidth>innerWidth+2`))throw Error('Setup guide overflows mobile');
 const setupImage=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
 await writeFile(path.join(out,'workspace-setup-mobile.png'),Buffer.from(setupImage.data,'base64'));
 if(!await clickText('Masquer le guide'))throw Error('Setup guide cannot be hidden');
 await call('Page.reload');
 await wait(()=>evaluate(`!document.querySelector('[data-setup=workspace]') && [...document.querySelectorAll('button')].some(b=>b.textContent.trim()==='Afficher le guide de démarrage')`));
 if(!await clickText('Afficher le guide de démarrage'))throw Error('Setup guide cannot be restored');
 await evaluate(`document.querySelector('[data-setup=workspace] a[href="/settings#modules"]').click()`);
 await wait(()=>evaluate(`!!document.querySelector('[data-setup=modules]')`));
 onboardingRecordedSales=1;
 modulePlan={revision:2,enabled:['accounting','treasury','pos'],configured:true};
 await call('Page.navigate',{url:origin+'/'});
 await wait(()=>evaluate(`document.body.textContent.includes('Chiffres opérationnels')&&!document.querySelector('[data-setup=workspace]')`));
 await call('Page.navigate',{url:origin+'/treasury'});
 await wait(()=>evaluate(`!!document.querySelector('[data-setup=treasury]')`));
 await evaluate(`document.querySelector('[data-setup=treasury] button').click()`);
 await wait(()=>evaluate(`document.querySelector('.lumo-modal h2')?.textContent==='Nouveau compte financier'`));
 results.push({route:'/#setup',width:412,checks:'new workspace, no auto-enable, hide and restore, first sale removes guide, contextual treasury form'});
 await call('Page.navigate',{url:origin+'/accounting'});
 await wait(()=>evaluate(`[...document.querySelectorAll('button')].some(b=>b.textContent.trim()==='Journal')`));
 if(!await clickText('Journal'))throw Error('Accounting journal missing');
 await wait(()=>evaluate(`document.body.innerText.includes('PAGE-COURANTE')`));
 await evaluate(`(()=>{const el=[...document.querySelectorAll('.sa-toolbar select')].find(s=>[...s.options].some(o=>o.value==='CDF'));el.value='CDF';el.dispatchEvent(new Event('change',{bubbles:true}));})()`);
 await wait(()=>evaluate(`document.querySelector('[data-accounting-export]')&&!document.querySelector('[data-accounting-export]').disabled&&document.body.innerText.includes('PAGE-COURANTE')`));
 const pickAccounting=async selector=>{
  await evaluate(`document.querySelector('[data-accounting-export]').click()`);
  await wait(()=>evaluate(`!!document.querySelector('${selector}')`));
 };
 const bookAccounting=async selector=>{
  await pickAccounting(selector);
  const x=await evaluate(`(async()=>{
   const prev=URL.createObjectURL,click=HTMLAnchorElement.prototype.click;let blob;
   URL.createObjectURL=function(v){blob=v;return prev.call(URL,v);};
   HTMLAnchorElement.prototype.click=function(){if(!this.download)click.call(this);};
   try {document.querySelector('${selector}').click();for(let i=0;i<50&&!blob;i++)await new Promise(r=>setTimeout(r,100));return blob?btoa(String.fromCharCode(...new Uint8Array(await blob.arrayBuffer()))):'';}
   finally{URL.createObjectURL=prev;HTMLAnchorElement.prototype.click=click;}
  })()`);
  if(!x)throw Error('Accounting workbook missing');
  await wait(()=>evaluate(`!document.querySelector('[data-accounting-full-xlsx]')`));
  const workbook=XLSX.read(Buffer.from(x,'base64'),{type:'buffer'});
  return XLSX.utils.sheet_to_json(workbook.Sheets.Journal,{header:1,defval:null});
 };
 const accountPage=await bookAccounting('[data-accounting-page-xlsx]'),accountFull=await bookAccounting('[data-accounting-full-xlsx]');
 if(accountPage.some(r=>r.includes('HORS-PAGE'))||!accountFull.some(r=>r.includes('HORS-PAGE')&&r.includes(25)))throw Error('Accounting workbook scope or amount incorrect');
 await pickAccounting('[data-accounting-full-pdf]');
 const printed=await evaluate(`(async()=>{document.querySelectorAll('iframe[title=print]').forEach(e=>e.remove());document.querySelector('[data-accounting-full-pdf]').click();for(let i=0;i<40;i++){const frame=document.querySelector('iframe[title=print]');if(frame?.contentDocument?.body?.textContent){const text=frame.contentDocument.body.textContent;frame.remove();return text;}await new Promise(r=>setTimeout(r,50));}return '';})()`);
 if(!printed.includes('HORS-PAGE')||!printed.includes('Toutes les lignes filtrées')||printed.split('Synthetic company').length!==2)throw Error('Full accounting PDF missing data, scope or unique company header');
 results.push({route:'/accounting',width:412,checks:'journal full Excel and print include off-page rows with filter intact; page workbook stays scoped',synthetic:true});

 role='caissier';
 cashCheckFixtureFailed=true;
 await call('Page.navigate',{url:origin+'/pos'});
 await wait(()=>evaluate(`!!document.querySelector('[data-setup=pos-cash-unavailable]')&&!document.querySelector('[data-setup=pos-cash]')`));
 cashCheckFixtureFailed=false;
 await evaluate(`document.querySelector('[data-setup=pos-cash-unavailable] button').click()`);
 await wait(()=>evaluate(`!document.querySelector('[data-setup=pos-cash-unavailable]')&&document.body.innerText.includes('Caisse ouverte')`));
 results.push({route:'/pos',width:412,checks:'failed cash lookup remains unknown; retry restores open state'});
 modulePlan={...modulePlan,enabled:[...new Set([...modulePlan.enabled,'barcode','pos'])]};
 await call('Page.navigate',{url:origin+'/pos'});
 await wait(()=>evaluate(`!!document.querySelector('button[title="Scanner un code-barres"]') && !!document.querySelector('.lumo-pos-product')`));
 await evaluate(`document.querySelector('button[title="Scanner un code-barres"]').click()`);
 await wait(()=>evaluate(`document.querySelector('[role=dialog] h2')?.textContent==='Scanner un produit'`));
 if(!await clickText('Lecteur USB'))throw Error('USB mode label missing');
 await wait(()=>evaluate(`!!document.querySelector('#usb-trap')`));
 if(!await clickText('Saisie'))throw Error('Manual mode label missing');
 await wait(()=>evaluate(`!!document.querySelector('[role=dialog] input[type=text]')`));
 if(await evaluate(`/productScan|realCameraUsb|cameraMode|usbMode|manualMode|scannerTip/.test(document.querySelector('[role=dialog]').innerText)||document.documentElement.scrollWidth>innerWidth+2`))throw Error('Untranslated scanner labels or mobile overflow');
 await evaluate(`(() => {
  const input=document.querySelector('[role=dialog] input[type=text]');
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'00123');
  input.dispatchEvent(new Event('input',{bubbles:true}));
 })()`);
 if(!await clickText('Rechercher le produit'))throw Error('Manual code submission missing');
 await wait(()=>evaluate(`!document.querySelector('[role=dialog]')&&document.querySelector('#lumo-pos-cart')?.innerText.includes('Article de recette')`));
 const scanManual=async(code)=>{
  await evaluate(`document.querySelector('button[title="Scanner un code-barres"]').click()`);
  await wait(()=>evaluate(`document.querySelector('[role=dialog] h2')?.textContent==='Scanner un produit'`));
  if(!await clickText('Saisie'))throw Error('Manual mode missing');
  await wait(()=>evaluate(`!!document.querySelector('[role=dialog] input[type=text]')`));
  await evaluate(`(()=>{
   const input=document.querySelector('[role=dialog] input[type=text]');
   Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(code)});
   input.dispatchEvent(new Event('input',{bubbles:true}));
  })()`);
  if(!await clickText('Rechercher le produit'))throw Error('Manual code submission missing');
 };
 await scanManual('0123');
 await wait(()=>evaluate(`document.body.innerText.includes('Inconnu : 0123')`));
 await scanManual('00123');
 await wait(()=>evaluate(`document.body.innerText.includes('Stock disponible insuffisant')`));
 if(!await evaluate(`document.querySelector('#lumo-pos-cart')?.innerText.includes('1 articles sélectionnés')`))throw Error('Unknown or exhausted item modified the basket');
 await scanManual('00077');
 await wait(()=>evaluate(`!!document.querySelector('.pos-variant-picker') && document.body.innerText.includes('Article trouvé.')`));
 if(!await evaluate(`!document.querySelector('#lumo-pos-cart')?.innerText.includes('Café de Matadi') && ![...document.querySelectorAll('[data-sonner-toast]')].some(el=>el.textContent.includes('Café de Matadi')&&el.textContent.includes('ajouté'))`))throw Error('Scanner confirmed the variant before selection');
 await evaluate(`document.querySelector('.pos-variant-choice input[value="Familial"]').click()`);
 await evaluate(`document.querySelector('.pos-variant-choice input[value="Fine"]').click()`);
 await evaluate(`document.querySelector('.pos-variant-footer button').click()`);
 await wait(()=>evaluate(`document.querySelector('#lumo-pos-cart')?.innerText.includes('Fine') && [...document.querySelectorAll('[data-sonner-toast]')].some(el=>el.textContent.includes('Café de Matadi')&&el.textContent.includes('ajouté'))`));
 results.push({route:'/pos',width:412,checks:'exact leading-zero lookup, unknown code and unavailable stock do not add, configuration confirmed before success',synthetic:true});
 // Simulated HID input and a real ZXing decode from a virtual media stream.
 await call('Page.navigate',{url:origin+'/pos?scanner-hardware=fixture'});
 await wait(()=>evaluate(`!!document.querySelector('button[title="Scanner un code-barres"]') && !!document.querySelector('.lumo-pos-product')`));
 await evaluate(`(() => {
  const media=navigator.mediaDevices;
  let mode='pending', allow, stream, canvas, videoTracks=[];
  media.getUserMedia = async (constraints) => {
   if(constraints?.video?.facingMode?.ideal !== 'environment')throw Error('Rear camera preference missing');
   canvas=document.createElement('canvas');
   canvas.width=640;canvas.height=360;
   const context=canvas.getContext('2d');
   const paint=()=>{
    context.fillStyle='white';context.fillRect(0,0,640,360);
    context.fillStyle='black';
    // Code 39 for *00123*, including start/end and a quiet margin.
    let x=100;
    for(const pattern of [0x094,0x034,0x034,0x121,0x061,0x160,0x094]){
     for(let i=0;i<9;i++){
      const size=pattern&(1<<(8-i))?9:3;
      if(i%2===0)context.fillRect(x,105,size,155);
      x+=size;
     }
     x+=3;
    }
   };
   paint();
   stream=canvas.captureStream(15);
   videoTracks.push(...stream.getVideoTracks());
   if(mode==='pending')return new Promise(resolve=>{allow=()=>{resolve(stream); paint()};});
   const track=stream.getVideoTracks()[0];
   const frames=setInterval(()=>{
    if(track.readyState!=='live')clearInterval(frames);
    else paint();
   },60);
   return stream;
  };
  window.lumoScannerFixture={
   permissionWaiting:()=>!!allow,
   release(){mode='playing';allow();},
   states:()=>videoTracks.map(track=>track.readyState),
  };
 })()`);
 await evaluate(`document.querySelector('button[title="Scanner un code-barres"]').click()`);
 await wait(()=>evaluate(`window.lumoScannerFixture.permissionWaiting()`));
 if(!await clickText('Lecteur USB'))throw Error('Missing HID tab');
 await wait(()=>evaluate(`!!document.querySelector('#usb-trap')`));
 await evaluate(`window.lumoScannerFixture.release()`);
 await wait(()=>evaluate(`window.lumoScannerFixture.states().join() === 'ended'`));
 if(await evaluate(`document.querySelector('#lumo-pos-cart')?.innerText.includes('Article de recette')`))throw Error('Late camera permission inserted a line');
 await evaluate(`(()=>{const input=document.querySelector('#usb-trap'); for(const key of ['0','0','0','7','7','Enter'])input.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));})()`);
 await wait(()=>evaluate(`!!document.querySelector('.pos-variant-picker') && !document.querySelector('#lumo-pos-cart')?.innerText.includes('Café de Matadi')`));
 await evaluate(`document.querySelector('.pos-variant-choice input[value="Familial"]').click()`);
 await evaluate(`document.querySelector('.pos-variant-choice input[value="Fine"]').click()`);
 await evaluate(`document.querySelector('.pos-variant-footer button').click()`);
 await wait(()=>evaluate(`!document.querySelector('[role=dialog]') && !document.querySelector('.pos-variant-picker') && document.querySelector('#lumo-pos-cart')?.innerText.includes('Fine')`));
 await evaluate(`document.querySelector('button[title="Scanner un code-barres"]').click()`);
 try {
  await wait(()=>evaluate(`!document.querySelector('[role=dialog]') && document.querySelector('#lumo-pos-cart')?.innerText.includes('Article de recette')`));
 } catch {
  const details=await evaluate(`(()=>{const video=document.querySelector('video');return {video:video&&{time:video.currentTime,width:video.videoWidth,playing:!video.paused},tracks:window.lumoScannerFixture.states(),dialog:document.querySelector('[role=dialog]')?.innerText}})()`);
  throw Error('Virtual camera did not reach the basket: '+JSON.stringify(details));
 }
 if(await evaluate(`window.lumoScannerFixture.states().join() !== 'ended,ended'`))throw Error('Virtual camera is still active after decoding');
 results.push({route:'/pos',width:412,checks:'late camera permission stopped on mode switch; virtual camera Code 39 decoded by ZXing and added once; HID retained leading zeroes and required a variant choice',synthetic:true});
 const makeSlowPos=(fail)=>({fail,pages:[],start:0,last:0,active:0,peak:0});
 const badCatalog=slowPos=makeSlowPos(true);
 const readsBefore=requests.filter(r=>r.endpoint==='cash/current').length;
 await call('Page.navigate',{url:origin+'/pos?slow=1'});
 await wait(()=>evaluate(`document.body.innerText.includes('Catalogue indisponible') && !![...document.querySelectorAll('button')].find(b=>b.textContent==='Recharger le catalogue')`));
 await wait(()=>badCatalog.active===0);
 if(await evaluate(`!!document.querySelector('.lumo-pos-product')`)||requests.filter(r=>r.endpoint==='cash/current').length!==readsBefore)throw Error('Partial catalogue published or register checked with mixed scope');
 const goodCatalog=slowPos=makeSlowPos(false);
 if(!await clickText('Recharger le catalogue'))throw Error('No catalogue retry');
 await wait(()=>evaluate(`document.querySelector('.lumo-pos-product') && document.body.innerText.includes('Caisse ouverte')`));
 if(goodCatalog.peak!==3||goodCatalog.pages.length!==8||new Set(goodCatalog.pages).size!==8)throw Error('Unexpected mobile catalogue request concurrency');
 await scanManual('0000701');
 await wait(()=>evaluate(`document.querySelector('#lumo-pos-cart')?.innerText.includes('Article dernière page')`));
 results.push({route:'/pos',width:412,checks:'rejects mixed branch before enabling POS; recovers via retry; exact leading-zero scan on page eight',simulatedRequestMs:180,products:701,peakRequests:goodCatalog.peak,catalogNetworkMs:Math.round(goodCatalog.last-goodCatalog.start),synthetic:true});
 slowPos=null;
 familyScenario=true;
 await call('Page.navigate',{url:origin+'/pos?family-fixture=1'});
 await wait(()=>evaluate(`document.querySelectorAll('.pc-family-card').length===1 && document.querySelector('.pc-family-card')?.innerText.includes('3 références')`));
 await evaluate(`document.querySelector('.lumo-pos-toolbar input[type=search]').focus()`);
 await call('Input.insertText',{text:'8gb GTX 1650'});
 await wait(()=>evaluate(`document.querySelectorAll('.pc-family-card').length===1`));
 await evaluate(`document.querySelector('.pc-family-card').click()`);
 await wait(()=>evaluate(`document.querySelectorAll('.pos-family-picker button').length===3`));
 const badFamily=await evaluate(`(() => {
  const pane=document.querySelector('.pos-family-picker'),rows=[...pane.querySelectorAll('button')];
  if(!rows[0]?.innerText.includes('8 Go')||!rows[0]?.innerText.includes('290')||!rows[0]?.innerText.includes('1 en stock'))return 'Wrong preferred reference price or stock';
  if(!rows.some(row=>row.innerText.includes('3 Go')&&row.innerText.includes('180')&&row.innerText.includes('4 en stock')))return 'Other reference disappeared';
  if(!rows.some(row=>row.innerText.includes('16 Go')&&row.disabled&&row.innerText.includes('Épuisé')))return 'Unavailable SKU can be picked';
  if(pane.getBoundingClientRect().right>innerWidth+1||document.documentElement.scrollWidth>innerWidth+2)return 'Family selector overflows';
  return '';
 })()`);
 if(badFamily)throw Error(badFamily);
 await evaluate(`document.querySelector('.pos-family-picker button').click()`);
 await wait(()=>evaluate(`document.querySelector('#lumo-pos-cart')?.innerText.includes('8 Go') && document.querySelector('[aria-label="Augmenter la quantité"]')?.disabled`));
 await scanManual('000410');
 await wait(()=>evaluate(`document.querySelector('#lumo-pos-cart')?.innerText.includes('3 Go') && document.querySelector('#lumo-pos-cart')?.innerText.includes('8 Go') && !document.querySelector('.pos-family-picker')`));
 if(await evaluate(`document.querySelector('#lumo-pos-cart')?.innerText.includes('16 Go')`))throw Error('Wrong family reference added');
 results.push({route:'/pos',width:412,checks:'single family card, query match first, independent price/stock, out-of-stock blocked, exact barcode adds its own SKU',synthetic:true});
 role='admin';
 await call('Page.navigate',{url:origin+'/products?family-fixture=1'});
 await wait(()=>evaluate(`!document.querySelector('.lumo-modal') && !![...document.querySelectorAll('tr,article.ic-card')].find(e=>e.textContent.includes('8 Go') && e.querySelector('button[title="Modifier"]'))`));
 await evaluate(`[...document.querySelectorAll('tr,article.ic-card')].find(e=>e.textContent.includes('8 Go') && e.querySelector('button[title="Modifier"]')).querySelector('button[title="Modifier"]').click()`);
 await wait(()=>evaluate(`document.querySelector('.ic-pos-family-field input')?.value==='Pavilion Recette'`));
 await evaluate(`(()=>{const input=document.querySelector('.ic-pos-family-field input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'Pavilion Recette Édition'); input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
 await evaluate(`document.querySelector('.ic-pos-family-field input').form.requestSubmit()`);
 await wait(()=>familyWrites===1);
 await wait(()=>evaluate(`!document.querySelector('.lumo-modal')`));
 results.push({route:'/products',width:412,checks:'editing the family keeps SKU price and barcode in the product form request',synthetic:true});
 await evaluate(`(()=>{const el=document.querySelector('.ic-filters label:nth-child(2) select');el.value='Informatique';el.dispatchEvent(new Event('change',{bubbles:true}));})()`);
 const openCatalog=async()=>{
  await evaluate(`document.querySelector('[data-catalog-export]').click()`);
  await wait(()=>evaluate(`!!document.querySelector('[data-catalog-export-confirm]')`));
  if(await evaluate(`document.querySelector('.ic-export').getBoundingClientRect().right>innerWidth+1`))throw Error('Catalogue export dialog overflows');
 };
 const changeCatalog=(idx,value)=>evaluate(`(()=>{const el=document.querySelectorAll('.ic-export select')[${idx}];el.value=${JSON.stringify(value)};el.dispatchEvent(new Event('change',{bubbles:true}));})()`);
 const readCatalog=async range=>{
  await openCatalog();await changeCatalog(0,range);
  const x=await evaluate(`(async()=>{
   const prev=URL.createObjectURL,click=HTMLAnchorElement.prototype.click;let blob;
   URL.createObjectURL=function(v){blob=v;return prev.call(URL,v);};
   HTMLAnchorElement.prototype.click=function(){if(!this.download)click.call(this);};
   try {document.querySelector('[data-catalog-export-confirm]').click();for(let i=0;i<50&&!blob;i++)await new Promise(r=>setTimeout(r,100));return blob?btoa(String.fromCharCode(...new Uint8Array(await blob.arrayBuffer()))):'';}
   finally{URL.createObjectURL=prev;HTMLAnchorElement.prototype.click=click;}
  })()`);
  if(!x)throw Error('Catalogue workbook missing');
  await wait(()=>evaluate(`!document.querySelector('[data-catalog-export-confirm]')`));
  const wb=XLSX.read(Buffer.from(x,'base64'),{type:'buffer'});
  return XLSX.utils.sheet_to_json(wb.Sheets.Catalogue,{header:1,defval:null});
 };
 const catalogPage=await readCatalog('page'),catalogAll=await readCatalog('all');
 if(catalogPage.some(r=>r.includes('000099'))||!catalogAll.some(r=>r.includes('000099')&&r.includes('USD'))||
   !catalogPage.some(r=>r.includes('000420')&&r.includes(290000)))throw Error('Catalogue scope, numeric price, native currency or zeroes lost');
 await openCatalog();await changeCatalog(1,'pdf');
 const catalogPrint=await evaluate(`(async()=>{document.querySelectorAll('iframe[title=print]').forEach(e=>e.remove());document.querySelector('[data-catalog-export-confirm]').click();for(let i=0;i<40;i++){const frame=document.querySelector('iframe[title=print]');if(frame?.contentDocument?.body?.textContent){const text=frame.contentDocument.body.textContent;frame.remove();return text;}await new Promise(r=>setTimeout(r,50));}return '';})()`);
 if(!catalogPrint.includes('000099')||!catalogPrint.includes('Stock global enregistré')||!catalogPrint.includes('Informatique')||catalogPrint.split('Synthetic company').length!==2)throw Error('Catalogue print missing rows, filter or company header');
 results.push({route:'/products',width:412,checks:'Excel and printable PDF across loaded/all results, filters, barcodes, original currencies and unique company header',synthetic:true});
 const wbImport=XLSX.utils.book_new();
 XLSX.utils.book_append_sheet(wbImport,XLSX.utils.aoa_to_sheet([['Instructions']]),'Instructions');
 XLSX.utils.book_append_sheet(wbImport,XLSX.utils.aoa_to_sheet([
  ['Nom','CodeBarre','PrixVente','Stock','Devise'],
  ['HP démonstration','00123','12,50',5,'USD'],[],
  ['HP démonstration','00124',15,1,'USD'],
  ['HP numérique',555,12,3,'USD']
 ]),'Produits');
 const importBytes=XLSX.write(wbImport,{type:'base64',bookType:'xlsx'});
 const chooseWorkbook=()=>evaluate(`(()=>{const el=document.querySelector('input[accept=".xlsx,.xls"]');const dt=new DataTransfer();dt.items.add(new File([Uint8Array.from(atob(${JSON.stringify(importBytes)}), c=>c.charCodeAt(0))],'Catalogue-fictif.xlsx'));el.files=dt.files;el.dispatchEvent(new Event('change',{bubbles:true}));})()`);
 await chooseWorkbook();
 await wait(()=>evaluate(`document.querySelector('.ic-import-review')?.innerText.includes('00123')&&document.querySelector('.ic-import-review')?.innerText.includes('Code-barres numérique')`));
 if(importPreviews!==1||importWrites!==0)throw Error('Preview must not write');
 if(!await clickText('Annuler'))throw Error('Cannot cancel product preview');
 await wait(()=>evaluate(`!document.querySelector('.ic-import-review')`));
 if(importWrites!==0)throw Error('Cancel unexpectedly created products');
 await chooseWorkbook();
 await wait(()=>evaluate(`!!document.querySelector('input[aria-label="Importer la ligne 4"]')`));
 if(!await evaluate(`[...document.querySelectorAll('.ic-import-review input[type=checkbox]')].every(input=>!input.checked)`))throw Error('Import preview must start with no selected rows');
 await evaluate(`document.querySelector('input[aria-label="Importer la ligne 4"]').click()`);
 if(!await clickText('Créer 1 produit(s)'))throw Error('Cannot confirm a selected product');
 await wait(()=>importWrites===1);
 await wait(()=>evaluate(`!document.querySelector('.ic-import-review')`));
 results.push({route:'/products',width:412,checks:'real XLSX with leading zeroes, decimal comma, same name/different codes, blank row and numeric barcode; preview and cancel do not write; one selected row submitted',synthetic:true});

 familyScenario=false;
 role='admin';
 modulePlan={...modulePlan,enabled:[...new Set([...modulePlan.enabled,'purchases'])]};
 purchaseCurrencyScenario=true;
 await call('Page.navigate',{url:origin+'/purchases'});
 await wait(()=>evaluate(`!!document.querySelector('[data-purchases-export]')&&document.body.innerText.includes('000071')`));
 await evaluate(`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Enregistrer un Achat').click()`);
 const purchaseSearch='form#purchase-form input[placeholder="Rechercher un produit..."]';
 const purchaseInput=`document.querySelector(${JSON.stringify(purchaseSearch)})`;
 await wait(()=>evaluate(`!!(${purchaseInput})?.getClientRects().length`));
 await evaluate(`(${purchaseInput}).focus()`);
 await wait(()=>evaluate(`document.activeElement===(${purchaseInput})`));
 await call('Input.insertText',{text:'Inexistant QA'});
 await wait(()=>evaluate(`document.querySelector('form#purchase-form [role=status]')?.textContent==='Aucun produit trouvé.'`));
 await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape'});
 await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape'});
 await wait(()=>evaluate(`!document.querySelector('form#purchase-form [role=status]') && document.activeElement===(${purchaseInput})`));
 await evaluate(`(${purchaseInput}).select()`);
 await call('Input.insertText',{text:'Article QA'});
 const purchaseSuggestion=`[...document.querySelectorAll('form#purchase-form button:not([disabled])')].find(e=>e.textContent.includes('Article QA CDF'))`;
 try { await wait(()=>evaluate(`!!(${purchaseSuggestion})`)); }
 catch(error) { throw Error('Purchase catalogue suggestion missing: '+JSON.stringify(await evaluate(`({query:(${purchaseInput})?.value,focused:document.activeElement===(${purchaseInput}),status:document.querySelector('form#purchase-form [role=status]')?.textContent})`))+'; '+error.message); }
 await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});
 await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});
 await wait(()=>evaluate(`document.activeElement===(${purchaseSuggestion})`));
 await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,text:'\r',unmodifiedText:'\r'});
 await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
 await wait(()=>evaluate(`document.querySelector('input[aria-label^="Prix unitaire Article QA"]')?.value==='1.6'`));
 await evaluate(`(()=>{const el=[...document.querySelectorAll('select')].find(e=>[...e.options].some(o=>o.textContent.includes('Franc Congolais')));el.value='CDF';el.dispatchEvent(new Event('change',{bubbles:true}));})()`);
 await wait(()=>evaluate(`document.querySelector('input[aria-label="Prix unitaire Article QA CDF (CDF)"]')?.value==='4000'`));
 const purchaseCurrencyDraft=await evaluate(`document.body.innerText.replace(/\\s/g,' ')`);
 if(!/1,6 USD|1.60 USD|1.6 USD/.test(purchaseCurrencyDraft))throw Error('Purchase converted total is not 1.60 USD');
 await evaluate(`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Annuler').click()`);
 purchaseCurrencyScenario=false;
 results.push({route:'/purchases',width:412,checks:'native product search, empty state, Escape and keyboard selection; invoice currency change keeps the native cost',synthetic:true});
 await evaluate(`(()=>{const el=document.querySelector('.ic-purchases .ic-filters select');el.value='APPROVED';el.dispatchEvent(new Event('change',{bubbles:true}));})()`);
 const openPurchasesExport=async()=>{
  await evaluate(`document.querySelector('[data-purchases-export]').click()`);
  await wait(()=>evaluate(`!!document.querySelector('[data-purchases-export-confirm]')`));
  if(await evaluate(`document.querySelector('.ic-export').getBoundingClientRect().right>innerWidth+1`))throw Error('Purchase export dialog overflows');
 };
 await openPurchasesExport();
 const purchasesWorkbook=await evaluate(`(async()=>{
  const prev=URL.createObjectURL,click=HTMLAnchorElement.prototype.click;let blob;
  URL.createObjectURL=function(v){blob=v;return prev.call(URL,v);};
  HTMLAnchorElement.prototype.click=function(){if(!this.download)click.call(this);};
  try{document.querySelector('[data-purchases-export-confirm]').click();for(let i=0;i<50&&!blob;i++)await new Promise(r=>setTimeout(r,100));return blob?btoa(String.fromCharCode(...new Uint8Array(await blob.arrayBuffer()))):'';}
  finally{URL.createObjectURL=prev;HTMLAnchorElement.prototype.click=click;}
 })()`);
 if(!purchasesWorkbook)throw Error('Purchase workbook missing');
 const purchaseRows=XLSX.utils.sheet_to_json(XLSX.read(Buffer.from(purchasesWorkbook,'base64'),{type:'buffer'}).Sheets.Achats,{header:1,defval:null});
 if(!purchaseRows.some(row=>row[1]==='000071'&&row[6]===42&&row[7]==='USD'&&row[8]===null)||
    !purchaseRows.some(row=>row[1]==='000050'&&row[6]===125000&&row[7]==='CDF'&&row[8]===2500))throw Error('Purchase workbook lost currency, zeroes or historical rate');
 await wait(()=>evaluate(`!document.querySelector('[data-purchases-export-confirm]')`));
 await openPurchasesExport();
 await evaluate(`(()=>{const el=document.querySelector('.ic-export select');el.value='pdf';el.dispatchEvent(new Event('change',{bubbles:true}));})()`);
 const purchasePrint=await evaluate(`(async()=>{document.querySelectorAll('iframe[title=print]').forEach(e=>e.remove());document.querySelector('[data-purchases-export-confirm]').click();for(let i=0;i<40;i++){const frame=document.querySelector('iframe[title=print]');if(frame?.contentDocument?.body?.textContent){const text=frame.contentDocument.body.textContent;frame.remove();return text;}await new Promise(r=>setTimeout(r,50));}return '';})()`);
 if(!purchasePrint.includes('Fournisseur hors page')||!purchasePrint.includes('USD')||!purchasePrint.includes('CDF')||purchasePrint.split('Synthetic company').length!==2)throw Error('Purchase print missing rows, original currencies or unique company header');
 results.push({route:'/purchases',width:412,checks:'all filtered purchases in Excel and print; original CDF/USD, exact references and saved rates only',synthetic:true});

 modulePlan={...modulePlan,enabled:modulePlan.enabled.filter(id=>id!=='ai')};
 await call('Page.navigate',{url:origin+'/'});
 await wait(()=>evaluate(`!!document.querySelector('button[aria-label="Assistant LUMO"]')`));
 await evaluate(`document.querySelector('button[aria-label="Assistant LUMO"]').click()`);
 await wait(()=>evaluate(`document.querySelector('.lumo-ai-access-copy')?.textContent.includes('module Assistant IA est désactivé') &&
   document.querySelector('.lumo-ai-access-copy a')?.getAttribute('href')==='/settings#modules'`));
 results.push({route:'/',width:412,checks:'assistant bubble is visible with module disabled and links to activation; no provider call'});
 expiryScenario=true;
 await call('Page.navigate',{url:origin+'/notifications?expiry-fixture=1'});
 await wait(()=>evaluate(`document.body.innerText.includes('Le lot EXPIRE-MAINTENANT')`));
 if(!await clickText('Voir les lots concernés'))throw Error('Expiry link not available');
 await wait(()=>evaluate(`location.pathname==='/inventory' && new URLSearchParams(location.search).get('expiry')==='today' &&
  document.querySelector('[aria-label="Péremption"]')?.value==='today' && !!document.querySelector('.lot-expiry-status') && document.body.innerText.includes('EXPIRE-MAINTENANT')`));
 if(expiryMarkRead!==1||!await evaluate(`document.querySelector('.lot-expiry-status')?.innerText.includes('Expire aujourd’hui')`))throw Error('Notification did not open the today filter');
 await evaluate(`(()=>{const select=document.querySelector('[aria-label="Péremption"]');select.value='near';select.dispatchEvent(new Event('change',{bubbles:true}));})()`);
 await wait(()=>evaluate(`new URLSearchParams(location.search).get('expiry')==='near' && document.body.innerText.includes('EXPIRE-BIENTÔT') && !document.body.innerText.includes('EXPIRE-MAINTENANT')`));
 if(await evaluate('document.documentElement.scrollWidth>innerWidth+2'))throw Error('Filtered inventory overflows the mobile page');
 results.push({route:'/inventory?tab=lots&expiry=today',width:412,checks:'notification marks read and selects the lots due today; near-expiry filter updates the URL and list',synthetic:true});
 await call('Page.navigate',{url:origin+'/notifications?expiry-fixture=2'});
 await wait(()=>evaluate(`[...document.querySelectorAll('button')].some(b=>b.textContent.trim()==='Préférences'&&!b.disabled)`));
 if(!await clickText('Préférences'))throw Error('Expiry preferences unavailable');
 await wait(()=>evaluate(`document.querySelector('.lumo-expiry-notice-setting select')?.value==='30'`));
 await evaluate(`(()=>{const select=document.querySelector('.lumo-expiry-notice-setting select');select.value='7';select.dispatchEvent(new Event('change',{bubbles:true}));})()`);
 if(!await clickText('Enregistrer'))throw Error('Could not save expiry horizon');
 await wait(()=>expiryPrefWrites===1);
 await wait(()=>evaluate(`document.body.innerText.includes('Lot à échéance dans les 7 jours.')`));
 if(!await clickText('Voir les lots concernés'))throw Error('Custom expiry link not available');
 await wait(()=>evaluate(`new URLSearchParams(location.search).get('days')==='7'&&document.querySelector('[aria-label="Péremption"] option:checked')?.textContent.includes('7 prochains jours')&&document.body.innerText.includes('15/12/2026')`));
 if(expiryMarkRead!==2)throw Error('Did not mark the custom alert read');
 results.push({route:'/inventory?tab=lots&expiry=near&days=7',width:412,checks:'owner changes alert horizon, reopens a 7-day notification and inventory uses the exact filter',synthetic:true});
 expiryScenario=false;
 if(exceptions.length)throw Error('Uncaught browser exceptions: '+exceptions.join('; ').slice(0,1000));
 if(results.some(r=>r.horizontalOverflow))throw Error('Horizontal overflow detected; inspect screenshots');
 }
}finally{
 await writeFile(path.join(out,reportsOnly?'reports-smoke.json':'report.json'),JSON.stringify({commit:process.env.GITHUB_SHA||null,scope:'public and synthetic authenticated role routes, mocked API, local Chromium',results,exceptions},null,2));
 ws?.close();chrome.kill();await new Promise(r=>server.close(r));await sleep(300);await rm(profile,{recursive:true,force:true}).catch(()=>{});
}
