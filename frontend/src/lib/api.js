import axios from 'axios'

const baseURL = import.meta.env.VITE_API_BASE_URL?.trim().replace(/\/+$/, '') ||
  (import.meta.env.DEV ? 'http://localhost:3000/api/v1' : '/api/v1')

export const api = axios.create({
  baseURL, withCredentials: true, timeout: 15000, headers: { 'X-VerifiX': '1' },
})

// Cookies are the default. A cookie-blocked browser can use a session confined to this tab.
let bearer = null
let generation = 0
let onUnauthorized

export function setSession(token) {
  bearer = token || null
  generation++
}

export function registerUnauthorizedHandler(handler) {
  onUnauthorized = handler
  return () => { if (onUnauthorized === handler) onUnauthorized = null }
}

api.interceptors.request.use(config => {
  config.sessionGeneration = generation
  if (bearer) config.headers.set('Authorization', 'Bearer ' + bearer)
  return config
})

api.interceptors.response.use(response => response, error => {
  const config = error.config
  if (error.response?.status === 401 && config?.sessionGeneration === generation && !config.skipAuthRedirect) {
    onUnauthorized?.()
  }
  return Promise.reject(error)
})

export function messageFor(error) {
  const message = error.response?.data?.message
  if (typeof message === 'string') return message
  if (error.code === 'ECONNABORTED') return 'The request timed out. Please try again.'
  return 'Could not reach VerifiX. Check your connection and try again.'
}
