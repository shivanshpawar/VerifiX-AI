const mode = process.env.NODE_ENV || 'development';
if (!['development', 'test', 'production'].includes(mode)) throw new Error('Invalid NODE_ENV');
const production = mode === 'production';

function required(key) {
  const value = process.env[key]?.trim();
  if (!value) throw new Error(key + ' is required');
  return value;
}

function integer(key, fallback, min, max) {
  const value = Number(process.env[key] ?? fallback);
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error(key + ' must be an integer between ' + min + ' and ' + max);
  }
  return value;
}

function origins() {
  const entries = process.env.FRONTEND_ORIGINS || process.env.FRONTEND_ORIGIN ||
    (production ? '' : 'http://localhost:5173,http://localhost:5174');
  const values = entries.split(',').map(s => s.trim()).filter(Boolean);
  if (!values.length) throw new Error('Set FRONTEND_ORIGINS to the frontend HTTPS origin');
  for (const value of values) {
    const url = URL.parse(value);
    if (!url || value !== url.origin || !['http:', 'https:'].includes(url.protocol) ||
        (production && url.protocol !== 'https:')) {
      throw new Error('Invalid FRONTEND_ORIGINS. Use exact origins without paths or trailing slashes.');
    }
  }
  return new Set(values);
}

const jwtSecret = required('JWT_SECRET');
if (Buffer.byteLength(jwtSecret) < 32) throw new Error('JWT_SECRET must contain at least 32 bytes');
const mongoUri = required('MONGO_URI');
if (!/^mongodb(\+srv)?:\/\//.test(mongoUri)) throw new Error('Invalid MONGO_URI');
const sameSite = (process.env.COOKIE_SAME_SITE || (production ? 'none' : 'lax')).toLowerCase();
if (!['lax', 'strict', 'none'].includes(sameSite)) throw new Error('Invalid COOKIE_SAME_SITE');
const secure = process.env.COOKIE_SECURE ?? String(production || sameSite === 'none');
if (!['true', 'false'].includes(secure) || (secure !== 'true' && (production || sameSite === 'none'))) {
  throw new Error('Use COOKIE_SECURE=true in production or with SameSite=None');
}

const detectionMs = integer('DETECTION_TIMEOUT_MS', 120000, 1000, 180000);
const reportMs = integer('REPORT_TIMEOUT_MS', 25000, 500, 30000);
const scanMs = detectionMs + reportMs + 10000;

module.exports = {
  port: integer('PORT', 3000, 1, 65535),
  production, mongoUri, jwtSecret, sameSite, secure: secure === 'true',
  origins: origins(),
  proxyHops: integer('TRUST_PROXY_HOPS', production ? 1 : 0, 0, 5),
  sessionSeconds: Math.floor(integer('AUTH_COOKIE_MAX_AGE_MS', 86400000, 60000, 604800000) / 1000),
  rdKey: required('REALITY_DEFENDER_API_KEY'),
  geminiKey: process.env.GEMINI_API_KEY?.trim(),
  geminiModel: process.env.GEMINI_MODEL?.trim() || 'gemini-3.8-flash',
  maxUploads: integer('MAX_CONCURRENT_SCANS', 4, 1, 32),
  dailyScans: integer('DAILY_ACCOUNT_SCANS', 25, 1, 10000),
  dailyDetections: integer('DAILY_PROVIDER_SCANS', 250, 1, 100000),
  detectionMs, reportMs, scanMs,
  leaseMs: scanMs + 20000,
  cacheDays: integer('CACHE_DAYS', 7, 1, 90),
};
