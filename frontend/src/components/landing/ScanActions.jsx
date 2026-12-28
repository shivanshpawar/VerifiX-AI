import { Link } from 'react-router-dom'

export default function ScanActions() {
  return (
    <div className="mt-6 flex max-w-full flex-wrap items-center justify-center rounded-xl glass p-1.5 sm:mt-8 sm:p-2 lg:mt-10">
      <Link to="/signup" className="inline-flex min-h-11 items-center rounded-lg bg-linear-to-t from-(--primary)/80 to-(--secondary)/80 px-2 py-2 text-sm font-semibold text-(--white) transition-colors hover:bg-(--primary) min-[360px]:px-4 sm:text-base lg:min-h-0">
        Get Started
      </Link>
      <Link to="/scan" className="inline-flex min-h-11 items-center rounded-xl px-2 py-2 text-sm font-semibold text-(--gray) hover:text-(--white) min-[360px]:px-4 sm:text-base lg:min-h-0">
        Try a Scan
      </Link>
    </div>
  )
}
