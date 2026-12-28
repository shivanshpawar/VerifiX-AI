// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider } from '../src/context/AuthContext'
import { api } from '../src/lib/api'
import ProtectedRoute from '../src/routes/ProtectedRoute'
import AppRoutes from '../src/routes/AppRoutes'
import Scan from '../src/pages/Scan'
import Hero from '../src/components/landing/Hero'
import Problem from '../src/components/landing/Problem'
import Solution from '../src/components/landing/Solution'
import Navbar from '../src/components/layout/Navbar'
import Footer from '../src/components/layout/Footer'
import SignUp from '../src/pages/SignUp'
import History from '../src/pages/History'
import Dashboard from '../src/pages/Dashboard'
import ScanResult from '../src/components/ScanResult'

const user = { userId: '1', email: 'test@example.com' }
const result = {
  scanId: 'first', verdict: 'MANIPULATED', scorePercent: 99, reportStatus: 'fallback',
  signals: [{ category: 'combined', status: 'MANIPULATED', scorePercent: 99.8 }],
  report: { summary: 'Possible manipulation.', what_this_means: ['No breakdown.'], recommended_action: 'Request the original.' },
}
const member = { data: { user } }
const signedOut = { response: { status: 401 } }

// jsdom exposes the dialog element but does not implement its modal methods.
HTMLDialogElement.prototype.showModal ??= function () { this.open = true }
HTMLDialogElement.prototype.close ??= function () { this.open = false }

function mount(view) {
  return render(<MemoryRouter><AuthProvider>
    <ProtectedRoute allowGuest>{view}</ProtectedRoute>
  </AuthProvider></MemoryRouter>)
}
function openPage(path) {
  return render(<MemoryRouter initialEntries={[path]}><AuthProvider><AppRoutes /></AuthProvider></MemoryRouter>)
}

async function submitSignIn() {
  // The first visit imports the sign-in route and its assets on demand.
  const button = await screen.findByRole('button', { name: 'Sign In' }, { timeout: 4000 })
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: user.email } })
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'a test password' } })
  fireEvent.click(button)
}
function choose(name, type = 'image/png') {
  const file = new File(['data'], name, { type })
  fireEvent.change(screen.getByLabelText('Image file'), { target: { files: [file] } })
  return file
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  localStorage.setItem('verifix_scan_sidebar_open', 'false')
  vi.spyOn(api, 'get').mockResolvedValue(member)
  vi.spyOn(api, 'post')
  vi.spyOn(api, 'delete')
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} })
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  URL.createObjectURL = vi.fn(file => 'blob:' + file.name)
  URL.revokeObjectURL = vi.fn()
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('does not enable a guest scan while identity is unresolved or offline', async () => {
  api.get.mockRejectedValueOnce({ response: { status: 503 } })
  mount(<Scan />)
  expect(screen.queryByText('Analyze image')).toBeNull()
  expect((await screen.findByRole('alert')).textContent).toContain('session')
  expect(screen.queryByText('Analyze image')).toBeNull()
  fireEvent.click(screen.getByText('Retry'))
  await screen.findByLabelText('Title')
  expect(api.post).not.toHaveBeenCalled()
})

