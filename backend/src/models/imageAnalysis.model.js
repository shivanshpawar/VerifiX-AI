const mongoose = require('mongoose');

const resultSchema = new mongoose.Schema({
  verdict: { type: String, enum: ['AUTHENTIC', 'MANIPULATED', 'SUSPICIOUS', 'INCONCLUSIVE'] },
  scorePercent: { type: Number, min: 0, max: 100, default: null },
  modelSummary: new mongoose.Schema({ verdict: String, scorePercent: { type: Number, min: 0, max: 100 } }, { _id: false }),
  excludedSignals: { type: Number, min: 0 },
  fileInfo: new mongoose.Schema({
    format: String, width: Number, height: Number, frames: Number, exifPresent: Boolean,
  }, { _id: false }),
  signals: [new mongoose.Schema({
    id: String, status: String, scorePercent: { type: Number, min: 0, max: 100, default: null },
  }, { _id: false })],
  report: new mongoose.Schema({
    summary: String, what_this_means: [String], recommended_action: String,
  }, { _id: false }),
  reportStatus: { type: String, enum: ['generated', 'fallback'] },
  schemaVersion: Number,
  detectionVersion: String,
  reportVersion: String,
}, { _id: false });

const schema = new mongoose.Schema({
  imageHash: { type: String, required: true, unique: true },
  result: resultSchema,
  leaseId: String,
  leaseUntil: Date,
  // An accepted upload can still finish after a local deadline.
  pendingDetection: String,
  resumeUntil: Date,
  retryAfter: Date,
  expiresAt: { type: Date, expires: 0 },
  // Pre-upgrade rows are referenced by history. Only new snapshot-backed rows get a TTL.
  verdict: String, confidencePercent: Number, report: mongoose.Schema.Types.Mixed,
  aiRawResponse: { type: mongoose.Schema.Types.Mixed, select: false },
}, { timestamps: true });

module.exports = mongoose.model('ImageAnalysis', schema);
module.exports.resultSchema = resultSchema;
