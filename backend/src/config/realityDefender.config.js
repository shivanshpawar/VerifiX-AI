// The signed upload is a separate request. Never forward the API key to storage.
module.exports = {
  api: 'https://api.prd.realitydefender.xyz',
  detectionVersion: 'rd-image-v3',
  pollMs: 1500,
  // Bound each transfer separately. The detection deadline bounds the entire poll loop.
  uploadMs: 45000,
  requestMs: 15000,
  resumeMs: 10 * 60 * 1000,
};
