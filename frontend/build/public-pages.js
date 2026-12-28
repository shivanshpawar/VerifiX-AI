import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { build } from 'vite'
import { pageMeta, publicPaths, siteOrigin } from '../src/lib/site.js'

function head(path, origin) {
  const { title, tags, schema } = pageMeta(path, origin)
  const elements = tags.map(attrs => createElement(attrs.rel ? 'link' : 'meta', {
    ...attrs, 'data-page-meta': '',
  }))
  elements.unshift(createElement('title', null, title))
  if (schema) elements.push(createElement('script', {
    type: 'application/ld+json', 'data-page-meta': '',
  }, JSON.stringify(schema)))
  return elements.map(element => renderToStaticMarkup(element)).join('\n  ')
}

// Compile the same React tree and asset URLs as the browser. The renderer stays out of dist.
async function renderer() {
  const outDir = resolve('node_modules/.vite/verifix-prerender')
  await build({
    configFile: false, publicDir: false, logLevel: 'error',
    esbuild: { jsx: 'automatic' },
    build: {
      ssr: resolve('src/prerender.jsx'), outDir, emptyOutDir: false,
      rollupOptions: { output: { entryFileNames: 'render.mjs', inlineDynamicImports: true } },
    },
  })
  return import(pathToFileURL(resolve(outDir, 'render.mjs')).href)
}

export function publicPages(site) {
  const origin = siteOrigin(site)
  return {
    name: 'verifix-public-pages',
    apply: 'build',
    enforce: 'post',
    async generateBundle(_, bundle) {
      const { render } = await renderer()
      const index = bundle['index.html']
      const template = index.source
      const emit = (fileName, source) => this.emitFile({ type: 'asset', fileName, source })
      const latinFont = Object.keys(bundle).find(name => name.includes('outfit-latin-wght-normal-'))
      const preload = latinFont ? '<link rel="preload" as="font" type="font/woff2" crossorigin href="/' + latinFont + '">' : ''
      const shell = path => template.replace('<title>VerifiX</title>', head(path, origin) + '\n  ' + preload)
      for (const path of publicPaths) {
        let html = shell(path)
        if (path === '/scan') {
          // Session-bound controls must wait for the browser to establish identity.
          html = html.replace('</body>', '<noscript>Enable JavaScript to upload an image and review its scan report.</noscript></body>')
        } else {
          const markup = await render(path)
          html = html.replace('<div id="root"></div>', () => '<div id="root" data-page="' + path + '">' + markup + '</div>')
        }
        if (path === '/') index.source = html
        else emit(path.slice(1) + '.html', html)
      }
      emit('app.html', shell('/unknown').replace('<title>Page not found | VerifiX</title>', '<title>VerifiX</title>'))
      emit('robots.txt', 'User-agent: *\nAllow: /\nSitemap: ' + origin + '/sitemap.xml\n')
      const urls = publicPaths.map(path => '  <url><loc>' + origin + path + '</loc></url>')
      emit('sitemap.xml', [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">', ...urls, '</urlset>', '',
      ].join('\n'))
    },
  }
}
