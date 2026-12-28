import { Plus } from 'lucide-react'
import { Link } from 'react-router-dom'

export default function ScanPageActions({ historyIcon: HistoryIcon, historyLabel = 'History' }) {
  return (
    <div className="grid grid-flow-col auto-cols-fr gap-4 sm:flex sm:shrink-0 sm:gap-2">
      {HistoryIcon && (
        <Link
          to="/history"
          title={historyLabel}
          aria-label={historyLabel}
          className="glass-container inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-2 text-sm font-semibold text-(--white)/80 hover:text-(--white) sm:size-11 sm:rounded-full sm:p-0 lg:size-10 lg:min-h-0"
        >
          <HistoryIcon aria-hidden="true" className="size-5 shrink-0" />
          <span className="sm:hidden">History</span>
        </Link>
      )}
      <Link to="/scan" className="btn min-h-11 max-sm:px-2 lg:min-h-0">
        <Plus aria-hidden="true" className="size-5 shrink-0 sm:hidden" />
        New scan
      </Link>
    </div>
  )
}