it('locks the selected file during the scan, binds the result and releases previews', async () => {
  const upload = Promise.withResolvers()
  api.post.mockReturnValueOnce(upload.promise)
  const view = mount(<Scan />)
  const picker = await screen.findByRole('button', { name: 'Choose an image' })
  expect(picker.tagName).toBe('BUTTON')
  const previewBox = screen.getByText('No image selected').parentElement
  expect(previewBox.className).toContain('h-70 sm:h-110')
  const first = choose('first.png')
  expect(screen.getByAltText('Preview').parentElement).toBe(previewBox)
  fireEvent.click(screen.getByText('Analyze image'))
  expect(picker.disabled).toBe(true)
  expect(screen.getByLabelText('Title').disabled).toBe(true)
  choose('second.png')
  fireEvent.drop(picker, { dataTransfer: { files: [new File(['x'], 'third.png', { type: 'image/png' })] } })
  expect(screen.getByAltText('Preview').src).toBe('blob:first.png')
  const [path, body] = api.post.mock.calls[0]
  expect(path).toBe('/scan/image')
  expect(body.get('image')).toBe(first)
  await act(async () => upload.resolve({ data: result }))
  expect(screen.getByText('Possible manipulation.')).toBeTruthy()
  expect(screen.getByText('No individual scores were supplied for this scan.')).toBeTruthy()
  expect(screen.getByText('Manipulation likelihood · 99%')).toBeTruthy()
  expect(screen.getByText('Can I trust this image?')).toBeTruthy()
  expect(screen.getByText(/Don’t rely on this image as an unedited photo/)).toBeTruthy()
  expect(screen.getByText(/Combined score · 99.8/)).toBeTruthy()
  expect(api.get).toHaveBeenCalledTimes(1)
  choose('wrong.svg', 'image/svg+xml')
  expect(screen.queryByAltText('Preview')).toBeNull()
  expect(screen.queryByText('Possible manipulation.')).toBeNull()
  expect(screen.getByText('Analyze image').disabled).toBe(true)
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:first.png')
  choose('next.png')
  view.unmount()
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:next.png')
})

it('keeps a scan in progress when the open browser tab loses focus', async () => {
  const upload = Promise.withResolvers()
  api.post.mockReturnValueOnce(upload.promise)
  mount(<Scan />)
  await screen.findByText('Analyze image')
  choose('pattern.jpg', 'image/jpeg')
  fireEvent.click(screen.getByText('Analyze image'))
  const [, , { signal }] = api.post.mock.calls[0]
  fireEvent.blur(window)
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
  fireEvent(document, new Event('visibilitychange'))
  expect(signal.aborted).toBe(false)
  await act(async () => upload.resolve({ data: result }))
  expect(screen.getByText('Possible manipulation.')).toBeTruthy()
  expect(api.post).toHaveBeenCalledTimes(1)
})

it('keeps a missing score distinct from measured zero and shows a status without a chart value', () => {
  render(<ScanResult result={{ ...result, scorePercent: null, verdict: 'INCONCLUSIVE', signals: [
    { category: 'context', status: 'UNAVAILABLE', scorePercent: null },
    { category: 'detail', number: 2, status: 'AUTHENTIC', scorePercent: 0 },
  ] }} />)
  expect(screen.getByText('Manipulation likelihood · Unavailable')).toBeTruthy()
  expect(screen.getByText('1 scored signal')).toBeTruthy()
  expect(screen.getByText(/Image Context · Unavailable/)).toBeTruthy()
  expect(screen.getByText(/Detail Consistency · 0%/)).toBeTruthy()
})

it('issues guest requests only after a 401 and allows retry after a provider outage', async () => {
  api.get.mockRejectedValueOnce(signedOut)
  api.post.mockRejectedValueOnce({ response: { status: 502, data: { message: 'Retry detection' } } })
    .mockResolvedValueOnce({ data: { ...result, guest: true } })
  mount(<Scan />)
  await screen.findByText('Analyze image')
  choose('guest.png')
  fireEvent.click(screen.getByText('Analyze image'))
  await screen.findByText('Retry detection')
  fireEvent.click(screen.getByText('Analyze image'))
  expect((await screen.findByText('Free scan used')).disabled).toBe(true)
  expect(api.post.mock.calls[0][0]).toBe('/scan/guest/image')
  expect(localStorage.getItem('verifix_guest_scan_used')).toBeNull()
})

