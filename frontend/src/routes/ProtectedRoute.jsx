import { Fragment, useState } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

function SessionCheck({ checking }) {
  const { refreshUser, logout } = useAuth()
  const { pathname } = useLocation()
  const [signingOut, setSigningOut] = useState(false)
  const [logoutFailed, setLogoutFailed] = useState(false)

  async function signOut() {
    setSigningOut(true)
    setLogoutFailed(false)
    try {
      await logout({ to: '/signin', state: { from: pathname } })
    } catch {
      setSigningOut(false)
      setLogoutFailed(true)
    }
  }

  return (
    <main className="grid min-h-dvh place-items-center bg-(--black) px-5 py-8 text-center">
      {checking ? (
        <p role="status" className="text-(--gray)">Checking session…</p>
      ) : (
        <div className="glass w-full max-w-md rounded-2xl p-6 sm:p-8">
          <p role="alert" className="text-(--white)">We couldn’t check your session. Try again to continue.</p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <button type="button" className="btn" disabled={signingOut} onClick={() => refreshUser()}>Retry</button>
            <button type="button" className="btn-secondary glass" disabled={signingOut} onClick={signOut}>
              {signingOut ? 'Signing out…' : 'Sign out'}
            </button>
          </div>
          {logoutFailed && <p role="alert" className="mt-4 text-sm text-(--warning)">
            We couldn’t confirm sign-out. Check your connection and retry, or sign in again.
          </p>}
          {!signingOut && <div className="mt-5 flex flex-wrap justify-center gap-5 text-sm">
            <Link to="/signin" state={{ from: pathname }} className="text-(--primary) hover:underline">Sign in again</Link>
            <Link to="/" className="text-(--gray) hover:text-(--white)">Back to home</Link>
          </div>}
        </div>
      )}
    </main>
  )
}

export default function ProtectedRoute({ children, allowGuest = false, authPage = false }) {
  const { ready, status, isAuthenticated, user } = useAuth()
  const location = useLocation()
  if (status === 'expired') return null
  // Keep the forms reachable even when the last session check failed.
  if (authPage && status !== 'loading') return children
  if (!ready) return <SessionCheck checking={status === 'loading'} />
  if (!allowGuest && !isAuthenticated) {
    return <Navigate to="/signin" replace state={{ from: location.pathname }} />
  }
  return <Fragment key={user?.userId ?? 'guest'}>{children}</Fragment>
}
