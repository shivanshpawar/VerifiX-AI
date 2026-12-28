const { createHash } = require('node:crypto');

function generateImageHash(fileBuffer) {
  return createHash('sha256').update(fileBuffer).digest('hex');
}

module.exports = { generateImageHash };
