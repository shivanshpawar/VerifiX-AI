const { test } = require('node:test');
const assert = require('node:assert/strict');
Object.assign(process.env, {
  NODE_ENV: 'test', FRONTEND_ORIGINS: 'http://localhost:5173', MONGO_URI: 'mongodb://127.0.0.1/test',
  REALITY_DEFENDER_API_KEY: 'test', GEMINI_API_KEY: '', JWT_SECRET: 'test-only-'.repeat(6),
});

const { normalizeResult, normalizeSignals, analyzeImage } = require('../src/services/realityDefender.service');
const { validReport, evidenceFor, generateScanReport } = require('../src/services/geminiReport.service');
const { scanResponse } = require('../src/utils/scanResponse');
const summary = (status, finalScore) => ({ resultsSummary: { status, metadata: { finalScore } } });

test('a transient gateway timeout retries the same result request without another upload', async t => {
  const requests = [];
  t.mock.method(global, 'fetch', async (url, options) => {
    requests.push([String(url), options.method || 'GET']);
    if (requests.length === 1) return new Response('Gateway Timeout', { status: 504 });
    return Response.json({ requestId: 'same-job', ...summary('AUTHENTIC', 3) });
  });
  const result = await analyzeImage(null, 'png', AbortSignal.timeout(8000), { resumeId: 'same-job' });
  assert.equal(result.verdict, 'AUTHENTIC');
  assert.equal(requests.length, 2);
  assert.equal(requests[0][1], 'GET');
  assert.match(requests[0][0], /\/api\/media\/users\/same-job$/);
  assert.deepEqual(requests[0], requests[1]);
});

test('normalization handles pending, unavailable, suspicious and true endpoint values', () => {
  assert.equal(normalizeResult({ resultsSummary: null }), null);
  assert.equal(normalizeResult(summary('ANALYZING')), null);
  for (const verdict of ['MANIPULATED', 'AUTHENTIC', 'INCONCLUSIVE', 'SUSPICIOUS']) {
    for (const score of [null, 0, 0.8, 13.48, 100]) {
      assert.deepEqual(normalizeResult(summary(verdict, score)), { verdict, scorePercent: score, signals: [] });
    }
  }
  assert.equal(normalizeResult(summary('FAKE', 99)).verdict, 'MANIPULATED');
  for (const input of [summary('UNKNOWN', 5), summary('AUTHENTIC', -1), summary('FAKE', '80'),
    summary('AUTHENTIC', Infinity), summary('FAKE', 101), { mediaType: 'VIDEO', ...summary('FAKE', 100) }]) {
    assert.throws(() => normalizeResult(input), { status: 502 });
  }
  assert.throws(() => normalizeResult(summary('NOT_APPLICABLE')), { code: 'IMAGE_UNSUITABLE' });
  assert.throws(() => normalizeResult(summary('UNABLE_TO_EVALUATE')), { code: 'EVALUATION_FAILED' });
});

test('filters inapplicable rows, preserves missing values, and converts raw signal units once', () => {
  const signals = normalizeSignals([
    null, {}, { name: ['rd-invalid'] }, { name: 'arbitrary text' },
    { name: 'rd-skip', code: 'not_applicable' }, { name: 'rd-skip', status: 'NOT_APPLICABLE' },
    { name: 'rd-a', predictionNumber: 0.998, status: 'FAKE' },
    { name: 'rd-b', predictionNumber: 0 }, { name: 'rd-c', predictionNumber: null },
    { name: 'rd-d', predictionNumber: 300 }, { name: 'rd-e', predictionNumber: 1 },
    { name: 'rd-f', predictionNumber: 0.3, status: 'ANALYZING' },
  ]);
  assert.deepEqual(signals.map(s => s.scorePercent), [99.8, 0, null, null, 100, null]);
  assert.equal(signals[0].status, 'MANIPULATED');
});

test('media verdict stays separate from a conflicting model summary and missing scores', () => {
  const result = normalizeResult({ overallStatus: 'FAKE', ...summary('AUTHENTIC', 7), models: [
    { name: 'rd-elm-img', code: 'not_applicable' },
  ] });
  assert.equal(result.verdict, 'MANIPULATED');
  assert.equal(result.scorePercent, null);
  assert.equal(result.excludedSignals, 1);
  assert.deepEqual(result.modelSummary, { verdict: 'AUTHENTIC', scorePercent: 7 });
  assert.equal(evidenceFor(result).conflicting, true);
  assert.equal(normalizeResult({ overallStatus: 'ANALYZING', ...summary('FAKE', 89) }), null);
  assert.equal(normalizeResult({ overallStatus: 'AUTHENTIC' }).scorePercent, null);
});

