const router = require('express').Router();
const auth = require('../controllers/auth.controller');
const authenticate = require('../middleware/auth.middleware');
const limits = require('../middleware/limits');

router.post('/register', limits.authIp, limits.credentials, auth.register);
router.post('/login', limits.authIp, limits.credentials, auth.login);
router.post('/logout', auth.logout);
router.get('/session', auth.probe, authenticate.optional, auth.getCurrentUser);
router.get('/me', auth.probe, authenticate, auth.getCurrentUser);

module.exports = router;
