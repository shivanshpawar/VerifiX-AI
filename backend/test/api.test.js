const { before, after, test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { createServer } = require('node:net');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const mongoose = require('mongoose');
const sharp = require('sharp');
const { MongoMemoryServer } = require('mongodb-memory-server-core');
const request = require('supertest');

const origin = 'http://localhost:5173';
const auth = '/api/v1/auth';
const history = '/api/v1/history';
const scan = '/api/v1/scan';
const account = {
  email: 'Example@example.com', password: 'a test password',
  fullName: { firstName: 'Ada', lastName: 'Test' },
};
const credentials = { email: account.email.toLowerCase(), password: account.password };
const createImage = (color, format = 'png') => sharp({
  create: { width: 12, height: 8, channels: 3, background: color },
}).toFormat(format).toBuffer();

let database, app, member, other, png, savedId, ImageAnalysis, UserScan, drainScans;
let mode = 'normal';
const calls = [];
const originalFetch = global.fetch;
const signedFileUrl = 'https://api.prd.realitydefender.xyz/api/files/upload?signature=test-only';
function assertPublicResult(body) {
  assert.doesNotMatch(JSON.stringify(body), /reality[\s.-]*defender|\brd-|detectionVersion|reportVersion|aiRawResponse|pendingDetection|request-one/i);
  for (const signal of body.signals) {
    assert.ok(['context', 'combined', 'detail', 'scene', 'additional'].includes(signal.category));
    assert.equal(signal.id, undefined);
  }
}
const rdResult = {
  resultsSummary: { status: 'FAKE', metadata: { finalScore: 99 } },
  models: [
    { name: 'rd-img-ensemble', status: 'FAKE', predictionNumber: 0.998 },
    { name: 'rd-context-img', status: 'AUTHENTIC', predictionNumber: 0.07 },
    { name: 'rd-elm-img', status: 'NOT_APPLICABLE', predictionNumber: 0 },
  ],
};

async function provider(url, options) {
  const target = String(url);
  calls.push({ target, ...options });
  if (target.endsWith('/api/files/aws-presigned')) {
    if (mode === 'reject') return new Response('provider error', { status: 503 });
    if (mode === 'timeout') await delay(3000, undefined, { signal: options.signal });
    return Response.json({ requestId: 'request-one', response: {
      signedUrl: JSON.parse(options.body).fileName.endsWith('.png')
        ? signedFileUrl : 'https://upload.s3.us-east-1.amazonaws.com/image',
    } });
  }
  if (target === signedFileUrl || target.startsWith('https://upload.s3.')) return new Response('');
  if (target.endsWith('/api/media/users/request-one')) {
    if (mode === 'pending') return Response.json({ overallStatus: 'ANALYZING', resultsSummary: null });
    await delay(80);
    return Response.json(rdResult);
  }
  if (target.includes('generativelanguage.googleapis.com')) {
    if (mode === 'malformed') return Response.json({ candidates: [] });
    if (mode === 'slowReport') await delay(3000, undefined, { signal: options.signal });
    const report = {
      summary: 'This scan flagged possible manipulation.',
      what_this_means: ['The signals differ and the origin remains uncertain.'],
      recommended_action: 'Ask the publisher for the original file.',
    };
    return Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(report) }] } }] });
  }
  throw new Error('Unexpected test request');
}

before(async () => {
  database = await MongoMemoryServer.create({ binary: { version: '8.2.11' } });
  Object.assign(process.env, {
    NODE_ENV: 'test', MONGO_URI: database.getUri('verifix_test'), JWT_SECRET: 'test-only-'.repeat(6),
    REALITY_DEFENDER_API_KEY: 'test-rd', GEMINI_API_KEY: 'test-gemini', GEMINI_MODEL: 'gemini-3.8-flash', FRONTEND_ORIGINS: origin,
    TRUST_PROXY_HOPS: '0', COOKIE_SECURE: 'false', COOKIE_SAME_SITE: 'lax', MAX_CONCURRENT_SCANS: '4',
    DETECTION_TIMEOUT_MS: '2000', REPORT_TIMEOUT_MS: '500', DAILY_ACCOUNT_SCANS: '25', DAILY_PROVIDER_SCANS: '50',
  });
  global.fetch = provider;
  app = require('../src/app');
  ({ drainScans } = require('../src/controllers/scan.controller'));
  ImageAnalysis = require('../src/models/imageAnalysis.model');
  UserScan = require('../src/models/userScan.model');
  assert.equal((await request(app).get('/health/ready')).status, 503);
  const { connectDB, initializeModels } = require('../src/config/db');
  await connectDB();
  await initializeModels();
  member = request.agent(app).set('Origin', origin);
  other = request.agent(app).set('Origin', origin);
  png = await createImage('navy');
});

