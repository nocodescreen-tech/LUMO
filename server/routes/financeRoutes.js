const router=require('express').Router();
const {protect,authorize}=require('../middleware/authMiddleware');
const {JournalEntry,OperationReceipt}=require('../models');
const {sequelize}=require('../config/database');
const {sendResponse}=require('../utils/response');
const {reportPaging,reportCoverage}=require('../utils/accountingExport');
router.get('/journal',protect,authorize('admin','superadmin'),async(req,res,next)=>{
 try{const pager=reportPaging(req.query,50),{page,limit,offset}=pager;
 if(pager.all){
   if(req.query.currency!=null&&!['','USD','CDF'].includes(req.query.currency))throw fail('Devise invalide.');
   if(['event','reference'].some(key=>req.query[key]!=null&&(typeof req.query[key]!=='string'||req.query[key].length>100)))throw fail('Filtre du journal invalide.');
 }
 const where={userId:req.user.tenantId};
 if(req.query.from||req.query.to){const {start,end}=period(req.query);where.createdAt={[Op.gte]:start,[Op.lt]:end};}
 if(['USD','CDF'].includes(req.query.currency))where.currency=req.query.currency;
 if(typeof req.query.event==='string'&&req.query.event.trim())where.event=req.query.event.trim().slice(0,100);
 if(typeof req.query.reference==='string'&&req.query.reference.trim())where.reference=req.query.reference.trim().slice(0,100);
 const options={where,order:[['createdAt','DESC'],['id','DESC']],limit,offset};
 const result=pager.all?{rows:await JournalEntry.findAll(options)}:await JournalEntry.findAndCountAll(options);
 const exported=reportCoverage(result.rows,pager);
 if(pager.all)res.set('Cache-Control','no-store');
 return sendResponse(res,200,{rows:result.rows,total:result.count,page,limit,from:req.query.from||null,to:req.query.to||null,timezone:'UTC',coverage:'commercial-v2-postings-only',...exported},'Journal financier');
 }catch(e){next(e);}
});
router.get('/operations/:operation/:key',protect,async(req,res,next)=>{try{const row=await OperationReceipt.findOne({where:{userId:req.user.tenantId,actorId:req.user.id,operation:req.params.operation,key:req.params.key}});return sendResponse(res,200,{committed:!!row,resourceId:row?.resourceId??null},'État de transaction');}catch(e){next(e);}});
router.get('/trial-balance',protect,authorize('admin','superadmin'),async(req,res,next)=>{
 try{
 const [rows]=await sequelize.query(`SELECT currency,account,SUM(debit) AS debit,SUM(credit) AS credit,SUM(debit-credit) AS balance FROM (SELECT currency,"debitAccount" AS account,amount AS debit,0::numeric AS credit FROM "JournalEntries" WHERE "userId"= :userId UNION ALL SELECT currency,"creditAccount",0::numeric,amount FROM "JournalEntries" WHERE "userId"= :userId) q GROUP BY currency,account ORDER BY currency,account`,{replacements:{userId:req.user.tenantId}});
 return sendResponse(res,200,{rows,coverage:'commercial-v2-postings-only'},'Balance des écritures');
 }catch(e){next(e);}
});
const {fail}=require('../utils/transactionSafety');
const {Op}=require('sequelize');
function period(query){
 const from=query.from,to=query.to;
 if(!from||!to||!/^\d{4}-\d{2}-\d{2}$/.test(from)||!/^\d{4}-\d{2}-\d{2}$/.test(to))throw fail('Dates ISO requises (YYYY-MM-DD)');
 const start=new Date(from+'T00:00:00.000Z'),end=new Date(to+'T00:00:00.000Z');
 if(!Number.isFinite(+start)||!Number.isFinite(+end)||start.toISOString().slice(0,10)!==from||end.toISOString().slice(0,10)!==to||end<start||end-start>366*86400000)throw fail('Période invalide (366 jours maximum)');
 end.setUTCDate(end.getUTCDate()+1);return {start,end};
}
router.get('/income-statement',protect,authorize('admin','superadmin'),async(req,res,next)=>{
 try{const {start,end}=period(req.query);
 const [rows]=await sequelize.query(`WITH movements AS (
 SELECT currency,"creditAccount" AS account,amount AS value FROM "JournalEntries" WHERE "userId"= :userId AND "createdAt">= :start AND "createdAt"< :end
 UNION ALL SELECT currency,"debitAccount" AS account,-amount AS value FROM "JournalEntries" WHERE "userId"= :userId AND "createdAt">= :start AND "createdAt"< :end
 ) SELECT currency,COALESCE(SUM(value) FILTER(WHERE account='REVENUE'),0) AS revenue,COALESCE(SUM(value) FILTER(WHERE account='SERVICE_REVENUE'),0) AS "serviceRevenue",-COALESCE(SUM(value) FILTER(WHERE account='COST_OF_GOODS'),0) AS "costOfGoods",-COALESCE(SUM(value) FILTER(WHERE account='OPERATING_EXPENSE'),0) AS "operatingExpenses",-COALESCE(SUM(value) FILTER(WHERE account='PAYROLL_EXPENSE'),0) AS payroll,-COALESCE(SUM(value) FILTER(WHERE account='INVENTORY_LOSS'),0) AS "inventoryLoss",COALESCE(SUM(value) FILTER(WHERE account='INVENTORY_GAIN'),0) AS "inventoryGain",COALESCE(SUM(value) FILTER(WHERE account IN ('REVENUE','SERVICE_REVENUE','COST_OF_GOODS','OPERATING_EXPENSE','PAYROLL_EXPENSE','INVENTORY_LOSS','INVENTORY_GAIN')),0) AS "recordedResult" FROM movements GROUP BY currency ORDER BY currency`,{replacements:{userId:req.user.tenantId,start,end}});
 return sendResponse(res,200,{rows,from:req.query.from,to:req.query.to,timezone:'UTC',coverage:'commercial-v2-postings-only',complete:false},'Résultat des écritures enregistrées');
 }catch(e){next(e);}
});
router.get('/cash-flow',protect,authorize('admin','superadmin'),async(req,res,next)=>{
 try{const {start,end}=period(req.query);
 const [rows]=await sequelize.query(`SELECT currency,event,COALESCE(SUM(amount) FILTER(WHERE "debitAccount"='CASH'),0) AS inflow,COALESCE(SUM(amount) FILTER(WHERE "creditAccount"='CASH'),0) AS outflow FROM "JournalEntries" WHERE "userId"= :userId AND "createdAt">= :start AND "createdAt"< :end AND ("debitAccount"='CASH' OR "creditAccount"='CASH') GROUP BY currency,event ORDER BY currency,event`,{replacements:{userId:req.user.tenantId,start,end}});
 return sendResponse(res,200,{rows,from:req.query.from,to:req.query.to,timezone:'UTC',coverage:'commercial-v2-postings-only',complete:false},'Flux de caisse enregistrés');
 }catch(e){next(e);}
});
router.use('/receivables',require('./receivableRoutes'));
router.use('/accounting',require('./accountingRoutes'));
router.use('/treasury',require('./treasuryRoutes'));
module.exports=router;
