import { createContext, startTransition, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { api, registerUnauthorizedHandler, setSession } from '../lib/api'

const AuthContext = createContext(null)
const expiryKey = 'verifix_session_expiry'

// A deadline only helps clear the UI after a reload. It never grants access.
function previousDeadline() {
  try { return Number(sessionStorage.getItem(expiryKey)) || null }
  catch { return null }
}

export function AuthProvider({ children }) {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [user, setUser] = useState(null)
  const [status, setStatus] = useState('loading')
  const [temporary, setTemporary] = useState(false)
  const [deadline, setDeadline] = useState(null)
  const wasMember = useRef(false)
  const requestId = useRef(0)
  const channel = useRef(null)

  const forget = useCallback((expired = false) => {
    requestId.current++
    setSession(null)
    wasMember.current = false
    setDeadline(null)
    try { sessionStorage.removeItem(expiryKey) } catch { /* Storage can be disabled. */ }
    setUser(null)
    setTemporary(false)
    setStatus(expired ? 'expired' : 'ready')
  }, [])

  const acceptSession = useCallback(({ user, sessionRemainingMs }) => {
    if (!user?.userId) throw new Error('Invalid session response')
    if (Number.isFinite(sessionRemainingMs) && sessionRemainingMs <= 0) return forget(true)
    const expires = Number.isFinite(sessionRemainingMs) ? Date.now() + sessionRemainingMs : null
    wasMember.current = true
    setDeadline(expires)
    try {
      if (expires) sessionStorage.setItem(expiryKey, String(expires))
      else sessionStorage.removeItem(expiryKey)
    } catch { /* The in-memory timer still works. */ }
    setUser(user)
    setStatus('ready')
  }, [forget])

  useEffect(() => {
    if (!deadline) return
    // Sleeping tabs can miss timers. Check again as the page becomes visible.
    let timer
    function check() {
      clearTimeout(timer)
      const remaining = deadline - Date.now()
      if (remaining <= 0) forget(true)
      else timer = setTimeout(check, Math.min(remaining, 2147483647))
    }
    check()
    window.addEventListener('pageshow', check)
    document.addEventListener('visibilitychange', check)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('pageshow', check)
      document.removeEventListener('visibilitychange', check)
    }
  }, [deadline, forget])

  useEffect(() => {
    if (status !== 'expired') return
    if (/^\/(scan|history|dashboard)(\/|$)/i.test(pathname)) {
      navigate('/signin', { replace: true, state: { from: pathname, expired: true } })
      return
    }
    setStatus('ready')
  }, [status, navigate, pathname])

  const refreshUser = useCallback(async signal => {
    const id = ++requestId.current
    setStatus('loading')
    try {
      const { data } = await api.get('/auth/session', { signal, skipAuthRedirect: true })
      if (id !== requestId.current || signal?.aborted) return
      if (data?.user === null) return forget(wasMember.current || Boolean(previousDeadline()))
      acceptSession(data)
    } catch (error) {
      if (id !== requestId.current || signal?.aborted) return
      const previous = previousDeadline()
      if (error.response?.status === 401) forget(wasMember.current || Boolean(previous))
      else if (previous && previous <= Date.now()) forget(true)
      else {
        if (previous) setDeadline(previous)
        setStatus('offline')
      }
    }
  }, [forget, acceptSession])

  useEffect(() => {
    try {
      localStorage.removeItem('verifix_auth_token')
      localStorage.removeItem('verifix_guest_scan_used')
    } catch { /* Storage can be disabled. */ }
    const controller = new AbortController()
    const unregister = registerUnauthorizedHandler(() => forget(true))
    refreshUser(controller.signal)
    return () => { unregister(); controller.abort() }
  }, [forget, refreshUser])

  useEffect(() => {
    // Another tab can change the shared cookie. Broadcast only an invalidation,
    // and always ask the API which account is active before showing its history.
    if (temporary) return
    const key = 'verifix-session'
    const controller = new AbortController()
    const recheck = () => {
      setSession(null)
      refreshUser(controller.signal)
    }
    let sessions
    try {
      sessions = new window.BroadcastChannel(key)
      sessions.onmessage = recheck
      channel.current = sessions
    } catch {
      // Some private browsing modes disable messaging or storage independently.
      const onStorage = event => { if (event.key === key && event.newValue) recheck() }
      window.addEventListener('storage', onStorage, { signal: controller.signal })
      channel.current = {
        postMessage() {
          try {
            localStorage.setItem(key, 'changed')
            localStorage.removeItem(key)
          } catch { /* The session can still be used within this tab. */ }
        },
      }
    }
    return () => {
      controller.abort()
      channel.current = null
      sessions?.close()
    }
  }, [refreshUser, temporary])

  async function authenticate(path, payload) {
    const { data } = await api.post(path, payload, {
      headers: { 'X-Session-Mode': 'auto' }, skipAuthRedirect: true,
    })
    const id = ++requestId.current
    setSession(data.token)
    setTemporary(Boolean(data.token))
    try {
      const verified = await api.get('/auth/me', { skipAuthRedirect: true })
      if (id !== requestId.current) return
      if (verified.data.user?.userId !== data.user?.userId || !verified.data.user?.userId) {
        throw new Error('Session could not be verified')
      }
      acceptSession(verified.data)
      if (!data.token) channel.current?.postMessage('changed')
    } catch (error) {
      if (id !== requestId.current) return
      if (error.response?.status !== 401) setStatus('offline')
      else forget()
      throw error
    }
  }

  async function logout({ to = '/', state = null } = {}) {
    try {
      await api.post('/auth/logout', {}, { skipAuthRedirect: true })
    } catch (error) {
      // A session that expired before the request is already signed out.
      if (error.response?.status !== 401) throw error
    }
    if (!temporary) channel.current?.postMessage('changed')
    // Change identity and route together. Otherwise the private-route guard can
    // redirect first and carry a previous account's report URL into sign-in.
    startTransition(() => {
      forget()
      navigate(to, { replace: true, state })
    })
  }

  return <AuthContext.Provider value={{
    user, logout, authenticate, refreshUser, temporary, status,
    ready: status === 'ready', isAuthenticated: status === 'ready' && Boolean(user),
  }}>{children}</AuthContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used within AuthProvider')
  return context
}
