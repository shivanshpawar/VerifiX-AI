import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { pageMeta, siteOrigin } from '../lib/site'

const origin = siteOrigin(import.meta.env.VITE_SITE_URL)

export default function PageMetadata() {
  const { pathname } = useLocation()
  useEffect(() => {
    const { title, tags, schema } = pageMeta(pathname, origin)
    document.title = title
    document.head.querySelectorAll('[data-page-meta]').forEach(node => node.remove())
    for (const attrs of tags) {
      const node = document.createElement(attrs.rel ? 'link' : 'meta')
      node.dataset.pageMeta = ''
      for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value)
      document.head.append(node)
    }
    if (schema) {
      const node = document.createElement('script')
      node.dataset.pageMeta = ''
      node.type = 'application/ld+json'
      node.textContent = JSON.stringify(schema)
      document.head.append(node)
    }
  }, [pathname])
  return null
}
