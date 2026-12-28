import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import Navbar from '../components/layout/Navbar'
import Footer from '../components/layout/Footer'
import ScanPageActions from '../components/layout/ScanPageActions'
import ChartFrame, { ScoreBars } from '../components/ChartFrame'
import { barColorForStatus, percent } from '../lib/results'
import { api, messageFor } from '../lib/api'
import {
    BarChart,
    CartesianGrid,
    Legend,
    Pie,
    PieChart,
    Sector,
    Tooltip,
    XAxis,
    YAxis,
} from 'recharts'
import { CloudAlert, History } from 'lucide-react'

const Dashboard = () => {
    const [data, setData] = useState(null)
    const [error, setError] = useState('')
    const [loading, setLoading] = useState(true)
    const [attempt, setAttempt] = useState(0)
    const [isMobile, setMobile] = useState(() => window.matchMedia('(max-width: 767px)').matches)

    useEffect(() => {
        const mobile = window.matchMedia('(max-width: 767px)')
        const update = () => setMobile(mobile.matches)
        mobile.addEventListener('change', update)
        return () => mobile.removeEventListener('change', update)
    }, [])

    useEffect(() => {
        const controller = new AbortController()
        const run = async () => {
            setError('')
            setLoading(true)
            try {
                const res = await api.get('/dashboard', { signal: controller.signal })
                if (!controller.signal.aborted) setData(res.data)
            } catch (err) {
                if (!controller.signal.aborted) setError(messageFor(err))
            } finally {
                if (!controller.signal.aborted) setLoading(false)
            }
        }
        run()
        return () => {
            controller.abort()
        }
    }, [attempt])

    const { verdictBarData, verdictPieData } = useMemo(() => {
        const s = data?.stats
        const rows = [
            { name: 'Authentic', score: s?.authentic ?? 0, status: 'AUTHENTIC' },
            { name: 'Manipulated', score: s?.manipulated ?? 0, status: 'MANIPULATED' },
            { name: 'Needs review', score: s?.needsReview ?? 0, status: 'INCONCLUSIVE' },
        ]
        return {
            verdictBarData: [...rows].sort((a, b) => a.score - b.score),
            verdictPieData: rows.filter(row => row.score > 0)
                .map(row => ({ name: row.name, value: row.score, fill: barColorForStatus(row.status) })),
        }
    }, [data])

    const renderPieShape = (props) => {
        const fill = props?.payload?.fill ?? 'var(--primary)'
        return <Sector {...props} fill={fill} />
    }

    return (
        <div className="min-h-screen bg-(--black) text-(--white)">
            <Navbar />

            <main className="page">
                <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
                    <div>
                        <h1 className="text-3xl sm:text-4xl font-black tracking-tight">Dashboard</h1>
                        <p className="mt-2 text-(--gray)">Overview of your scans and verdicts.</p>
                    </div>
                    <ScanPageActions historyIcon={History} />
                </div>

                {loading ? (
                    <div className="mt-8 glass-container rounded-2xl p-8 text-(--gray)">Loading…</div>
                ) : error ? (
                    <div className="mt-8 rounded-2xl flex items-center gap-2 p-4 border border-(--danger)/35 bg-(--danger)/10 text-(--danger) text-sm"><CloudAlert /> <span role="alert">{error}</span><button onClick={() => setAttempt(x => x + 1)} className="underline">Retry</button></div>
                ) : data ? (
                    <>
                        <div className="mt-8 grid gap-4 grid-cols-2 sm:grid-cols-3 md:grid-cols-5">
                            {[
                                { label: 'Total scans', value: data.stats?.totalScans ?? 0 },
                                { label: 'Unique images', value: data.stats?.uniqueImages ?? 0, accent: 'text-(--primary)' },
                                { label: 'Authentic', value: data.stats?.authentic ?? 0, accent: 'text-(--success)' },
                                { label: 'Manipulated', value: data.stats?.manipulated ?? 0, accent: 'text-(--danger)' },
                                { label: 'Needs review', value: data.stats?.needsReview ?? 0, accent: 'text-(--warning)' },
                            ].map((c) => (
                                <div key={c.label} className="glass-container rounded-2xl p-5 min-w-0 wrap-anywhere" title={c.label === 'Needs review' ? 'Suspicious, inconclusive and unavailable results' : undefined}>
                                    <div className="text-xs text-(--gray)">{c.label}</div>
                                    <div className={`mt-1 text-2xl font-black ${c.accent ?? 'text-(--white)'}`}>{c.value}</div>
                                </div>
                            ))}
                        </div>

                        <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-2">
                            <div className="glass-container rounded-2xl p-5 sm:p-6">
                                <div className="text-sm font-semibold text-(--white)">Verdict distribution</div>
                                <p className="mt-1 text-xs text-(--gray)">Bars run from lowest to highest count.</p>
                                <ChartFrame className="mt-4 h-70 min-w-0">
                                    <BarChart data={verdictBarData} margin={{ top: 16, right: 12, left: -30, bottom: 8 }}>
                                        <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
                                        <XAxis
                                            dataKey="name"
                                            tick={{ fill: 'rgba(255,255,255,0.85)', fontSize: isMobile ? 10 : 12 }}
                                            axisLine={{ stroke: 'rgba(255,255,255,0.10)' }}
                                        />
                                        <YAxis
                                            allowDecimals={false}
                                            tick={{ fill: 'rgba(255,255,255,0.75)', fontSize: 11 }}
                                            axisLine={{ stroke: 'rgba(255,255,255,0.10)' }}
                                        />
                                        <Tooltip
                                            cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                                            content={({ active, payload }) => {
                                                if (!active || !payload?.length) return null
                                                const p = payload[0].payload
                                                const c = barColorForStatus(p.status)
                                                return (
                                                    <div
                                                        className="rounded-xl px-3 py-2 shadow-xl backdrop-blur-md"
                                                        style={{
                                                            background: 'rgba(8,10,16,0.96)',
                                                            border: '1px solid rgba(255,255,255,0.2)',
                                                            borderRadius: 12,
                                                            color: '#fff',
                                                        }}
                                                    >
                                                        <div className="text-xs font-semibold" style={{ color: c }}>
                                                            {p.name}
                                                        </div>
                                                        <div className="text-lg font-black tabular-nums mt-0.5" style={{ color: c }}>
                                                            {p.score} scans
                                                        </div>
                                                    </div>
                                                )
                                            }}
                                        />
                                        <ScoreBars />
                                    </BarChart>
                                </ChartFrame>
                            </div>

                            <div className="glass-container rounded-2xl p-5 sm:p-6">
                                <div className="text-sm font-semibold text-(--white)">Verdict share</div>
                                <p className="mt-1 text-xs text-(--gray)">Needs review includes suspicious, inconclusive and unavailable results.</p>
                                {verdictPieData.length ? (
                                    <ChartFrame className="mt-4 h-70">
                                        <PieChart>
                                            <Pie
                                                data={verdictPieData}
                                                dataKey="value"
                                                nameKey="name"
                                                cx="50%"
                                                cy="50%"
                                                outerRadius={isMobile ? '68%' : 90}
                                                shape={renderPieShape}
                                                label={!isMobile ? ({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%` : null}
                                            />
                                            <Tooltip
                                                contentStyle={{
                                                    background: 'rgba(8,10,16,0.96)',
                                                    border: '1px solid rgba(255,255,255,0.2)',
                                                    borderRadius: 12,
                                                    color: '#fff',
                                                }}
                                                formatter={(value, name) => [`${value}`, name]}
                                            />
                                            <Legend />
                                        </PieChart>
                                    </ChartFrame>
                                ) : (
                                    <div className="mt-4 flex h-70 items-center justify-center text-sm text-(--gray)">
                                        No scans yet — Run analysis to view detailed insights.
                                    </div>
                                )}
                            </div>
                        </div>

                        <div className="mt-8 glass-container rounded-2xl p-5 sm:p-6">
                            <div className="text-sm font-semibold text-(--white)">Recent activity</div>
                            <div className="mt-4 space-y-2">
                                {(data.recentActivity ?? []).length ? (
                                    data.recentActivity.map((r) => (
                                        <Link
                                            key={r.scanId}
                                            to={`/history/${r.scanId}`}
                                            className="flex items-center gap-4 rounded-2xl border border-white/10  px-4 py-3 hover:bg-(--gray)/5 transition"
                                        >
                                            <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-full border border-white/20 bg-(--black) ring-1 ring-white/10">
                                                {r.thumbnail ? (
                                                    <img
                                                        alt="" loading="lazy" decoding="async" width="120" height="120"
                                                        className="h-full w-full object-cover"
                                                        src={`data:image/jpeg;base64,${r.thumbnail}`}
                                                    />
                                                ) : (
                                                    <div className="flex h-full w-full items-center justify-center text-xs font-medium text-white/60">
                                                        —
                                                    </div>
                                                )}
                                            </div>
                                            <div className="min-w-0 flex-1">
                                                <div className="truncate font-semibold text-white">{r.title || 'Untitled'}</div>
                                                <div className="mt-0.5 text-xs text-white/75">
                                                    <span className="font-medium text-white/90">{r.verdict}</span>
                                                    {' · '}
                                                    <span>Risk {percent(r.scorePercent)}</span>
                                                    {r.scannedAt ? (
                                                        <>
                                                            {' · '}
                                                            <span className="text-white/65">{new Date(r.scannedAt).toLocaleString()}</span>
                                                        </>
                                                    ) : null}
                                                </div>
                                            </div>
                                        </Link>
                                    ))
                                ) : (
                                    <p className="text-sm text-(--gray)">No activity yet.</p>
                                )}
                            </div>
                        </div>
                    </>
                ) : null}
            </main>

            <Footer />
        </div>
    )
}

export default Dashboard
