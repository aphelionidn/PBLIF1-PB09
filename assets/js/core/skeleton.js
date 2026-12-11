/**
 * Pinjam.in - Skeleton loading placeholders.
 *
 * Templates are pure string builders so the same markup can be baked into the static
 * HTML (paints before any script runs) and reused at runtime for reloads.
 *
 * Mark a container with `data-skeleton`; once its `.skel` placeholders are removed or
 * hidden, the container fades its real content in and `aria-busy` is cleared.
 */

const WIDTHS = [72, 58, 84, 64, 50, 78, 68, 54]
const pick = (i) => WIDTHS[i % WIDTHS.length]

export const skLine = (width = '100%', size = '') => `<span class="skel skel-line${size ? ' ' + size : ''}" style="width: ${width};"></span>`
export const skPill = (width = 72) => `<span class="skel skel-pill" style="width: ${width}px;"></span>`
export const skBtn = (width = 72) => `<span class="skel skel-btn" style="width: ${width}px;"></span>`
export const skCircle = (size = 36) => `<span class="skel skel-circle" style="width: ${size}px; height: ${size}px;"></span>`
export const skBox = (w, h, radius = 'var(--radius-md)') => `<span class="skel" style="width: ${w}; height: ${h}; border-radius: ${radius};"></span>`
export const skChip = (width = 84) => `<span class="skel skel-chip" style="width: ${width}px;"></span>`

const media = (lead, a, b) => `<div class="skel-media">${lead}<div class="skel-media-body">${skLine(a + '%')}${skLine(b + '%', 'sm')}</div></div>`

const CELL = {
  user: (i) => media(skCircle(32), pick(i), pick(i + 3) - 20),
  thumb: (i) => media(skBox('40px', '40px'), pick(i), pick(i + 2) - 22),
  lines: (i) => `${skLine(pick(i) + '%')}${skLine(pick(i + 4) - 10 + '%', 'sm')}`,
  text: (i) => skLine(pick(i) + '%'),
  short: (i) => skLine(pick(i) / 2 + 20 + '%'),
  pill: (i) => skPill(60 + (i % 3) * 12),
  action: () => `<div style="display: flex; justify-content: flex-end;">${skBtn(76)}</div>`,
}

/** Table body rows. `cols` is a list of cell kinds: user, thumb, lines, text, short, pill, action. */
export function skTableRows(cols, rows = 6) {
  let html = ''
  for (let r = 0; r < rows; r++) {
    html += `<tr class="skel-row" aria-hidden="true">${cols.map((c, i) => `<td>${CELL[c](r + i)}</td>`).join('')}</tr>`
  }
  return html
}

const LIST = {
  notif: (i) => `<div class="skel-list-row">${skCircle(36)}<div class="skel-media-body">${skLine(pick(i) + '%')}${skLine(pick(i + 3) - 8 + '%', 'sm')}</div>${skLine('44px', 'sm')}</div>`,
  ticket: (i) => `<div class="skel-list-row skel-list-row--stack">${skLine(pick(i) - 6 + '%')}${skLine(pick(i + 2) + 8 + '%', 'sm')}<div class="skel-inline">${skPill(56)}${skLine('64px', 'sm')}</div></div>`,
  broadcast: (i) => `<div class="skel-list-row skel-list-row--stack"><div class="skel-inline">${skPill(64)}${skLine('88px', 'sm')}</div>${skLine(pick(i) + '%')}${skLine(pick(i + 4) + '%', 'sm')}</div>`,
  loan: (i) => `<div class="card skel-card"><div class="skel-media">${skBox('44px', '44px', '12px')}<div class="skel-media-body">${skLine(pick(i + 1) / 2 + 10 + '%', 'sm')}${skLine(pick(i) + '%')}</div>${skPill(76)}</div></div>`,
  pending: (i) => `<div class="card skel-card"><div class="skel-media"><div class="skel-media-body">${skLine(pick(i) + '%')}${skLine(pick(i + 3) - 12 + '%', 'sm')}</div>${skPill(78)}</div></div>`,
  topItem: (i) => `<div class="skel-media" style="margin-bottom: 0.875rem;">${skBox('32px', '32px', 'var(--radius-sm)')}<div class="skel-media-body">${skLine(pick(i) + '%')}${skBox(100 - i * 14 + '%', '6px', 'var(--radius-full)')}</div>${skLine('20px', 'sm')}</div>`,
  rule: (i) => `<div class="skel-list-row" style="padding: 1.125rem 1.5rem;"><div class="skel-media-body">${skLine(pick(i) - 18 + '%')}${skLine(pick(i + 2) + '%', 'sm')}</div>${skBox('120px', '40px')}</div>`,
  itemCard: (i) => `<div class="item-card skel-item-card" aria-hidden="true"><div class="item-thumb item-thumb-card skel"></div><div class="item-card-body">${skLine('38%', 'sm')}${skLine(pick(i) + '%', 'lg')}${skLine(pick(i + 3) - 10 + '%', 'sm')}<div class="item-card-footer">${skPill(70)}${skCircle(36)}</div></div></div>`,
}

/** Repeated list placeholders of one kind: notif, ticket, broadcast, loan, pending, topItem, rule, itemCard. */
export function skList(kind, n = 4) {
  let html = ''
  for (let i = 0; i < n; i++) html += LIST[kind](i)
  return html
}

export function skChart(bars = 8) {
  const h = [42, 64, 38, 76, 55, 88, 47, 70]
  let html = ''
  for (let i = 0; i < bars; i++) {
    html += `<div class="chart-bar-group">${skBox('100%', h[i % h.length] + '%', 'var(--radius-sm) var(--radius-sm) 2px 2px')}${skLine('24px', 'sm')}</div>`
  }
  return html
}

export function skCalendar(rows = 6, days = 14) {
  let html = ''
  for (let r = 0; r < rows; r++) {
    html += `<tr class="skel-row" aria-hidden="true"><td style="padding: 0.5rem; width: 180px;">${skLine(pick(r) + '%')}${skLine('40%', 'sm')}</td>`
    for (let d = 0; d < days; d++) html += `<td>${skBox('100%', '40px', 'var(--radius-sm)')}</td>`
    html += '</tr>'
  }
  return html
}

/* ---------------- Runtime ---------------- */

const allHidden = (host) => [...host.querySelectorAll('.skel')].every((s) => s.getClientRects().length === 0)

function watch(host) {
  if (host.__skelObserver) host.__skelObserver.disconnect()
  host.setAttribute('aria-busy', 'true')
  const reveal = () => {
    if (!allHidden(host)) return
    mo.disconnect()
    host.__skelObserver = null
    host.removeAttribute('aria-busy')
  }
  const mo = new MutationObserver(reveal)
  mo.observe(host, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class', 'hidden'] })
  host.__skelObserver = mo
}

/** Start watching every `[data-skeleton]` container that still shows placeholders. */
export function watchSkeletons(root = document) {
  root.querySelectorAll('[data-skeleton]').forEach((host) => {
    if (!host.__skelObserver && host.querySelector('.skel') && !allHidden(host)) watch(host)
  })
}

/** Put placeholders back into a container (e.g. on refresh) and fade content in when replaced. */
export function showSkeleton(host, html) {
  if (!host) return
  if (!host.hasAttribute('data-skeleton')) host.setAttribute('data-skeleton', '')
  host.innerHTML = html
  watch(host)
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => watchSkeletons())
  else watchSkeletons()
}
