const { pick,fail }=require('../utils/transactionSafety');
const {normalizePosFamily}=require('../utils/posFamilyMetadata');
const inventory=require('../utils/inventoryService');
const Product = require('../models/Product');
const {sequelize}=require('../config/database');
const { uploadImage } = require('../utils/cloudinary');
const { logActivite } = require('./activiteController');
const { validateProduct } = require('../middleware/validators');
const { getPagination, getPagingData } = require('../utils/pagination');
const { invalidateCache } = require('../utils/cache');
const { sendResponse } = require('../utils/response');

const normalizeCurrency = (currency) => {
  const normalized = String(currency || '').toUpperCase();
  if (normalized === 'FC') return 'CDF';
  return normalized === 'USD' ? 'USD' : 'CDF';
};

const {Transaction}=require('sequelize');
const staffScope=require('../utils/staffScope');
const {reportPaging,reportCoverage}=require('../utils/accountingExport');
const canReadCost=user=>!['caissier','vendeur'].includes(user.role)&&
  (['admin','superadmin'].includes(user.role)||(user.permissions||[]).includes('products.view_purchase_price'));

const catalogStockSql=wh=>{
    const locationSql=wh?'COALESCE((SELECT SUM(w.quantity) FROM "WarehouseBalances" w WHERE w."userId"="Product"."userId" AND w."productId"="Product".id AND w."warehouseId"='+Number(wh.id)+'),0)':'("Product".stock - COALESCE((SELECT SUM(w.quantity) FROM "WarehouseBalances" w WHERE w."userId"="Product"."userId" AND w."productId"="Product".id),0))';

    const lotSql='CASE WHEN EXISTS(SELECT 1 FROM "InventoryLots" l WHERE l."userId"="Product"."userId" AND l."productId"="Product".id) THEN COALESCE((SELECT SUM(l.quantity) FROM "InventoryLots" l WHERE l."userId"="Product"."userId" AND l."productId"="Product".id AND l."locationKey"='+Number(wh?.id||0)+' AND (l."expiresOn" IS NULL OR l."expiresOn">=(now() AT TIME ZONE \'Africa/Kinshasa\')::date)),0) ELSE '+locationSql+' END';
    const serialTrackedSql='EXISTS(SELECT 1 FROM "SerialUnits" s WHERE s."userId"="Product"."userId" AND s."productId"="Product".id)';
    const availableSql='CASE WHEN '+serialTrackedSql+' THEN (SELECT COUNT(*) FROM "SerialUnits" s WHERE s."userId"="Product"."userId" AND s."productId"="Product".id AND s."locationKey"='+Number(wh?.id||0)+" AND s.status='AVAILABLE') ELSE "+lotSql+' END';
    return {availableSql,serialTrackedSql};
};

exports.getProducts = async (req, res, next) => {
  try {
    const tenantId = req.user.tenantId;
    const { page, limit } = req.query;
    const { limit: l, offset } = getPagination(Math.max(1,Math.min(100000,parseInt(page)||1)),Math.max(1,Math.min(100,parseInt(limit)||10)));
    if(req.query.warehouseId!=null&&!req.user.parentId&&req.user.role!=='admin')throw fail('Sélection d’entrepôt réservée au propriétaire',403);
    const wh=await require('../utils/staffScope').resolve(req.user,req.query.warehouseId,undefined,{read:true});
    const {availableSql,serialTrackedSql}=catalogStockSql(wh);
    const data = await Product.findAndCountAll({
      where: { userId: tenantId, ...(req.user.role==='admin'&&!req.user.parentId&&req.user.typeActivite==='bar'&&req.query.includeBarRecipes==='1'?{}:{[Op.and]:[sequelize.literal("COALESCE(\"Product\".metadata->>'barRecipe','false') <> 'true'")]}) },
      attributes:{include:[[sequelize.literal('(\"Product\".stock - COALESCE((SELECT SUM(w.quantity) FROM \"WarehouseBalances\" w WHERE w.\"userId\"=\"Product\".\"userId\" AND w.\"productId\"=\"Product\".id),0))'),'unallocatedStock'],[sequelize.literal(availableSql),'availableStock'],[sequelize.literal(serialTrackedSql),'serialTracked']]},
      order: [['createdAt', 'DESC'],['id','DESC']],
      limit: l,
      offset
    });

    // Sécurité : masquer le prix d'achat pour les caissiers
    if (!canReadCost(req.user)) {
      data.rows = data.rows.map(p => {
        const product = p.get({ clone: true });
        delete product.prixAchat;
        return product;
      });
    }

    if(req.user.parentId)data.rows=data.rows.map(p=>{const row=p.toJSON?p.toJSON():p;delete row.unallocatedStock;row.stock=Number(row.availableStock);return row;});
    const response = {...getPagingData(data, page, l),warehouseId:wh?.id??null,warehouseName:wh?.name??null,branchKey:wh?.branchId??0,stockScope:req.user.parentId?'available-location':'recorded-global'};
    sendResponse(res, 200, response, 'Produits récupérés avec succès');
  } catch (error) {
    next(error);
  }
};

