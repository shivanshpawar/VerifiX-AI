import { api } from './api'

const receiptId = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
const pollMs = 3000
const pollDeadlineMs = 240000

export class ScanPendingError extends Error {
  constructor(id, message = 'We couldn’t retrieve the result. You can check again without uploading the image a second time.') {
    super(message)
    this.jobId = id
  }
}

function waitForPoll(signal) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted()
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', cancel)
      resolve()
    }, pollMs)
    function cancel() {
      clearTimeout(timer)
      reject(signal.reason)
    }
    signal.addEventListener('abort', cancel, { once: true })
  })
}

function temporaryFailure(error) {
  const { response } = error
  if (!response) return ['ERR_NETWORK', 'ECONNABORTED', 'ETIMEDOUT'].includes(error.code)
  if (response.data?.code) return response.data.code === 'NOT_READY'
  if (typeof response.data?.message === 'string' && response.status !== 504) return false
  return [408, 502, 503, 504].includes(response.status)
}

function completed(data) {
  if (typeof data?.verdict !== 'string' || !Array.isArray(data.signals)) {
    throw new Error('Invalid scan result')
  }
  return data
}

export async function submitScan(form, member, signal, previousId = null) {
  const base = member ? '/scan' : '/scan/guest'
  let id = previousId
  signal.throwIfAborted()
  if (!id) {
    // Keep the receipt even if a proxy drops the upload acknowledgement.
    const requestedId = globalThis.crypto?.randomUUID?.()
    try {
      const response = await api.post(base + '/image', form, {
        params: { async: 1 }, signal, timeout: 115000,
        headers: requestedId ? { 'X-Scan-Id': requestedId } : {},
      })
      if (response.status !== 202) return completed(response.data)
      id = response.data?.jobId
    } catch (error) {
      if (signal.aborted || !requestedId || !temporaryFailure(error) || error.response?.data?.code) throw error
      id = requestedId
    }
  }
  if (typeof id !== 'string' || !receiptId.test(id)) throw new Error('Invalid scan receipt')

  const deadline = Date.now() + pollDeadlineMs
  let failures = 0
  if (!previousId) await waitForPoll(signal)
  while (Date.now() < deadline) {
    signal.throwIfAborted()
    try {
      const result = await api.get(base + '/status/' + id, { signal })
      if (result.status !== 202) return completed(result.data)
      failures = 0
    } catch (error) {
      // A terminal detector error needs a new attempt. A lost connection only needs another read.
      if (signal.aborted) throw error
      if (error.response?.status === 429) {
        throw new ScanPendingError(id, 'Too many requests. Wait a few minutes, then check the result again.')
      }
      if (!temporaryFailure(error)) throw error
      if (++failures > 3) throw new ScanPendingError(id)
    }
    await waitForPoll(signal)
  }
  throw new ScanPendingError(id)
}
