import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import Navbar from '../components/layout/Navbar'
import Footer from '../components/layout/Footer'
import ScanPageActions from '../components/layout/ScanPageActions'
import { percent } from '../lib/results'
import { api, messageFor } from '../lib/api'
import { CloudAlert } from 'lucide-react'

function DeleteScanDialog({ scan, busy, error, onCancel, onDelete }) {
    const dialog = useRef(null)

    useLayoutEffect(() => {
        const panel = dialog.current
        panel.showModal()
        return () => panel.close()
    }, [])

    return (
        <dialog
            ref={dialog}
            aria-labelledby="delete-title"
            aria-describedby="delete-description"
            className="m-auto w-[calc(100%-2rem)] max-w-md max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl bg-(--black) text-(--white) shadow-2xl backdrop:bg-black/70 backdrop:backdrop-blur-sm"
            onCancel={event => {
                event.preventDefault()
                if (!busy) onCancel()
            }}
        >
            <div className="glass-container rounded-2xl p-5 sm:p-6">
                <h2 id="delete-title" className="text-xl font-bold">Delete this scan?</h2>
                <div id="delete-description" className="mt-3 text-sm leading-relaxed">
                    <p className="font-semibold wrap-anywhere">{scan.title || 'Untitled scan'}</p>
                    {scan.scannedAt && <p className="text-xs text-(--gray)">{new Date(scan.scannedAt).toLocaleString()}</p>}
                    <p className="mt-3 text-(--gray)">This removes the saved report and preview from your history. You can’t undo this action.</p>
                </div>
                {error && <p role="alert" className="mt-3 text-sm text-(--danger)">{error}</p>}
                <div className="mt-6 flex flex-wrap justify-end gap-3">
                    <button type="button" className="btn-secondary glass-container" disabled={busy} onClick={onCancel}>Cancel</button>
                    <button type="button" className="btn-secondary border border-(--danger)/40 bg-(--danger)/10 text-(--danger) hover:bg-(--danger)/20 disabled:opacity-60"
                        disabled={busy} onClick={onDelete}>
                        {busy ? 'Deleting…' : 'Delete scan'}
                    </button>
                </div>
            </div>
        </dialog>
    )
}