after(async () => {
  await drainScans?.();
  global.fetch = originalFetch;
  await mongoose.disconnect();
  await database?.stop();
});

test('readiness, origin policy, protected routes and JSON errors', async () => {
  await request(app).get('/health/live').expect(200);
  await request(app).get('/health/ready').expect(200);
  await request(app).get(history).set('Origin', 'https://untrusted.example').expect(403);
  await request(app).get(history).expect(401);
  await request(app).post(scan + '/image').expect(401);
  await request(app).get('/missing').expect(404).expect('Content-Type', /json/);
  const malformed = await request(app).post(auth + '/login').type('json').send('{').expect(400);
  assert.ok(malformed.body.requestId);
  assert.equal(malformed.body.stack, undefined);
  await request(app).post(auth + '/register').send({ ...account, password: 'short' }).expect(400);
  await request(app).post(auth + '/register').send({ ...account, password: '🖼'.repeat(19) }).expect(400);
  await request(app).post(auth + '/login').send({ ...credentials, email: {} }).expect(400);
});

test('browser preflight permits a scan receipt only on an allowed origin', async () => {
  const preflight = site => request(app).options(scan + '/image?async=1')
    .set('Origin', site).set('Access-Control-Request-Method', 'POST')
    .set('Access-Control-Request-Headers', 'x-scan-id,x-verifix');
  await preflight(origin).expect(204).expect('Access-Control-Allow-Headers', /X-Scan-Id/i);
  await preflight('https://untrusted.example').expect(403);
});

test('cookie sessions, uniform login failures, duplicate email and logout revocation', async () => {
  await member.get(auth + '/session').expect(200, { user: null });
  await member.get(auth + '/me').expect(401);
  const registration = await member.post(auth + '/register').set('X-Session-Mode', 'auto').send(account).expect(201);
  assert.equal(registration.body.token, undefined);
  assert.equal(registration.body.user.email, credentials.email);
  const probe = await member.get(auth + '/session').expect(200);
  assert.equal(probe.body.user.userId, registration.body.user.userId);
  assert.ok(probe.body.sessionRemainingMs > 0);
  assert.equal(registration.body.user.password, undefined);
  assert.match(registration.headers['set-cookie'][0], /HttpOnly/);
  const oldCookie = registration.headers['set-cookie'][0].split(';')[0];
  await request(app).post(auth + '/logout').set('Cookie', oldCookie).expect(403);
  const current = await member.get(auth + '/me').expect(200);
  assert.ok(current.body.sessionRemainingMs > 0);
  assert.equal(current.body.token, undefined);
  await member.post(auth + '/logout').expect(204);
  await member.get(auth + '/session').expect(200, { user: null });
  await request(app).get(auth + '/me').set('Cookie', oldCookie).expect(401);
  const wrong = await other.post(auth + '/login').send({ ...credentials, password: 'wrong' }).expect(401);
  const absent = await other.post(auth + '/login').send({ ...credentials, email: 'missing@example.com' }).expect(401);
  assert.equal(wrong.body.message, absent.body.message);
  await other.post(auth + '/register').send(account).expect(409);
  await member.post(auth + '/login').send(credentials).expect(200);
  await other.post(auth + '/register').send({ ...account, email: 'other@example.com' }).expect(201);
});

test('a cookie-blocked tab gets only a short-lived bearer and can revoke it', async () => {
  const res = await request(app).post(auth + '/login').set('X-Session-Mode', 'auto').send(credentials).expect(200);
  assert.equal(res.headers['set-cookie'], undefined);
  const token = res.body.token;
  const payload = require('jsonwebtoken').decode(token);
  assert.ok(payload.exp - payload.iat <= 3600);
  const bearer = 'Bearer ' + token;
  const current = await request(app).get(auth + '/me').set('Authorization', bearer).expect(200);
  assert.ok(current.body.sessionRemainingMs > 0 && current.body.sessionRemainingMs <= 3600000);
  assert.ok(Math.abs(Date.now() + current.body.sessionRemainingMs - payload.exp * 1000) < 1000);
  await request(app).post(auth + '/logout').set('Authorization', bearer).expect(204);
  await request(app).get(auth + '/me').set('Authorization', bearer).expect(401);
});

