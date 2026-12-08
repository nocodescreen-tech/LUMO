const {fail}=require('./transactionSafety');

// This metadata only changes catalogue grouping. A reference still uses its own Product ID.
function normalizePosFamily(metadata){
 if(!metadata||typeof metadata!=='object'||Array.isArray(metadata)||!Object.hasOwn(metadata,'posFamilyName'))return metadata;
 const raw=metadata.posFamilyName;
 if(typeof raw!=='string'||raw.length>80||Array.from(raw).some(char=>char.charCodeAt(0)<32||char.charCodeAt(0)===127)){
  throw fail('Le nom de famille en caisse doit contenir au maximum 80 caractères, sans saut de ligne.');
 }
 return {...metadata,posFamilyName:raw.normalize('NFC').trim().replace(/ +/g,' ')};
}
module.exports={normalizePosFamily};
