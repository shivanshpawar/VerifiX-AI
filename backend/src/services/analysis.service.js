const { randomUUID } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const ImageAnalysis = require('../models/imageAnalysis.model');
const { ApiError } = require('../utils/errors');
const env = require('../config/env');
const { detectionVersion, resumeMs } = require('../config/realityDefender.config');
const { reportVersion, schemaVersion } = require('../config/gemini.config');
const { takeQuota } = require('./limits.service');
const { analyzeImage } = require('./realityDefender.service');
const { generateScanReport, fallback } = require('./geminiReport.service');

const busy = () => new ApiError(503, 'SCAN_PENDING', 'This scan is still processing. Please retry shortly.');

async function runClaim(row, media, signal, requestId) {
  const owner = { _id: row._id, leaseId: row.leaseId };
  let result = row.result;
  try {
    if (!result) {
      const resumeId = row.resumeUntil > new Date() ? row.pendingDetection : null;
      if (!resumeId) await takeQuota('detection', env.dailyDetections);
      const start = Date.now();
      const detection = await analyzeImage(media.buffer, media.extension,
        AbortSignal.any([signal, AbortSignal.timeout(env.detectionMs)]), {
          resumeId,
          async uploaded(id) {
            const saved = await ImageAnalysis.updateOne(owner, {
              $set: { pendingDetection: id, resumeUntil: new Date(Date.now() + resumeMs) },
            });
            if (!saved.matchedCount) throw busy();
            console.info(JSON.stringify({ requestId, stage: 'uploaded', ms: Date.now() - start }));
          },
        });
      console.info(JSON.stringify({ requestId, stage: 'detection', ms: Date.now() - start }));
      result = { ...detection, detectionVersion, schemaVersion, report: fallback(detection), reportStatus: 'fallback' };
      // A report failure or worker restart must never require another paid detection.
      const saved = await ImageAnalysis.updateOne(owner, {
        $set: { result }, $unset: { pendingDetection: 1, resumeUntil: 1 },
      });
      if (!saved.matchedCount) throw busy();
    }
    signal.throwIfAborted();
    const start = Date.now();
    let explanation;
    try {
      if (env.geminiKey) await takeQuota('report', env.dailyDetections);
      explanation = await generateScanReport(result, AbortSignal.any([signal, AbortSignal.timeout(env.reportMs)]));
    } catch {
      explanation = { report: fallback(result), reportStatus: 'fallback' };
    }
    result = { ...result, ...explanation, reportVersion, schemaVersion };
    const retryAfter = result.reportStatus === 'fallback' ? new Date(Date.now() + 3600000) : null;
    const saved = await ImageAnalysis.updateOne(owner, {
      $set: { result, retryAfter }, $unset: { leaseId: 1, leaseUntil: 1 },
    });
    if (!saved.matchedCount) throw busy();
    console.info(JSON.stringify({ requestId, stage: 'report', status: result.reportStatus, ms: Date.now() - start }));
    return result;
  } catch (error) {
    const release = { leaseId: 1, leaseUntil: 1 };
    if (['IMAGE_UNSUITABLE', 'EVALUATION_FAILED', 'DETECTION_UNAVAILABLE'].includes(error.code)) {
      Object.assign(release, { pendingDetection: 1, resumeUntil: 1 });
    }
    await ImageAnalysis.updateOne(owner, { $unset: release });
    throw error;
  }
}

async function getAnalysis(media, signal, requestId) {
  const imageHash = detectionVersion + ':' + media.hash;
  const leaseId = randomUUID();
  const deadline = Date.now() + env.detectionMs + env.reportMs + 5000;
  while (Date.now() < deadline) {
    signal.throwIfAborted();
    const now = new Date();
    const current = await ImageAnalysis.findOne({ imageHash }).lean();
    if (current?.leaseUntil > now) {
      await delay(300, undefined, { signal });
      continue;
    }
    const valid = current?.expiresAt > now;
    if (valid && current.result?.schemaVersion === schemaVersion && current.result.reportVersion === reportVersion &&
      (!current.retryAfter || current.retryAfter > now)) return current.result;

    // Compare-and-set the observed revision. The unique key arbitrates concurrent first inserts.
    const claim = { leaseId, leaseUntil: new Date(Date.now() + env.leaseMs) };
    if (!valid) claim.expiresAt = new Date(Date.now() + env.cacheDays * 86400000);
    let row;
    try {
      row = await ImageAnalysis.findOneAndUpdate(
        current ? { _id: current._id, updatedAt: current.updatedAt, leaseId: current.leaseId ?? null } : { imageHash, leaseId },
        { $set: claim, ...(!valid && { $unset: { result: 1, retryAfter: 1, pendingDetection: 1, resumeUntil: 1 } }) },
        { upsert: !current, returnDocument: 'after' },
      ).lean();
    } catch (error) {
      if (error.code !== 11000) throw error;
    }
    if (row) return runClaim(row, media, signal, requestId);
    await delay(120, undefined, { signal });
  }
  throw busy();
}

module.exports = { getAnalysis };
