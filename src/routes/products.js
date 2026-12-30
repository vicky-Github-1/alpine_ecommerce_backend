const express = require('express');
const { authenticate, requireRole } = require('../middleware/auth');
const uploadProductImages = require('../middleware/productImageUpload');
const productController = require('../controllers/productController');

const router = express.Router();

router.get('/', productController.list);
router.get('/:id', productController.getById);
router.post('/', authenticate, requireRole('admin'), uploadProductImages, productController.create);
router.patch('/:id', authenticate, requireRole('admin'), uploadProductImages, productController.update);
router.delete('/:id', authenticate, requireRole('admin'), productController.remove);

module.exports = router;
