const env = require('../config/env');
const { systemInstruction, responseJsonSchema } = require('../config/gemini.config');
const { publicSignals, unsuitableReportText } = require('../utils/scanSignals');

const templates = {
  MANIPULATED: [
    'The scan flagged this image as potentially altered or generated.',
    'This result cannot tell which part of the picture changed or whether the whole scene was generated.',
    'Hold off on sharing this as an original photo. Ask for the original file and compare the two images side by side at full size.',
  ],
  AUTHENTIC: [
    'The scan found no clear signs of manipulation.',
    'The scan cannot confirm who took the picture or when it was made.',
    'If accuracy matters, compare this image with the original file. Check whether the same details appear in both.',
  ],
  SUSPICIOUS: [
    'The scan found signs that need a closer look.',
    'There is too little evidence to confirm manipulation.',
    'Ask for the original file and compare the same areas in both images at full resolution before sharing.',
  ],
  INCONCLUSIVE: [
    'The scan could not reach a reliable conclusion.',
    'The available evidence leaves the origin of this image unresolved.',
    'Request the original file in its highest available resolution and scan that copy before relying on it.',
  ],
};

function evidenceFor({ verdict, scorePercent, signals = [], modelSummary }) {
  const rows = publicSignals(signals).filter(row => row.category !== 'combined');
  const statuses = new Set([verdict, modelSummary?.verdict, ...rows.map(row => row.status)]);
  return {
    verdict, overall_score_pct: scorePercent,
    ...(modelSummary && { model_summary_status: modelSummary.verdict }),
    conflicting: statuses.has('AUTHENTIC') && statuses.has('MANIPULATED'),
    signals: rows.map(row => ({ category: row.category, status: row.status, score_pct: row.scorePercent })),
  };
}

function fallback(result) {
  const [summary, limitation, recommended_action] = templates[result.verdict];
  const evidence = evidenceFor(result);
  const facts = [];
  if (evidence.conflicting) facts.push('The signals differ. An individual check can disagree with the overall result.');
  if (!evidence.signals.length) facts.push('Without an individual breakdown, we cannot tell which checks contributed to the verdict.');
  if (result.scorePercent === null) facts.push('The detector supplied no overall score.');
  if (facts.length < 2) facts.push(limitation);
  const contextFlagged = evidence.signals.some(row => row.category === 'context' && ['MANIPULATED', 'SUSPICIOUS'].includes(row.status));
  const action = contextFlagged
    ? 'Use a reverse image search to find an earlier copy. Compare the two images side by side for changes in framing or content.'
    : recommended_action;
  return { summary, what_this_means: facts, recommended_action: action };
}

function validReport(report, evidence) {
  if (!report || typeof report !== 'object' || Array.isArray(report) || Object.keys(report).length !== 3 || !Array.isArray(report.what_this_means) ||
      report.what_this_means.length < 1 || report.what_this_means.length > 2) return false;
  const parts = [report.summary, ...report.what_this_means, report.recommended_action];
  if (parts.some(value => typeof value !== 'string' || !value.trim() || value.length > 280)) return false;
  const text = parts.join(' ');
  if (unsuitableReportText(text)) return false;
  if (/\b(?:confidence|certain|conclusive proof|definitive|always|never|real|verified|proof|absolutely|perfectly|undoubtedly|edited by|definitively|conclusively)\b|\b(?:all|every) (?:model|signal)|\b(?:is|was) (?:an? )?(?:manipulated|authentic|altered|generated|synthetic)\b|[\u0000-\u001f]/i.test(text)) return false;
  if (text.split(/\s+/).length > 100 ||
      /[\d%<>]|https?:|definitely|certainly|guarantee|proven|confirmed|genuine|\bfake\b|face|texture|artifact|pixels?|lighting|metadata|swap|deepfake|photoshop|unanimous|missing (?:object|person|element|part)|\b(?:removed|inserted|cloned|background|foreground|shadow|blurred|hands?|fingers?|eyes?|mouth|teeth|watermark|exif|gps)\b|rd-/i.test(text)) return false;
  const anchors = {
    MANIPULATED: /flagged|potentially (altered|modified)|possible (manipulation|alteration)/i,
    AUTHENTIC: /no (?:clear |obvious |strong )?(?:signs|evidence|indication)|did not (?:find|detect)/i,
    SUSPICIOUS: /suspicious|closer look|further (review|investigation)/i,
    INCONCLUSIVE: /inconclusive|could not|unable to|insufficient/i,
  };
  if (!anchors[evidence.verdict].test(report.summary)) return false;
  if (evidence.verdict === 'AUTHENTIC' && /flagged|likely (manipulated|altered)/i.test(text)) return false;
  if (evidence.verdict === 'MANIPULATED' && /no (clear )?(signs|evidence)|authentic/i.test(text)) return false;
  if (['SUSPICIOUS', 'INCONCLUSIVE'].includes(evidence.verdict) &&
      /no (clear )?(signs|evidence)|authentic|likely (manipulated|altered)/i.test(text)) return false;
  if (evidence.conflicting !== /differ|disagree|mixed|conflict/i.test(text)) return false;
  if (!evidence.signals.length && !/breakdown|individual/i.test(text)) return false;
  return /\b(?:original|earlier copy|full resolution|full size)\b/i.test(report.recommended_action);
}

async function generateScanReport(result, signal) {
  if (env.geminiKey) {
    const evidence = evidenceFor(result);
    let stage = 'request';
    try {
      const url = 'https://generativelanguage.googleapis.com/v1beta/models/' +
        encodeURIComponent(env.geminiModel) + ':generateContent';
      const response = await fetch(url, {
        method: 'POST', redirect: 'error', signal,
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.geminiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents: [{ role: 'user', parts: [{ text: JSON.stringify(evidence) }] }],
          generationConfig: {
            maxOutputTokens: 2048, responseMimeType: 'application/json', responseJsonSchema,
            // The verdict is already fixed. This model only needs to explain the supplied scores.
            ...(env.geminiModel === 'gemini-3.8-flash' && { thinkingConfig: { thinkingLevel: 'LOW' } }),
          },
        }),
      });
      if (!response.ok) {
        stage = 'HTTP ' + response.status;
        await response.body?.cancel();
        throw new Error('Report unavailable');
      }
      stage = 'response';
      const candidate = (await response.json()).candidates?.[0];
      if (candidate?.finishReason !== 'STOP') throw new Error('Incomplete explanation');
      const text = candidate?.content?.parts?.filter(p => !p.thought).map(p => p.text).join('');
      const report = JSON.parse(text);
      if (validReport(report, evidence)) return { report, reportStatus: 'generated' };
      console.warn('Report failed the evidence checks. Using the local explanation.');
    } catch {
      // No raw provider response or API key in logs.
      console.warn('Report unavailable during', signal.aborted ? 'timeout' : stage, 'Using the local explanation.');
    }
  }
  return { report: fallback(result), reportStatus: 'fallback' };
}

module.exports = { generateScanReport, fallback, evidenceFor, validReport };
