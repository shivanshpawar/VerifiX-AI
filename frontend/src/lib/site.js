const pages = {
  '/': ['VerifiX | Deepfake Detection and AI Image Checker',
    'Check a photo for signs of AI generation or editing. See what the image checks found, where they disagree, and what to verify before sharing.'],
  '/scan': ['Scan an Image for Deepfakes and AI Edits | VerifiX',
    'Upload a JPEG, PNG, WebP or GIF to check for possible manipulation. Review the overall verdict, individual checks and limitations in plain language.'],
  '/privacy': ['How VerifiX Handles Your Images and Data',
    'Learn what happens to your uploads, how long scan results are kept, and what you can remove from your VerifiX history.'],
  '/terms': ['Terms of Use | VerifiX',
    'Read the rules for uploading images, using a free scan and interpreting VerifiX results responsibly.'],
}

export const publicPaths = Object.keys(pages)

export function siteOrigin(value) {
  const url = new URL(value || 'https://verifix.onrender.com')
  if (url.protocol !== 'https:' || url.href !== url.origin + '/') {
    throw new Error('VITE_SITE_URL must be the public HTTPS origin without a path.')
  }
  return url.origin
}

export function normalizedPath(path) {
  return path.toLowerCase().replace(/\/+$/, '') || '/'
}

// Only allowlisted page names can appear in discovery links and sharing metadata.
export function pageMeta(pathname, origin) {
  const path = normalizedPath(pathname)
  const page = pages[path]
  const privateTitles = { '/signin': 'Sign in', '/signup': 'Sign up', '/history': 'Scan history', '/dashboard': 'Dashboard' }
  const label = path.startsWith('/history/') ? 'Scan report' : privateTitles[path] || 'Page not found'
  const title = page?.[0] || label + ' | VerifiX'
  const tags = [{ name: 'robots', content: page ? 'index, follow' : 'noindex, nofollow' }]
  if (!page) return { title, tags }
  const description = page[1]
  const url = origin + path
  const image = origin + '/preview.png'
  tags.push(
    { name: 'description', content: description },
    { rel: 'canonical', href: url },
    { property: 'og:type', content: 'website' },
    { property: 'og:site_name', content: 'VerifiX' },
    { property: 'og:title', content: title },
    { property: 'og:description', content: description },
    { property: 'og:url', content: url },
    { property: 'og:image', content: image },
    { property: 'og:image:alt', content: 'VerifiX' },
    { name: 'twitter:card', content: 'summary' },
    { name: 'twitter:title', content: title },
    { name: 'twitter:description', content: description },
    { name: 'twitter:image', content: image },
  )
  const schema = {
    '@context': 'https://schema.org',
    '@type': path === '/' ? 'WebSite' : 'WebPage',
    name: path === '/' ? 'VerifiX' : title, url, description,
  }
  return { title, tags, schema }
}
