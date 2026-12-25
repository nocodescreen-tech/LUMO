const {DataTypes:D}=require('sequelize');
const {sequelize}=require('../config/database');
const int=(allowNull=false)=>({type:D.INTEGER,allowNull});
const str=(n,allowNull=false)=>({type:D.STRING(n),allowNull});
const BarTable=sequelize.define('BarTable',{
 userId:int(),name:str(80),zone:str(80),capacity:int(),active:{type:D.BOOLEAN,allowNull:false,defaultValue:true},
 revision:{...int(),defaultValue:1}
},{indexes:[{unique:true,fields:['userId','name','zone']}]});
const BarTicket=sequelize.define('BarTicket',{
 userId:int(),tableId:int(),actorId:int(),status:{...str(12),defaultValue:'OPEN'},
 currency:str(3),lines:{type:D.JSONB,allowNull:false,defaultValue:[]},
 total:{type:D.DECIMAL(20,2),allowNull:false,defaultValue:0},saleId:int(true),
 revision:{...int(),defaultValue:1},closeReason:str(250,true),servedAt:{type:D.DATE,allowNull:true},serviceSnapshot:{type:D.JSONB,allowNull:true}
},{indexes:[{fields:['userId','status','id']}]});
const BarEvent=sequelize.define('BarEvent',{
 userId:int(),ticketId:int(),actorId:int(),kind:str(20),revision:int(),
 snapshot:{type:D.JSONB,allowNull:false}
},{updatedAt:false,indexes:[{fields:['userId','ticketId','id']}]});
const ml=()=>({type:D.INTEGER,allowNull:false});
const cost=()=>({type:D.BIGINT,allowNull:false});
const BarBottle=sequelize.define('BarBottle',{
 userId:int(),productId:int(),productName:str(255),currency:str(3),
 volumeMl:ml(),remainingMl:ml(),costMinor:cost(),rate:{type:D.DECIMAL(20,8),allowNull:false},
 revision:{...int(),defaultValue:1}
},{indexes:[{fields:['userId','productId','id']}]});
const BarLiquidMovement=sequelize.define('BarLiquidMovement',{
 userId:int(),bottleId:int(),actorId:int(),kind:str(12),quantityMl:ml(),beforeMl:ml(),afterMl:ml(),
 costMinor:cost(),revision:int(),reason:str(250),ticketId:int(true),recipeId:int(true)
},{updatedAt:false,indexes:[{fields:['userId','bottleId','id']}]});
const BarRecipe=sequelize.define('BarRecipe',{
 userId:int(),productId:int(),name:str(120),currency:str(3),price:{type:D.DECIMAL(20,2),allowNull:false},
 ingredients:{type:D.JSONB,allowNull:false},active:{type:D.BOOLEAN,allowNull:false,defaultValue:true},version:{...int(),defaultValue:1}
},{indexes:[{fields:['userId','id']}]});
const BarRecipeRevision=sequelize.define('BarRecipeRevision',{
 userId:int(),recipeId:int(),actorId:int(),version:int(),snapshot:{type:D.JSONB,allowNull:false}
},{updatedAt:false,indexes:[{fields:['userId','recipeId','id']}]});
module.exports={BarTable,BarTicket,BarEvent,BarBottle,BarLiquidMovement,BarRecipe,BarRecipeRevision};
