import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import Navbar from '../components/layout/Navbar'
import Footer from '../components/layout/Footer'
import Resource from '../components/Resource'
import { percent } from '../lib/results'
import { messageFor } from '../lib/api'
import { ScanPendingError, submitScan } from '../lib/scan'
import { useAuth } from '../context/AuthContext'
import { CloudAlert, History, ImageUp, Minimize2 } from 'lucide-react'

// ─── Constants & pure helpers (outside component — never recreated) ───────────

const SIDEBAR_KEY = 'verifix_scan_sidebar_open'
const ScanResult = lazy(() => import('../components/ScanResult'))
const formats = ['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp']

const truncateTitle = (title, maxWords = 5) => {
    const words = (title || 'Untitled scan').split(' ')
    return words.length > maxWords ? `${words.slice(0, maxWords).join(' ')}...` : words.join(' ')
}

const Scan = () => {
    const { isAuthenticated, ready } = useAuth()
    const [title, setTitle] = useState('')
    const [file, setFile] = useState(null)
    const [previewUrl, setPreviewUrl] = useState('')
    const [error, setError] = useState('')
    const [result, setResult] = useState(null)
    const [pendingId, setPendingId] = useState(null)
    const [isSubmitting, setIsSubmitting] = useState(false)
    const [latest, setLatest] = useState('')
    const [trialUsed, setTrialUsed] = useState(false)
    const active = useRef(null)
    const [dragActive, setDragActive] = useState(false)
    const [sidebarOpen, setSidebarOpen] = useState(() => {
        try { return localStorage.getItem(SIDEBAR_KEY) !== 'false' }
        catch { return true }
    })

    const inputRef = useRef(null)
    const canSubmit = ready && !!file && !isSubmitting && !trialUsed

    const toggleSidebar = () => {
        setSidebarOpen(!sidebarOpen)
        try { localStorage.setItem(SIDEBAR_KEY, String(!sidebarOpen)) } catch { /* Optional preference */ }
    }

    useEffect(() => () => active.current?.abort(), [])
    useEffect(() => () => {
        if (previewUrl) URL.revokeObjectURL(previewUrl)
    }, [previewUrl])

    const onPickFile = (files) => {
        if (active.current || trialUsed || !files?.length) return
        setError('')
        setResult(null)
        setPendingId(null)
        setFile(null)
        setPreviewUrl('')
        const picked = files[0]
        if (files.length !== 1 || !formats.includes(picked.type)) return setError('Choose one JPEG, PNG, GIF or WebP image.')
        if (!picked.size || picked.size > 10 * 1024 * 1024) return setError('Choose a nonempty image up to 10 MiB.')
        setFile(picked)
        setPreviewUrl(URL.createObjectURL(picked))
    }

    const onSubmit = async (e) => {
        e.preventDefault()
        if (!canSubmit || active.current) return
        const controller = new AbortController()
        active.current = controller
        setError('')
        setResult(null)
        setIsSubmitting(true)
        try {
            const fd = new FormData()
            fd.append('image', file)
            if (isAuthenticated && title.trim()) fd.append('title', title.trim())
            const scan = await submitScan(fd, isAuthenticated, controller.signal, pendingId)
            if (controller.signal.aborted) return
            setPendingId(null)
            setResult(scan)
            if (isAuthenticated) setLatest(scan.scanId)
            else setTrialUsed(true)
        } catch (err) {
            if (controller.signal.aborted) return
            if (err.response?.status === 401) return // AuthProvider handles session expiry.
            if (err instanceof ScanPendingError) {
                setPendingId(err.jobId)
                setError(err.message)
                return
            }
            setPendingId(null)
            if (err.response?.data?.code === 'TRIAL_USED') setTrialUsed(true)
            setError(err.name === 'TimeoutError' || (err.response?.status === 504 && !err.response.data?.code)
                ? 'We couldn’t confirm the upload. Please retry the same image shortly.'
                : messageFor(err))
        } finally {
            active.current = null
            if (!controller.signal.aborted) setIsSubmitting(false)
        }
    }

    // Consolidated drag handlers — all share the same base behaviour
    const stopDrag = (e) => { e.preventDefault(); e.stopPropagation() }
    const onDragIn = (e) => { stopDrag(e); setDragActive(!isSubmitting && !trialUsed) }
    const onDragOut = (e) => { stopDrag(e); setDragActive(false) }
    const onDropFile = (e) => {
        stopDrag(e)
        setDragActive(false)
        onPickFile(e.dataTransfer?.files)
    }

    const mainColSpan = isAuthenticated && sidebarOpen ? 'min-w-0 lg:col-span-9' : 'min-w-0 lg:col-span-12'

    return (
        <div className="min-h-screen liquid-bg bg-(--black) text-(--white)">
            <Navbar />

            <main className="page">
                {/* Guest mode strip */}
                {ready && !isAuthenticated && (
                    <div className="mb-6 rounded-2xl border border-(--primary)/50 bg-(--primary)/15 px-4 py-3 text-sm text-(--gray) text-center">
                        <span className="text-(--white) font-semibold">Guest mode</span> includes one free scan per network every 24 hours.{' '}
                        <Link to="/signup" className="text-(--primary) underline font-medium">
                            Create an account
                        </Link>{' '}
                        to unlock more scans, history, and your dashboard.
                    </div>
                )}

                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                    {/* Sidebar */}
                    {isAuthenticated && sidebarOpen && (
                        <aside className="min-w-0 lg:col-span-3">
                            <div className="glass rounded-2xl p-4 sm:p-5 lg:sticky lg:top-28">
                                <div className="flex items-center justify-between gap-3">
                                    <div>
                                        <div className="text-sm font-semibold text-(--white)">Your scans</div>
                                        <div className="text-xs text-(--gray)">Quick access</div>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={toggleSidebar}
                                        className="text-xs text-(--gray) hover:text-(--white) transition-all cursor-pointer"
                                        aria-label="Hide history" title="Hide history"
                                    >
                                        <Minimize2 className="w-5" />
                                    </button>
                                </div>

                                <div className="history-sidebar mt-4 space-y-2 max-h-[35dvh] lg:max-h-140 overflow-auto pr-1">
                                    <Resource key={latest} url="/history?page=1&limit=12">
                                    {({ data: history }) => history.length ? (
                                        history.map((h) => (
                                            <Link
                                                key={h.scanId}
                                                to={`/history/${h.scanId}`}
                                                className="flex items-center gap-3 rounded-2xl px-2 py-2 hover:bg-(--white)/5 transition"
                                            >
                                                <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-full border border-(--white)/15 bg-(--black) ring-1 ring-(--white)/10">
                                                    {h.thumbnail && (
                                                        <img loading="lazy" decoding="async" width="120" height="120"
                                                            alt={h.title || 'Scan thumbnail'}
                                                            className="h-full w-full object-cover"
                                                            src={`data:image/jpeg;base64,${h.thumbnail}`}
                                                        />
                                                    )}
                                                </div>
                                                <div className="min-w-0 flex-1">
                                                    <div className="truncate text-sm font-medium text-(--white)">
                                                        {truncateTitle(h.title)}
                                                    </div>
                                                    <div className="truncate text-xs text-(--white)/75">
                                                        <span className="text-(--gray)">{h.verdict}</span> · Risk {percent(h.scorePercent)}
                                                    </div>
                                                </div>
                                            </Link>
                                        ))
                                    ) : (
                                        <div className="text-sm text-(--gray)">No history yet. Run your first scan.</div>
                                    )}
                                    </Resource>
                                </div>
                            </div>
                        </aside>
                    )}

                    {/* Main column */}
                    <div className={mainColSpan}>
                        {isAuthenticated && !sidebarOpen && (
                            <div className="mb-4 flex justify-start">
                                <button
                                    type="button"
                                    onClick={toggleSidebar}
                                    className="inline-flex items-center gap-2 rounded-full px-4 py-2 text-(--gray) hover:text-(--white) text-sm font-semibold glass"
                                >
                                    <History className="w-5" /> Show history
                                </button>
                            </div>
                        )}

                        {/* Upload + Preview */}
                        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                            <div className="glass min-w-0 rounded-2xl p-5 sm:p-6">
                                <div className="flex flex-col items-start justify-between">
                                    <h1 className="text-2xl sm:text-3xl font-black">
                                        Scan with Verifi<span className="logo">X</span>
                                    </h1>
                                    <p className="mt-2 text-(--gray)">
                                        Upload or drag an image to check for manipulation. Results and insights appear below.
                                    </p>
                                </div>

                                <form onSubmit={onSubmit} className="mt-6 space-y-4">
                                    {error && (
                                        <div role="alert" className="rounded-lg flex gap-2 items-center p-3 border border-(--danger)/35 bg-(--danger)/10 text-(--danger) text-sm">
                                            <CloudAlert /> {error}
                                        </div>
                                    )}

                                    {isAuthenticated && (
                                        <div className="space-y-2">
                                            <label htmlFor="scan-title" title="Title Optional" className="text-sm text-(--gray)">Title</label>
                                            <input
                                                className="glass w-full p-2 rounded-lg"
                                                id="scan-title" disabled={isSubmitting || !!pendingId}
                                                value={title}
                                                onChange={(e) => setTitle(e.target.value)}
                                                placeholder="e.g., Celebrity photo from social media"
                                                maxLength={100}
                                            />
                                        </div>
                                    )}

                                    <div className="space-y-2">
                                        <span className="text-sm text-(--gray)">Image</span>
                                        <input type="file" aria-label="Image file" hidden ref={inputRef}
                                            accept={formats.join(',')} disabled={isSubmitting || trialUsed}
                                            onChange={e => { onPickFile(e.target.files); e.target.value = '' }} />
                                        <button type="button" aria-label="Choose an image"
                                            onClick={() => inputRef.current?.click()}
                                            disabled={isSubmitting || trialUsed}
                                            onDragEnter={onDragIn}
                                            onDragLeave={onDragOut}
                                            onDragOver={stopDrag}
                                            onDrop={onDropFile}
                                            className={`glass w-full block rounded-lg border-2 border-dashed p-3 transition ${dragActive ? 'border-(--primary)/70 bg-(--primary)/10' : 'border-(--white)/15'
                                                }`}
                                        >
                                            <span
                                                className="relative text-center flex flex-col justify-center items-center w-full h-full border border-dashed rounded-lg p-5 text-md text-(--gray)"
                                            >
                                                <ImageUp className="w-15 h-15 text-(--gray)" />
                                                <span className="text-(--white) font-semibold">Drag & Drop</span>
                                                an image here, or choose a file
                                                <span className="text-center text-xs text-(--gray)">JPG, PNG, GIF, WebP. Up to 10 MiB and 24 MP across frames.</span>
                                            </span>
                                        </button>
                                    </div>

                                    <p className="text-xs text-(--gray)">New scans send your image to an external analysis service. An AI service may explain the scores. <Link to="/privacy" className="underline">Data handling</Link></p>
                                    <button
                                        type="submit"
                                        disabled={!canSubmit}
                                        className="w-full inline-flex items-center justify-center rounded-lg px-5 py-3 font-semibold bg-linear-to-t from-(--primary)/80 to-(--secondary)/80 hover:bg-(--primary) transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                                    >
                                        {isSubmitting ? 'Analyzing…' : pendingId ? 'Check result' : trialUsed ? 'Free scan used' : 'Analyze image'}
                                    </button>
                                </form>
                            </div>

                            {/* Preview */}
                            <div className="glass min-w-0 rounded-2xl p-5 sm:p-6">
                                <div className="flex items-center justify-between">
                                    <div className="text-sm font-semibold text-(--white)">Preview</div>
                                    {file && (
                                        <div className="text-xs text-(--gray)">{Math.round(file.size / 1024)} KB</div>
                                    )}
                                </div>
                                <div className="mt-4 h-70 sm:h-110 rounded-2xl border border-(--white)/10 overflow-hidden bg-(--black)">
                                    {previewUrl ? (
                                        <img src={previewUrl} alt="Preview" decoding="async" className="size-full object-contain" />
                                    ) : (
                                        <div className="h-full flex items-center justify-center text-(--gray)">
                                            No image selected
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>

                        {/* Results */}
                        <div role="status" className="sr-only">{isSubmitting ? 'Analysis in progress' : result ? 'Analysis complete' : ''}</div>
                        {result ? (
                            <Suspense fallback={<p className="mt-8 text-center text-sm text-(--gray)" role="status">Loading report…</p>}>
                                <ScanResult result={result} />
                            </Suspense>
                        ) : (
                            <p className="mt-8 text-center text-sm text-(--gray)">
                                Run analysis to view detailed insights.
                            </p>
                        )}
                    </div>
                </div>
            </main>

            <Footer />
        </div>
    )
}

export default Scan
