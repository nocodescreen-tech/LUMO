const express = require('express');
const router = express.Router();
const cashController = require('../controllers/cashController');
const { protect, authorize, checkPermission } = require('../middleware/authMiddleware');

router.use(protect);
const { getCashJournal, createCashMovement, reverseMovement } = require('../controllers/financeController');
router.get('/journal', checkPermission('cash'), getCashJournal);
router.post('/journal/:id/reverse', authorize('admin', 'superadmin'), reverseMovement);
router.post('/movements', checkPermission('cash.movements'), createCashMovement);

router.get('/current', cashController.getCurrentSession);
router.post('/open', cashController.openSession);
router.post('/close', cashController.closeSession);
router.get('/history', cashController.getSessions);
router.delete('/:id', cashController.deleteSession);

module.exports = router;