it('manual sign-out from a private report goes home and drops the return path', async () => {
  api.get.mockResolvedValueOnce(member).mockResolvedValueOnce({ data: result })
  api.post.mockResolvedValueOnce({ status: 204 })
  openPage('/history/0123456789abcdef01234567')
  await screen.findByText('Possible manipulation.', {}, { timeout: 4000 })
  fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
  await screen.findByText('Deepfakes Are Rising')
  expect(screen.queryByText('Possible manipulation.')).toBeNull()
  const nav = screen.getByRole('navigation')
  expect(within(nav).getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/signin')
})

it('retains the session and displays an error when the logout request fails', async () => {
  localStorage.setItem('verifix_auth_token', 'obsolete')
  api.post.mockRejectedValueOnce(new Error('offline'))
  mount(<Scan />)
  fireEvent.click(await screen.findByText('Sign out'))
  await screen.findByRole('alert')
  expect(screen.getByLabelText('Title')).toBeTruthy()
  expect(localStorage.getItem('verifix_auth_token')).toBeNull()
})

it('rejects oversized UTF-8 passwords before registration', async () => {
  api.get.mockRejectedValueOnce(signedOut)
  mount(<SignUp />)
  await screen.findByText('Create account')
  for (const [name, value] of [['First name', 'Ada'], ['Last name', 'Test'], ['Email', user.email], ['Password', '🖼'.repeat(19)]]) {
    fireEvent.change(screen.getByLabelText(name), { target: { value } })
  }
  fireEvent.click(screen.getByText('Create account'))
  expect((await screen.findByRole('alert')).textContent).toContain('72 UTF-8 bytes')
  expect(api.post).not.toHaveBeenCalled()
})

it('reserves the same desktop panel and image area on both account pages before the image loads', async () => {
  api.get.mockRejectedValueOnce(signedOut)
  const { container } = openPage('/signin')
  await screen.findByLabelText('Email', {}, { timeout: 4000 })
  function layout() {
    const image = container.querySelector('img')
    const frame = image.parentElement
    const panel = frame.parentElement
    expect(image.classList.contains('absolute')).toBe(true)
    expect(Number(image.getAttribute('width')) / Number(image.getAttribute('height'))).toBe(75 / 56)
    expect(frame.className).toContain('aspect-75/56 lg:aspect-auto')
    expect(panel.classList.contains('lg:min-h-156')).toBe(true) // 156 × 0.25rem = 39rem
    return [panel.className, frame.className, frame.nextElementSibling.className]
  }
  const signIn = layout()
  fireEvent.click(screen.getByRole('link', { name: 'Sign up' }))
  await screen.findByLabelText('First name')
  expect(layout()).toEqual(signIn)
})

it('reserves the landing illustrations and icon sizes before download', () => {
  const { container } = render(<><Problem /><Solution /></>)
  const dimensions = [...container.querySelectorAll('img')].map(image => [
    Number(image.getAttribute('width')), Number(image.getAttribute('height')),
  ])
  expect(dimensions).toEqual([[40, 40], [40, 40], [40, 40], [40, 40], [1056, 1124], [1536, 1024]])
})

it('lets the user cancel deletion in History with Cancel or Escape without calling the API', async () => {
  api.get.mockResolvedValueOnce(member).mockResolvedValueOnce({ data: {
    page: 1, total: 1, data: [{ ...result, title: 'Keep this scan', thumbnail: 'test' }],
  } })
  mount(<History />)
  const trigger = await screen.findByRole('button', { name: 'Delete' })
  expect(screen.getByAltText('Keep this scan').getAttribute('width')).toBe('120')
  for (const cancel of ['button', 'escape']) {
    fireEvent.click(trigger)
    const dialog = screen.getByRole('dialog', { name: 'Delete this scan?' })
    expect(within(dialog).getByText('Keep this scan')).toBeTruthy()
    if (cancel === 'button') fireEvent.click(within(dialog).getByText('Cancel'))
    else fireEvent(dialog, new Event('cancel', { cancelable: true }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByText('Keep this scan')).toBeTruthy()
  }
  expect(api.delete).not.toHaveBeenCalled()
})

it('keeps deletion tied to the chosen scan, blocks duplicate requests and shows failures in the dialog', async () => {
  api.get.mockResolvedValueOnce(member).mockResolvedValueOnce({ data: {
    page: 1, total: 2, data: [result, { ...result, scanId: 'second', title: 'Selected scan' }],
  } })
  const pending = Promise.withResolvers()
  api.delete.mockReturnValueOnce(pending.promise)
  mount(<History />)
  fireEvent.click((await screen.findAllByRole('button', { name: 'Delete' }))[1])
  expect(api.delete).not.toHaveBeenCalled()
  const dialog = screen.getByRole('dialog')
  expect(within(dialog).getByText('Selected scan')).toBeTruthy()
  const submit = within(dialog).getByText('Delete scan')
  fireEvent.click(submit)
  expect(submit.disabled).toBe(true)
  fireEvent.click(submit)
  expect(api.delete).toHaveBeenCalledTimes(1)
  expect(api.delete.mock.calls[0][0]).toBe('/history/second')
  await act(async () => pending.reject({ response: { data: { message: 'Delete failed' } } }))
  expect(within(dialog).getByRole('alert').textContent).toBe('Delete failed')
  expect(submit.disabled).toBe(false)
  fireEvent.click(within(dialog).getByText('Cancel'))
  expect(screen.getByText('Selected scan')).toBeTruthy()
})

it('returns to the previous page when the last result on a page is deleted', async () => {
  const page = (n, total) => ({ data: { page: n, total, data: [{ ...result, title: 'Page entry ' + n }] } })
  api.get.mockResolvedValueOnce(member).mockResolvedValueOnce(page(1, 10))
    .mockResolvedValueOnce(page(2, 10)).mockResolvedValueOnce(page(1, 9))
  api.delete.mockResolvedValueOnce({ status: 204 })
  mount(<History />)
  await screen.findByText('Page entry 1')
  fireEvent.click(screen.getByText('Next'))
  await screen.findByText('Page entry 2')
  fireEvent.click(screen.getByText('Delete'))
  expect(api.delete).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Delete scan' }))
  await screen.findByText('Page entry 1')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(api.get.mock.calls.at(-1)[1].params.page).toBe(1)
  expect(screen.getByText('Next').disabled).toBe(true)
})

it.each([
  ['/dashboard', 'History'],
  ['/history', null],
  ['/history/0123456789abcdef01234567', 'Back to history'],
])('provides the correct scan actions on %s', async (path, historyLabel) => {
  api.get.mockResolvedValueOnce(member).mockResolvedValue({ data: {
    ...result, data: [], page: 1, total: 0, stats: {}, recentActivity: [],
  } })
  openPage(path)
  const scan = await screen.findByRole('link', { name: 'New scan' }, { timeout: 4000 })
  expect(scan.getAttribute('href')).toBe('/scan')
  const actions = within(scan.parentElement)
  if (historyLabel) {
    expect(actions.getByRole('link', { name: historyLabel }).getAttribute('href')).toBe('/history')
  } else {
    expect(actions.getAllByRole('link')).toHaveLength(1)
  }
})

it('renders review counts and recent risk from the dashboard response', async () => {
  api.get.mockResolvedValueOnce(member).mockResolvedValueOnce({ data: {
    stats: { authentic: 0, manipulated: 1, needsReview: 2, totalScans: 3, uniqueImages: 1 },
    recentActivity: [{ ...result, title: 'Dashboard image' }],
  } })
  mount(<Dashboard />)
  await waitFor(() => expect(screen.getByText('Dashboard image')).toBeTruthy())
  expect(screen.getByText('Needs review')).toBeTruthy()
  expect(screen.getByText('2')).toBeTruthy()
  expect(screen.getByText('Risk 99%')).toBeTruthy()
})

it.each([false, true])('matches dashboard and scan bars and keeps keyboard navigation with reduced motion %s', async reduced => {
  vi.stubGlobal('matchMedia', query => ({
    matches: reduced && query.includes('prefers-reduced-motion'), addEventListener() {}, removeEventListener() {},
  }))
  // Recharts compares frame timestamps to performance.now(). Vitest and jsdom have separate time origins.
  const nextFrame = window.requestAnimationFrame.bind(window)
  vi.stubGlobal('requestAnimationFrame', callback => nextFrame(() => callback(performance.now())))
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function () {
    // A tick label is much smaller than the container it is measured against.
    return this.tagName === 'SPAN' ? new DOMRect(0, 0, 48, 12) : new DOMRect(0, 0, 480, 280)
  })
  api.get.mockResolvedValueOnce(member).mockResolvedValueOnce({ data: {
    stats: { authentic: 12, manipulated: 17, needsReview: 0, totalScans: 29, uniqueImages: 29 },
    recentActivity: [],
  } })
  const { container } = mount(<><Dashboard /><ScanResult result={result} /></>)
  const surfaces = () => Array.from(container.querySelectorAll('svg.recharts-surface[tabindex="0"]'))
  await waitFor(() => expect(surfaces()).toHaveLength(3))
  await waitFor(() => {
    const bars = container.querySelectorAll('.recharts-bar-rectangle path')
    expect(bars).toHaveLength(3)
    for (const bar of bars) {
      expect(bar.getAttribute('width')).toBe('48')
      expect(bar.getAttribute('d')).toContain('A 8,8,')
      expect(bar.getAttribute('stroke')).toBe(bar.getAttribute('fill'))
      expect(bar.getAttribute('fill-opacity')).toBe('0.88')
    }
  }, { timeout: 2500, onTimeout: error => error })
  for (const svg of surfaces()) {
    for (const pointerType of ['mouse', 'touch']) {
      fireEvent.pointerDown(svg, { pointerType })
      await act(async () => svg.focus())
      expect(document.activeElement).toBe(svg)
      expect(svg.matches('.recharts-wrapper :focus')).toBe(true)
      fireEvent.keyDown(svg, { key: 'ArrowRight' })
      expect(document.activeElement).toBe(svg)
      expect(container.querySelector('[data-pointer], [aria-selected="true"]')).toBeNull()
      await act(async () => svg.blur())
      expect(svg.matches(':focus')).toBe(false)
    }
  }
})

it.each([250, 360])('keeps flat tops and proportional corners in a dense %d px scan chart', async width => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    width, height: 320, top: 0, left: 0, bottom: 320, right: width,
  })
  const signals = Array.from({ length: 9 }, (_, i) => ({
    category: 'detail', number: i + 1, scorePercent: 75, status: 'MANIPULATED',
  }))
  const { container } = render(<ScanResult result={{ ...result, signals }} />)
  await waitFor(() => {
    const bars = container.querySelectorAll('.recharts-bar-rectangle path')
    expect(bars).toHaveLength(10)
    for (const bar of bars) {
      const radius = Number(bar.getAttribute('d').match(/A\s*([\d.]+)/)?.[1])
      expect(radius).toBeCloseTo(Number(bar.getAttribute('width')) / 6, 1)
      expect(radius).toBeLessThan(8)
    }
  }, { onTimeout: error => error })
})

