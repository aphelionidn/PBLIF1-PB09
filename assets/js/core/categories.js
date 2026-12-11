/**
 * Pinjam.in - Category presentation (icon + color) shared by catalog, admin items, and filters.
 * Metadata comes from GET /state `categoryMeta` ({ [name]: { icon, color } }); categories without
 * metadata get a stable keyword-based icon and a hashed palette color so chips are never blank.
 */
import { renderIcon } from './icons.js'

export const CATEGORY_ICONS = ['box', 'monitor', 'laptop', 'camera', 'mic', 'speaker', 'cable', 'zap', 'board', 'pen', 'book', 'flask', 'wrench', 'tag', 'sparkle', 'clipboard']

// All dark enough for white text (WCAG AA) when used as an active chip background.
export const CATEGORY_COLORS = ['#2563EB', '#4F46E5', '#7C3AED', '#BE185D', '#BE123C', '#C2410C', '#B45309', '#15803D', '#0F766E', '#0E7490', '#475569']

const GUESS = [
  [/kamera|camera|foto|video|lensa|tripod/i, 'camera'],
  [/audio|mic|mikrofon|sound|suara/i, 'mic'],
  [/speaker|pengeras|amplifier/i, 'speaker'],
  [/laptop|komputer|pc|notebook/i, 'laptop'],
  [/proyektor|projector|monitor|layar|display|tv/i, 'monitor'],
  [/kabel|cable|adaptor|konektor|hdmi/i, 'cable'],
  [/listrik|elektro|power|baterai|charger|stop ?kontak/i, 'zap'],
  [/papan|board|whiteboard/i, 'board'],
  [/alat tulis|spidol|pena|pen/i, 'pen'],
  [/buku|modul|book/i, 'book'],
  [/lab|praktikum|kimia|ukur/i, 'flask'],
  [/alat|perkakas|tool|bengkel|mesin/i, 'wrench'],
]

const hash = (str) => [...String(str)].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7)

export function categoryStyle(name, meta = {}) {
  const m = meta?.[name] || {}
  const icon = CATEGORY_ICONS.includes(m.icon) ? m.icon : (GUESS.find(([re]) => re.test(name))?.[1] ?? 'tag')
  const color = /^#[0-9a-f]{6}$/i.test(m.color || '') ? m.color : CATEGORY_COLORS[hash(name) % CATEGORY_COLORS.length]
  return { icon, color }
}

const escAttr = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

/** Filter chip. `plain: true` renders a neutral chip (e.g. "Semua", "Favorit"). */
export function categoryChip(label, { meta, active = false, value = label, plain = false, icon } = {}) {
  if (plain) {
    return `<button type="button" class="chip ${active ? 'is-active' : ''}" data-cat="${escAttr(value)}" aria-pressed="${active}">${icon ? renderIcon(icon, { size: 15 }) : ''}${escAttr(label)}</button>`
  }
  const s = categoryStyle(label, meta)
  return `<button type="button" class="chip chip-cat ${active ? 'is-active' : ''}" data-cat="${escAttr(value)}" aria-pressed="${active}" style="--cat: ${s.color};">${renderIcon(s.icon, { size: 15, className: 'chip-cat-icon' })}${escAttr(label)}</button>`
}

/** Small round icon badge, e.g. in lists. */
export function categoryBadge(name, meta, size = 28) {
  const s = categoryStyle(name, meta)
  return `<span class="cat-badge" style="--cat: ${s.color}; width: ${size}px; height: ${size}px;">${renderIcon(s.icon, { size: Math.round(size * 0.55) })}</span>`
}
