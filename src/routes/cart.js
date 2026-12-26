const express = require('express');
const { authenticate, requireRole } = require('../middleware/auth');
const cartController = require('../controllers/cartController');

const router = express.Router();
router.use(authenticate, requireRole('customer'));

router.get('/', cartController.get);
router.post('/items', cartController.addItem);
router.patch('/items/:productId', cartController.updateItem);
router.delete('/items/:productId', cartController.removeItem);
router.post('/merge', cartController.merge);

module.exports = router;