test('disconnected service yields 503 without invalidating sessions', async () => {
  app.locals.draining = true;
  try {
    await member.get('/health/ready').expect(503);
    await member.get(auth + '/me').expect(503);
  } finally { app.locals.draining = false; }
  await member.get(auth + '/me').expect(200);
});

test('rejects mislabeled and invalid files, excess fields, invalid IDs and page values before processing', async () => {
  const count = calls.length;
  await member.post(scan + '/image').attach('image', png, 'mismatch.jpg').expect(415);
  await member.post(scan + '/image').attach('image', Buffer.from('bad image'), 'bad.png').expect(415);
  await member.post(scan + '/image').attach('image', Buffer.alloc(0), 'empty.png').expect(415);
  await member.post(scan + '/image').field('title', 'a'.repeat(101)).attach('image', png, 'file.png').expect(400);
  await member.post(scan + '/image').field('other', 'field').attach('image', png, 'file.png').expect(400);
  await member.post(scan + '/image').attach('image', Buffer.alloc(10485761), 'big.png').expect(413);
  await member.get(history + '?page=-2').expect(400);
  await member.get(history + '?limit=51').expect(400);
  await member.get(history + '?limit=5&limit=6').expect(400);
  await member.get(history + '/invalid').expect(400);
  await member.delete(history + '/invalid').expect(400);
  assert.equal(calls.length, count);
});

test('concurrent duplicate files share a detection and get independent private history', async () => {
  const start = calls.length;
  const upload = agent => agent.post(scan + '/image').field('title', 'Personal title').attach('image', png, 'private.png');
  const [first, second] = await Promise.all([upload(member), upload(other)]);
  assert.equal(first.status, 200, first.text);
  assert.equal(second.status, 200, second.text);
  assert.notEqual(first.body.scanId, second.body.scanId);
  savedId = first.body.scanId;
  assert.equal(first.body.verdict, 'MANIPULATED');
  assert.equal(first.body.scorePercent, 99);
  assert.deepEqual(first.body.fileInfo, { format: 'png', width: 12, height: 8, frames: 1, exifPresent: false });
  assert.equal(first.body.excludedSignals, 1);
  assert.equal(first.body.signals.length, 2);
  assertPublicResult(first.body);
  assertPublicResult(second.body);
  assert.deepEqual(first.body.signals.map(row => row.category).sort(), ['combined', 'context']);
  assert.equal(first.body.reportStatus, 'generated');
  assert.equal(first.body.source, undefined);
  assert.equal(first.body.imageHash, undefined);
  const cached = await upload(member).expect(200);
  assertPublicResult(cached.body);
  assert.deepEqual(cached.body.report, first.body.report);
  assert.deepEqual(cached.body.signals, first.body.signals);
  assert.equal(calls.length, start + 4);
  const [ticket, put, get, gemini] = calls.slice(start);
  assert.equal(ticket.headers['X-API-KEY'], 'test-rd');
  assert.equal(get.headers['X-API-KEY'], 'test-rd');
  assert.equal(put.target, signedFileUrl);
  assert.equal(put.redirect, 'error');
  assert.equal(put.headers['X-API-KEY'], undefined);
  assert.ok(png.equals(put.body));
  assert.equal(put.method, 'PUT');
  assert.equal(gemini.headers['x-goog-api-key'], 'test-gemini');
  const input = JSON.parse(gemini.body);
  assert.ok(input.systemInstruction.parts[0].text);
  assert.equal(input.generationConfig.responseMimeType, 'application/json');
  assert.equal(input.generationConfig.thinkingConfig.thinkingLevel, 'LOW');
  const evidence = JSON.parse(input.contents[0].parts[0].text);
  assert.equal(evidence.conflicting, true);
  assert.equal(evidence.fileInfo, undefined);
  assert.doesNotMatch(input.contents[0].parts[0].text, /exif|width|height|fileInfo/);
  assert.equal(evidence.signals.length, 1);
  assert.equal(evidence.signals[0].category, 'context');
  assert.doesNotMatch(gemini.body, /rd-|reality[\s.-]*defender/i);
  assert.doesNotMatch(gemini.body, /Personal title|private.png|@example.com|rd-img-ensemble/);
  await other.get(history + '/' + savedId).expect(404);
  await other.delete(history + '/' + savedId).expect(404);
  const list = await member.get(history + '?limit=1&page=999').expect(200);
  assert.equal(list.body.page, 2);
  assert.equal(list.body.data[0].report, undefined);
  const dashboard = await member.get('/api/v1/dashboard').expect(200);
  assert.deepEqual(dashboard.body.stats, { totalScans: 2, uniqueImages: 1, authentic: 0, manipulated: 2, needsReview: 0 });
  assert.equal(dashboard.body.recentActivity[0].scorePercent, 99);
  const entry = await member.get(history + '/' + savedId).expect(200);
  assertPublicResult(entry.body);
  assert.deepEqual(entry.body.report, first.body.report);
  assert.deepEqual(entry.body.signals, first.body.signals);
  assert.deepEqual(entry.body.fileInfo, first.body.fileInfo);
  assert.equal(entry.body.excludedSignals, 1);
  assert.equal(entry.body.imageHash, undefined);
});

