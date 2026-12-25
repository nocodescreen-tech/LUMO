const {test}=require('node:test'),assert=require('node:assert/strict');
const {portionCost,minor,integer}=require('../utils/barLiquidCost');
test('750 ml yields exactly fifteen 50 ml withdrawals and reconciles every cent',()=>{
 let remaining=750,charged=0n;
 for(let i=0;i<15;i++){charged+=portionCost(1001n,750,remaining,50);remaining-=50;}
 assert.equal(remaining,0);assert.equal(charged,1001n);
});
test('all fractional cents are allocated cumulatively without rounding drift',()=>{
 let sum=0n,remaining=750;
 for(const q of [1,10,39,250,450]){sum+=portionCost(100000000000001n,750,remaining,q);remaining-=q;}
 assert.equal(sum,100000000000001n);assert.equal(remaining,0);
 assert.equal(minor(10.01,'USD'),1001n);assert.equal(minor(2500,'CDF'),2500n);
});
test('reject impossible volumes',()=>{
 for(const [remaining,quantity] of [[0,1],[750,751],[751,1],[50,0],[50,1.5]])assert.throws(()=>portionCost(100n,750,remaining,quantity));
 for(const v of [true,'',0,-1,1.5,100001])assert.throws(()=>integer(v,'ml',100000));
});
