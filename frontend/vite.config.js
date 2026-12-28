import { cwd } from 'node:process'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { publicPages } from './build/public-pages.js'

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, cwd(), 'VITE_')

  const api = env.VITE_API_BASE_URL?.trim().replace(/\/+$/, '')
  if (command === 'build' && api !== '/api/v1') {
    const url = URL.parse(api)
    if (!url || url.protocol !== 'https:' || api !== url.origin + '/api/v1') {
      throw new Error('Set VITE_API_BASE_URL to /api/v1 or an HTTPS origin followed by /api/v1.')
    }
  }

  return {
    plugins: [react(), tailwindcss(), publicPages(env.VITE_SITE_URL)],
  }
})