test('history snapshot survives cache expiration, last-page deletion clamps the next read', async () => {
  const cached = await ImageAnalysis.findOne({ 'result.scorePercent': 99 });
  await ImageAnalysis.deleteOne({ _id: cached._id });
  await member.get(history + '/' + savedId).expect(200);
  await member.delete(history + '/' + savedId).expect(204);
  await member.get(history + '/' + savedId).expect(404);
  const list = await member.get(history + '?limit=1&page=2').expect(200);
  assert.equal(list.body.page, 1);
});

test('older linked scans remain readable without exposing vendor responses', async () => {
  const user = (await member.get(auth + '/me')).body.user.userId;
  const old = await ImageAnalysis.create({
    imageHash: 'legacy', verdict: 'AUTHENTIC', confidencePercent: 7,
    aiRawResponse: { models: [{ name: 'rd-elm-img', score: 0.01, status: 'AUTHENTIC' }] },
  });
  const entry = await UserScan.create({ user, analysis: old._id, imageHash: 'legacy' });
  const { body } = await member.get(history + '/' + entry.id).expect(200);
  assert.equal(body.reportStatus, 'legacy');
  assertPublicResult(body);
  assert.equal(body.signals[0].category, 'detail');
  assert.equal(body.signals[0].scorePercent, 1);
  assert.equal(body.aiRawResponse, undefined);
  const dashboard = await member.get('/api/v1/dashboard').expect(200);
  assert.equal(dashboard.body.stats.authentic, 1);
  assert.equal(dashboard.body.stats.manipulated, 1);
  assert.equal(dashboard.body.stats.totalScans, 2);
});

test('history uses the compound index for deterministic newest-first reads', async () => {
  const user = (await member.get(auth + '/me')).body.user.userId;
  const plan = await UserScan.find({ user }).sort({ scannedAt: -1, _id: -1 }).limit(9)
    .explain('executionStats');
  assert.match(JSON.stringify(plan.queryPlanner.winningPlan), /user_1_scannedAt_-1__id_-1/);
  assert.equal(plan.executionStats.nReturned, 2);
});

test('uppercase filenames are canonicalized and EXIF contents stay out of the response', async () => {
  const buffer = await sharp(png).withExif({ IFD0: { Artist: 'Private camera owner' } }).jpeg().toBuffer();
  const start = calls.length;
  const response = await member.post(scan + '/image').attach('image', buffer, 'PHOTO.JPG').expect(200);
  assert.match(JSON.parse(calls[start].body).fileName, /\.jpg$/);
  assert.equal(response.body.fileInfo.exifPresent, true);
  assert.doesNotMatch(response.text, /Private camera owner/);
  assert.doesNotMatch(calls[start + 3].body, /Private camera owner/);
});