it.each([250, 360, 690, 1030])('keeps the verdict rightmost in a %d px chart', async width => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    width, height: 410, top: 0, left: 0, bottom: 410, right: width,
  })
  const signals = [
    ...result.signals,
    { category: 'detail', number: 3, status: 'AUTHENTIC', scorePercent: 45 },
    { category: 'detail', number: 2, status: 'AUTHENTIC', scorePercent: 1 },
  ]
  const { container } = render(<ScanResult result={{ ...result, scorePercent: 7, verdict: 'AUTHENTIC', signals }} />)
  await waitFor(() => {
    const ticks = Array.from(container.querySelectorAll('svg text[transform^="rotate(-90 "]'))
    const labels = ticks.map(node => node.textContent)
    expect(labels).toEqual(['Detail Consistency 2', 'Detail Consistency 3', 'Final AI Verdict'])
    const positions = ticks.map(node => Number(node.getAttribute('x')))
    expect(positions[0]).toBeLessThan(positions[1])
    expect(positions[1]).toBeLessThan(positions[2])
    expect(positions[2]).toBeLessThan(width)
    const bars = container.querySelectorAll('.recharts-bar-rectangle path')
    expect(bars).toHaveLength(3)
    expect(bars[2].getAttribute('fill')).toBe('var(--success)')
  }, { onTimeout: error => error })
})

