const { randomUUID } = require('node:crypto');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const mongoose = require('mongoose');
const cookieParser = require('cookie-parser');
const env = require('./config/env');
const limits = require('./middleware/limits');
const { ApiError, respondError } = require('./utils/errors');

// Log route templates, never query strings, history IDs or temporary scan receipts.
function routeLabel(req) {
  const path = req.route?.path;
  if (Array.isArray(path)) return path.find(value => value === req.path) || 'health';
  if (!path) return req.method === 'OPTIONS' ? 'preflight' : 'unmatched';
  return path === '/' && req.baseUrl ? req.baseUrl : req.baseUrl + path;
}

const app = express();
app.set('trust proxy', env.proxyHops);
app.disable('x-powered-by');
app.use(helmet());
app.use((req, res, next) => {
  req.id = randomUUID();
  res.set({ 'X-Request-Id': req.id, 'Cache-Control': 'no-store' });
  const start = Date.now();
  res.once('finish', () => {
    if (process.env.NODE_ENV !== 'test') {
      console.info(JSON.stringify({ requestId: req.id, route: routeLabel(req), method: req.method,
        status: res.statusCode, durationMs: Date.now() - start }));
    }
  });
  next();
});

const ready = () => !app.locals.draining && mongoose.connection.readyState === 1;
app.get('/health/live', (req, res) => res.json({ alive: true }));
app.get(['/', '/health/ready'], (req, res) => {
  res.status(ready() ? 200 : 503).json({ ready: ready() });
});

app.use(cors({
  origin(origin, done) {
    if (!origin || env.origins.has(origin)) return done(null, true);
    done(new ApiError(403, 'ORIGIN_DENIED', 'Origin not allowed.'));
  },
  credentials: true,
  methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Session-Mode', 'X-VerifiX', 'X-Scan-Id'],
}));
app.use(cookieParser());
app.use((req, res, next) => {
  if (!ready()) throw new ApiError(503, 'NOT_READY', 'Service temporarily unavailable.');
  // An unlisted origin was already rejected by CORS. Browser forms cannot set this header.
  if (['POST', 'DELETE'].includes(req.method) && !req.get('origin') &&
      req.cookies.token && req.get('X-VerifiX') !== '1') {
    throw new ApiError(403, 'ORIGIN_REQUIRED', 'A trusted origin or application header is required.');
  }
  next();
});
app.use(limits.api);
app.use(express.json({ limit: '16kb', inflate: false }));
app.use('/api/v1/auth', require('./routes/auth.routes'));
app.use('/api/v1/scan', require('./routes/scan.routes'));
app.use('/api/v1/history', require('./routes/history.routes'));
app.use(['/api/v1/dashboard', '/api/dashboard'], require('./routes/dashboard.routes'));
app.use(() => { throw new ApiError(404, 'NOT_FOUND', 'Route not found.'); });
app.use(respondError);

module.exports = app;