test('guest failures release the reservation, valid maximum size succeeds and retries are blocked', async () => {
  mode = 'reject';
  await request(app).post(scan + '/guest/image').attach('image', png, 'file.png').expect(502);
  const failed = await request(app).post(scan + '/guest/image?async=1').attach('image', png, 'file.png').expect(202);
  await drainScans();
  const failure = await request(app).get(scan + '/guest/status/' + failed.body.jobId).expect(502);
  assert.equal(failure.headers['set-cookie'], undefined);
  assert.doesNotMatch(failure.text, /provider error|request-one/);
  mode = 'normal';
  const maxSize = Buffer.concat([png, Buffer.alloc(10485760 - png.length)]);
  const receipt = await request(app).post(scan + '/guest/image?async=1').attach('image', maxSize, 'file.png').expect(202);
  const path = scan + '/guest/status/' + receipt.body.jobId;
  await drainScans();
  await member.get(scan + '/status/' + receipt.body.jobId).expect(404);
  const successful = await request(app).get(path).expect(200);
  assert.match(successful.headers['set-cookie'][0], /guest_scan_used=1/);
  assert.deepEqual((await request(app).get(path).expect(200)).body, successful.body);
  assert.equal(successful.body.guest, true);
  assertPublicResult(successful.body);
  assert.equal(successful.body.scanId, undefined);
  const start = calls.length;
  await request(app).post(scan + '/guest/image').attach('image', png, 'file.png').expect(403);
  assert.equal(calls.length, start);
});

test('malformed or timed out explanations keep the detection and reuse the fallback', async () => {
  for (const scenario of ['malformed', 'slowReport']) {
    mode = scenario;
    const buffer = await createImage(scenario === 'malformed' ? 'green' : 'red', 'webp');
    const upload = () => member.post(scan + '/image').attach('image', buffer, 'image.webp');
    const response = await upload().expect(200);
    assert.equal(response.body.reportStatus, 'fallback');
    assert.match(response.body.report.summary, /flagged/);
    const count = calls.length;
    await upload().expect(200);
    assert.equal(calls.length, count);
  }
  mode = 'normal';
});

test('stale fallback retries only the report without rewriting the saved result', async () => {
  mode = 'malformed';
  const gif = await createImage('purple', 'gif');
  const upload = () => member.post(scan + '/image').attach('image', gif, 'frame.gif');
  const first = await upload().expect(200);
  assert.equal(first.body.reportStatus, 'fallback');
  const { generateImageHash } = require('../src/utils/hash.util');
  const { detectionVersion } = require('../src/config/realityDefender.config');
  await ImageAnalysis.updateOne({ imageHash: detectionVersion + ':' + generateImageHash(gif) },
    { $set: { retryAfter: new Date(0) } });
  const count = calls.length;
  mode = 'normal';
  const second = await upload().expect(200);
  assert.equal(second.body.reportStatus, 'generated');
  assert.equal(calls.length, count + 1);
  assert.match(calls.at(-1).target, /generateContent/);
  const saved = await member.get(history + '/' + first.body.scanId).expect(200);
  assert.equal(saved.body.reportStatus, 'fallback');
});

test('detector timeout returns a safe retryable error and releases work', async () => {
  mode = 'timeout';
  const jpeg = await createImage('yellow', 'jpeg');
  const upload = () => member.post(scan + '/image').attach('image', jpeg, 'image.jpg');
  await upload().expect(504);
  mode = 'normal';
  await upload().expect(200);
});

test('quota and guest reservations arbitrate concurrent requests', async () => {
  const { takeQuota, reserveGuest } = require('../src/services/limits.service');
  const parallel = async fn => (await Promise.allSettled([fn(), fn()])).map(r => r.reason?.status ?? 200).sort();
  assert.deepEqual(await parallel(() => takeQuota('test-quota', 1)), [200, 429]);
  assert.deepEqual(await parallel(() => reserveGuest('same-network')), [200, 409]);
});

test('a slow member scan can resume an accepted upload and save exactly one report', async () => {
  const image = await createImage('teal');
  const upload = id => member.post(scan + '/image?async=1').set('X-Scan-Id', id).attach('image', image, 'file.png');
  const start = calls.length;
  const initialCount = await UserScan.countDocuments();
  mode = 'pending';
  try {
    const jobId = randomUUID();
    const first = await upload(jobId).expect(202).expect('Retry-After', '3');
    assert.deepEqual(first.body, { jobId });
    const path = scan + '/status/' + jobId;
    await member.get(path).expect(202);
    await other.get(path).expect(404);
    await request(app).get(path).expect(401);
    await request(app).get(scan + '/guest/status/' + first.body.jobId).expect(404);
    await drainScans();
    const failure = await member.get(path).expect(504);
    assert.equal(failure.body.code, 'DETECTION_TIMEOUT');
    assert.equal(await UserScan.countDocuments(), initialCount);
  } finally {
    mode = 'normal';
  }

  const second = await upload(randomUUID()).expect(202);
  const path = scan + '/status/' + second.body.jobId;
  await drainScans();
  const { body } = await member.get(path).expect(200);
  assertPublicResult(body);
  assert.ok(body.scanId);
  await upload(second.body.jobId).expect(409);
  assert.deepEqual((await member.get(path).expect(200)).body, body);
  assert.equal(await UserScan.countDocuments(), initialCount + 1);
  assert.equal(calls.slice(start).filter(c => c.method === 'PUT').length, 1);
  assert.equal(calls.slice(start).filter(c => c.target.endsWith('/aws-presigned')).length, 1);
  await member.delete(history + '/' + body.scanId).expect(204);
  await member.get(path).expect(404);
});

