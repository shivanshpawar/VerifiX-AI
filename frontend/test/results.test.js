import { describe, expect, it } from 'vitest'
import { breakdown, modelScores, percent, scanFindings, fileObservation, trustAssessment } from '../src/lib/results'

const signal = (category, scorePercent, number) => ({ category, number, status: 'AUTHENTIC', scorePercent })
const combined = signal('combined', 99.8)
const context = signal('context', 7)
const models = [1, 2, 3, 4].flatMap(i => [signal('detail', 1, i), signal('scene', 1, i)])

describe('Image analysis chart', () => {
  it.each([
    [[combined], 99, 'MANIPULATED', 0],
    [[combined, context], 100, 'MANIPULATED', 1],
    [[...models, signal('context', 45), signal('combined', 7)], 7, 'AUTHENTIC', 9],
    [[], 0, 'AUTHENTIC', 0],
  ])('pins the overall result after the scored signals for case %#', (signals, scorePercent, verdict, count) => {
    const scores = modelScores({ signals, scorePercent, verdict })
    expect(scores).toHaveLength(count + 1)
    expect(breakdown(signals).scored).toBe(count)
    expect(scores.at(-1)).toMatchObject({ name: 'Final AI Verdict', score: scorePercent, status: verdict, overall: true })
  })

  it('keeps model order when scores and provider order change', () => {
    const rows = [...models, context, signal('unknown', 3)]
    const changed = [...rows].reverse().map(row => ({ ...row, scorePercent: 100 - row.scorePercent }))
    const names = signals => modelScores({ signals }).map(row => row.name)
    expect(names(changed)).toEqual(names(rows))
    expect(names(changed)[0]).toBe('Image Context')
    expect(names(changed).at(-1)).toBe('Additional Check')
  })

  it('preserves missing and zero values and never rounds tiny or near-certain scores to extremes', () => {
    const signals = [signal('detail', 0), signal('scene', null)]
    expect(breakdown(signals).rows).toHaveLength(2)
    expect(modelScores({ signals, scorePercent: null })).toHaveLength(1)
    expect([null, NaN, 0, 0.003, 99.8, 99.99, 100, 101].map(percent)).toEqual(
      ['Unavailable', 'Unavailable', '0%', '<0.1%', '99.8%', '>99.9%', '100%', 'Unavailable'])
  })
})

describe('reader explanations', () => {
  it('answers the trust question using the verdict and acknowledges missing or conflicting evidence', () => {
    const clean = { verdict: 'AUTHENTIC', scorePercent: 0, signals: [context] }
    expect(trustAssessment(clean)).toMatch(/Likely yes.*still miss edits/)
    expect(trustAssessment({ ...clean, signals: [{ status: 'SUSPICIOUS' }] })).toMatch(/Use caution/)
    expect(trustAssessment({ ...clean, modelSummary: { verdict: 'MANIPULATED' } })).toMatch(/Use caution/)
    expect(trustAssessment({ verdict: 'AUTHENTIC', scorePercent: null })).toMatch(/too little detail/)
    expect(trustAssessment({ verdict: 'MANIPULATED', scorePercent: 100 })).toMatch(/No.*unedited photo/)
    expect(trustAssessment({ verdict: 'SUSPICIOUS' })).toMatch(/Use caution/)
    for (const verdict of ['INCONCLUSIVE', 'UNAVAILABLE', undefined]) {
      expect(trustAssessment({ verdict })).toMatch(/enough evidence/)
    }
  })

  it('explains context, full image checks and the limits of each model', () => {
    const { rows } = breakdown([context, ...models])
    expect(rows[0].description).toMatch(/earlier copies online/)
    expect(rows.find(row => row.category === 'detail').description).toContain('textures')
    expect(rows.find(row => row.category === 'scene').description).toMatch(/background/)
    expect(new Set(rows.map(row => row.name)).size).toBe(rows.length)
  })

  it('uses status for findings and never guesses an edit from a high score', () => {
    const signals = [combined, signal('detail', 100), { ...context, status: 'MANIPULATED', scorePercent: null }]
    const lines = scanFindings({ signals, excludedSignals: 2 }).join(' ')
    expect(lines).toMatch(/Image Context flagged possible manipulation/)
    expect(lines).toMatch(/2 checks did not apply/)
    expect(lines).toMatch(/1 check has no score/)
    expect(lines).not.toMatch(/Detail Consistency flagged|face swap|fabricated|0%/)
  })

  it('distinguishes an absence of file metadata from an unknown file history', () => {
    const info = { width: 480, height: 270, frames: 1, format: 'jpeg', exifPresent: false }
    expect(fileObservation(info)).toContain('No EXIF metadata was found')
    expect(fileObservation({ ...info, exifPresent: true })).toContain('contains EXIF')
    expect(fileObservation(null)).toBeNull()
  })

  it('explains a low context score next to a high overall verdict in plain language', () => {
    const lines = scanFindings({ verdict: 'MANIPULATED', scorePercent: 99, signals: [combined, context] })
    expect(lines).toHaveLength(1)
    expect(lines[0]).toContain('Image Context (7%)')
    expect(lines[0]).toContain('cannot rule out an edit')
    const flagged = scanFindings({ verdict: 'MANIPULATED', signals: [{ ...context, status: 'MANIPULATED' }] })
    expect(flagged.join(' ')).toContain('earlier copies online')
    expect(flagged.join(' ')).not.toMatch(/found an earlier copy/i)
  })
})