// Export is read-only and uses the same visible stock and actor scope as GET /products.
exports.exportCatalog=async(req,res,next)=>{
  try{
    const q=req.query;
    const fields=['search','category','stock','sort'];
    if(Object.keys(q).some(k=>!fields.includes(k))||fields.some(k=>q[k]!=null&&(typeof q[k]!=='string'||q[k].length>255||q[k].includes(String.fromCharCode(0)))))
      throw fail('Filtres du catalogue invalides.');
    const {stock='ALL',sort='name',category=''}=q,search=(q.search||'').trim().toLowerCase().replace(/^#/,'');
    if(!['ALL','OUT','LOW','OK'].includes(stock)||!['name','stock','new'].includes(sort))throw fail('Filtres du catalogue invalides.');
    const pager=reportPaging({scope:'all'});
    const result=await sequelize.transaction({isolationLevel:Transaction.ISOLATION_LEVELS.REPEATABLE_READ},async transaction=>{
      const u=req.user,wh=await staffScope.resolve(u,undefined,transaction,{read:true});
      const stockSql=u.parentId?catalogStockSql(wh).availableSql:'"Product".stock';
      const quantity=sequelize.literal('COALESCE('+stockSql+',0)');
      const threshold=sequelize.literal('COALESCE("Product"."stockAlerte",5)');
      const rules=[sequelize.literal("COALESCE(\"Product\".metadata->>'barRecipe','false') <> 'true'")];
      if(search){
        const idText=sequelize.cast(sequelize.col('Product.id'),'text');
        const paddedId=sequelize.literal(`CASE WHEN "Product".id < 10000 THEN LPAD("Product".id::text,5,'0') ELSE "Product".id::text END`);
        rules.push({[Op.or]:[...['nom','categorie','codeBarre'].map(k=>sequelize.col('Product.'+k)),idText,paddedId].map(c=>
          sequelize.where(sequelize.fn('strpos',sequelize.fn('LOWER',c),search),{[Op.gt]:0})
        )});
      }
      if(stock==='OUT')rules.push(sequelize.where(quantity,{[Op.lte]:0}));
      if(stock==='LOW'||stock==='OK'){
        rules.push(sequelize.where(quantity,{[Op.gt]:0}));
        rules.push(sequelize.where(quantity,stock==='LOW'?Op.lt:Op.gte,threshold));
      }
      const includesCost=canReadCost(u);
      const rows=await Product.findAll({
        where:{userId:u.tenantId,...(category?{categorie:category}:{}),[Op.and]:rules},
        raw:true,transaction,limit:pager.limit,order:[['id','DESC']],
        attributes:['id','nom','categorie','codeBarre','unite','prix','devise','stockAlerte',
          [quantity,'stock'],[sequelize.literal(`"Product".metadata->>'posFamilyName'`),'family'],
          ...(includesCost?['prixAchat']:[])],
      });
      const coverage=reportCoverage(rows,pager);
      const collator=new Intl.Collator('fr');
      rows.sort((a,b)=>(sort==='stock'?Number(a.stock)-Number(b.stock):sort==='new'?0:collator.compare(a.nom,b.nom))||b.id-a.id);
      return {...coverage,rows:rows.map(row=>({...row,stock:Number(row.stock)})),includesCost,stockScope:u.parentId?'available-location':'recorded-global',warehouseName:wh?.name??null};
    });
    res.set('Cache-Control','private, no-store');
    sendResponse(res,200,result,'Export du catalogue préparé');
  }catch(error){next(error);}
};

exports.createProduct = async (req, res, next) => {
  const { error } = validateProduct(req.body);
  if (error) return res.status(400).json({ message: error.details[0].message });

  try {
    const tenantId = req.user.tenantId;
    const productData = { ...pick(req.body,['nom','description','prix','prixVente','prixAchat','stock','stockAlerte','categorie','codeBarre','image','unite','devise','taxe','metadata','variantes']), userId: tenantId, creatorId: req.user.id };
    // Le frontend envoie 'prixVente', mais la colonne BD est 'prix'
    if (productData.prixVente !== undefined && productData.prix === undefined) {
      productData.prix = productData.prixVente;
    }
    delete productData.prixVente;
    if (!productData.codeBarre) productData.codeBarre = null;
    if (typeof productData.variantes === 'string') {
      try { productData.variantes = JSON.parse(productData.variantes); } catch (e) { productData.variantes = []; }
    }
    if (typeof productData.metadata === 'string') {
      try { productData.metadata = JSON.parse(productData.metadata); } catch (e) { productData.metadata = {}; }
    }
    if (Object.hasOwn(productData,'metadata')) productData.metadata = normalizePosFamily(productData.metadata);
    if (req.file) {
      productData.image = await uploadImage(req.file.buffer, 'products', req.file.mimetype);
    }
    if (productData.devise) productData.devise = normalizeCurrency(productData.devise);
    const product = await Product.create(productData);
    await logActivite(req.user.id, 'PRODUIT', `Création du produit: ${product.nom}`, 'System', tenantId);

    // Invalidation du cache
    await invalidateCache('products');
    await invalidateCache('stats');

    sendResponse(res, 201, product, 'Produit créé avec succès');
  } catch (error) {
    next(error);
  }
};

exports.updateProduct = async (req, res, next) => {
  const { error } = validateProduct(req.body);
  if (error) return res.status(400).json({ message: error.details[0].message });

  try {
    const tenantId = req.user.tenantId;
    const product = await Product.findOne({ where: { id: req.params.id, userId: tenantId } });
    if (!product) return res.status(404).json({ message: 'Produit non trouvé' });

    const updateData = pick(req.body,['nom','description','prix','prixVente','prixAchat','stock','stockAlerte','categorie','codeBarre','image','unite','devise','taxe','metadata','variantes']);
    // Le frontend envoie 'prixVente', mais la colonne BD est 'prix'
    if (updateData.prixVente !== undefined && updateData.prix === undefined) {
      updateData.prix = updateData.prixVente;
    }
    delete updateData.prixVente;
    if (Object.hasOwn(updateData,'codeBarre')&&!updateData.codeBarre) updateData.codeBarre = null;
    if (typeof updateData.variantes === 'string') {
      try { updateData.variantes = JSON.parse(updateData.variantes); } catch (e) { updateData.variantes = []; }
    }
    if (typeof updateData.metadata === 'string') {
      try { updateData.metadata = JSON.parse(updateData.metadata); } catch (e) { updateData.metadata = {}; }
    }
    if (Object.hasOwn(updateData,'metadata')) updateData.metadata = normalizePosFamily(updateData.metadata);
    if (req.file) {
      updateData.image = await uploadImage(req.file.buffer, 'products', req.file.mimetype);
    }
    if (updateData.devise) updateData.devise = normalizeCurrency(updateData.devise);

    await sequelize.transaction(async transaction=>{
      const locked=await Product.findOne({where:{id:product.id,userId:tenantId},transaction,lock:transaction.LOCK.UPDATE});if(!locked)throw fail('Produit introuvable',404);
      const allocated=await inventory.allocated(locked,transaction);
      if(Object.hasOwn(updateData,'stock')&&Number(updateData.stock)!==Number(locked.stock)&&(allocated>0||await require('../utils/lotService').tracked(locked,transaction)||await require('../utils/serialService').tracked(locked,transaction)))throw fail('Les produits affectés exigent un ajustement d’inventaire dédié',409);
      await locked.update(updateData,{transaction});Object.assign(product.dataValues,locked.dataValues);
    });
    await logActivite(req.user.id, 'PRODUIT', `Mise à jour du produit: ${product.nom}`, 'System', tenantId);

    // Invalidation du cache
    await invalidateCache('products');
    await invalidateCache('stats');

    res.status(200).json(product);
  } catch (error) {
    next(error);
  }
};

exports.deleteProduct = async (req, res, next) => {
  try {
    const tenantId = req.user.tenantId;
    const product = await Product.findOne({ where: { id: req.params.id, userId: tenantId } });
    if (!product) return res.status(404).json({ message: 'Produit non trouvé' });
    return res.status(409).json({message:'Suppression définitive indisponible : archivage requis pour préserver l’historique.'});
    await logActivite(req.user.id, 'PRODUIT', `Suppression du produit: ${nomProduit}`, 'System', tenantId);

    // Invalidation du cache
    await invalidateCache('products');
    await invalidateCache('stats');

    res.status(200).json({ message: 'Produit supprimé' });
  } catch (error) {
    next(error);
  }
};

const {Op,fn,col,where}=require('sequelize');
const productImport=require('../utils/productImportPreview');

async function classifyProductImport(input, owner, transaction) {
  const rows=productImport.parseRows(input);
  const products=rows.map(row=>row.product).filter(Boolean);
  const codes=[...new Set(products.map(p=>p.codeBarre).filter(Boolean))];
  const names=[...new Set(products.filter(p=>!p.codeBarre).map(p=>productImport.nameKey(p.nom)))];
  const keys=[];
  if(codes.length) keys.push({codeBarre:{[Op.in]:codes}});
  if(names.length) keys.push(where(fn('LOWER',fn('BTRIM',col('nom'))),{[Op.in]:names}));
  const existing=keys.length ? await Product.findAll({where:{userId:owner,[Op.or]:keys},
    attributes:['nom','codeBarre'],raw:true,transaction}) : [];
  return productImport.classify(rows,existing);
}

exports.previewProductImport=async(req,res,next)=>{
  try {
    const owner=req.user.tenantId;
    const rows=await classifyProductImport(req.body?.rows,owner);
    const token=productImport.sign(rows,req.user.id,owner);
    res.set('Cache-Control','no-store');
    sendResponse(res,200,{token,rows:rows.map(r=>({...r.diagnostic,code:r.code,field:r.field}))},'Aperçu sans écriture');
  } catch(err){next(err);}
};

exports.confirmProductImport=async(req,res,next)=>{
  try {
    const owner=req.user.tenantId;
    const {rows:input,token,selectedLines}=req.body||{};
    if(!Array.isArray(selectedLines)||!selectedLines.length||selectedLines.length>1000||
      selectedLines.some(x=>!Number.isSafeInteger(x))||new Set(selectedLines).size!==selectedLines.length)
      throw fail('Sélection invalide.');
    const ids=await sequelize.transaction(async t=>{
      await sequelize.query('SELECT pg_advisory_xact_lock(5140337, :owner)',{replacements:{owner},transaction:t});
      const rows=await classifyProductImport(input,owner,t);
      if(!productImport.matches(token,productImport.sign(rows,req.user.id,owner)))
        throw fail('Le catalogue ou le fichier a changé. Rechargez l’aperçu avant d’importer.',409);
      const selection=new Set(selectedLines);
      const chosen=rows.filter(r=>r.code==='ready'&&selection.has(r.diagnostic.line));
      if(chosen.length!==selection.size) throw fail('Une ligne sélectionnée ne peut pas être importée.');
      const ids=[];
      for(const row of chosen) {
        const created=await Product.create({...row.product,userId:owner,creatorId:req.user.id},{transaction:t});
        ids.push(created.id);
      }
      return ids;
    });
    await invalidateCache('products');
    await invalidateCache('stats');
    sendResponse(res,201,{createdCount:ids.length},'Import terminé. Les références existantes n’ont pas été modifiées.');
  } catch(err) {
    if(err.name==='SequelizeUniqueConstraintError') return next(fail('Un code-barres sélectionné est indisponible. Aucun produit n’a été importé ; vérifiez les codes ou retirez la ligne concernée.',409));
    next(err);
  }
};

exports.createBulkProducts = async (req, res, next) => {
  try {
    const tenantId = req.user.tenantId;
    if (!Array.isArray(req.body?.products) || req.body.products.length === 0) {
      return res.status(400).json({ message: 'Liste de produits invalide ou vide' });
    }
    if (req.body.products.length > 1000) {
      return res.status(400).json({ message: 'Maximum 1000 produits par import' });
    }

    const products = req.body.products.map(p => {
      const productData = pick(p,['nom','description','prix','prixVente','prixAchat','stock','stockAlerte','categorie','codeBarre','image','unite','devise','taxe','metadata','variantes']);
      if (productData.prixVente !== undefined && productData.prix === undefined) {
        productData.prix = productData.prixVente;
      }
      delete productData.prixVente;
      productData.devise = normalizeCurrency(productData.devise);
      if (Object.hasOwn(productData,'metadata')) productData.metadata = normalizePosFamily(productData.metadata);
      return {
        ...productData,
        userId: tenantId,
        codeBarre: productData.codeBarre?.trim() || null,
      };
    });

    const createdProducts = [];
    const skippedCount = { value: 0 };

    for (const p of products) {
      const barcode = p.codeBarre;
      const name = p.nom?.trim();

      let existing = null;
      if (barcode) {
        existing = await Product.findOne({ where: { codeBarre: barcode, userId: tenantId } });
      }
      if (!existing && name) {
        existing = await Product.findOne({ where: { nom: name, userId: tenantId } });
      }

      if (existing) {
        skippedCount.value++;
        continue;
      }

      try {
        const created = await Product.create(p, { individualHooks: true });
        createdProducts.push(created);
      } catch (err) {
        skippedCount.value++;
      }
    }

    await invalidateCache('products');
    await invalidateCache('stats');

    const message = `${createdProducts.length} produits importés${skippedCount.value > 0 ? `, ${skippedCount.value} ignorés (doublons)` : ''}`;
    sendResponse(res, 201, createdProducts, message);
  } catch (error) {
    next(error);
  }
};

exports.deleteAllProducts = async (req, res, next) => {
  try {
    const tenantId = req.user.tenantId;
    const { StockMovement } = require('../models');
    await StockMovement.destroy({ where: { userId: tenantId } });
    await Product.destroy({ where: { userId: tenantId }, force: true });
    await logActivite(req.user.id, 'PRODUIT', 'Suppression de TOUS les produits et de l\'historique stock', 'System', tenantId);

    // Invalidation du cache
    await invalidateCache('products');
    await invalidateCache('stats');

    res.status(200).json({ message: 'Tous vos produits ont été supprimés' });
  } catch (error) {
    next(error);
  }
};

exports.getProductHistory = async (req, res, next) => {
  try {
    const { StockMovement } = require('../models');
    const movements = await StockMovement.findAll({
      where: { productId: req.params.id, userId: req.user.tenantId },
      include: [{ model: require('../models').Product, as: 'product' }],
      order: [['createdAt', 'DESC']],
      limit: 100
    });
    res.status(200).json(movements);
  } catch (error) {
    next(error);
  }
};

exports.getAllStockHistory = async (req, res, next) => {
  try {
    const { StockMovement, Product } = require('../models');
    const movements = await StockMovement.findAll({
      where: { userId: req.user.tenantId },
      include: [{ model: Product, as: 'product', attributes: ['nom', 'image'] }],
      order: [['createdAt', 'DESC']],
      limit: 500
    });
    res.status(200).json(movements);
  } catch (error) {
    next(error);
  }
};