test('abandoned jobs are retryable and expired receipts cannot be read before TTL cleanup', async () => {
  const ScanJob = require('../src/models/scanJob.model');
  const user = (await member.get(auth + '/me')).body.user.userId;
  const id = randomUUID();
  const path = scan + '/status/' + id;
  await ScanJob.create({
    _id: id, owner: 'member:' + user, deadline: new Date(0), expiresAt: new Date(Date.now() + 60000),
  });
  const lost = await member.get(path).expect(503);
  assert.equal(lost.body.code, 'SCAN_INTERRUPTED');
  await ScanJob.updateOne({ _id: id }, { expiresAt: new Date(0) });
  await member.get(path).expect(404);
});

test('production entry point starts outside the backend folder, serves secure sessions and reports a busy port', { timeout: 30000 }, async t => {
  const probe = createServer().listen(0, '0.0.0.0');
  await once(probe, 'listening');
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  const site = 'https://verifix.example.com';
  const env = {
    ...process.env, NODE_ENV: 'production', PORT: String(port), FRONTEND_ORIGINS: site,
    COOKIE_SECURE: 'true', COOKIE_SAME_SITE: 'none', TRUST_PROXY_HOPS: '1',
    MONGO_URI: database.getUri('verifix_production_test'), JWT_SECRET: randomUUID() + randomUUID(),
    REALITY_DEFENDER_API_KEY: 'test-only', GEMINI_API_KEY: '',
  };
  function launch() {
    const child = spawn(process.execPath, [require.resolve('../server')], {
      env, cwd: path.resolve(__dirname, '../..'), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    child.stdout.on('data', chunk => { output += chunk; });
    child.stderr.on('data', chunk => { output += chunk; });
    const closed = once(child, 'close');
    t.after(async () => {
      if (child.exitCode === null && !child.signalCode) child.kill();
      await closed;
    });
    return { child, closed, output: () => output };
  }

  const running = launch();
  await Promise.race([
    once(running.child.stdout, 'data'),
    running.closed.then(() => { throw new Error('Production server exited before listening'); }),
  ]);
  assert.match(running.output(), /API listening on port/);
  const prod = request('http://127.0.0.1:' + port);
  await prod.get('/health/ready').expect(200, { ready: true });
  const guest = await prod.get(auth + '/session').set('Origin', site).expect(200, { user: null });
  assert.equal(guest.headers['access-control-allow-origin'], site);
  for (const flag of ['HttpOnly', 'Secure', 'SameSite=None', 'Partitioned']) {
    assert.ok(guest.headers['set-cookie'][0].includes(flag));
  }
  await prod.get(auth + '/me').set('Origin', site).expect(401);
  await prod.get(history).set('Origin', origin).expect(403);
  const duplicate = launch();
  const [code] = await duplicate.closed;
  assert.equal(code, 1);
  assert.match(duplicate.output(), /already in use/);
  assert.doesNotMatch(duplicate.output(), /API listening|mongodb:\/\//);
  await prod.get('/health/ready').expect(200);
});

test('database startup retries a temporary network failure but stops on bad credentials', async t => {
  const { connectDB, databaseHint } = require('../src/config/db');
  let attempts = 0;
  const mocked = t.mock.method(mongoose, 'connect', async () => {
    if (++attempts === 1) throw Object.assign(new Error('private host'), { code: 'EAI_AGAIN' });
  });
  await connectDB();
  assert.equal(attempts, 2);
  const denied = Object.assign(new Error('private password'), { code: 18 });
  mocked.mock.mockImplementation(async () => { throw denied; });
  await assert.rejects(connectDB(), { code: 18 });
  assert.equal(mocked.mock.callCount(), 3);
  assert.doesNotMatch(databaseHint(denied), /private password/);
});
