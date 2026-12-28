const { randomUUID } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const { api, pollMs, uploadMs, requestMs } = require('../config/realityDefender.config');
const env = require('../config/env');
const { ApiError } = require('../utils/errors');

const verdicts = ['AUTHENTIC', 'MANIPULATED', 'SUSPICIOUS', 'INCONCLUSIVE'];
const unavailable = () => new ApiError(502, 'DETECTION_UNAVAILABLE', 'Detection is unavailable. Please retry.');
const timedOut = stage => new ApiError(504, 'DETECTION_TIMEOUT', stage === 'results'
  ? 'The result is taking longer than expected. Retry the same image shortly to check again.'
  : 'The image transfer timed out. Check your connection and retry.');

function status(value) {
  return value === 'FAKE' ? 'MANIPULATED' : value;
}

function inapplicable(model) {
  return model?.status === 'NOT_APPLICABLE' || model?.code === 'not_applicable';
}

// The API supplies a 0–100 summary and separate 0–1 model predictions.
function normalizeSignals(models) {
  if (!Array.isArray(models)) return [];
  return models.filter(model => typeof model?.name === 'string' && /^rd-[a-z0-9-]{1,64}$/i.test(model.name) &&
    !inapplicable(model))
    .slice(0, 64).map(model => {
      const value = model.predictionNumber;
      const label = status(model.status);
      return {
        id: model.name.toLowerCase(),
        status: verdicts.includes(label) ? label : 'UNAVAILABLE',
        scorePercent: !['ANALYZING', 'UNABLE_TO_EVALUATE'].includes(model.status) &&
          Number.isFinite(value) && value >= 0 && value <= 1 ? value * 100 : null,
      };
    }).sort((a, b) => a.id.localeCompare(b.id));
}

function normalizeResult(data) {
  const summary = data?.resultsSummary;
  if (data?.mediaType && data.mediaType !== 'IMAGE') throw unavailable();
  const overall = status(data?.overallStatus ?? summary?.status);
  if (overall === 'ANALYZING' || (!overall && summary === null)) return null;
  if (overall === 'NOT_APPLICABLE') {
    const reasons = summary?.metadata?.reasons;
    const faceTooSmall = Array.isArray(reasons) && reasons.some(reason =>
      reason?.code === 'relevance' && reason.message === 'no faces detected/faces too small');
    throw new ApiError(422, 'IMAGE_UNSUITABLE', faceTooSmall
      ? 'The scan could not find a face large enough to assess. Try the original, higher-resolution image.'
      : 'This image cannot be assessed reliably. Try the original file.');
  }
  if (overall === 'UNABLE_TO_EVALUATE') {
    throw new ApiError(502, 'EVALUATION_FAILED', 'The detector could not process this image. Retry or choose a smaller file.');
  }
  if (!verdicts.includes(overall)) throw unavailable();
  const summaryStatus = status(summary?.status);
  const score = summary?.metadata?.finalScore ?? null;
  if (score !== null && (!Number.isFinite(score) || score < 0 || score > 100)) throw unavailable();

  // The media conclusion can include context beyond the model summary. Never attach
  // an opposing summary's percentage to the final conclusion.
  const signals = normalizeSignals(data.models);
  const excluded = Array.isArray(data.models) ? data.models.filter(inapplicable).length : 0;
  return {
    verdict: overall, scorePercent: overall === summaryStatus ? score : null, signals,
    ...(excluded && { excludedSignals: excluded }),
    ...(overall !== summaryStatus && verdicts.includes(summaryStatus) &&
      { modelSummary: { verdict: summaryStatus, scorePercent: score } }),
  };
}

function allowedUpload(url) {
  if (!url || url.protocol !== 'https:' || url.username || url.password || url.port || url.hash) return false;
  // The provider can proxy the signed PUT through its own file service.
  if (url.origin === api) return url.pathname.startsWith('/api/files/') && url.search.length > 1;
  return /^(?:[a-z0-9-]+\.)*s3(?:[.-][a-z0-9-]+)*\.amazonaws\.com$/i.test(url.hostname);
}

async function analyzeImage(buffer, extension, signal, { resumeId, uploaded } = {}) {
  const headers = { 'X-API-KEY': env.rdKey, 'Content-Type': 'application/json' };
  let stage = resumeId ? 'results' : 'ticket';
  async function request(url, options = {}) {
    const response = await fetch(url, {
      redirect: 'error',
      signal: AbortSignal.any([signal, AbortSignal.timeout(stage === 'results' ? requestMs : uploadMs)]),
      ...options,
    });
    if (!response.ok) {
      await response.body?.cancel();
      if (response.status === 429) throw new ApiError(503, 'PROVIDER_BUSY', 'Detection is busy. Please retry later.');
      if (options.method === 'PUT') {
        throw new ApiError(502, 'DETECTION_UPLOAD_FAILED', 'The detector could not receive this image. Please retry.');
      }
      if (response.status === 401 || response.status === 403) {
        throw new ApiError(502, 'DETECTION_ACCESS_DENIED', 'The detection service denied access. Please contact the site owner.');
      }
      if (stage === 'results' && [408, 500, 502, 503, 504].includes(response.status)) return null;
      throw unavailable();
    }
    return response;
  }
  async function submit() {
    const ticket = await request(api + '/api/files/aws-presigned', {
      method: 'POST', headers,
      body: JSON.stringify({ fileName: randomUUID() + '.' + extension }),
    }).then(response => response.json());
    const url = URL.parse(ticket?.response?.signedUrl);
    const id = ticket?.requestId;
    if (!allowedUpload(url) || typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,180}$/.test(id)) {
      throw new ApiError(502, 'DETECTION_UPLOAD_LINK', 'The detector did not provide a usable upload link. Please try again later.');
    }
    // Only the signed URL authorizes this request, including on the API origin.
    stage = 'upload';
    const upload = await request(url, {
      method: 'PUT', body: buffer, headers: { 'Content-Type': 'application/octet-stream' },
    });
    await upload.body?.cancel();
    return id;
  }

  try {
    const id = resumeId || await submit();
    stage = 'results';
    if (!/^[a-zA-Z0-9_-]{1,180}$/.test(id)) throw unavailable();
    if (!resumeId && uploaded) await uploaded(id);

    // Only repeat read-only result checks. Never replay a ticket or an upload on a gateway error.
    let failures = 0;
    for (let attempt = 0; ; attempt++) {
      signal.throwIfAborted();
      if (attempt) await delay(failures ? Math.min(6000, pollMs * 2 ** failures) : pollMs, undefined, { signal });
      let response;
      let data;
      try {
        response = await request(api + '/api/media/users/' + id, { headers });
        if (response) data = await response.json();
      } catch (error) {
        if (signal.aborted || !(error instanceof TypeError || ['TimeoutError', 'AbortError'].includes(error.name))) throw error;
      }
      if (!data) {
        if (++failures > 3) throw new ApiError(503, 'RESULTS_DELAYED', 'Results are delayed. Retry the same image shortly.');
        continue;
      }
      failures = 0;
      if (data.requestId && data.requestId !== id) throw unavailable();
      const result = normalizeResult(data);
      if (result) return result;
    }
  } catch (error) {
    if (signal.aborted || error.name === 'TimeoutError') throw timedOut(stage);
    if (error instanceof ApiError || /^(Mongo|Mongoose)/.test(error.name)) throw error;
    throw unavailable();
  }
}

module.exports = { analyzeImage, normalizeSignals, normalizeResult, verdicts };
