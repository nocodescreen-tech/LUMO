// Integer millilitres and integer minor currency units. Allocate the residual
// cent by cumulative depletion, so disposing the whole container never loses
// or creates a cent across many small withdrawals.
const {fail}=require('./transactionSafety');
function integer(v,label,max=2147483647){
 if(typeof v==='boolean'||v==null||v===''||!Number.isSafeInteger(Number(v))||Number(v)<1||Number(v)>max)throw fail(label+' invalide');
 return Number(v);
}
function minor(amount,code){
 const n=Number(amount),factor=code==='USD'?100:code==='CDF'?1:0;
 if(!factor||!Number.isFinite(n)||n<0||n>1e12)throw fail('Coût historique invalide');
 return BigInt(Math.round(n*factor));
}
function portionCost(costMinor,volume,remaining,quantity){
 const total=BigInt(costMinor);
 if(!Number.isSafeInteger(volume)||volume<=0||!Number.isSafeInteger(remaining)||remaining<0||remaining>volume||!Number.isSafeInteger(quantity)||quantity<=0||quantity>remaining||total<0n)throw fail('Volume ou coût incompatible',409);
 const denominator=BigInt(volume),used=BigInt(volume-remaining);
 return total*(used+BigInt(quantity))/denominator-total*used/denominator;
}
function amount(costMinor,code){return Number(BigInt(costMinor))/(code==='USD'?100:1);}
module.exports={integer,minor,portionCost,amount};
