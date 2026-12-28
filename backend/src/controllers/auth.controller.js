const { randomUUID, randomBytes } = require('node:crypto');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const isEmail = require('validator/lib/isEmail');
const env = require('../config/env');
const User = require('../models/user.model');
const { cookie, clearSession } = require('../utils/cookie-options.util');
const { readSession } = require('../middleware/auth.middleware');
const { ApiError, invalid } = require('../utils/errors');

const dummyHash = bcrypt.hashSync(randomBytes(32).toString('hex'), 12);
const credentialError = () => new ApiError(401, 'BAD_CREDENTIALS', 'Invalid email or password.');

function fields(value, keys) {
  return value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).every(key => keys.includes(key));
}

function credentials(body, registering) {
  const keys = registering ? ['email', 'password', 'fullName'] : ['email', 'password'];
  if (!fields(body, keys) || typeof body.email !== 'string' || typeof body.password !== 'string') {
    throw invalid('Provide an email address and password.');
  }
  const email = body.email.trim().toLowerCase();
  if (!isEmail(email) || email.length > 254 || !body.password) throw invalid('Invalid email or password.');
  if (registering) {
    const names = body.fullName;
    if (!fields(names, ['firstName', 'lastName']) ||
        [names.firstName, names.lastName].some(s => typeof s !== 'string' || !s.trim() ||
          s.trim().length > 80 || /[\u0000-\u001f]/.test(s))) {
      throw invalid('Enter a first and last name, up to 80 characters each.');
    }
    if ([...body.password].length < 12 || !body.password.trim() || Buffer.byteLength(body.password) > 72) {
      throw invalid('Use at least 12 characters and at most 72 UTF-8 bytes for your password.');
    }
    return { email, password: body.password,
      fullName: { firstName: names.firstName.trim(), lastName: names.lastName.trim() } };
  }
  // Older accounts may have passwords outside the new registration policy.
  return { email, password: body.password };
}

function publicUser(user) {
  return { userId: user.id || user._id, email: user.email, fullName: user.fullName };
}

async function issueSession(req, res, user, status) {
  const id = randomUUID();
  const memory = req.get('X-Session-Mode') === 'auto' &&
    !req.cookies.session_probe && !req.cookies.token;
  const lifetime = memory ? Math.min(3600, env.sessionSeconds) : env.sessionSeconds;
  const token = jwt.sign({}, env.jwtSecret, {
    algorithm: 'HS256', subject: String(user._id), jwtid: id, expiresIn: lifetime,
    issuer: 'verifix', audience: 'verifix-api',
  });
  const previous = readSession(req);
  if (previous) await revoke(previous);
  const saved = await User.updateOne({ _id: user._id }, {
    $push: { sessions: { $each: [id], $slice: -8 } },
  });
  if (!saved.matchedCount) throw credentialError();
  if (!memory) res.cookie('token', token, { ...cookie, maxAge: lifetime * 1000 });
  res.status(status).json({ user: publicUser(user), ...(memory && { token }) });
}

async function revoke({ userId, sessionId }) {
  await User.updateOne({ _id: userId }, { $pull: { sessions: sessionId } });
}

exports.register = async (req, res) => {
  const data = credentials(req.body, true);
  const password = await bcrypt.hash(data.password, 12);
  let user;
  try {
    user = await User.create({ ...data, password });
  } catch (error) {
    if (error.code !== 11000) throw error;
    throw new ApiError(409, 'REGISTRATION_UNAVAILABLE', 'Unable to create this account. Try signing in.');
  }
  await issueSession(req, res, user, 201);
};

exports.login = async (req, res) => {
  const { email, password } = credentials(req.body, false);
  const user = await User.findOne({ email }).select('+password');
  const valid = await bcrypt.compare(password, user?.password || dummyHash);
  if (!user || !valid) throw credentialError();
  await issueSession(req, res, user, 200);
};

exports.logout = async (req, res) => {
  const session = readSession(req);
  if (session) await revoke(session);
  clearSession(res);
  res.status(204).end();
};

exports.probe = (req, res, next) => {
  res.cookie('session_probe', '1', { ...cookie, maxAge: 86400000 });
  next();
};

exports.getCurrentUser = (req, res) => res.json({
  user: publicUser(req.user),
  // A relative lifetime works even if the browser and API clocks disagree.
  sessionRemainingMs: Math.max(0, req.sessionExpiresAt - Date.now()),
});
