const express = require('express');
const { authenticate, requireRole } = require('../middleware/auth');
const orderController = require('../controllers/orderController');

const router = express.Router();
router.use(authenticate);

router.get('/', requireRole('customer'), orderController.listMine);
router.get('/admin', requireRole('admin'), orderController.listAll);
router.get('/:id', requireRole('admin'), orderController.getAdminById);
router.post('/cod', requireRole('customer'), orderController.createCod);

router.post('/razorpay', requireRole('customer'), orderController.createRazorpay);
router.post('/:id/razorpay/failure', requireRole('customer'), orderController.failRazorpay);
router.post('/:id/razorpay/verify', requireRole('customer'), orderController.verifyRazorpay);

router.post('/:id/cancel', requireRole('customer'), orderController.cancel);
router.patch('/:id/status', requireRole('admin'), orderController.updateStatus);

module.exports = router;
