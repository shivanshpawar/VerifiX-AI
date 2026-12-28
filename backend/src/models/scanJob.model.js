const mongoose = require('mongoose');
const { resultSchema } = require('./imageAnalysis.model');

// Short-lived receipts only. Member reports remain in owner-scoped history.
const schema = new mongoose.Schema({
  _id: String,
  owner: { type: String, required: true },
  scanId: mongoose.Schema.Types.ObjectId,
  guestResult: resultSchema,
  failure: new mongoose.Schema({ status: Number, code: String, message: String }, { _id: false }),
  deadline: { type: Date, required: true },
  expiresAt: { type: Date, required: true, expires: 0 },
});

module.exports = mongoose.model('ScanJob', schema);
