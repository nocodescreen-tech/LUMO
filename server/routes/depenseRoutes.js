const router = require('express').Router();
const { protect, checkPermission } = require('../middleware/authMiddleware');
const { createExpense, getExpenses } = require('../controllers/financeController');

router.get('/', protect, checkPermission('cash'), getExpenses);
router.post('/', protect, checkPermission('cash.expenses'), createExpense);
module.exports = router;
