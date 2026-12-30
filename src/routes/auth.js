const express = require('express');
const { authenticate } = require('../middleware/auth');
const authController = require('../controllers/authController');

const router = express.Router();

router.post('/register', authController.register);
router.post('/login', authController.login);
router.post('/logout', authController.logout);
router.get('/me', authenticate, authController.me);
router.put('/addresses', authenticate, authController.saveAddresses);
router.put('/phone', authenticate, authController.updatePhone);

module.exports = router;
