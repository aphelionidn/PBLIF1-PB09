import { url, isLoginPage } from './routes.js'
/**
 * Pinjam.in - API Client & Core Domain Helpers
 * Calls the PHP REST API (api/index.php) with the PHP session cookie.
 */

/** Front controller of the PHP API; endpoints are passed as ?r=/path. */
export const API_URL = url('api')

export const pad = (n) => String(n).padStart(2, '0')
export const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const TODAY = toISO(new Date())

export const addDays = (iso, n) => {
  const d = new Date(iso + 'T00:00:00')
  d.setDate(d.getDate() + n)
  return toISO(d)
}

export const day = (n) => addDays(TODAY, n)

export const diffDays = (a, b) =>
  Math.round((new Date(b + 'T00:00:00').getTime() - new Date(a + 'T00:00:00').getTime()) / 86400000)

export const fmtDate = (iso) => {
  if (!iso) return '-'
  try {
    return new Date(iso + 'T00:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })
  } catch {
    return iso
  }
}

export const fmtRange = (a, b) => (a === b ? fmtDate(a) : `${fmtDate(a)} – ${fmtDate(b)}`)

export const fmtMonth = (ym) => {
  try {
    return new Date(ym + '-01T00:00:00').toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })
  } catch {
    return ym
  }
}

export const isCampusEmail = (e) => /^[^\s@]+@([a-z0-9-]+\.)*polibatam\.ac\.id$/i.test(String(e || '').trim())

/**
 * Normalize a list response. Endpoints may return a bare array or wrap it,
 * e.g. `{ activity: [...] }`. Tries the given keys first, then any array property.
 */
export function toList(res, ...keys) {
  if (Array.isArray(res)) return res
  if (!res || typeof res !== 'object') return []
  for (const k of [...keys, 'data', 'rows', 'items', 'list']) {
    if (Array.isArray(res[k])) return res[k]
  }
  return Object.values(res).find(Array.isArray) || []
}

/**
 * Toast notification system
 */
export function showToast(message, tone = 'success') {
  let container = document.getElementById('toast-container')
  if (!container) {
    container = document.createElement('div')
    container.id = 'toast-container'
    container.className = 'toast-container'
    container.setAttribute('aria-live', 'polite')
    document.body.appendChild(container)
  }

  const toast = document.createElement('div')
  toast.className = `toast toast-${tone}`
  const iconName = tone === 'success' ? 'check' : tone === 'danger' ? 'x' : 'info'
  const svg = window.renderIcon ? window.renderIcon(iconName, { size: 14, stroke: 2.5 }) : '✓'

  toast.innerHTML = `
    <span class="toast-icon">${svg}</span>
    <span class="toast-msg">${message}</span>
  `

  container.appendChild(toast)

  setTimeout(() => {
    toast.remove()
  }, 2800)
}

/**
 * REST API Client
 */
/**
 * Resolves immediately, or — while the page is being prerendered in the background —
 * once the user actually opens it. Keeps prerendered pages from hitting the API early.
 */
export const whenActivated = () =>
  document.prerendering
    ? new Promise((resolve) => document.addEventListener('prerenderingchange', resolve, { once: true }))
    : Promise.resolve()

export async function api(path, opts = {}) {
  await whenActivated()
  const controller = new AbortController()
  const timeout = window.setTimeout(() => controller.abort(), 12000)

  let res
  try {
    res = await fetch(`${API_URL}?r=${encodeURIComponent(path)}`, {
      method: opts.method || (opts.body ? 'POST' : 'GET'),
      headers: {
        'Content-Type': 'application/json',
        // Required by the server for every write request (simple CSRF guard).
        'X-Requested-With': 'XMLHttpRequest',
      },
      credentials: 'same-origin',
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      signal: controller.signal,
    })
  } catch (error) {
    if (error.name === 'AbortError') {
      throw new Error('Server terlalu lama merespons. Coba lagi.')
    }
    throw new Error('Tidak bisa terhubung ke server. Periksa koneksi kamu.')
  } finally {
    window.clearTimeout(timeout)
  }

  const json = await res.json().catch(() => ({}))

  if (!res.ok) {
    if (res.status === 401) {
      localStorage.removeItem('pinjamin.user')
      // Redirect to login if unauthorized and not already on login page
      if (!isLoginPage()) {
        window.location.href = url('login')
      }
    }
    const msg = json.error || json.message || `Server error ${res.status}`
    const err = new Error(res.status === 404 && !msg ? 'Endpoint belum tersedia.' : msg)
    err.status = res.status
    throw err
  }

  return json
}

if (typeof window !== 'undefined') {
  window.api = api
  window.showToast = showToast
  window.fmtDate = fmtDate
  window.fmtRange = fmtRange
  window.diffDays = diffDays
  window.addDays = addDays
  window.TODAY = TODAY
}
