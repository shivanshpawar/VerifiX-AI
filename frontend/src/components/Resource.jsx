import { useEffect, useState } from 'react'
import { api, messageFor } from '../lib/api'

// Key the request by URL so an earlier page or scan can never render under a new URL.
export default function Resource({ url, children }) {
  const [attempt, setAttempt] = useState(0)
  return <Request key={url + ':' + attempt} url={url} retry={() => setAttempt(n => n + 1)}>{children}</Request>
}

function Request({ url, retry, children }) {
  const [state, setState] = useState({})
  useEffect(() => {
    const controller = new AbortController()
    api.get(url, { signal: controller.signal }).then(({ data }) => {
      if (!controller.signal.aborted) setState({ data })
    }).catch(error => {
      if (!controller.signal.aborted) setState({ error: messageFor(error) })
    })
    return () => controller.abort()
  }, [url])
  if (state.error) return <div className="space-y-3">
    <p role="alert" className="text-sm text-(--danger)">{state.error}</p>
    <button onClick={retry} className="btn-secondary glass">Retry</button>
  </div>
  if (!state.data) return <p role="status" className="text-(--gray)">Loading…</p>
  return children(state.data)
}
