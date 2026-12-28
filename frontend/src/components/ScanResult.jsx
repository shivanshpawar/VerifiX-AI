import {
    BarChart,
    CartesianGrid,
    Tooltip,
    XAxis,
    YAxis,
} from 'recharts'
import { barColorForStatus, breakdown, percent, modelScores, reportLabels, verdictColors } from '../lib/results'
import ReportSections from './ReportSections'
import ChartFrame, { ScoreBars } from './ChartFrame'

// Keep multi-word labels together when Recharts measures a narrow category.
function ModelLabel({ x, y, payload }) {
    return (
        <text x={x} y={y} transform={'rotate(-90 ' + x + ' ' + y + ')'}
            textAnchor="end" dominantBaseline="central" fontSize={10} fill="rgba(255,255,255,0.65)">
            {payload.value}
        </text>
    )
}

export function ModelChart({ result }) {
    const { rows, scored, combined, groups } = breakdown(result.signals)
    const modelChartData = modelScores(result, rows)
    return (
        <div className="glass rounded-2xl p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <div className="text-sm font-semibold text-(--white)">Multi-Model Scores</div>
                    <div className="mt-1 text-xs text-(--gray)">
                        {result.scorePercent == null ? 'Overall score unavailable' : 'Final AI Verdict · ' + percent(result.scorePercent) + ' manipulation likelihood · last bar'}
                    </div>
                </div>
                <div className="text-xs text-(--gray)">{scored} scored {scored === 1 ? 'signal' : 'signals'}</div>
            </div>

            {!scored && <p className="mt-4 text-sm text-(--gray)">No individual scores were supplied for this scan.</p>}
            {modelChartData.length ? (
                <div className="overflow-x-auto">
                    <ChartFrame className="mt-10 h-[min(420px,55vh)] w-full min-h-70"
                        style={{ minWidth: 30 + modelChartData.length * 22 }}>
                        <BarChart
                            data={modelChartData} accessibilityLayer
                            margin={{ top: 20, right: 0, left: -30, bottom: 70 }}
                        >
                            <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
                            <XAxis
                                dataKey="name"
                                type="category"
                                tick={<ModelLabel />}
                                axisLine={{ stroke: 'rgba(255,255,255,0.10)' }}
                                tickLine={{ stroke: 'rgba(255,255,255,0.10)' }}
                                interval={0}
                                height={50}
                            />
                            <YAxis
                                type="number"
                                domain={[0, 100]}
                                tick={{ fill: 'rgba(255,255,255,0.55)', fontSize: 10 }}
                                axisLine={{ stroke: 'rgba(255,255,255,0.10)' }}
                                tickLine={{ stroke: 'rgba(255,255,255,0.10)' }}
                                label={{
                                    value: 'Score (%)',
                                    angle: -90,
                                    position: 'insideLeft',
                                    fill: 'rgba(255,255,255,0.45)',
                                    fontSize: 10,
                                }}
                            />
                            <Tooltip
                                cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                                content={({ active, payload }) => {
                                    if (!active || !payload?.length) return null
                                    const p = payload[0].payload
                                    const signal = barColorForStatus(p.status)
                                    const v = percent(p.score)
                                    return (
                                        <div
                                            className="rounded-xl px-3 py-2.5 shadow-2xl backdrop-blur-md max-w-[min(16.25rem,55vw)] wrap-anywhere"
                                            style={{ background: 'rgba(8, 10, 16, 0.90)', border: '1px solid rgba(255,255,255,0.2)',}}
                                        >
                                            <div className="text-[10px] uppercase font-bold tracking-wider mb-1" style={{ color: signal }}>
                                                {p.overall ? 'Manipulation likelihood' : 'Signal'}
                                            </div>
                                            <div className="text-sm font-semibold text-(--white) leading-snug">
                                                {p.name}
                                            </div>
                                            <div className="text-2xl font-black tabular-nums mt-1" style={{ color: signal }}>
                                                {v}
                                            </div>
                                            <p className="text-xs mt-2 leading-snug text-(--white)/80">{p.description}</p>
                                            {p.status && (
                                                <div className="text-xs text-(--white)/80 mt-1 border-t border-(--white)/10 pt-1">
                                                    {p.status}
                                                </div>
                                            )}
                                        </div>
                                    )
                                }}
                            />
                            <ScoreBars isAnimationActive={false} />
                        </BarChart>
                    </ChartFrame>
                </div>
            ) : (
                <p className="mt-4 text-sm text-(--gray)">Score unavailable.</p>
            )}
            <details className="mt-4 text-xs text-(--gray)">
                <summary className="cursor-pointer">Score details and what each check examines</summary>
                <p className="mt-3 leading-relaxed">The available checks vary by image. Only checks with a score get a bar. Numbers distinguish separate checks that look for similar clues.</p>
                <ul className="mt-2 divide-y divide-(--white)/10">
                    {groups.map(group => (
                        <li key={group.name} className="py-3">
                            {group.items.map(row => (
                                <div key={row.name} className="font-semibold leading-relaxed text-(--white)">
                                    {row.name} · {percent(row.scorePercent)} · {row.status}
                                </div>
                            ))}
                            <p className="mt-1 leading-relaxed">{group.description}</p>
                        </li>
                    ))}
                </ul>
                <p className="font-semibold text-(--white)">Final AI Verdict · {percent(result.scorePercent)} · {result.verdict}</p>
                {result.modelSummary && <p className="mt-2">Model summary · {percent(result.modelSummary.scorePercent)} · {result.modelSummary.verdict}</p>}
                {combined && <p className="mt-2">Combined score · {percent(combined.scorePercent)} · {combined.status}. This combines the individual checks. The final verdict can also take other evidence into account.</p>}
            </details>
        </div>
    )
}

export default function ScanResult({ result }) {
    return (
        <section className="mt-8 space-y-6" aria-label="Scan report">
            <ModelChart result={result} />
            {/* Result detail */}
            <div className="glass rounded-2xl p-5 sm:p-6">
                <h2 className="text-sm font-semibold text-(--white)">Result</h2>
                <div className="mt-4 space-y-4">
                    <div className="flex flex-wrap items-center gap-3">
                        <div className={`text-lg font-black tracking-tight ${verdictColors[result.verdict] || 'text-(--white)'}`}>
                            {result.verdict}
                        </div>
                        <div className="glass rounded-full px-3 py-1 text-xs text-(--gray)">
                            Manipulation likelihood · {percent(result.scorePercent)}
                        </div>
                        <div className="glass rounded-full px-3 py-1 text-xs text-(--gray)">
                            {reportLabels[result.reportStatus] || 'Report unavailable'}
                        </div>
                        {result.guest && (
                            <span className="glass rounded-full px-3 py-1 text-xs text-(--warning) border border-(--warning)/40">
                                Guest scan
                            </span>
                        )}
                    </div>

                    <p className="text-xs text-(--gray)">A higher score means a higher likelihood of editing or AI generation. The score cannot prove where the image came from.</p>

                    <ReportSections result={result} />
                </div>
            </div>
        </section>
    )
}
