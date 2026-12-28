// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Link, MemoryRouter } from 'react-router-dom'
import { pageMeta, publicPaths, siteOrigin } from '../src/lib/site'
import PageMetadata from '../src/routes/PageMetadata'

afterEach(cleanup)

it('uses only public routes and a validated HTTPS origin for discovery links', () => {
  expect(publicPaths).toEqual(['/', '/scan', '/privacy', '/terms'])
  const origin = siteOrigin('https://images.example.com/')
  const titles = new Set()
  for (const path of publicPaths) {
    const { title, tags, schema } = pageMeta(path, origin)
    titles.add(title)
    expect(tags.find(tag => tag.rel === 'canonical').href).toBe(origin + path)
    expect(tags.find(tag => tag.property === 'og:url').content).toBe(origin + path)
    expect(tags.find(tag => tag.name === 'description').content).toBe(schema.description)
    expect(schema.url).toBe(origin + path)
  }
  expect(titles.size).toBe(publicPaths.length)
  for (const url of ['http://example.org', 'https://example.org/api', 'https://test@example.org']) {
    expect(() => siteOrigin(url)).toThrow()
  }
})

it('removes public metadata on private routes and restores exactly one canonical on return', () => {
  render(<MemoryRouter>
    <PageMetadata />
    <Link to="/history/private-id?key=secret">Report</Link>
    <Link to="/scan/?ref=example">Scan</Link>
  </MemoryRouter>)
  expect(document.title).toContain('Deepfake Detection')
  fireEvent.click(screen.getByText('Report'))
  expect(document.head.querySelector('meta[name="robots"]').content).toMatch(/noindex/)
  expect(document.head.querySelector('link[rel="canonical"]')).toBeNull()
  expect(document.head.innerHTML).not.toMatch(/private-id|secret|og:url|ld\+json/)
  fireEvent.click(screen.getByText('Scan'))
  const canonical = document.head.querySelectorAll('link[rel="canonical"]')
  expect(canonical).toHaveLength(1)
  expect(canonical[0].href).toMatch(/\/scan$/)
  expect(document.head.querySelectorAll('meta[name="description"]')).toHaveLength(1)
})
