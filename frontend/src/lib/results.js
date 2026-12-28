export const hasScore = value => Number.isFinite(value) && value >= 0 && value <= 100

const formatter = new Intl.NumberFormat('en', { maximumFractionDigits: 1 })
export function percent(value) {
  if (!hasScore(value)) return 'Unavailable'
  if (value > 99.9 && value < 100) return '>99.9%'
  if (value > 0 && value < 0.1) return '<0.1%'
  return formatter.format(value) + '%'
}

const overallDescription = 'The overall estimate of manipulation or AI generation. The verdict can differ from individual checks.'
const checks = new Map([
  ['context', {
    name: 'Image Context',
    description: 'Looks for clues about how the picture has been used, such as earlier copies online. It cannot confirm who created the image or whether this is the original.',
  }],
  ['detail', {
    name: 'Detail Consistency',
    description: 'Looks for unusual patterns in fine details, such as textures or the way edges blend. These can be clues to editing or AI generation.',
  }],
  ['scene', {
    name: 'Whole Scene Check',
    description: 'Looks across the entire picture, including the background, for patterns that can appear when AI creates an image.',
  }],
  ['additional', {
    name: 'Additional Check',
    description: 'Checks for signs of editing or AI generation. This result does not specify which part of the image was examined.',
  }],
])

export function breakdown(signals = []) {
  const combined = signals.find(row => row.category === 'combined')
  const groups = []
  for (const [category, { name, description }] of checks) {
    const matches = signals.filter(row => {
      if (row.category === 'combined') return false
      return (checks.has(row.category) ? row.category : 'additional') === category
    })
    if (!matches.length) continue
    matches.sort((a, b) => (a.number ?? 0) - (b.number ?? 0))
    const items = matches.map(({ scorePercent, status, number }, i) => ({
      name: matches.length === 1 ? name : name + ' ' + (Number.isInteger(number) ? number : i + 1),
      category, description, scorePercent, status,
    }))
    groups.push({ name, description, items })
  }
  const rows = groups.flatMap(group => group.items)
  return { combined, groups, rows, scored: rows.filter(row => hasScore(row.scorePercent)).length }
}

export function modelScores(result, rows = breakdown(result.signals).rows) {
  const scores = rows.filter(row => hasScore(row.scorePercent)).map(row => ({
    name: row.name, description: row.description, status: row.status, score: row.scorePercent,
  }))
  if (hasScore(result.scorePercent)) {
    scores.push({ name: 'Final AI Verdict', score: result.scorePercent, status: result.verdict,
      overall: true, description: overallDescription })
  }
  return scores
}

export const reportLabels = {
  generated: 'AI explanation',
  fallback: 'Standard explanation',
  legacy: 'Earlier scan · standard explanation',
}

export const verdictColors = {
  AUTHENTIC: 'text-(--success)', MANIPULATED: 'text-(--danger)',
  SUSPICIOUS: 'text-(--warning)', INCONCLUSIVE: 'text-(--warning)',
}

export function barColorForStatus(status) {
  if (status === 'AUTHENTIC') return 'var(--success)'
  if (status === 'MANIPULATED') return 'var(--danger)'
  if (status === 'SUSPICIOUS' || status === 'INCONCLUSIVE') return 'var(--warning)'
  return 'var(--primary)'
}

// Keep the trust advice tied to the verdict, even when the explanation is unavailable.
export function trustAssessment({ verdict, signals = [], modelSummary, scorePercent }) {
  switch (verdict) {
    case 'MANIPULATED':
      return 'No. Don’t rely on this image as an unedited photo.'
    case 'AUTHENTIC': {
      const warnings = ['MANIPULATED', 'SUSPICIOUS']
      if (warnings.includes(modelSummary?.verdict) || signals.some(row => warnings.includes(row.status))) {
        return 'Use caution. Some checks raised concerns despite the overall result. Verify the original before relying on this image.'
      }
      if (!hasScore(scorePercent) && !signals.some(row => row.status === 'AUTHENTIC')) {
        return 'The scan found no clear signs of editing, but there is too little detail to judge how reliable that result is.'
      }
      return 'Likely yes, as an unedited image. The scan can still miss edits.'
    }
    case 'SUSPICIOUS':
      return 'Use caution. Check the original before trusting this image.'
    default:
      return 'There isn’t enough evidence to tell whether this image is trustworthy.'
  }
}

