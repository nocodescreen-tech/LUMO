const {fail}=require('./transactionSafety');
const EXPORT_LIMIT=5000;
function reportPaging(query,defaultLimit=25) {
  if(query.scope!=null&&query.scope!=='all'&&query.scope!=='page')throw fail('Périmètre d’export invalide.');
  const all=query.scope==='all';
  if(all)return {all,page:1,limit:EXPORT_LIMIT+1,offset:0};
  const page=Math.max(1,Math.min(100000,parseInt(query.page)||1));
  const limit=Math.max(1,Math.min(100,parseInt(query.limit)||defaultLimit));
  return {all,page,limit,offset:(page-1)*limit};
}
function reportCoverage(rows,pager) {
  if(!pager.all)return {};
  if(rows.length>EXPORT_LIMIT)throw fail('Plus de 5 000 lignes correspondent. Réduisez la période ou exportez page par page. Aucun fichier partiel n’a été créé.',422);
  return {allRows:true,total:rows.length};
}
module.exports={reportPaging,reportCoverage};
