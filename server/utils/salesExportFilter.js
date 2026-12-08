const {Op,fn,col,cast,json,where:expr}=require('sequelize');
const {fail}=require('./transactionSafety');

const LIMIT=5000;
const dayMilliseconds=24*60*60*1000;
function clean(value,max) {
  if(value===undefined)return '';
  if(typeof value!=='string'||value.length>max)throw fail('Filtre d’export invalide.');
  return value.trim();
}
function businessDay(value) {
  if(!/^(?:20|21)\d{2}-\d{2}-\d{2}$/.test(value))throw fail('Date d’export invalide.');
  const utc=new Date(value+'T00:00:00Z');
  if(!Number.isFinite(+utc)||utc.toISOString().slice(0,10)!==value)throw fail('Date d’export invalide.');
  // Kinshasa is UTC+01:00 for the supported dates (2000–2199).
  return +utc-3600000;
}
function salesExportFilters(query) {
  const from=clean(query.from,10),to=clean(query.to,10),search=clean(query.search,120);
  const payment=clean(query.payment,40),status=clean(query.status,80),currency=clean(query.currency,3);
  if(to&&!from)throw fail('Indiquez la date de début.');
  if(currency&&!['USD','CDF'].includes(currency))throw fail('Devise invalide.');
  if(payment&&!['Espèces','Crédit'].includes(payment))throw fail('Mode de règlement invalide.');
  const filters={};
  if(from){
    const start=businessDay(from),end=businessDay(to||from);
    if(end<start)throw fail('La date de fin précède le début.');
    filters.createdAt={[Op.gte]:new Date(start),[Op.lt]:new Date(end+dayMilliseconds)};
  }
  if(status)filters.statut=status;
  if(currency)filters.devise=currency;
  if(payment){
    const methods=payment==='Espèces'?['espèces','especes','cash']:['crédit','credit','dette'];
    filters[Op.and]=[expr(fn('LOWER',fn('BTRIM',col('methodePaiement'))),{[Op.in]:methods})];
  }
  if(search){
    const q=search.toLowerCase();
    filters[Op.or]=[
      expr(fn('strpos',cast(col('id'),'text'),q),{[Op.gt]:0}),
      expr(fn('strpos',fn('LOWER',json('clientInfo.nom')),q),{[Op.gt]:0}),
    ];
  }
  return filters;
}
module.exports={LIMIT,salesExportFilters};
