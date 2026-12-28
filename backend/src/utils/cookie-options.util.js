const env = require('../config/env');

const cookie = {
  path: '/',
  httpOnly: true,
  sameSite: env.sameSite,
  secure: env.secure,
  partitioned: env.sameSite === 'none',
};

function clearSession(res) {
  // Also clear the pre-upgrade unpartitioned cookie on split-site deployments.
  if (cookie.partitioned) res.clearCookie('token', { ...cookie, partitioned: false });
  res.clearCookie('token', cookie);
}

module.exports = { cookie, clearSession };
