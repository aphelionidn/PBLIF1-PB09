/**
 * Pinjam.in - Admin Laporan Peminjaman controller.
 */
import { api, showToast, toList } from '../core/api.js'
import { Auth } from '../core/auth.js'
import { STATUSES, buildRows, filterRows, summarize, downloadCSV, printReport, fileStamp, fmtDateID, esc } from '../core/report.js'

const PAGE_SIZE = 20
const STATUS_COLOR = {
  Menunggu: 'var(--c-warning)', Disetujui: 'var(--c-primary)', Dipinjam: 'var(--c-primary)', Terlambat: 'var(--c-danger)',
  Dikembalikan: 'var(--c-success)', Ditolak: 'var(--c-danger)', Dibatalkan: 'var(--c-ink-2)', Kedaluwarsa: 'var(--c-ink-2)',
}

let me = null
let allRows = []
let allItems = []
let filtered = []
let page = 0
const $ = (id) => document.getElementById(id)
const F = { from: 'rp-from', to: 'rp-to', status: 'rp-status', userId: 'rp-user', category: 'rp-category', itemName: 'rp-item' }

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

function presetRange(key) {
  const now = new Date()
  const y = now.getFullYear()
  const m = now.getMonth()
  if (key === '7' || key === '30') return [iso(new Date(y, m, now.getDate() - Number(key) + 1)), iso(now)]
  if (key === 'month') return [iso(new Date(y, m, 1)), iso(now)]
  if (key === 'year') return [`${y}-01-01`, iso(now)]
  if (key === 'semester') {
    // Ganjil: Agustus–Januari, Genap: Februari–Juli
    if (m >= 7) return [`${y}-08-01`, iso(now)]
    if (m === 0) return [`${y - 1}-08-01`, iso(now)]
    return [`${y}-02-01`, iso(now)]
  }
  return ['', '']
}

function readFilters() {
  return Object.fromEntries(Object.entries(F).map(([k, id]) => [k, $(id).value]))
}

function filterLabels(f) {
  const out = []
  if (f.from || f.to) out.push(`Periode ${f.from ? fmtDateID(f.from) : 'awal'} – ${f.to ? fmtDateID(f.to) : 'sekarang'}`)
  const sel = (id) => $(id).selectedOptions[0]?.textContent
  if (f.status !== 'semua') out.push(`Status: ${sel('rp-status')}`)
  if (f.userId !== 'semua') out.push(`Peminjam: ${sel('rp-user')}`)
  if (f.category !== 'semua') out.push(`Kategori: ${f.category}`)
  if (f.itemName !== 'semua') out.push(`Barang: ${f.itemName}`)
  return out
}

function fillSelect(id, entries) {
  const sel = $(id)
  const first = sel.options[0]
  sel.replaceChildren(first, ...entries.map(([value, label]) => new Option(label, value)))
}

function populate(users, items) {
  STATUSES.forEach((s) => $('rp-status').add(new Option(s, s)))
  const borrowerIds = new Set(allRows.map((r) => r.userId))
  const borrowers = users.filter((u) => borrowerIds.has(u.id)).sort((a, b) => (a.nama || '').localeCompare(b.nama || ''))
  fillSelect('rp-user', borrowers.map((u) => [u.id, `${u.nama}${u.nim_nip ? ` (${u.nim_nip})` : ''}`]))
  const cats = [...new Set([...items.map((i) => i.kategori), ...allRows.flatMap((r) => r.categories)].filter((c) => c && c !== '—'))].sort()
  fillSelect('rp-category', cats.map((c) => [c, c]))
  fillItems()
}

function fillItems() {
  const cat = $('rp-category').value
  const prev = $('rp-item').value
  const names = new Set()
  allRows.forEach((r) => r.items.forEach((x) => { if (cat === 'semua' || x.kategori === cat) names.add(x.nama) }))
  fillSelect('rp-item', [...names].sort().map((n) => [n, n]))
  $('rp-item').value = names.has(prev) ? prev : 'semua'
}

