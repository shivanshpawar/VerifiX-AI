import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { api } from '../src/lib/api'
import { ScanPendingError, submitScan } from '../src/lib/scan'

const jobId = '12345678-1234-4123-8123-123456789abc'
const pending = { status: 202, data: { jobId } }
const completed = { status: 200, data: { verdict: 'AUTHENTIC', signals: [], scorePercent: 0 } }
const gateway = { response: { status: 504, data: 'Gateway Timeout' } }
let controller

beforeEach(() => {
  vi.useFakeTimers()
  controller = new AbortController()
  vi.spyOn(api, 'post').mockResolvedValue(pending)
  vi.spyOn(api, 'get').mockResolvedValue(completed)
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

it('waits past the old timeout and survives a gateway error without sending the image twice', async () => {
  api.get.mockResolvedValue(pending)
  const form = new FormData()
  const scan = submitScan(form, true, controller.signal)
  await vi.advanceTimersByTimeAsync(60000)
  api.get.mockRejectedValueOnce(gateway).mockResolvedValueOnce(completed)
  await vi.advanceTimersByTimeAsync(6000)
  expect(await scan).toEqual(completed.data)
  expect(api.post).toHaveBeenCalledExactlyOnceWith('/scan/image', form,
    expect.objectContaining({ params: { async: 1 }, signal: controller.signal }))
  expect(api.get).toHaveBeenCalledTimes(22)
  expect(api.get.mock.calls.every(([path]) => path === '/scan/status/' + jobId)).toBe(true)
  expect(vi.getTimerCount()).toBe(0)
})

it('checks the guest receipt if the upload acknowledgement is lost', async () => {
  api.post.mockRejectedValueOnce(gateway)
  const scan = submitScan(new FormData(), false, controller.signal)
  const [path, , options] = api.post.mock.calls[0]
  expect(path).toBe('/scan/guest/image')
  const id = options.headers['X-Scan-Id']
  expect(id).toMatch(/^[a-f0-9-]{36}$/)
  await vi.advanceTimersByTimeAsync(3000)
  expect(await scan).toEqual(completed.data)
  expect(api.get).toHaveBeenCalledExactlyOnceWith('/scan/guest/status/' + id, { signal: controller.signal })
  expect(api.post).toHaveBeenCalledTimes(1)
})

it('stops on an explicit detector error so a new attempt can resume on the server', async () => {
  const terminal = { response: { status: 504, data: { code: 'DETECTION_TIMEOUT' } } }
  api.get.mockRejectedValueOnce(terminal)
  const scan = expect(submitScan(new FormData(), true, controller.signal)).rejects.toBe(terminal)
  await vi.advanceTimersByTimeAsync(3000)
  await scan
  expect(api.get).toHaveBeenCalledTimes(1)
  expect(vi.getTimerCount()).toBe(0)
})

it('leaves a recoverable receipt when the polling budget is exhausted', async () => {
  api.get.mockResolvedValue(pending)
  const scan = expect(submitScan(new FormData(), true, controller.signal)).rejects
    .toMatchObject({ jobId, constructor: ScanPendingError })
  await vi.advanceTimersByTimeAsync(240000)
  await scan
  expect(vi.getTimerCount()).toBe(0)
})

it('cancels the next poll immediately on navigation or session expiry', async () => {
  const scan = expect(submitScan(new FormData(), true, controller.signal)).rejects
    .toMatchObject({ name: 'AbortError' })
  await vi.advanceTimersByTimeAsync(1500)
  controller.abort()
  await scan
  expect(vi.getTimerCount()).toBe(0)
  expect(api.get).not.toHaveBeenCalled()
})

it('retains the receipt and stops polling on a status rate limit', async () => {
  api.get.mockRejectedValueOnce({ response: { status: 429, data: { code: 'RATE_LIMIT' } } })
  const scan = expect(submitScan(new FormData(), false, controller.signal)).rejects.toMatchObject({ jobId })
  await vi.advanceTimersByTimeAsync(3000)
  await scan
  expect(vi.getTimerCount()).toBe(0)
  expect(await submitScan(null, false, controller.signal, jobId)).toBe(completed.data)
  expect(api.post).toHaveBeenCalledTimes(1)
})

it('rejects invalid receipts and non-result pages from a misconfigured proxy', async () => {
  api.post.mockResolvedValueOnce({ status: 202, data: { jobId: '../invalid' } })
    .mockResolvedValueOnce({ status: 200, data: '<html></html>' })
  await expect(submitScan(new FormData(), false, controller.signal)).rejects.toThrow('Invalid scan receipt')
  await expect(submitScan(new FormData(), false, controller.signal)).rejects.toThrow('Invalid scan result')
  expect(api.get).not.toHaveBeenCalled()
})
