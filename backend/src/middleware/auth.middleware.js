const jwt = require('jsonwebtoken');
const env = require('../config/env');
const User = require('../models/user.model');
const { ApiError } = require('../utils/errors');

function readSession(req) {
  const header = req.get('authorization');
  const bearer = header?.match(/^Bearer ([^\s]+)$/i)?.[1];
  const cookie = req.cookies?.token;
  if (header && (!bearer || (cookie && cookie !== bearer))) return null;
  const token = bearer || cookie;
  if (typeof token !== 'string' || !token) return null;
  try {
    const decoded = jwt.verify(token, env.jwtSecret, {
      algorithms: ['HS256'], issuer: 'verifix', audience: 'verifix-api',
    });
    if (!/^[a-f0-9]{24}$/.test(decoded.sub) || !decoded.jti || !decoded.exp) return null;
    return { userId: decoded.sub, sessionId: decoded.jti, expiresAt: decoded.exp * 1000 };
  } catch {
    return null;
  }
}

async function resolveSession(req) {
  const session = readSession(req);
  // Database failures must reach the 503 handler, never the sign-out path.
  const user = session && await User.findOne({
    _id: session.userId, sessions: session.sessionId,
  }).select('email fullName').lean();
  if (!user) return false;
  req.sessionExpiresAt = session.expiresAt;
  req.user = { id: user._id, email: user.email, fullName: user.fullName };
  return true;
}

async function authMiddleware(req, res, next) {
  if (!await resolveSession(req)) throw new ApiError(401, 'UNAUTHORIZED', 'Sign in to continue.');
  next();
}

// Only the public session probe can return an anonymous result.
authMiddleware.optional = async (req, res, next) => {
  if (!await resolveSession(req)) return res.json({ user: null });
  next();
};

module.exports = authMiddleware;
module.exports.readSession = readSession;
