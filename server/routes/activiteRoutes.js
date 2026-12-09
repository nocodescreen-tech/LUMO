const express = require('express');
const router = express.Router();
const { protect, checkPermission } = require('../middleware/authMiddleware');
const { Activite, User } = require('../models');
const { Op } = require('sequelize');
const {activityDateRange,escapeActivitySearch,categoryTypes} = require('../utils/activityFilters');

// Fetch activities
// - SuperAdmin → toutes les activités
// - Utilisateur normal → uniquement ses propres activités
router.get('/', protect, checkPermission('activities'), async (req, res) => {
    try {
        const {type, module, category, date, searchTerm} = req.query;
        const limit=Math.max(1,Math.min(100,parseInt(req.query.limit)||20)),page=Math.max(1,parseInt(req.query.page)||1);
        const offset = (page - 1) * limit;

        const isSuperAdmin = req.user.role === 'superadmin';

        let whereClause = isSuperAdmin
            ? {} 
            : { shopId: req.user.tenantId || req.user.id };

        if ([type,module,category,date,searchTerm].some(value=>value!==undefined&&typeof value!=='string')) {
            return res.status(400).json({message:'Filtres du journal invalides.'});
        }
        if (category && (!categoryTypes.has(category) || type)) {
            return res.status(400).json({message:'Catégorie du journal invalide.'});
        }
        if (category) whereClause.type = {[Op.in]:categoryTypes.get(category)};
        if (type) whereClause.type = type;
        if (module) whereClause.module = module;
        if (date) {
            const bounds=activityDateRange(date);
            if(!bounds) return res.status(400).json({message:'Date du journal invalide.'});
            whereClause.createdAt = {[Op.gte]:bounds.start,[Op.lt]:bounds.end};
        }
        if (searchTerm?.trim()) {
            const term='%'+escapeActivitySearch(searchTerm.trim().slice(0,120))+'%';
            whereClause[Op.or]=[{description:{[Op.iLike]:term}},{module:{[Op.iLike]:term}},{userNom:{[Op.iLike]:term}}];
        }

        const { count, rows: activities } = await Activite.findAndCountAll({
            where: whereClause,
            include: [{
                model: User,
                as: 'user',
                attributes: ['nom', 'email', 'role']
            }],
            order: [['createdAt', 'DESC'],['id','DESC']],
            limit: parseInt(limit),
            offset: parseInt(offset)
        });

        const { sendResponse } = require('../utils/response');
        sendResponse(res, 200, {
            activities,
            total: count,
            pages: Math.ceil(count / limit),
            currentPage: parseInt(page)
        }, 'Activités récupérées');
    } catch (error) {
        console.error('Error fetching activities:', error);
        res.status(500).json({ message: 'Erreur serveur lors de la récupération des activités' });
    }
});

module.exports = router;

