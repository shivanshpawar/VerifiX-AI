const mongoose = require('mongoose');

module.exports = mongoose.model('GuestScan', new mongoose.Schema({
  fingerprint: { type: String, required: true, unique: true },
  leaseId: String,
  expiresAt: { type: Date, expires: 0 },
}, { timestamps: true }));
