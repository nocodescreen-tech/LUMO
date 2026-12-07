const { Sale, Product, Client, CashSession, FinanceEntry, User } = require('../models');
const { validateSale } = require('../middleware/validators');
const { sequelize } = require('../config/database');
const { Op } = require('sequelize');
const { logActivite } = require('./activiteController');
const { convertCurrency } = require('../utils/currency');
const { getPagination, getPagingData } = require('../utils/pagination');
const { invalidateCache } = require('../utils/cache');
const logger = require('../utils/logger');
const refreshSaleCaches = async () => {
  // A cache outage after commit must not be reported as a failed sale.
  for (const result of await Promise.allSettled([invalidateCache('stats'), invalidateCache('products')])) {
    if (result.status === 'rejected') logger.warn('Un cache de ventes ou de stock n’a pas pu être actualisé.');
  }
};
const {
  normalizeCurrency, isCreditPayment, isCashPayment, isRefundedStatus,
  roundMoney, saleExchangeRate, lineAmounts, cashValueInRegister
} = require('../utils/saleAccounting');

const saleError = (status, message) => Object.assign(new Error(message), { status });

const safeParseArticles = (articles) => {
  if (Array.isArray(articles)) return articles;
  if (typeof articles === 'string') {
    try {
      const parsed = JSON.parse(articles);
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }
  return [];
};


exports.getSales = async (req, res, next) => {
  try {
    const userId = req.user.tenantId;
    const { page, limit, startDate, endDate, clientId, minMontant, maxMontant } = req.query;
    const { limit: l, offset } = getPagination(page, limit);

    const where = { userId };

    if (startDate && endDate) {
      where.createdAt = { [Op.between]: [new Date(startDate), new Date(endDate)] };
    }
    if (clientId) {
      where.clientId = clientId;
    }
    if (minMontant || maxMontant) {
      where.montantTotal = {};
      if (minMontant) where.montantTotal[Op.gte] = parseFloat(minMontant);
      if (maxMontant) where.montantTotal[Op.lte] = parseFloat(maxMontant);
    }

    const data = await Sale.findAndCountAll({
      where,
      include: [
        { model: Client, as: 'client' },
        { model: require('../models').User, as: 'vendeur', attributes: ['nom'] }
      ],
      order: [['createdAt', 'DESC']],
      limit: l,
      offset,
    });

    const response = getPagingData(data, page, l);
    const { sendResponse } = require('../utils/response');
    sendResponse(res, 200, response, 'Ventes récupérées');
  } catch (error) {
    next(error);
  }
};


exports.createSale = async (req, res, next) => {
  const { error, value } = validateSale(req.body);
  if (error) return res.status(400).json({ message: error.details[0].message });

  const userId = req.user.tenantId;
  const { items, methodePaiement, clientId, clientInfo, devise: saleCurrency, tauxChange } = value;
  const isCredit = isCreditPayment(methodePaiement, value.statut);
  const paymentCurrency = value.devisePaiement || saleCurrency;

  try {
    const sale = await sequelize.transaction(async (transaction) => {
      // Same lock ordering as cash opening/closing: owner, then products/client.
      const owner = await User.findByPk(userId, { transaction, lock: transaction.LOCK.UPDATE });
      if (!owner) throw saleError(404, 'Boutique introuvable.');
      const shopCurrency = normalizeCurrency(owner.entreprise?.devise);
      const finalRate = saleExchangeRate(null, owner);
      if (!Number.isFinite(finalRate) || finalRate <= 0) {
        throw saleError(400, "Taux de change invalide. Vérifiez les paramètres de la boutique.");
      }

      const products = await Product.findAll({
        where: { id: [...new Set(items.map(item => item.id))], userId },
        order: [['id', 'ASC']], transaction, lock: transaction.LOCK.UPDATE
      });
      const productMap = new Map(products.map(product => [product.id, product]));
      const quantities = new Map();
      let profit = 0;
      let total = 0;
      let requiresConversion = paymentCurrency !== saleCurrency || shopCurrency !== saleCurrency;
      const articles = items.map(item => {
        const product = productMap.get(item.id);
        if (!product) throw saleError(404, 'Un produit du panier est introuvable.');
        const quantity = item.quantite;
        const productCurrency = normalizeCurrency(product.devise || shopCurrency);
        const unit = convertCurrency(Number(product.prix), productCurrency, saleCurrency, finalRate);
        if (roundMoney(Number(item.prixUnitaire ?? item.prix)) !== roundMoney(unit)) {
          throw saleError(409, 'Un prix catalogue a changé. Actualisez le panier avant de réessayer.');
        }
        const cost = Number(product.prixAchat || 0);
        const amounts = lineAmounts(unit, quantity, saleCurrency, finalRate);
        quantities.set(product.id, (quantities.get(product.id) || 0) + quantity);
        total += amounts.totalLigneOrigine;
        requiresConversion ||= productCurrency !== saleCurrency;
        const revenue = shopCurrency === 'USD' ? amounts.totalLigneUSD : amounts.totalLigneCDF;
        profit += revenue - convertCurrency(cost * quantity, productCurrency, shopCurrency, finalRate);
        return {
          id: product.id, nom: product.nom, nomAffiche: item.nomAffiche || product.nom,
          prixUnitaire: unit, quantite: quantity, prixAchat: cost, deviseOrigine: saleCurrency,
          tauxChange: finalRate, ...amounts, deviseProduit: productCurrency, metadata: item.metadata || null
        };
      });
      total = roundMoney(total);
      if (total !== roundMoney(value.montantTotal)) {
        throw saleError(409, 'Le total ne correspond plus au panier. Vérifiez les montants.');
      }
      if (requiresConversion && tauxChange != null && Math.abs(tauxChange - finalRate) > 1e-6) {
        throw saleError(409, 'Le taux de change a changé. Actualisez la caisse avant de réessayer.');
      }
      const due = convertCurrency(total, saleCurrency, paymentCurrency, finalRate);
      const received = isCredit ? 0 : roundMoney(value.montantRecu ?? due);
      if (!isCredit && isCashPayment(methodePaiement) && received < due) {
        throw saleError(400, 'Le montant reçu est inférieur au montant à payer.');
      }

      let client = null;
      if (clientId) {
        client = await Client.findOne({ where: { id: clientId, userId }, transaction, lock: transaction.LOCK.UPDATE });
        if (!client) throw saleError(404, 'Client introuvable.');
      } else if (clientInfo?.nom && !/^(client de passage|walk-in customer)$/i.test(clientInfo.nom.trim())) {
        const nom = clientInfo.nom.trim();
        const telephone = clientInfo.telephone?.trim() || '';
        const lock = transaction.LOCK.UPDATE;
        if (telephone) client = await Client.findOne({ where: { telephone, userId }, transaction, lock });
        if (!client) client = await Client.findOne({ where: { nom, userId }, transaction, lock });
        if (!client) client = await Client.create({ nom, telephone, email: clientInfo.email?.trim() || '', userId }, { transaction });
      }
      if (isCredit && !client) throw saleError(400, 'Sélectionnez ou renseignez un client pour une vente à crédit.');

      for (const product of products) {
        const quantity = quantities.get(product.id);
        if (product.stock < quantity) throw saleError(409, `Stock insuffisant pour ${product.nom}.`);
        product.stockUpdateRaison = 'Vente';
        product.stock -= quantity;
        await product.save({ transaction });
      }

      const saleInShopCurrency = convertCurrency(total, saleCurrency, shopCurrency, finalRate);
      if (isCredit) {
        client.detteTotale = roundMoney(Number(client.detteTotale || 0) + saleInShopCurrency);
        await client.save({ transaction });
      }

      const activeSession = await CashSession.findOne({ where: { userId, status: 'OPEN' }, transaction });
      if (activeSession) {
        activeSession.totalSales = roundMoney(Number(activeSession.totalSales || 0) + saleInShopCurrency);
        if (!isCredit && isCashPayment(methodePaiement)) {
          activeSession.expectedBalance = roundMoney(Number(activeSession.expectedBalance || 0) + cashValueInRegister(total, saleCurrency, paymentCurrency, shopCurrency, finalRate));
        }
        await activeSession.save({ transaction });
      }
      return Sale.create({
        userId, clientId: client?.id ?? null, articles, montantTotal: total, remise: 0,
        profitNet: roundMoney(profit), methodePaiement, statut: isCredit ? 'Dette' : 'Complétée',
        clientInfo: client
          ? { nom: client.nom, telephone: client.telephone || '', email: client.email || '' }
          : { nom: 'Client de passage', email: '' },
        devise: saleCurrency, tauxChange: finalRate, devisePaiement: paymentCurrency,
        montantRecu: received, sellerId: req.user.id
      }, { transaction });
    });
    await refreshSaleCaches();
    const { sendResponse } = require('../utils/response');
    return sendResponse(res, 201, sale, 'Vente enregistrée avec succès');
  } catch (error) {
    if (error.status && [400, 404, 409].includes(error.status)) return res.status(error.status).json({ message: error.message });
    return next(error);
  }
};

async function hasRecordedDebtPayments(sale, transaction) {
  if (!sale.clientId || !isCreditPayment(sale.methodePaiement, sale.statut)) return false;
  const links = await FinanceEntry.findAll({
    where: { userId: sale.userId, clientId: sale.clientId, kind: 'DEBT_PAYMENT',
      [Op.or]: [{ saleId: sale.id }, { saleId: null, createdAt: { [Op.gte]: sale.createdAt } }] },
    transaction, attributes: ['id', 'reversalForId']
  });
  const canceled = new Set(links.map(row => row.reversalForId).filter(Boolean));
  return links.some(row => !row.reversalForId && !canceled.has(row.id));
}

exports.deleteSale = async (req, res, next) => {
  let transaction;
  try {
    transaction = await sequelize.transaction();
    await User.findByPk(req.user.tenantId, { transaction, lock: transaction.LOCK.UPDATE });
    const sale = await Sale.findByPk(req.params.id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!sale) {
      await transaction.rollback();
      return res.status(404).json({ message: "Vente non trouvée" });
    }

    // Sécurité : seul le propriétaire (admin) ou le superadmin peut supprimer
    if (sale.userId !== req.user.tenantId && req.user.role !== 'superadmin') {
      await transaction.rollback();
      return res.status(403).json({ message: 'Accès refusé : cette vente ne vous appartient pas' });
    }

    if (await hasRecordedDebtPayments(sale, transaction)) {
      await transaction.rollback();
      return res.status(409).json({ message: 'Vente liée à un règlement. Un avoir ou une contre-écriture est nécessaire.' });
    }

    // Restitution du stock optimisée
    const saleArticles = safeParseArticles(sale.articles);
    if (!isRefundedStatus(sale.statut) && saleArticles.length > 0) {
      const productIds = saleArticles.map(item => item.id);
      const products = await Product.findAll({ where: { id: productIds, userId: sale.userId }, order: [['id', 'ASC']], transaction, lock: transaction.LOCK.UPDATE });
      
      for (const item of saleArticles) {
        const product = products.find(p => p.id === item.id);
        if (product) {
          product.stockUpdateRaison = 'Suppression Vente';
          product.stock += item.quantite;
          await product.save({ transaction });
        }
      }
    }

    // Restitution de la dette client si applicable
    const isCredit = isCreditPayment(sale.methodePaiement, sale.statut);

    if (sale.clientId && isCredit && !isRefundedStatus(sale.statut)) {
        const client = await Client.findByPk(sale.clientId, { transaction });
        if (client) {
          // Réduire la dette du client en convertissant dans la devise de la boutique
          const ownerId = sale.userId; const owner = await require('../models/User').findByPk(ownerId, { transaction });
          const shopCurrency = normalizeCurrency(owner?.entreprise?.devise);
          const effectiveDevise = sale.devise || 'USD';
          const rate = Number(sale.tauxChange || owner?.preferences?.exchangeRate);
          if (!Number.isFinite(rate) || rate <= 0) {
            await transaction.rollback();
            return res.status(400).json({ message: "Taux de change invalide pour recalcul de dette." });
          }
          let debtToSubtract = Number(sale.montantTotal - (sale.remise || 0));
          if (effectiveDevise !== shopCurrency) {
            debtToSubtract = convertCurrency(debtToSubtract, effectiveDevise, shopCurrency, rate);
          }
            client.detteTotale = Math.max(0, Number(client.detteTotale || 0) - debtToSubtract);
            await client.save({ transaction });
        }
    }

    await sale.destroy({ transaction });
    await transaction.commit();
    await refreshSaleCaches();
    const { sendResponse } = require('../utils/response');
    sendResponse(res, 200, null, 'Vente supprimée avec succès');
  } catch (error) {
    if (transaction && !transaction.finished) await transaction.rollback();
    next(error);
  }
};


exports.deleteAllSales = async (req, res, next) => {
  try {
    const userId = req.user.tenantId;
    const transaction = await sequelize.transaction();

    try {
      await User.findByPk(userId, { transaction, lock: transaction.LOCK.UPDATE });
      if (await FinanceEntry.count({ where: { userId, kind: 'DEBT_PAYMENT' }, transaction })) {
        await transaction.rollback();
        return res.status(409).json({ message: 'La purge est indisponible après des règlements enregistrés. Conservez le journal.' });
      }
      const sales = await Sale.findAll({ where: { userId }, transaction });
      
      // Accumuler les mouvements de stock pour tous les produits
      const stockAdjustments = {}; // productId -> adjustmentAmount

      for (const sale of sales) {
        if (!isRefundedStatus(sale.statut) && sale.articles && Array.isArray(sale.articles)) {
          for (const item of sale.articles) {
            stockAdjustments[item.id] = (stockAdjustments[item.id] || 0) + item.quantite;
          }
        }
      }

      // Appliquer les ajustements en masse
      const affectedProductIds = Object.keys(stockAdjustments);
      if (affectedProductIds.length > 0) {
        const products = await Product.findAll({ where: { id: affectedProductIds, userId }, transaction });
        for (const product of products) {
          product.stockUpdateRaison = 'Suppression Masse';
          product.stock += stockAdjustments[product.id];
          await product.save({ transaction });
        }
      }

      await Sale.destroy({ where: { userId }, transaction });
      
      // Enregistrer l'activité globale
      const { Activite, User } = require('../models');
      if (Activite) {
          const user = await User.findByPk(userId, { transaction });
          await Activite.create({
              type: 'PURGE_HISTORIQUE',
              description: `Purge complète de l'historique des ventes par l'utilisateur.`,
              userNom: user ? user.nom : 'Utilisateur',
              module: 'Caisse',
              UserId: userId,
              shopId: userId
          }, { transaction });
      }

      await transaction.commit();
      await refreshSaleCaches();
      const { sendResponse } = require('../utils/response');
      sendResponse(res, 200, null, 'Historique des ventes vidé et stocks restitués');
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  } catch (error) {
    next(error);
  }
};

exports.updateSale = async (req, res, next) => {
  try {
    const userId = req.user.tenantId;
    const sale = await Sale.findOne({ where: { id: req.params.id, userId } });
    if (!sale) return res.status(404).json({ message: 'Vente non trouvée' });
    
    const allowedFields = ['clientInfo'];
    if (req.body.statut !== undefined || req.body.methodePaiement !== undefined) {
      return res.status(400).json({ message: 'Utilisez le remboursement pour corriger une vente enregistrée.' });
    }
    const payload = {};
    for (const key of allowedFields) {
      if (req.body[key] !== undefined) payload[key] = req.body[key];
    }
    if (Object.keys(payload).length === 0) {
      return res.status(400).json({ message: 'Aucune mise ? jour valide fournie.' });
    }
    await sale.update(payload);
    await refreshSaleCaches();
    const { sendResponse } = require('../utils/response');
    sendResponse(res, 200, sale, 'Vente mise à jour');
  } catch (error) {
    next(error);
  }
};

exports.refundSale = async (req, res, next) => {
  let transaction;
  try {
    const userId = req.user.tenantId;
    transaction = await sequelize.transaction();
    await User.findByPk(userId, { transaction, lock: transaction.LOCK.UPDATE });
    const sale = await Sale.findOne({ where: { id: req.params.id, userId }, transaction, lock: transaction.LOCK.UPDATE });
    if (!sale) {
      await transaction.rollback();
      return res.status(404).json({ message: 'Vente non trouvée' });
    }
    
    if (isRefundedStatus(sale.statut)) {
      await transaction.rollback();
      return res.status(400).json({ message: 'Vente déjà remboursée' });
    }
    
    if (await hasRecordedDebtPayments(sale, transaction)) {
      await transaction.rollback();
      return res.status(409).json({ message: 'Vente liée à un règlement. Un avoir ou une contre-écriture est nécessaire.' });
    }

    // Restitution du stock
    if (sale.articles && Array.isArray(sale.articles)) {
      for (const item of sale.articles) {
        const product = await Product.findOne({ where: { id: item.id, userId }, transaction, lock: transaction.LOCK.UPDATE });
        if (product) {
          product.stockUpdateRaison = 'Remboursement Vente';
          product.stock += item.quantite;
          await product.save({ transaction });
        }
      }
    }
    
    // Restitution de la dette client si applicable
    const isCredit = isCreditPayment(sale.methodePaiement, sale.statut);

    if (sale.clientId && isCredit) {
        const client = await Client.findByPk(sale.clientId, { transaction });
        if (client) {
          // Convertir le montant dans la devise de la boutique avant de réduire la dette
          const ownerId = sale.userId; const owner = await require('../models/User').findByPk(ownerId, { transaction });
          const shopCurrency = normalizeCurrency(owner?.entreprise?.devise);
          const effectiveDevise = sale.devise || 'USD';
          const rate = Number(sale.tauxChange || owner?.preferences?.exchangeRate);
          if (!Number.isFinite(rate) || rate <= 0) {
            await transaction.rollback();
            return res.status(400).json({ message: "Taux de change invalide pour remboursement de dette." });
          }
          let debtToSubtract = Number(sale.montantTotal - (sale.remise || 0));
          if (effectiveDevise !== shopCurrency) {
            debtToSubtract = convertCurrency(debtToSubtract, effectiveDevise, shopCurrency, rate);
          }
            client.detteTotale = Math.max(0, Number(client.detteTotale || 0) - debtToSubtract);
            await client.save({ transaction });
        }
    }

    sale.statut = 'Remboursée';
    await sale.save({ transaction });

    await transaction.commit();
    // Journal after commit, outside the transaction that holds the owner lock.
    await logActivite(req.user.id, 'REMBOURSEMENT', `Remboursement vente #${sale.id} (${sale.montantTotal} ${sale.devise})`, 'Ventes', userId);
    await refreshSaleCaches();
    const { sendResponse } = require('../utils/response');
    sendResponse(res, 200, sale, 'Vente remboursée et stock restitué');
  } catch (error) {
    if (transaction && !transaction.finished) await transaction.rollback();
    next(error);
  }
};