const list = new Intl.ListFormat('en')
function describeChecks(checks) {
  const labels = checks.slice(0, 3).map(row => hasScore(row.scorePercent)
    ? row.name + ' (' + percent(row.scorePercent) + ')' : row.name)
  const rest = checks.length - labels.length
  if (rest > 0) labels.push(rest + (rest === 1 ? ' other check' : ' other checks'))
  return list.format(labels)
}

// Only detector statuses decide which checks flagged something. A high raw score
// or a missing value must never create a finding on its own.
export function scanFindings(result) {
  const { rows, scored } = breakdown(result.signals)
  const flagged = rows.filter(row => row.status === 'MANIPULATED')
  const suspicious = rows.filter(row => row.status === 'SUSPICIOUS')
  const unflagged = rows.filter(row => row.status === 'AUTHENTIC')
  const facts = []
  if (flagged.length) {
    facts.push(describeChecks(flagged) + ' flagged possible manipulation. These checks cannot identify a particular missing or altered object.')
  }
  if (suspicious.length) {
    facts.push(describeChecks(suspicious) + ' returned a suspicious result that needs review.')
  }
  const context = rows.find(row => row.category === 'context')
  if (context && ['MANIPULATED', 'SUSPICIOUS'].includes(context.status)) {
    facts.push('Image Context looks at clues such as earlier copies online. An earlier version can help you spot changes to the crop or contents.')
  } else if (context?.status === 'AUTHENTIC' && result.verdict === 'MANIPULATED') {
    facts.push(describeChecks([context]) + ' found no clear concern about how the picture was used. That check alone cannot rule out an edit to the picture itself.')
  }
  if (unflagged.length && !flagged.length && !suspicious.length) {
    const highest = unflagged.filter(row => hasScore(row.scorePercent))
      .sort((a, b) => b.scorePercent - a.scorePercent)[0]
    if (unflagged.length > 1) {
      const peak = highest ? ' The highest score among them was ' + percent(highest.scorePercent) + ' from ' + highest.name + '.' : ''
      facts.push(unflagged.length + ' individual checks found no clear signs of manipulation.' + peak)
    } else if (unflagged[0] !== context) {
      facts.push(describeChecks(unflagged) + ' found no clear signs of manipulation in its check.')
    } else if (result.verdict !== 'MANIPULATED') {
      facts.push(describeChecks(unflagged) + ' found no clear concern about how the picture was used. It cannot confirm that this copy is the original.')
    }
  }
  if (rows.length && !flagged.length && !suspicious.length && !unflagged.length) {
    facts.push('None of the individual checks supplied a definite conclusion.')
  }
  if (result.modelSummary) {
    facts.push('The model summary and final verdict differ. The model score is listed separately under Score details.')
  }
  if (result.excludedSignals) {
    facts.push(result.excludedSignals + (result.excludedSignals === 1 ? ' check did' : ' checks did') +
      ' not apply to this image.')
  }
  const missing = rows.length - scored
  if (missing) facts.push(missing + (missing === 1 ? ' check has' : ' checks have') + ' no score. The chart leaves those values out.')
  return facts
}

export function fileObservation(info) {
  if (!info) return null
  const size = info.format.toUpperCase() + ' · ' + info.width + ' × ' + info.height + ' pixels'
  const frames = info.frames > 1 ? ' · ' + info.frames + ' frames' : ''
  const metadata = info.exifPresent
    ? 'The file contains EXIF metadata, which can include camera settings and dates. These details can be changed and cannot prove the source.'
    : 'No EXIF metadata was found in this copy. Sharing apps can remove camera and date information, so this alone is no sign of editing.'
  return size + frames + '. ' + metadata
}