it('keeps the original three hero lines and flexible phone text', () => {
  const { container } = render(<MemoryRouter><Hero /></MemoryRouter>)
  const lines = Array.from(container.querySelectorAll('#hero p > span'))
  expect(lines.map(line => line.textContent.trim())).toEqual([
    'VerifiX is a web platform detecting deepfake images using multi-model AI,',
    'examining visual inconsistencies and helping users verify authenticity',
    'before trusting or sharing digital media.',
  ])
  expect(lines.every(line => line.classList.contains('md:block') && !line.classList.contains('block'))).toBe(true)
})

it('keeps both brand links on the same responsive frame for a signed-out visitor', async () => {
  api.get.mockResolvedValueOnce({ data: { user: null } })
  mount(<><Navbar /><Footer /></>)
  const links = await screen.findAllByRole('link', { name: 'VerifiX' })
  expect(links).toHaveLength(2)
  expect(links[0].className).toBe(links[1].className)
  for (const link of links) {
    expect(link.closest('.brand-frame')).toBeTruthy()
    expect(link.closest('.brand-content')).toBeTruthy()
  }
})

it('supports closing the mobile menu with Escape and restores focus', async () => {
  mount(<Navbar />)
  const trigger = await screen.findByLabelText('Open menu')
  expect(screen.getAllByRole('button', { name: 'Sign out' })).toHaveLength(1)
  fireEvent.click(trigger)
  const menu = document.getElementById(trigger.getAttribute('aria-controls'))
  expect(menu).toBeTruthy()
  expect(within(menu).getByRole('button', { name: 'Sign out' })).toBeTruthy()
  expect(trigger.getAttribute('aria-expanded')).toBe('true')
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(trigger.getAttribute('aria-expanded')).toBe('false')
  expect(document.activeElement).toBe(trigger)
})

