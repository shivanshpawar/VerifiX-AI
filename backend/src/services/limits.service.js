const { createHmac, randomUUID } = require('node:crypto');
const { ipKeyGenerator } = require('express-rate-limit');
const GuestScan = require('../models/guestScan.model');
const Quota = require('../models/quota.model');
const env = require('../config/env');
const { ApiError } = require('../utils/errors');

const day = 86400000;
const used = () => new ApiError(403, 'TRIAL_USED', 'Free scan used on this network. Sign in or try again in 24 hours.');
const pending = () => new ApiError(409, 'TRIAL_PENDING', 'Another free scan is in progress on this network. Please wait for it to finish.');
const fingerprint = ip => createHmac('sha256', env.jwtSecret).update('trial:' + ipKeyGenerator(ip)).digest('hex');

async function checkGuest(req, res, next) {
  req.fingerprint = fingerprint(req.ip);
  if (req.cookies.guest_scan_used === '1') throw used();
  const existing = await GuestScan.findOne({
    fingerprint: req.fingerprint, expiresAt: { $gt: new Date() },
  }).select('leaseId').lean();
  if (existing) throw existing.leaseId ? pending() : used();
  next();
}

async function reserveGuest(key) {
  const leaseId = randomUUID();
  try {
    await GuestScan.findOneAndUpdate({
      fingerprint: key, expiresAt: { $lte: new Date() },
    }, { $set: { leaseId, expiresAt: new Date(Date.now() + env.leaseMs) } }, { upsert: true });
  } catch (error) {
    if (error.code !== 11000) throw error;
    const existing = await GuestScan.findOne({ fingerprint: key }).select('leaseId').lean();
    throw existing && !existing.leaseId ? used() : pending();
  }
  return {
    complete: () => GuestScan.updateOne({ fingerprint: key, leaseId },
      { $set: { expiresAt: new Date(Date.now() + day) }, $unset: { leaseId: 1 } }),
    release: () => GuestScan.deleteOne({ fingerprint: key, leaseId }),
  };
}

async function takeQuota(key, limit) {
  const window = Math.floor(Date.now() / day);
  try {
    await Quota.updateOne({ _id: key + ':' + window, count: { $lt: limit } },
      { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date((window + 1) * day) } },
      { upsert: true });
  } catch (error) {
    if (error.code !== 11000) throw error;
    throw new ApiError(429, 'DAILY_LIMIT', 'Daily scan limit reached. Try again tomorrow.');
  }
}

module.exports = { checkGuest, fingerprint, reserveGuest, takeQuota };
