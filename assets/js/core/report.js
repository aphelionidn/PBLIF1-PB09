/**
 * Pinjam.in - Loan transaction report engine.
 * Shared by the admin Laporan page and the "Cetak riwayat" button in Peminjaman Saya:
 * filtering, summary statistics, Excel-friendly CSV, and a dedicated print layout.
 */

export const STATUSES = ['Menunggu', 'Disetujui', 'Dipinjam', 'Terlambat', 'Dikembalikan', 'Ditolak', 'Dibatalkan', 'Kedaluwarsa']
export const ACTIVE = ['Disetujui', 'Dipinjam', 'Terlambat']
export const UNSUCCESSFUL = ['Ditolak', 'Dibatalkan', 'Kedaluwarsa']

export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

const day = (v) => (v ? String(v).slice(0, 10) : '')

export function fmtDateID(iso) {
  if (!iso) return '—'
  try {
    return new Date(day(iso) + 'T00:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })
  } catch {
    return iso
  }
}

/** Flatten loans into report rows with resolved names. */
export function buildRows({ loans = [], users = [], items = [], me = null }) {
  const userById = new Map(users.map((u) => [u.id, u]))
  if (me) userById.set(me.id, { ...userById.get(me.id), ...me })
  const itemById = new Map(items.map((i) => [i.id, i]))

  return loans.map((l) => {
    const u = userById.get(l.userId) || {}
    const lineItems = (l.items || []).map((li) => {
      const it = itemById.get(li.itemId) || {}
      return { nama: it.nama || li.itemId || 'Barang', kategori: it.kategori || '—', qty: li.qty || 1, unitCodes: li.unitCodes || [], kondisi: li.kondisiKembali || '' }
    })
    const returned = (l.history || []).filter((h) => h.status === 'Dikembalikan').pop()
    const returnedAt = returned ? day(returned.at) : ''
    const late = l.status === 'Terlambat' || (!!returnedAt && !!l.end && returnedAt > l.end)
    const kondisi = lineItems.filter((x) => x.kondisi)
    return {
      id: l.id,
      userId: l.userId,
      nama: u.nama || 'Pengguna',
      nim: u.nim_nip || '',
      role: u.role || '',
      items: lineItems,
      itemText: lineItems.map((x) => `${x.nama} ×${x.qty}${x.unitCodes.length ? ` (${x.unitCodes.join(', ')})` : ''}`).join(', '),
      categories: [...new Set(lineItems.map((x) => x.kategori))],
      units: lineItems.reduce((a, x) => a + x.qty, 0),
      start: l.start || '',
      end: l.end || '',
      returnedAt,
      pickedUpAt: day(l.pickup?.at),
      proofUrl: l.pickup?.proofUrl || '',
      status: l.status,
      late,
      approver: l.approver || '',
      kondisiText: kondisi.length ? [...new Set(kondisi.map((x) => x.kondisi))].join(', ') : '',
      keperluan: l.keperluan || '',
      note: l.returnNote || l.note || '',
    }
  }).sort((a, b) => (b.start || '').localeCompare(a.start || '') || String(b.id).localeCompare(String(a.id)))
}

/** filters: { from, to, status, userId, itemName, category, q } — dates compare to loan start. */
export function filterRows(rows, f = {}) {
  const q = (f.q || '').toLowerCase().trim()
  return rows.filter((r) => {
    if (f.from && r.start < f.from) return false
    if (f.to && r.start > f.to) return false
    if (f.status && f.status !== 'semua') {
      if (f.status === 'aktif' ? !ACTIVE.includes(r.status) : f.status === 'terlambat' ? !r.late : r.status !== f.status) return false
    }
    if (f.userId && f.userId !== 'semua' && r.userId !== f.userId) return false
    if (f.itemName && f.itemName !== 'semua' && !r.items.some((x) => x.nama === f.itemName)) return false
    if (f.category && f.category !== 'semua' && !r.categories.includes(f.category)) return false
    if (q && !`${r.id} ${r.nama} ${r.nim} ${r.itemText} ${r.keperluan} ${r.approver}`.toLowerCase().includes(q)) return false
    return true
  })
}

export function summarize(rows) {
  const byStatus = Object.fromEntries(STATUSES.map((s) => [s, 0]))
  const itemCount = new Map()
  const userCount = new Map()
  let units = 0
  let late = 0
  for (const r of rows) {
    byStatus[r.status] = (byStatus[r.status] || 0) + 1
    if (r.late) late++
    const counted = !UNSUCCESSFUL.includes(r.status) && r.status !== 'Menunggu'
    if (counted) units += r.units
    for (const x of r.items) if (counted) itemCount.set(x.nama, (itemCount.get(x.nama) || 0) + x.qty)
    const u = userCount.get(r.userId) || { nama: r.nama, nim: r.nim, count: 0 }
    u.count++
    userCount.set(r.userId, u)
  }
  const done = byStatus.Dikembalikan || 0
  return {
    total: rows.length,
    byStatus,
    active: ACTIVE.reduce((a, s) => a + (byStatus[s] || 0), 0),
    done,
    unsuccessful: UNSUCCESSFUL.reduce((a, s) => a + (byStatus[s] || 0), 0),
    late,
    onTimeRate: done ? Math.round(((done - rows.filter((r) => r.status === 'Dikembalikan' && r.late).length) / done) * 100) : null,
    units,
    topItems: [...itemCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([nama, qty]) => ({ nama, qty })),
    topUsers: [...userCount.values()].sort((a, b) => b.count - a.count).slice(0, 5),
  }
}

/* ---------------- CSV ---------------- */

const CSV_COLUMNS = [
  ['Kode', (r) => r.id],
  ['Nama Peminjam', (r) => r.nama],
  ['NIM/NIP', (r) => r.nim],
  ['Peran', (r) => r.role],
  ['Barang', (r) => r.itemText],
  ['Kategori', (r) => r.categories.join(', ')],
  ['Jumlah Unit', (r) => r.units],
  ['Tanggal Mulai', (r) => r.start],
  ['Tanggal Selesai', (r) => r.end],
  ['Tanggal Ambil', (r) => r.pickedUpAt],
  ['Tanggal Kembali', (r) => r.returnedAt],
  ['Status', (r) => r.status],
  ['Terlambat', (r) => (r.late ? 'Ya' : 'Tidak')],
  ['Disetujui Oleh', (r) => r.approver],
  ['Kondisi Kembali', (r) => r.kondisiText],
  ['Keperluan', (r) => r.keperluan],
  ['Catatan', (r) => r.note],
  ['Bukti Ambil (URL)', (r) => r.proofUrl],
]

/** Semicolon-separated + UTF-8 BOM so Excel (Indonesian locale) opens it with correct columns and characters. */
export function downloadCSV(rows, filename) {
  const cell = (v) => {
    const s = String(v ?? '')
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const lines = [CSV_COLUMNS.map(([h]) => h).join(';'), ...rows.map((r) => CSV_COLUMNS.map(([, get]) => cell(get(r))).join(';'))]
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

export const fileStamp = () => {
  const d = new Date()
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`
}

/* ---------------- Print ---------------- */

const STATUS_CLASS = {
  Menunggu: 'menunggu', Disetujui: 'disetujui', Dipinjam: 'dipinjam', Terlambat: 'terlambat',
  Dikembalikan: 'dikembalikan', Ditolak: 'ditolak', Dibatalkan: 'dibatalkan', Kedaluwarsa: 'kedaluwarsa',
}

/**
 * Render the report into a print-only container and open the browser print dialog
 * (users can "Save as PDF" there).
 * @param {{ title: string, scope: string, filters: string[], rows: object[], summary: object, printedBy: string, showBorrower?: boolean }} opts
 */
export function printReport({ title, scope, filters = [], rows, summary, printedBy, showBorrower = true }) {
  let root = document.getElementById('print-report')
  if (!root) {
    root = document.createElement('div')
    root.id = 'print-report'
    root.className = 'print-report'
    document.body.appendChild(root)
  }
  const now = new Date().toLocaleString('id-ID', { dateStyle: 'long', timeStyle: 'short' })
  const logo = new URL('../../img/1transparant.svg', import.meta.url).href
  const kpi = (label, value) => `<div class="pr-kpi"><div class="pr-kpi-value">${value}</div><div class="pr-kpi-label">${label}</div></div>`
  const statusRows = STATUSES.filter((s) => summary.byStatus[s]).map((s) => `<tr><td>${s}</td><td class="num">${summary.byStatus[s]}</td></tr>`).join('')

  root.innerHTML = `
    <header class="pr-head">
      <img src="${logo}" alt="" class="pr-logo">
      <div>
        <div class="pr-org">Pinjam.in · Politeknik Negeri Batam</div>
        <h1 class="pr-title">${esc(title)}</h1>
        <div class="pr-meta">${esc(scope)}</div>
      </div>
      <div class="pr-stamp">Dicetak ${esc(now)}<br>oleh ${esc(printedBy)}</div>
    </header>

    ${filters.length ? `<p class="pr-filters"><strong>Filter:</strong> ${filters.map(esc).join(' · ')}</p>` : ''}

    <section class="pr-kpis">
      ${kpi('Total transaksi', summary.total)}
      ${kpi('Sedang aktif', summary.active)}
      ${kpi('Dikembalikan', summary.done)}
      ${kpi('Terlambat', summary.late)}
      ${kpi('Ditolak / batal / kedaluwarsa', summary.unsuccessful)}
      ${kpi('Unit dipinjam', summary.units)}
    </section>

    <section class="pr-cols">
      <div>
        <h2>Per status</h2>
        <table class="pr-mini">${statusRows || '<tr><td>—</td><td></td></tr>'}</table>
      </div>
      <div>
        <h2>Barang terbanyak</h2>
        <table class="pr-mini">${summary.topItems.map((x) => `<tr><td>${esc(x.nama)}</td><td class="num">${x.qty} unit</td></tr>`).join('') || '<tr><td>—</td><td></td></tr>'}</table>
      </div>
      ${showBorrower ? `<div>
        <h2>Peminjam teraktif</h2>
        <table class="pr-mini">${summary.topUsers.map((u) => `<tr><td>${esc(u.nama)}${u.nim ? ` <span class="muted">(${esc(u.nim)})</span>` : ''}</td><td class="num">${u.count}×</td></tr>`).join('') || '<tr><td>—</td><td></td></tr>'}</table>
      </div>` : ''}
    </section>

    <h2>Rincian transaksi (${rows.length})</h2>
    <table class="pr-table">
      <thead>
        <tr>
          <th>Kode</th>
          ${showBorrower ? '<th>Peminjam</th>' : ''}
          <th>Barang</th>
          <th>Periode</th>
          <th>Kembali</th>
          <th>Status</th>
          <th>Disetujui</th>
          <th>Kondisi</th>
        </tr>
      </thead>
      <tbody>
        ${rows.map((r) => `
          <tr>
            <td class="mono">${esc(r.id)}</td>
            ${showBorrower ? `<td>${esc(r.nama)}${r.nim ? `<div class="muted">${esc(r.nim)}</div>` : ''}</td>` : ''}
            <td>${esc(r.itemText)}${r.keperluan ? `<div class="muted">${esc(r.keperluan)}</div>` : ''}</td>
            <td class="nowrap">${fmtDateID(r.start)} –<br>${fmtDateID(r.end)}</td>
            <td class="nowrap">${r.returnedAt ? fmtDateID(r.returnedAt) : '—'}</td>
            <td><span class="pr-status pr-${STATUS_CLASS[r.status] || 'dibatalkan'}">${esc(r.status)}</span>${r.late && r.status !== 'Terlambat' ? '<div class="pr-late">terlambat</div>' : ''}</td>
            <td>${esc(r.approver) || '—'}</td>
            <td>${esc(r.kondisiText) || '—'}</td>
          </tr>`).join('') || `<tr><td colspan="${showBorrower ? 8 : 7}" class="pr-empty">Tidak ada transaksi pada filter ini.</td></tr>`}
      </tbody>
    </table>

    <footer class="pr-foot">Laporan dibuat otomatis oleh sistem Pinjam.in. Tanggal mengacu pada tanggal mulai peminjaman.</footer>
  `

  const img = root.querySelector('.pr-logo')
  const go = () => window.print()
  if (img && !img.complete) {
    img.addEventListener('load', go, { once: true })
    img.addEventListener('error', go, { once: true })
  } else go()
}