it('drops the old preview and verdict when a different cookie session takes over', async () => {
  let sessions
  vi.stubGlobal('BroadcastChannel', class {
    constructor() { sessions = this }
    close() {}
  })
  api.get.mockResolvedValueOnce(member).mockResolvedValueOnce({ data: { user: { userId: 'other' } } })
  api.post.mockResolvedValueOnce({ data: result })
  mount(<Scan />)
  await screen.findByText('Analyze image')
  choose('private.png')
  fireEvent.click(screen.getByText('Analyze image'))
  await screen.findByText('Possible manipulation.')
  await act(async () => sessions.onmessage({ data: 'changed' }))
  expect(screen.queryByText('Possible manipulation.')).toBeNull()
  expect(screen.queryByAltText('Preview')).toBeNull()
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:private.png')
  expect(api.get).toHaveBeenCalledTimes(2)
})

it('opens sign-in when another tab ends the session and the browser blocks BroadcastChannel', async () => {
  vi.stubGlobal('BroadcastChannel', class {
    constructor() { throw new DOMException('Blocked', 'SecurityError') }
  })
  openPage('/scan')
  await screen.findByLabelText('Title')
  api.get.mockRejectedValueOnce(signedOut)
  await act(async () => window.dispatchEvent(new StorageEvent('storage', { key: 'verifix-session', newValue: 'changed' })))
  await screen.findByText('Your session ended. Sign in again to continue.', {}, { timeout: 4000 })
  expect(api.get).toHaveBeenCalledTimes(2)
  expect(screen.queryByText('Guest mode')).toBeNull()
  expect(screen.queryByText('Retry')).toBeNull()
})

it('keeps a guest scan available while another request is still processing', async () => {
  api.get.mockRejectedValueOnce(signedOut)
  api.post.mockRejectedValueOnce({ response: { status: 409, data: { code: 'TRIAL_PENDING', message: 'Processing another scan' } } })
  mount(<Scan />)
  await screen.findByText('Analyze image')
  choose('guest.png')
  fireEvent.click(screen.getByText('Analyze image'))
  await screen.findByText('Processing another scan')
  expect(screen.getByText('Analyze image').disabled).toBe(false)
})

