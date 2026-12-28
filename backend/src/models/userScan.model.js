const mongoose = require('mongoose');
const { resultSchema } = require('./imageAnalysis.model');

const schema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  imageHash: { type: String, required: true },
  analysis: { type: mongoose.Schema.Types.ObjectId, ref: 'ImageAnalysis' },
  result: { type: resultSchema, required() { return !this.analysis; } },
  title: { type: String, trim: true, maxlength: 100, default: 'Untitled Scan' },
  thumbnail: String,
  scannedAt: { type: Date, default: Date.now },
});

schema.index({ user: 1, scannedAt: -1, _id: -1 });
schema.index({ user: 1, imageHash: 1 });
schema.index({ analysis: 1 }, { sparse: true });

module.exports = mongoose.model('UserScan', schema);
