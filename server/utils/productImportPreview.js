const Joi = require('joi');
const {createHmac, timingSafeEqual} = require('node:crypto');
const {fail} = require('./transactionSafety');
const {normalizePosFamily} = require('./posFamilyMetadata');

const schema = Joi.object({
  nom: Joi.string().trim().max(255).required(),
  categorie: Joi.string().trim().max(255).required(),
  prix: Joi.number().positive().max(1e12).precision(2).required(),
  prixAchat: Joi.number().min(0).max(1e12).precision(2).required(),
  stock: Joi.number().integer().min(0).max(2147483647).required(),
  devise: Joi.string().valid('CDF','USD').required(),
  codeBarre: Joi.string().trim().max(255).allow(null).required(),
  description: Joi.string().max(2000).allow('').required(),
  metadata: Joi.object().unknown().max(60).required(),
}).strict();

const text = input => typeof input === 'string' ? input.trim() : '';
const nameKey = input => text(input).toLowerCase();
function parseRows(input) {
  if (!Array.isArray(input) || !input.length || input.length > 1000) throw fail('Import : 1 à 1 000 lignes requises.');
  const seen = new Set();
  return input.map(row => {
    if (!Number.isSafeInteger(row?.line) || row.line < 2 || row.line > 1048576 || seen.has(row.line)) throw fail('Numéro de ligne invalide.');
    seen.add(row.line);
    const p = row.product;
    const diagnostic = {line:row.line,name:text(p?.nom).slice(0,255),barcode:text(p?.codeBarre).slice(0,255)};
    if (row.problem === 'barcode_as_number') return {diagnostic,code:'barcode_as_number'};
    if (row.problem === 'invalid_metadata') return {diagnostic,code:'invalid_metadata'};
    const normalized=p&&typeof p==='object'&&!Array.isArray(p) ? {...p,nom:typeof p.nom==='string'?text(p.nom):p.nom,
      categorie:typeof p.categorie==='string'?text(p.categorie):p.categorie,codeBarre:typeof p.codeBarre==='string'?text(p.codeBarre):p.codeBarre} : p;
    const {error,value} = schema.required().validate(normalized);
    if (error) return {diagnostic,code:'invalid',field:error.details[0]?.path[0]||'row'};
    try {
      return {diagnostic:{...diagnostic,price:value.prix,currency:value.devise,stock:value.stock},product:{...value,metadata:normalizePosFamily(value.metadata)}};
    } catch (_) {
      return {diagnostic,code:'invalid_metadata'};
    }
  });
}
function classify(rows, catalog) {
  const existingCodes = new Set(catalog.map(r=>text(r.codeBarre)).filter(Boolean));
  const existingNames = new Set(catalog.map(r=>nameKey(r.nom)));
  const fileIdentities = new Set();
  const codedNames = new Set(rows.filter(r=>r.product?.codeBarre).map(r=>nameKey(r.product.nom)));
  return rows.map(row => {
    if (row.code) return row;
    const {codeBarre,nom}=row.product;
    const key=codeBarre ? 'code:'+codeBarre : 'name:'+nameKey(nom);
    const code=(codeBarre ? existingCodes.has(codeBarre) : existingNames.has(nameKey(nom))) ? 'exists'
      : !codeBarre && codedNames.has(nameKey(nom)) ? 'ambiguous_name'
    : fileIdentities.has(key) ? 'duplicate' : 'ready';
    if (code==='ready') fileIdentities.add(key);
    return {...row,code};
  });
}
function sign(rows, actor, tenant) {
  if (!process.env.JWT_SECRET) throw fail('Aperçu indisponible.',503);
  return createHmac('sha256',process.env.JWT_SECRET)
    .update('lumo:product-import:v1\0')
    .update(JSON.stringify([actor,tenant,rows])).digest('hex');
}
function matches(token, expected) {
  return typeof token==='string' && /^[a-f0-9]{64}$/.test(token) &&
    timingSafeEqual(Buffer.from(token,'hex'),Buffer.from(expected,'hex'));
}
module.exports={parseRows,classify,sign,matches,nameKey};