it('checks an interrupted scan without re-uploading or changing its title or preview', async () => {
  const jobId = '12345678-1234-4123-8123-123456789abc'
  mount(<Scan />)
  await screen.findByLabelText('Title')
  vi.useFakeTimers()
  try {
    api.post.mockResolvedValueOnce({ status: 202, data: { jobId } })
    api.get.mockRejectedValue({ code: 'ERR_NETWORK' })
    choose('pattern.png')
    fireEvent.click(screen.getByText('Analyze image'))
    await act(async () => { await vi.advanceTimersByTimeAsync(3000) })
    expect(screen.getByText('Analyzing…').disabled).toBe(true)
    await act(async () => { await vi.advanceTimersByTimeAsync(9000) })
    expect(screen.getByLabelText('Title').disabled).toBe(true)
    expect(screen.getByAltText('Preview').src).toBe('blob:pattern.png')
    api.get.mockResolvedValueOnce({ status: 200, data: result })
    await act(async () => fireEvent.click(screen.getByText('Check result')))
    expect(screen.getByText('Possible manipulation.')).toBeTruthy()
    expect(screen.getByLabelText('Title').disabled).toBe(false)
    expect(api.get.mock.calls.at(-1)[0]).toBe('/scan/status/' + jobId)
    expect(api.post).toHaveBeenCalledTimes(1)
  } finally {
    vi.useRealTimers()
  }
})

it('centers the pending and failed session screens and keeps sign-in reachable', async () => {
  const pending = Promise.withResolvers()
  api.get.mockReturnValueOnce(pending.promise)
  api.post.mockResolvedValueOnce(member)
  openPage('/scan')
  const checking = await screen.findByText('Checking session…')
  expect(checking.closest('main').classList.contains('place-items-center')).toBe(true)
  expect(checking.closest('main').classList.contains('min-h-dvh')).toBe(true)
  await act(async () => pending.reject({ response: { status: 503 } }))
  const error = await screen.findByText('We couldn’t check your session. Try again to continue.')
  expect(error.closest('main').classList.contains('place-items-center')).toBe(true)
  expect(screen.queryByText('Guest mode')).toBeNull()
  fireEvent.click(screen.getByRole('link', { name: 'Sign in again' }))
  await submitSignIn()
  expect(await screen.findByLabelText('Title')).toBeTruthy()
  expect(api.post.mock.calls[0][0]).toBe('/auth/login')
  expect(api.get.mock.calls.map(([url]) => url)).toEqual(['/auth/session', '/auth/me'])
})

it.each([204, 401])('signs out from the recovery screen on %d and lets a member sign back in', async status => {
  api.get.mockRejectedValueOnce({ response: { status: 503 } })
  if (status === 401) api.post.mockRejectedValueOnce(signedOut)
  else api.post.mockResolvedValueOnce({ status })
  api.post.mockResolvedValueOnce(member)
  openPage('/scan')
  fireEvent.click(await screen.findByRole('button', { name: 'Sign out' }))
  await submitSignIn()
  expect(await screen.findByLabelText('Title')).toBeTruthy()
  expect(api.post.mock.calls.map(([url]) => url)).toEqual(['/auth/logout', '/auth/login'])
})

it('keeps recovery options after sign-out cannot be confirmed', async () => {
  api.get.mockRejectedValueOnce({ response: { status: 503 } })
  api.post.mockRejectedValueOnce(new Error('offline'))
  openPage('/history')
  fireEvent.click(await screen.findByRole('button', { name: 'Sign out' }))
  expect(await screen.findByText(/couldn’t confirm sign-out/)).toBeTruthy()
  fireEvent.click(screen.getByRole('link', { name: 'Sign in again' }))
  expect(await screen.findByLabelText('Email')).toBeTruthy()
})

it('drops private content and allows a different sign-in after an existing session cannot be verified', async () => {
  let sessions
  vi.stubGlobal('BroadcastChannel', class {
    constructor() { sessions = this }
    postMessage() {}
    close() {}
  })
  const next = { data: { user: { ...user, userId: '2' } } }
  api.get.mockResolvedValueOnce(member).mockRejectedValueOnce({ response: { status: 503 } }).mockResolvedValueOnce(next)
  api.post.mockResolvedValueOnce(next)
  openPage('/scan')
  await screen.findByLabelText('Title')
  choose('previous.png')
  await act(async () => sessions.onmessage({ data: 'changed' }))
  expect(screen.queryByAltText('Preview')).toBeNull()
  fireEvent.click(await screen.findByRole('link', { name: 'Sign in again' }))
  await submitSignIn()
  expect(await screen.findByLabelText('Title')).toBeTruthy()
  expect(screen.queryByAltText('Preview')).toBeNull()
  expect(api.get).toHaveBeenCalledTimes(3)
})