function render() {
  const f = readFilters()
  filtered = filterRows(allRows, f)
  const s = summarize(filtered)
  const active = Object.entries(f).some(([k, v]) => (k === 'from' || k === 'to' ? v : v !== 'semua'))

  $('rp-count').textContent = `${filtered.length} dari ${allRows.length} transaksi`
  $('rp-reset').hidden = !active
  $('rp-csv').disabled = $('rp-print').disabled = false

  $('k-total').textContent = s.total
  $('k-total-sub').textContent = s.byStatus.Menunggu ? `${s.byStatus.Menunggu} menunggu persetujuan` : '\u00a0'
  $('k-active').textContent = s.active
  $('k-done').textContent = s.done
  $('k-done-sub').textContent = s.onTimeRate === null ? '\u00a0' : `${s.onTimeRate}% tepat waktu`
  $('k-late').textContent = s.late
  $('k-fail').textContent = s.unsuccessful
  $('k-units').textContent = s.units

  const max = Math.max(1, ...Object.values(s.byStatus))
  const bars = STATUSES.filter((st) => s.byStatus[st]).map((st) => `
    <div class="rp-bar-row" style="color: ${STATUS_COLOR[st]};">
      <span style="color: var(--c-ink-2);">${st}</span>
      <div class="rp-bar"><span style="width: ${(s.byStatus[st] / max) * 100}%;"></span></div>
      <span class="num">${s.byStatus[st]}</span>
    </div>`).join('')
  $('rp-status-bars').innerHTML = bars || '<p class="rp-empty-mini">Belum ada data.</p>'
  $('rp-top-items').innerHTML = s.topItems.map((x) => `<li><span class="name">${esc(x.nama)}</span><span class="val">${x.qty} unit</span></li>`).join('') || '<p class="rp-empty-mini">Belum ada data.</p>'
  $('rp-top-users').innerHTML = s.topUsers.map((u) => `<li><span class="name">${esc(u.nama)} <span class="meta">${esc(u.nim)}</span></span><span class="val">${u.count}×</span></li>`).join('') || '<p class="rp-empty-mini">Belum ada data.</p>'

  renderConditionSummary(f)

  page = Math.min(page, Math.max(0, Math.ceil(filtered.length / PAGE_SIZE) - 1))
  renderTable()
}

function renderConditionSummary(f) {
  const scoped = allItems.filter((it) =>
    (f.category === 'semua' || it.kategori === f.category) &&
    (f.itemName === 'semua' || it.nama === f.itemName)
  )
  const totalTypes = scoped.length
  const totalUnits = scoped.reduce((sum, it) => sum + (it.stok_total || 0), 0)
  $('rp-inv-meta').textContent = `${totalTypes} jenis barang · ${totalUnits} unit total`

  const conds = [
    ['Baik', 'var(--c-success)'],
    ['Rusak Ringan', 'var(--c-warning)'],
    ['Rusak Berat', 'var(--c-danger)'],
  ]
  const maxUnits = Math.max(1, totalUnits)
  $('rp-cond-bars').innerHTML = conds.map(([label, color]) => {
    const group = scoped.filter((it) => it.kondisi === label)
    const units = group.reduce((sum, it) => sum + (it.stok_total || 0), 0)
    const pct = Math.round((units / maxUnits) * 100)
    return `
      <div class="card" style="padding: 0.75rem 1rem; background: var(--c-surface-muted);">
        <div style="display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 0.375rem;">
          <span style="font-size: 0.8125rem; font-weight: 600; color: var(--c-ink);">${label}</span>
          <span style="font-size: 0.75rem; color: var(--c-ink-2); font-variant-numeric: tabular-nums;">${group.length} jenis · <b style="color: var(--c-ink);">${units}</b> unit</span>
        </div>
        <div class="rp-bar" style="color: ${color};"><span style="width: ${pct}%;"></span></div>
      </div>
    `
  }).join('')
}