const History = () => {
    const [items, setItems] = useState([])
    const [total, setTotal] = useState(0)
    const [page, setPage] = useState(1)
    const [limit] = useState(9)
    const [error, setError] = useState('')
    const [loading, setLoading] = useState(false)
    const [deleteTarget, setDeleteTarget] = useState(null)
    const [deleteError, setDeleteError] = useState('')
    const [deleting, setDeleting] = useState(false)
    const pending = useRef(null)
    const totalPages = Math.max(1, Math.ceil(total / limit))

    const load = useCallback(async nextPage => {
        pending.current?.abort()
        const controller = new AbortController()
        pending.current = controller
        setError('')
        setLoading(true)
        try {
            const { data } = await api.get('/history', { params: { page: nextPage, limit }, signal: controller.signal })
            if (controller.signal.aborted) return
            setItems(data.data)
            setTotal(data.total)
            setPage(data.page)
        } catch (err) {
            if (!controller.signal.aborted) setError(messageFor(err))
        } finally {
            if (!controller.signal.aborted) setLoading(false)
        }
    }, [limit])

    useEffect(() => {
        load(1)
        return () => pending.current?.abort()
    }, [load])

    const onDelete = async () => {
        if (deleting || loading || !deleteTarget) return
        const { scanId } = deleteTarget
        setDeleteError('')
        setDeleting(true)
        const controller = new AbortController()
        pending.current = controller
        try {
            await api.delete('/history/' + scanId, { signal: controller.signal })
            if (controller.signal.aborted) return
            setDeleteTarget(null)
            setItems(rows => rows.filter(row => row.scanId !== scanId))
            setTotal(total - 1)
            pending.current = null
            await load(Math.min(page, Math.max(1, Math.ceil((total - 1) / limit))))
        } catch (err) {
            if (!controller.signal.aborted) setDeleteError(messageFor(err))
        } finally {
            if (!controller.signal.aborted) setDeleting(false)
        }
    }

    // Badge class by verdict
    const badgeClass = (verdict) => {
        const v = String(verdict || '').toUpperCase()
        if (v === 'AUTHENTIC') return 'bg-(--success)/15 text-(--success) border-(--success)/40'
        if (v === 'MANIPULATED') return 'bg-(--danger)/10 text-(--danger) border-(--danger)/40'
        return 'bg-(--warning)/10 text-(--warning) border-(--warning)/40'
    }

    return (
        <div className="min-h-screen bg-(--black) text-(--white)">
            <Navbar />

            <main className="page lg:px-15">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                        <h1 className="text-3xl sm:text-4xl font-black tracking-tight">History</h1>
                        <p className="mt-2 text-(--gray)">Your recent scans and reports.</p>
                    </div>
                    <ScanPageActions />
                </div>

                {error ? (
                    <div role="alert" className="mt-6 rounded-2xl flex items-center gap-2 p-3 border border-(--danger)/35 bg-(--danger)/10 text-(--danger) text-sm">
                        <CloudAlert /> {error} <button className="underline" onClick={() => load(page)}>Reload</button>
                    </div>
                ) : null}

                {!loading && !error && !items.length && <p className="mt-6 text-(--gray)">No saved scans yet.</p>}
                <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                    {items.map((it) => (
                        <div key={it.scanId} className="glass-container hover:scale-102 transition-all rounded-2xl overflow-hidden">
                            <div className="relative h-40 overflow-hidden border-b border-(--white)/10 bg-(--black)">
                                {it.thumbnail ? (
                                    <>
                                        <img loading="lazy" decoding="async" width="120" height="120"
                                            alt={it.title || 'Scan thumbnail'}
                                            className="h-full w-full object-cover"
                                            src={`data:image/jpeg;base64,${it.thumbnail}`}
                                        />
                                        <div className="pointer-events-none absolute inset-0 bg-linear-to-t from-(--black)/75 via-(--black)/25 to-transparent backdrop-blur-[5px]" />
                                    </>
                                ) : (
                                    <div className="flex h-full w-full items-center justify-center text-sm text-(--white)/50">No preview</div>
                                )}
                            </div>

                            <div className="p-5">
                                <div className="flex items-start justify-between gap-3">
                                    <div className="min-w-0">
                                        <div className="truncate text-sm font-semibold text-(--white)">{it.title || 'Untitled scan'}</div>
                                        <div className="mt-1 text-xs text-(--white)/70">
                                            {it.scannedAt ? new Date(it.scannedAt).toLocaleString() : ''}
                                        </div>
                                    </div>
                                    <div className={`shrink-0 rounded-full px-3 py-1 text-xs border ${badgeClass(it.verdict)}`}>
                                        {it.verdict}
                                    </div>
                                </div>

                                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                                    <div className="text-xs text-(--white)/80">
                                        Manipulation risk ·{' '}
                                        <span className="font-semibold text-(--white)">{percent(it.scorePercent)}</span>
                                    </div>
                                    <div className="flex gap-2">
                                        <Link
                                            to={`/history/${it.scanId}`}
                                            className="rounded-full px-3 py-1.5 text-xs font-semibold glass-container hover:scale-105 cursor-pointer transition-all"
                                        >
                                            Details
                                        </Link>
                                        <button
                                            type="button"
                                            disabled={loading || deleting}
                                            aria-haspopup="dialog"
                                            onClick={() => {
                                                setDeleteError('')
                                                setDeleteTarget(it)
                                            }}
                                            className="rounded-full px-3 py-1.5 text-xs font-semibold border border-(--danger)/40 bg-(--danger)/10 text-(--danger) hover:scale-105 cursor-pointer transition-all"
                                        >
                                            Delete
                                        </button>
                                    </div>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>

                <div className="mt-8 flex flex-col sm:flex-row items-center justify-between gap-3">
                    <div className="text-sm text-(--gray)">
                        {loading ? 'Loading…' : `Page ${page} of ${totalPages} • ${total} scans`}
                    </div>
                    <div className="flex gap-2">
                        <button
                            type="button"
                            disabled={page <= 1 || loading || deleting}
                            onClick={() => load(page - 1)}
                            className="rounded-full px-4 py-2 text-sm font-semibold glass-container disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer hover:scale-105 transition-all"
                        >
                            Prev
                        </button>
                        <button
                            type="button"
                            disabled={page >= totalPages || loading || deleting}
                            onClick={() => load(page + 1)}
                            className="rounded-full px-4 py-2 text-sm font-semibold glass-container disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer hover:scale-105 transition-all"
                        >
                            Next
                        </button>
                    </div>
                </div>
            </main>

            {deleteTarget && <DeleteScanDialog
                scan={deleteTarget}
                busy={deleting}
                error={deleteError}
                onCancel={() => setDeleteTarget(null)}
                onDelete={onDelete}
            />}
            <Footer />
        </div>
    )
}

export default History

