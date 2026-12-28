const router = require('express').Router();
const authenticate = require('../middleware/auth.middleware');
const { uploadIp } = require('../middleware/limits');
const { gate, upload, validateImage } = require('../middleware/upload.middleware');
const { checkGuest } = require('../services/limits.service');
const { scan, status } = require('../controllers/scan.controller');

router.post('/image', uploadIp, authenticate, gate, upload, validateImage, scan);
router.post('/guest/image', uploadIp, checkGuest, gate, upload, validateImage, scan);
router.get('/status/:id', authenticate, status);
router.get('/guest/status/:id', status);

module.exports = router;