function renderTable() {
  const body = $('rp-body')
  body.removeAttribute('aria-busy')
  const slice = filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE)
  body.innerHTML = slice.map((r) => `
    <tr>
      <td class="mono">${esc(r.id)}</td>
      <td><div style="font-weight: 600; color: var(--c-ink);">${esc(r.nama)}</div><div class="sub">${esc(r.nim)}${r.role ? ` · ${esc(r.role)}` : ''}</div></td>
      <td>${esc(r.itemText)}<div class="sub">${esc(r.categories.join(', '))}</div></td>
      <td style="white-space: nowrap;">${fmtDateID(r.start)}<div class="sub">s.d. ${fmtDateID(r.end)}</div></td>
      <td style="white-space: nowrap;">${r.returnedAt ? fmtDateID(r.returnedAt) : '—'}</td>
      <td><span class="badge badge-${r.status.toLowerCase()}"><span class="badge-dot"></span>${esc(r.status)}</span>${r.late && r.status !== 'Terlambat' ? '<span class="rp-late">Kembali terlambat</span>' : ''}</td>
      <td>${esc(r.approver) || '—'}</td>
      <td>${esc(r.kondisiText) || '—'}</td>
    </tr>`).join('') || `<tr><td colspan="8" style="text-align: center; padding: 2.5rem 1rem; color: var(--c-ink-2);">Tidak ada transaksi yang cocok dengan filter.</td></tr>`

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  $('rp-page-info').textContent = filtered.length
    ? `Menampilkan ${page * PAGE_SIZE + 1}–${Math.min(filtered.length, (page + 1) * PAGE_SIZE)} dari ${filtered.length} · halaman ${page + 1}/${pages}`
    : ''
  $('rp-prev').disabled = page === 0
  $('rp-next').disabled = page >= pages - 1
}

function setPreset(key) {
  const [from, to] = presetRange(key)
  $('rp-from').value = from
  $('rp-to').value = to
  markPreset(key)
  page = 0
  render()
}

function markPreset(key) {
  document.querySelectorAll('#rp-presets .chip').forEach((c) => c.classList.toggle('is-active', c.dataset.preset === key))
}

document.addEventListener('DOMContentLoaded', async () => {
  me = Auth.requireAuth({ roles: ['Admin'] })
  if (!me) return
  Auth.renderShell('admin-reports', me)

  try {
    const state = await api('/state')
    const users = toList(state.users)
    const items = toList(state.items)
    allItems = items
    allRows = buildRows({ loans: toList(state.loans), users, items, me: state.me || me })
    populate(users, items)
    render()
  } catch (err) {
    $('rp-body').removeAttribute('aria-busy')
    $('rp-body').innerHTML = '<tr><td colspan="8" style="text-align: center; padding: 2.5rem 1rem; color: var(--c-danger);">Data laporan gagal dimuat. Muat ulang halaman untuk mencoba lagi.</td></tr>'
    $('rp-count').textContent = 'Gagal memuat data.'
    showToast(err.message || 'Gagal memuat data laporan', 'danger')
    return
  }

  $('rp-presets').addEventListener('click', (e) => {
    const chip = e.target.closest('[data-preset]')
    if (chip) setPreset(chip.dataset.preset)
  })
  ;['rp-from', 'rp-to'].forEach((id) => $(id).addEventListener('change', () => { markPreset(null); page = 0; render() }))
  ;['rp-status', 'rp-user', 'rp-item'].forEach((id) => $(id).addEventListener('change', () => { page = 0; render() }))
  $('rp-category').addEventListener('change', () => { fillItems(); page = 0; render() })
  $('rp-reset').addEventListener('click', () => {
    Object.values(F).forEach((id) => { const el = $(id); el.value = el.tagName === 'SELECT' ? 'semua' : '' })
    fillItems()
    setPreset('all')
  })
  $('rp-prev').addEventListener('click', () => { page--; renderTable() })
  $('rp-next').addEventListener('click', () => { page++; renderTable() })

  $('rp-csv').addEventListener('click', () => {
    if (!filtered.length) return showToast('Tidak ada transaksi untuk diunduh', 'warning')
    downloadCSV(filtered, `laporan-peminjaman-${fileStamp()}.csv`)
  })
  $('rp-print').addEventListener('click', () => {
    const f = readFilters()
    printReport({
      title: 'Laporan Transaksi Peminjaman',
      scope: 'Seluruh peminjam',
      filters: filterLabels(f),
      rows: filtered,
      summary: summarize(filtered),
      printedBy: `${me.nama || 'Admin'} (Admin)`,
    })
  })
})