it('signs in again after an expired session and returns to the requested saved scan', async () => {
  const scanId = '1234567890abcdef12345678'
  const saved = { ...result, signals: [
    { category: 'scene', number: 2, status: 'AUTHENTIC', scorePercent: 14 },
    { category: 'detail', number: 3, status: 'MANIPULATED', scorePercent: 89 },
    { category: 'additional', number: 1, status: 'UNAVAILABLE', scorePercent: null },
  ] }
  api.get.mockRejectedValueOnce(signedOut).mockResolvedValueOnce(member).mockResolvedValueOnce({ data: saved })
  api.post.mockResolvedValueOnce(member)
  openPage('/history/' + scanId)
  await submitSignIn()
  const details = await screen.findByText('Score details and what each check examines')
  fireEvent.click(details)
  expect(screen.getByText(/Whole Scene Check · 14%/)).toBeTruthy()
  expect(screen.getByText(/Detail Consistency · 89%/)).toBeTruthy()
  expect(screen.getByText(/Additional Check · Unavailable/)).toBeTruthy()
  expect(screen.getByText(/Don’t rely on this image as an unedited photo/)).toBeTruthy()
  expect(screen.getByText(/textures or the way edges blend/)).toBeTruthy()
  expect(api.get.mock.calls.at(-1)[0]).toBe('/history/' + scanId)
})

it('automatically clears an idle session and lets the member sign back in without retry or logout', async () => {
  api.get.mockResolvedValueOnce({ data: { user, sessionRemainingMs: 450 } })
  api.post.mockResolvedValueOnce(member)
  openPage('/scan')
  await screen.findByLabelText('Title')
  choose('private.png')
  await screen.findByText('Your session ended. Sign in again to continue.', {}, { timeout: 2500 })
  expect(screen.queryByText('Retry')).toBeNull()
  expect(screen.queryByAltText('Preview')).toBeNull()
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:private.png')
  expect(api.post).not.toHaveBeenCalled()
  expect(api.get).toHaveBeenCalledTimes(1)
  await submitSignIn()
  expect(await screen.findByLabelText('Title')).toBeTruthy()
  expect(screen.queryByAltText('Preview')).toBeNull()
})

it('leaves the connection error screen automatically when the session expires in a sleeping tab', async () => {
  api.get.mockResolvedValueOnce({ data: { user, sessionRemainingMs: 60000 } })
  const page = openPage('/scan')
  await screen.findByLabelText('Title')
  page.unmount()
  api.get.mockRejectedValueOnce({ response: { status: 503 } })
  openPage('/history')
  await screen.findByText('Retry')
  vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 61000)
  fireEvent(document, new Event('visibilitychange'))
  await screen.findByText('Your session ended. Sign in again to continue.')
  expect(screen.queryByText('Retry')).toBeNull()
  expect(api.post).not.toHaveBeenCalled()
})

it('skips recovery on reload when the last known session already expired and the service is offline', async () => {
  sessionStorage.setItem('verifix_session_expiry', String(Date.now() - 1000))
  api.get.mockRejectedValueOnce({ response: { status: 503 } })
  openPage('/scan')
  await screen.findByText('Your session ended. Sign in again to continue.')
  expect(sessionStorage.getItem('verifix_session_expiry')).toBeNull()
  expect(screen.queryByText('Retry')).toBeNull()
})

it('signs a member out immediately on a current API 401 even before the deadline', async () => {
  api.get.mockResolvedValueOnce({ data: { user, sessionRemainingMs: 60000 } })
  openPage('/scan')
  await screen.findByLabelText('Title')
  await act(async () => {
    const adapter = config => Promise.reject({ ...signedOut, config })
    await expect(api.request({ url: '/history', adapter })).rejects.toMatchObject(signedOut)
  })
  await screen.findByText('Your session ended. Sign in again to continue.')
  expect(screen.queryByText('Retry')).toBeNull()
  expect(screen.queryByText('Guest mode')).toBeNull()
  expect(api.post).not.toHaveBeenCalled()
})
