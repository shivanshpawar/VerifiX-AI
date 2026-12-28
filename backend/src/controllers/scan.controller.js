const { randomUUID } = require('node:crypto');
const { generateImageHash } = require('../utils/hash.util');
const { scanResponse } = require('../utils/scanResponse');
const { ApiError, invalid, publicError } = require('../utils/errors');
const { getAnalysis } = require('../services/analysis.service');
const { fingerprint, reserveGuest, takeQuota } = require('../services/limits.service');
const { cookie } = require('../utils/cookie-options.util');
const env = require('../config/env');
const UserScan = require('../models/userScan.model');
const ScanJob = require('../models/scanJob.model');

const running = new Set();
const receiptId = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
exports.drainScans = () => Promise.allSettled([...running]);
const owner = req => req.user ? 'member:' + req.user.id : 'guest:' + fingerprint(req.ip);
const missing = () => new ApiError(404, 'SCAN_NOT_FOUND', 'This scan is no longer available. Try scanning again.');

function sendResult(res, scan) {
  if (scan.guestResult) {
    res.cookie('guest_scan_used', '1', { ...cookie, maxAge: 86400000 });
    return res.json({ ...scanResponse(scan.guestResult), guest: true });
  }
  return res.json({ ...scanResponse(scan.result), scanId: scan._id, scannedAt: scan.scannedAt });
}

async function processScan(input, trial, signal) {
  const { media, fileInfo, user, title, thumbnail, requestId } = input;
  const analysis = await getAnalysis(media, signal, requestId);
  signal.throwIfAborted();
  const result = { ...analysis, fileInfo };
  if (trial) return { guestResult: result };
  return UserScan.create({ user, imageHash: media.hash, result, title, thumbnail });
}

async function finishJob(id, input, trial, signal) {
  try {
    const scan = await processScan(input, trial, signal);
    const saved = await ScanJob.updateOne({ _id: id }, { $set: trial ? scan : { scanId: scan._id } });
    if (!saved.matchedCount) throw missing();
    // A guest must be able to retrieve the result before the free scan is consumed.
    if (trial) await trial.complete();
  } catch (error) {
    if (trial) await trial.release();
    const { status, code, message } = publicError(error);
    console.error(JSON.stringify({ requestId: input.requestId, stage: 'scan', code }));
    await ScanJob.updateOne({ _id: id }, {
      $set: { failure: { status, code, message } }, $unset: { guestResult: 1 },
    });
  }
}

function pending(res, jobId) {
  return res.status(202).set('Retry-After', '3').json({ jobId });
}

exports.scan = async (req, res) => {
  if (res.destroyed) return;
  // A browser-generated receipt lets the client check an upload even if the 202 is lost.
  const id = req.query.async === '1' ? (req.get('X-Scan-Id') ?? randomUUID()) : null;
  if (id !== null && !receiptId.test(id)) throw invalid('Invalid scan receipt.');
  const controller = new AbortController();
  const disconnect = () => controller.abort();
  res.once('close', disconnect);
  let trial;
  try {
    if (req.user) await takeQuota('account:' + req.user.id, env.dailyScans);
    else trial = await reserveGuest(req.fingerprint);
    const input = {
      media: { hash: generateImageHash(req.file.buffer), buffer: req.file.buffer, extension: req.imageExtension },
      user: req.user?.id, title: req.scanTitle, thumbnail: req.thumbnail, fileInfo: req.fileInfo, requestId: req.id,
    };
    const timeout = AbortSignal.timeout(env.scanMs);
    if (id) {
      controller.signal.throwIfAborted();
      try {
        await ScanJob.create({
          _id: id, owner: owner(req), deadline: new Date(Date.now() + env.leaseMs),
          expiresAt: new Date(Date.now() + env.leaseMs + 300000),
        });
      } catch (error) {
        if (error.code === 11000) throw new ApiError(409, 'RECEIPT_USED', 'This scan receipt is already in use.');
        throw error;
      }
      // A disconnect during receipt creation must not leave a job waiting for a worker.
      if (controller.signal.aborted) {
        await ScanJob.deleteOne({ _id: id });
        controller.signal.throwIfAborted();
      }
      // The client can now disconnect between polls. No second upload or permanent worker is needed.
      const task = finishJob(id, input, trial, timeout).catch(error => {
        console.error(JSON.stringify({ requestId: input.requestId, stage: 'saveJob', type: error.name }));
      });
      running.add(task);
      task.finally(() => running.delete(task));
      res.locals.scanTask = task;
      return pending(res, id);
    }
    const scan = await processScan(input, trial, AbortSignal.any([controller.signal, timeout]));
    if (trial) await trial.complete();
    return sendResult(res, scan);
  } catch (error) {
    if (trial) await trial.release();
    if (!res.destroyed) throw error;
  } finally {
    res.off('close', disconnect);
  }
};

exports.status = async (req, res) => {
  if (!receiptId.test(req.params.id)) throw missing();
  const job = await ScanJob.findOne({
    _id: req.params.id, owner: owner(req), expiresAt: { $gt: new Date() },
  }).lean();
  if (!job) throw missing();
  if (job.failure) throw new ApiError(job.failure.status, job.failure.code, job.failure.message);
  if (job.guestResult) return sendResult(res, job);
  if (job.scanId && req.user) {
    const scan = await UserScan.findOne({ _id: job.scanId, user: req.user.id }).select('result scannedAt').lean();
    if (!scan) throw missing();
    return sendResult(res, scan);
  }
  if (job.deadline <= new Date()) throw new ApiError(503, 'SCAN_INTERRUPTED', 'The scan was interrupted. Retry the same image.');
  return pending(res, job._id);
};
