const UserScan = require('../models/userScan.model');
const ImageAnalysis = require('../models/imageAnalysis.model');
const { ApiError, invalid } = require('../utils/errors');
const { normalizeSignals, verdicts } = require('../services/realityDefender.service');
const { fallback } = require('../services/geminiReport.service');
const { scanResponse } = require('../utils/scanResponse');

const order = { scannedAt: -1, _id: -1 };
const missing = () => new ApiError(404, 'NOT_FOUND', 'Scan not found.');

function positive(value, defaultValue, max) {
  if (value === undefined) return defaultValue;
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value) || Number(value) > max) {
    throw invalid('Invalid pagination parameters.');
  }
  return Number(value);
}

function owner(req) {
  if (!/^[0-9a-f]{24}$/i.test(req.params.id)) throw invalid('Invalid scan ID.');
  return { _id: req.params.id, user: req.user.id };
}

function summary(scan) {
  return {
    scanId: scan._id, scannedAt: scan.scannedAt, title: scan.title,
    thumbnail: scan.thumbnail,
    verdict: scan.result?.verdict ?? scan.analysis?.verdict ?? 'UNAVAILABLE',
    scorePercent: scan.result?.scorePercent ?? scan.analysis?.confidencePercent ?? null,
  };
}

exports.getUserHistory = async (req, res) => {
  const page = positive(req.query.page, 1, 1000000);
  const limit = positive(req.query.limit, 10, 50);
  const match = { user: req.user.id };
  const readPage = number => UserScan.find(match)
    .select('title thumbnail scannedAt result.verdict result.scorePercent analysis')
    .sort(order).skip((number - 1) * limit).limit(limit)
    .populate('analysis', 'verdict confidencePercent').lean();
  // The sidebar and initial history view can fetch their rows while counting.
  // Clamp later pages before issuing a potentially expensive skip.
  const [total, first] = await Promise.all([UserScan.countDocuments(match), page === 1 ? readPage(1) : null]);
  const actual = Math.min(page, Math.max(1, Math.ceil(total / limit)));
  const scans = first ?? await readPage(actual);
  res.json({ total, page: actual, limit, data: scans.map(summary) });
};

exports.getScanDetails = async (req, res) => {
  const scan = await UserScan.findOne(owner(req)).select('-imageHash')
    .populate('analysis', 'verdict confidencePercent +aiRawResponse').lean();
  if (!scan) throw missing();
  const fields = summary(scan);
  if (scan.result) return res.json({ ...fields, ...scanResponse(scan.result) });
  if (!verdicts.includes(fields.verdict)) {
    return res.json({ ...fields, verdict: 'UNAVAILABLE', signals: [], reportStatus: 'unavailable' });
  }
  const rows = scan.analysis.aiRawResponse?.models;
  const signals = normalizeSignals(Array.isArray(rows) ?
    rows.map(row => ({ ...row, predictionNumber: row?.score })) : []);
  const legacy = { ...fields, signals };
  res.json({ ...fields, ...scanResponse({ ...legacy, report: fallback(legacy), reportStatus: 'legacy' }) });
};

exports.deleteHistory = async (req, res) => {
  const scan = await UserScan.findOneAndDelete(owner(req)).select('analysis').lean();
  if (!scan) throw missing();
  // New writes always use snapshots. Retire legacy data only after its last reference disappears.
  if (scan.analysis && !await UserScan.exists({ analysis: scan.analysis })) {
    await ImageAnalysis.updateOne({ _id: scan.analysis, expiresAt: null },
      { $set: { expiresAt: new Date() } });
  }
  res.status(204).end();
};
