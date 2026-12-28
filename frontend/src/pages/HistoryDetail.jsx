import { useParams } from 'react-router-dom'
import Navbar from '../components/layout/Navbar'
import Footer from '../components/layout/Footer'
import ScanPageActions from '../components/layout/ScanPageActions'
import Resource from '../components/Resource'
import { ModelChart } from '../components/ScanResult'
import ReportSections from '../components/ReportSections'
import { percent, reportLabels, verdictColors } from '../lib/results'
import { Undo2 } from 'lucide-react'

const HistoryDetail = () => {
    const { id } = useParams()
    return (
        <div className="min-h-screen bg-(--black) text-(--white)">
            <Navbar />

            <main className="page lg:px-15">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                        <h1 className="text-3xl sm:text-4xl font-black tracking-tight">Scan details</h1>
                        <p className="mt-2 text-(--gray)">Full report and manipulation likelihood.</p>
                    </div>
                    <ScanPageActions historyIcon={Undo2} historyLabel="Back to history" />
                </div>

                {!/^[0-9a-f]{24}$/i.test(id) ? <p role="alert">Invalid scan ID.</p> : (
                    <Resource url={'/history/' + id}>{data => <SavedReport data={data} />}</Resource>
                )}
            </main>
            <Footer />
        </div>
    )
}

function SavedReport({ data }) {
    const verdictClass = verdictColors[data.verdict] || 'text-(--gray)'
    return (
        <section className="mt-6 space-y-5" aria-label="Scan report">
            <h2 className="sr-only">Saved result</h2>
            <div className="glass rounded-2xl p-6">
                <div className="flex flex-wrap items-center gap-3">
                    <div className={`text-lg font-black tracking-tight ${verdictClass}`}>{data?.verdict}</div>
                    <div className="glass rounded-full px-3 py-1 text-xs text-(--gray)">
                        Manipulation likelihood · {percent(data.scorePercent)}
                    </div>
                    <div className="glass rounded-full px-3 py-1 text-xs text-(--gray)">
                        {data?.scannedAt ? new Date(data.scannedAt).toLocaleString() : ''}
                    </div>
                </div>
                <p className="mt-3 text-xs text-(--gray)">{reportLabels[data.reportStatus] || 'Report unavailable'}</p>
            </div>

            <ReportSections result={data} saved />
            <ModelChart result={data} />
        </section>
    )
}

export default HistoryDetail