test('only explicit documented reasons for unsuitable images reach the reader', () => {
  const unsuitable = message => ({ resultsSummary: { status: 'NOT_APPLICABLE',
    metadata: { reasons: [{ code: 'relevance', message }] } } });
  assert.throws(() => normalizeResult(unsuitable('no faces detected/faces too small')), /face large enough/);
  assert.throws(() => normalizeResult(unsuitable('no faces detected/faces too small')), error =>
    !/reality\s*defender/i.test(error.message));
  assert.throws(() => normalizeResult(unsuitable('arbitrary provider detail')), error =>
    error.status === 422 && !/face|arbitrary/.test(error.message));
});

test('only public check categories and safe text leave stored reports', () => {
  const snapshot = {
    verdict: 'AUTHENTIC', scorePercent: 7, detectionVersion: 'rd-image-v3', reportVersion: 'internal',
    fileInfo: { format: 'jpeg', width: 480, height: 320, frames: 1, exifPresent: false, source: 'internal' },
    modelSummary: { verdict: 'SUSPICIOUS', scorePercent: 55, id: 'rd-img-ensemble' },
    signals: ['rd-context-img', 'rd-oak-img', 'rd-full-elm-img', 'rd-experimental', 'rd-img-ensemble']
      .map(id => ({ id, status: 'AUTHENTIC', scorePercent: 1 })),
    reportStatus: 'generated',
    report: {
      summary: 'Reality Defender found no clear evidence of editing.',
      what_this_means: ['The model was rd-full-elm-img.'],
      recommended_action: 'Check the original source.',
    },
  };
  const response = scanResponse(snapshot);
  assert.equal(response.reportStatus, 'fallback');
  assert.match(response.report.summary, /no clear signs/);
  assert.deepEqual(response.signals.map(row => row.category), ['context', 'detail', 'scene', 'additional', 'combined']);
  assert.equal(response.signals[1].number, 3);
  assert.deepEqual(response.modelSummary, { verdict: 'SUSPICIOUS', scorePercent: 55 });
  assert.equal(response.fileInfo.width, 480);
  assert.doesNotMatch(JSON.stringify(response), /reality\s*defender|rd-|internal|elm|oak|detectionVersion|reportVersion/i);
  assert.equal(snapshot.reportStatus, 'generated');
  assert.equal(snapshot.signals[1].id, 'rd-oak-img');
});

test('older reports get image-specific actions at read time without changing the stored report or verdict', () => {
  for (const verdict of ['AUTHENTIC', 'MANIPULATED', 'SUSPICIOUS', 'INCONCLUSIVE']) {
    const saved = {
      verdict, scorePercent: null, signals: [], reportStatus: 'generated',
      report: { summary: 'Old summary', what_this_means: [], recommended_action: 'Compare the original caption.' },
    };
    const response = scanResponse(saved);
    assert.equal(response.verdict, verdict);
    assert.equal(response.reportStatus, 'fallback');
    assert.match(response.report.recommended_action, /original file/);
    assert.doesNotMatch(JSON.stringify(response), /caption/i);
    assert.match(saved.report.recommended_action, /caption/);
  }
});

test('signed upload targets are validated before sending any media', async t => {
  const base = 'https://api.prd.realitydefender.xyz';
  const invalid = [
    'https://unknown.invalid/image',
    'https://api.prd.realitydefender.xyz.invalid/api/files/image?signature=abc',
    'https://other.prd.realitydefender.xyz/api/files/image?signature=abc',
    'https://name@api.prd.realitydefender.xyz/api/files/image?signature=abc',
    'http://api.prd.realitydefender.xyz/api/files/image?signature=abc',
    base + ':8080/api/files/image?signature=abc',
    base + '/api/media/image?signature=abc',
    base + '/api/files/image',
  ];
  let signedUrl;
  const stub = t.mock.method(global, 'fetch', async () => Response.json({
    requestId: 'sample', response: { signedUrl },
  }));
  for (signedUrl of invalid) {
    await assert.rejects(analyzeImage(Buffer.from('test'), 'jpg', AbortSignal.timeout(3000)),
      { status: 502, code: 'DETECTION_UPLOAD_LINK' });
  }
  assert.equal(stub.mock.callCount(), invalid.length);
});

