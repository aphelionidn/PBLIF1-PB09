/**
 * Pinjam.in - Background page preloading for instant navigation.
 *
 * Chrome/Edge: Speculation Rules prerender the main navigation pages right away and any
 * other same-origin page link on hover. Prerendered pages paint their shell + skeletons
 * but make no API calls until they are actually opened (see `whenActivated` in api.js),
 * so data is always fresh and the backend isn't hit for pages you never visit.
 * Other browsers: the same pages are prefetched (HTML only).
 */

import { ROOT } from './routes.js'

const done = new Set()
// Login pages must never be prerendered; resolved from the app root so it works under /pinjamin/.
const AUTH_PATTERN = new URL('auth/*', ROOT).pathname

const supportsSpeculation = () =>
  typeof HTMLScriptElement !== 'undefined' &&
  typeof HTMLScriptElement.supports === 'function' &&
  HTMLScriptElement.supports('speculationrules')

const saveData = () => !!(navigator.connection && navigator.connection.saveData)

/**
 * @param {string[]} eagerUrls  pages to prerender immediately (Chrome caps this at 10)
 * @param {string[]} [laterUrls] pages to prefetch now and prerender on hover
 */
export function preloadPages(eagerUrls, laterUrls = []) {
  if (document.prerendering === undefined && !supportsSpeculation() && !('relList' in HTMLLinkElement.prototype)) return
  const here = new URL(location.href)
  here.hash = ''
  const clean = (list) => [...new Set(list)]
    .map((u) => new URL(u, location.href))
    .filter((u) => u.origin === location.origin && u.pathname !== here.pathname)
    .map((u) => u.href)
    .filter((u) => !done.has(u))

  const eager = clean(eagerUrls).slice(0, 8)
  const later = clean(laterUrls).filter((u) => !eager.includes(u))
  if (!eager.length && !later.length) return
  eager.concat(later).forEach((u) => done.add(u))

  if (supportsSpeculation()) {
    const rules = {
      prerender: [
        ...(eager.length && !saveData() ? [{ urls: eager, eagerness: 'immediate' }] : []),
        {
          where: {
            and: [
              { href_matches: '/*' },
              { not: { href_matches: AUTH_PATTERN } },
              { not: { selector_matches: '[data-no-prerender]' } },
            ],
          },
          eagerness: 'moderate',
        },
      ],
      prefetch: [{ urls: saveData() ? eager.concat(later) : later, eagerness: 'immediate' }],
    }
    const s = document.createElement('script')
    s.type = 'speculationrules'
    s.textContent = JSON.stringify(rules)
    document.head.appendChild(s)
    return
  }

  // Fallback: warm the HTTP cache with the page documents.
  const add = () => eager.concat(later).forEach((href) => {
    const l = document.createElement('link')
    l.rel = 'prefetch'
    l.href = href
    document.head.appendChild(l)
  })
  if ('requestIdleCallback' in window) requestIdleCallback(add, { timeout: 2000 })
  else setTimeout(add, 800)
}
