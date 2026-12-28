// Keep provider IDs inside the detection pipeline, including for old snapshots.
// The source identifies broad groups, not a specific technique for each variant.
const variants = ['cedar', 'elm', 'oak', 'pine'];
const catalog = new Map([
  ['rd-img-ensemble', { category: 'combined' }],
  ['rd-context-img', { category: 'context' }],
  ...variants.map((name, i) => ['rd-' + name + '-img', { category: 'detail', number: i + 1 }]),
  ...variants.map((name, i) => ['rd-full-' + name + '-img', { category: 'scene', number: i + 1 }]),
]);

function publicSignals(signals = []) {
  let additional = 0;
  return signals.map(({ id, status, scorePercent }) => ({
    ...(catalog.get(id) ?? { category: 'additional', number: ++additional }),
    status, scorePercent,
  }));
}

// Apply the same limits to new explanations and text saved before this policy.
function unsuitableReportText(text) {
  const internalName = /reality[\s._-]*defender|\brd[-_][a-z0-9_-]+|\b(?:cedar|elm|oak|pine)\b/i;
  const unrelatedOrAbsolute = /\b(?:captions?|headlines?|social media posts?|trustworthy|trustable|safe to share|can be trusted)\b/i;
  return internalName.test(text) || unrelatedOrAbsolute.test(text);
}

module.exports = { publicSignals, unsuitableReportText };
