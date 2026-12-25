// The old and upgraded databases are disposable loopback PostgreSQL CI fixtures.
const fs=require('node:fs');
const {Client}=require('pg');
const {localTestConfig,fingerprint,definitions}=require('./verify-recovery-drill.cjs');
const config=localTestConfig(process.env);
const UPGRADE='lumo_recovery_drill';
const AFTER='lumo_bar_recovery_after',ROLLBACK='lumo_bar_rollback';
const expectedMigrations=['034-bar-service.sql','035-bar-physical-service.sql','036-bar-liquid-stock.sql','037-bar-recipes.sql','038-business-type-immutable.sql'];
const expectedTables=['BarTables','BarTickets','BarEvents','BarBottles','BarLiquidMovements','BarRecipes','BarRecipeRevisions'].sort();
async function snapshot(database){
 if(![UPGRADE,AFTER,ROLLBACK].includes(database))throw Error('Unknown fixture database');
 const [rows,schema]=await Promise.all([fingerprint(config,database),definitions(config,database)]);
 const db=new Client({...config,database});await db.connect();
 try{
  const result=await db.query('SELECT name,checksum FROM "LumoSchemaMigrations" ORDER BY name');
  return {rows:Object.fromEntries(rows),schema:Object.fromEntries(schema),migrations:Object.fromEntries(result.rows.map(x=>[x.name,x.checksum]))};
 }finally{await db.end();}
}
function identicalSubset(before,after,label,{allowExtra=false,ignore=[]}={}){
 const keys=allowExtra?Object.keys(before):[...new Set([...Object.keys(before),...Object.keys(after)])];
 const changed=keys.filter(k=>!ignore.includes(k)&&JSON.stringify(before[k])!==JSON.stringify(after[k]));
 if(changed.length)throw Error(label+' differs: '+changed.join(', '));
}
async function main(){
 const [mode,path]=process.argv.slice(2);
 if(!path||!['before','upgrade','after','restored','rollback'].includes(mode))throw Error('Fixture snapshot mode and path required');
 if(mode==='before'||mode==='after'){
  fs.writeFileSync(path,JSON.stringify(await snapshot(UPGRADE)),{mode:0o600,flag:'wx'});
  console.log('Snapshot fixture enregistré : '+mode);return;
 }
 const before=JSON.parse(fs.readFileSync(path,'utf8'));
 const current=await snapshot(mode==='restored'?AFTER:mode==='rollback'?ROLLBACK:UPGRADE);
 if(mode==='upgrade'){
  identicalSubset(before.rows,current.rows,'Historical rows/sequences',{allowExtra:true,ignore:['LumoSchemaMigrations']});
  identicalSubset(before.schema,current.schema,'Historical schema',{allowExtra:true});
  identicalSubset(before.migrations,current.migrations,'Historical migration checksums',{allowExtra:true});
  const added=Object.keys(current.migrations).filter(k=>!(k in before.migrations)).sort();
  if(JSON.stringify(added)!==JSON.stringify(expectedMigrations))throw Error('Unexpected migration delta: '+added.join(', '));
  const tables=Object.keys(current.rows).filter(k=>!(k in before.rows)&&current.rows[k].kind!=='S').sort();
  if(JSON.stringify(tables)!==JSON.stringify(expectedTables))throw Error('Unexpected new relations: '+tables.join(', '));
  if(tables.some(k=>current.rows[k].rows!=='0'))throw Error('Migration created fictitious business data');
  console.log('Migration Bar sans sync vérifiée : '+Object.keys(before.rows).length+' tables/séquences préexistantes conservées, 5 migrations, 7 tables Bar vides ajoutées.');
 }else{
  identicalSubset(before.rows,current.rows,'Recovered rows/sequences');
  identicalSubset(before.schema,current.schema,'Recovered schema');
  identicalSubset(before.migrations,current.migrations,'Recovered migration checksums');
  console.log(mode==='restored'?'Sauvegarde après migration restaurée à l’identique, données, séquences, contraintes et triggers.':'Retour arrière par sauvegarde pré-migration restauré à l’identique, sans effacement de la source.');
 }
}
main().catch(e=>{console.error('Bar upgrade verification failed: '+e.message);process.exitCode=1;});
