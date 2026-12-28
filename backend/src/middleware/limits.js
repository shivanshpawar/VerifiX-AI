const { rateLimit } = require('express-rate-limit');
const { createHmac } = require('node:crypto');
const env = require('../config/env');
const { ApiError } = require('../utils/errors');

function throttle(limit, keyGenerator) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    ...(keyGenerator && { keyGenerator }),
    handler: () => { throw new ApiError(429, 'RATE_LIMIT', 'Too many requests. Try again later.'); },
  });
}

exports.authIp = throttle(30);
exports.credentials = throttle(12, req => createHmac('sha256', env.jwtSecret)
  .update('login:' + (typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : 'invalid'))
  .digest('hex'));
exports.uploadIp = throttle(30);
exports.api = throttle(400);