test('a signed file-service upload polls the same request until the media verdict arrives', async t => {
  const base = 'https://api.prd.realitydefender.xyz';
  const signedUrl = base + '/api/files/upload?signature=sample%2Bonly&expires=123';
  const replies = [
    Response.json({ requestId: 'sample', response: { signedUrl } }),
    new Response(''),
    Response.json({ requestId: 'sample', mediaType: 'IMAGE', overallStatus: 'ANALYZING', ...summary('ANALYZING') }),
    Response.json({ requestId: 'sample', mediaType: 'IMAGE', overallStatus: 'AUTHENTIC', ...summary('AUTHENTIC', 7) }),
  ];
  const stub = t.mock.method(global, 'fetch', async () => replies.shift());
  const file = Buffer.from('image');
  const result = await analyzeImage(file, 'jpg', AbortSignal.timeout(6000));
  const calls = stub.mock.calls.map(call => call.arguments);
  assert.deepEqual(calls.map(([url]) => String(url)), [
    base + '/api/files/aws-presigned', signedUrl, base + '/api/media/users/sample', base + '/api/media/users/sample',
  ]);
  assert.equal(calls[1][1].method, 'PUT');
  assert.equal(calls[1][1].body, file);
  assert.equal(new Headers(calls[1][1].headers).has('X-API-KEY'), false);
  assert.equal(calls[1][1].redirect, 'error');
  assert.equal(result.verdict, 'AUTHENTIC');
  assert.equal(result.scorePercent, 7);
});

test('provider access and upload errors have separate codes without disclosing provider data', async t => {
  const reject = () => new Response('private error details', { status: 403 });
  const replies = [
    reject(),
    Response.json({ requestId: 'sample', response: { signedUrl: 'https://bucket.s3.amazonaws.com/image?private=key' } }),
    reject(),
  ];
  t.mock.method(global, 'fetch', async () => replies.shift());
  for (const code of ['DETECTION_ACCESS_DENIED', 'DETECTION_UPLOAD_FAILED']) {
    await assert.rejects(analyzeImage(Buffer.from('image'), 'jpg', AbortSignal.timeout(3000)), error =>
      error.status === 502 && error.code === code && !/private|https:/.test(error.message));
  }
});

test('only plain, concise explanations consistent with available evidence are accepted', () => {
  const input = evidenceFor(normalizeResult(summary('AUTHENTIC', 0)));
  const good = {
    summary: 'The detector found no clear signs of manipulation.',
    what_this_means: ['There is no individual breakdown.'],
    recommended_action: 'Check the original source.',
  };
  assert.ok(validReport(good, input));
  for (const invalid of [
    { summary: {} }, { summary: 'This is genuine.' }, { extra: 'surprise' },
    { summary: 'No clear signs of editing. This is authentic.' },
    { summary: 'No clear signs of editing. Confidence is 94%.' },
    { summary: 'Reality Defender found no clear signs of editing.' },
    { what_this_means: ['The individual breakdown includes Cedar.'] },
    { what_this_means: ['There is an individual face swap.'] },
    { what_this_means: ['The individual signals disagree.'] },
    { what_this_means: ['The individual models saw matching pixels.'] },
    { what_this_means: ['An individual object was removed from the background.'] },
    { recommended_action: 'Visit https://example.com/source' },
    { recommended_action: 'Compare captions with the original copy.' },
    { recommended_action: 'This photo is trustworthy. Use the original file.' },
    { recommended_action: 'source '.repeat(100) },
  ]) assert.equal(validReport({ ...good, ...invalid }, input), false);
});

test('no explanation provider is required for a completed detection', async t => {
  const stub = t.mock.method(global, 'fetch', async () => { throw new Error('Unexpected network call'); });
  for (const status of ['AUTHENTIC', 'MANIPULATED', 'SUSPICIOUS', 'INCONCLUSIVE']) {
    const response = await generateScanReport(normalizeResult(summary(status)));
    assert.equal(response.reportStatus, 'fallback');
    assert.ok(response.report.recommended_action);
    assert.ok(response.report.what_this_means.some(text => text.includes('no overall score')));
  }
  assert.equal(stub.mock.callCount(), 0);
});
