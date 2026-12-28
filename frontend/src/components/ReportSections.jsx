import { fileObservation, scanFindings, trustAssessment } from '../lib/results'

// Scan and saved reports share the evidence and wording, retaining their original card sizes.
export default function ReportSections({ result, saved = false }) {
  const report = result.report ?? {}
  const card = saved ? 'glass rounded-2xl p-6' : 'glass rounded-2xl p-4 border border-(--white)/10'
  const findings = scanFindings(result)
  const file = fileObservation(result.fileInfo)
  const limitations = Array.isArray(report.what_this_means) ? report.what_this_means : []

  return (
    <>
      <section className={card}>
        <h3 className="text-xs font-semibold text-(--gray)">Can I trust this image?</h3>
        <p className="mt-1 text-sm font-semibold text-(--white) leading-relaxed">{trustAssessment(result)}</p>
        {report.summary && <p className="mt-1 text-sm text-(--gray) leading-relaxed">{report.summary}</p>}
      </section>
      {(findings.length > 0 || limitations.length > 0 || file) && <section className={card}>
        <h3 className="text-xs font-semibold text-(--gray)">What this means</h3>
        <ul className="mt-2 space-y-2 text-sm leading-relaxed text-(--gray)">
          {findings.map(fact => <li key={fact}>{fact}</li>)}
          {limitations.map((line, i) => <li key={i}>{line}</li>)}
          {file && <li><strong className="text-(--white)/80">File check · </strong>{file}</li>}
        </ul>
      </section>}
      <section className={card}>
        <h3 className="text-xs font-semibold text-(--gray)">Recommended action</h3>
        <p className="mt-1 text-sm text-(--gray) leading-relaxed">{report.recommended_action || 'Scan the original image at full resolution before relying on it.'}</p>
      </section>
    </>
  )
}
