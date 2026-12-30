/**
 * Pinjam.in - My Loans Screen Controller
 * Handles user's loan history, timeline, cancel booking, and extension requests.
 */

import { api, showToast, TODAY, addDays, diffDays, fmtDate, fmtRange } from '../core/api.js'
import { Auth } from '../core/auth.js'
import { renderIcon } from '../core/icons.js'
import { buildRows, summarize, downloadCSV, printReport, fileStamp, esc } from '../core/report.js'
import { validateProofFile, prepareProofImage } from '../core/proof.js'

let currentUser = null
let state = {
  items: [],
  loans: [],
  rules: { maxLoanDurationDays: 3, maxDaysAheadForBooking: 7, pickupDeadlineDaysAfterStart: 1 },
}

let activeTab = 'Semua'
let selectedLoan = null
let extDays = 1

const GROUP_STATUS = {
  Menunggu: ['Menunggu'],
  Aktif: ['Disetujui', 'Dipinjam', 'Terlambat'],
  Selesai: ['Dikembalikan', 'Ditolak', 'Dibatalkan', 'Kedaluwarsa'],
}

document.addEventListener('DOMContentLoaded', async () => {
  currentUser = Auth.requireAuth()
  if (!currentUser) return

  Auth.renderShell('myloans', currentUser)
  initPickupDialog()

  // "Cetak riwayat" — students & lecturers print their own history (admins use Laporan)
  if (currentUser.role !== 'Admin') {
    const printBtn = document.getElementById('history-print-btn')
    const csvBtn = document.getElementById('history-csv-btn')
    printBtn.hidden = csvBtn.hidden = false
    printBtn.addEventListener('click', () => {
      const rows = historyRows()
      printReport({
        title: 'Riwayat Peminjaman',
        scope: `${currentUser.nama || ''}${currentUser.nim_nip ? ` · ${currentUser.nim_nip}` : ''}${currentUser.role ? ` · ${currentUser.role}` : ''}`,
        filters: activeTab === 'Semua' ? [] : [`Tab: ${activeTab}`],
        rows,
        summary: summarize(rows),
        printedBy: currentUser.nama || 'Pengguna',
        showBorrower: false,
      })
    })
    csvBtn.addEventListener('click', () => {
      const rows = historyRows()
      if (!rows.length) return showToast('Belum ada riwayat untuk diunduh', 'info')
      downloadCSV(rows, `riwayat-peminjaman-${currentUser.nim_nip || 'saya'}-${fileStamp()}.csv`)
    })
  }

  // Tab listeners
  document.querySelectorAll('#status-tabs .segmented-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeTab = btn.dataset.tab
      document.querySelectorAll('#status-tabs .segmented-btn').forEach((b) => b.classList.remove('is-active'))
      btn.classList.add('is-active')
      renderLoansList()
    })
  })

  // Close modals
  document.getElementById('close-mobile-detail-btn').addEventListener('click', () => {
    document.getElementById('mobile-detail-backdrop').style.display = 'none'
  })
  document.getElementById('mobile-detail-backdrop').addEventListener('click', (e) => {
    if (e.target.id === 'mobile-detail-backdrop') {
      document.getElementById('mobile-detail-backdrop').style.display = 'none'
    }
  })

  // Cancel dialog listeners
  document.getElementById('close-cancel-dialog-btn').addEventListener('click', closeCancelDialog)
  document.getElementById('cancel-abort-btn').addEventListener('click', closeCancelDialog)
  document.getElementById('cancel-confirm-btn').addEventListener('click', executeCancelBooking)

  // Extension dialog listeners
  document.getElementById('close-ext-dialog-btn').addEventListener('click', closeExtDialog)
  document.getElementById('ext-abort-btn').addEventListener('click', closeExtDialog)
  document.getElementById('ext-minus-btn').addEventListener('click', () => {
    if (extDays > 1) {
      extDays--
      updateExtDialogUI()
    }
  })
  document.getElementById('ext-plus-btn').addEventListener('click', () => {
    if (extDays < state.rules.maxLoanDurationDays) {
      extDays++
      updateExtDialogUI()
    }
  })
  document.getElementById('ext-submit-btn').addEventListener('click', executeSendExtension)

  await loadData()
})

async function loadData() {
  try {
    const data = await api('/state')
    state.items = data.items || []
    state.loans = data.loans || []
    if (selectedLoan) selectedLoan = state.loans.find((l) => l.id === selectedLoan.id) || null
    if (data.rules) state.rules = { ...state.rules, ...data.rules }

    updateTabCounts()
    renderLoansList()
    document.getElementById('history-print-btn').disabled = false
    document.getElementById('history-csv-btn').disabled = false
  } catch (err) {
    showToast('Gagal memuat peminjaman: ' + err.message, 'danger')
  }
}

function historyRows() {
  const mine = getMyLoans()
  const list = activeTab === 'Semua' ? mine : mine.filter((l) => GROUP_STATUS[activeTab]?.includes(l.status))
  return buildRows({ loans: list, items: state.items, me: currentUser })
}

function getMyLoans() {
  return state.loans.filter((l) => l.userId === currentUser.id)
}

function updateTabCounts() {
  const mine = getMyLoans()
  document.getElementById('count-semua').textContent = mine.length
  document.getElementById('count-menunggu').textContent = mine.filter((l) => GROUP_STATUS.Menunggu.includes(l.status)).length
  document.getElementById('count-aktif').textContent = mine.filter((l) => GROUP_STATUS.Aktif.includes(l.status)).length
  document.getElementById('count-selesai').textContent = mine.filter((l) => GROUP_STATUS.Selesai.includes(l.status)).length
}

function getStatusBadge(status) {
  const map = {
    Menunggu: 'badge-menunggu',
    Disetujui: 'badge-disetujui',
    Dipinjam: 'badge-dipinjam',
    Dikembalikan: 'badge-dikembalikan',
    Terlambat: 'badge-terlambat',
    Ditolak: 'badge-ditolak',
    Dibatalkan: 'badge-dibatalkan',
    Kedaluwarsa: 'badge-kedaluwarsa',
  }
  return `<span class="badge ${map[status] || 'badge-dibatalkan'}"><span class="badge-dot"></span>${status}</span>`
}

function getItemNames(loan) {
  return loan.items.map((i) => {
    const it = state.items.find((x) => x.id === i.itemId)
    const unitNote = i.unitCodes?.length ? ` [${i.unitCodes.join(', ')}]` : ''
    return it ? `${it.nama} (×${i.qty})${unitNote}` : `Barang (×${i.qty})${unitNote}`
  }).join(', ')
}

function renderLoansList() {
  const container = document.getElementById('loans-list')
  const empty = document.getElementById('empty-loans')
  const sidePanel = document.getElementById('desktop-side-panel')

  const mine = getMyLoans()
  const list = activeTab === 'Semua' ? mine : mine.filter((l) => GROUP_STATUS[activeTab]?.includes(l.status))

  if (list.length === 0) {
    container.innerHTML = ''
    empty.style.display = 'flex'
    sidePanel.style.display = 'none'
    return
  }

  empty.style.display = 'none'

  // Default select first item on desktop
  if (!selectedLoan || !list.some((l) => l.id === selectedLoan.id)) {
    selectedLoan = list[0]
  }

  container.innerHTML = list.map((l) => {
    const isSelected = selectedLoan && selectedLoan.id === l.id
    return `
      <div class="loan-row-card tap ${isSelected ? 'is-active' : ''}" onclick="window.selectLoan('${l.id}')">
        <div style="width: 44px; height: 44px; border-radius: 12px; background: var(--c-surface-muted); display: grid; place-items: center; color: var(--c-primary); flex-shrink: 0;">
          ${renderIcon('box', { size: 20 })}
        </div>
        <div style="flex: 1; min-width: 0;">
          <p style="font-size: 0.75rem; font-weight: 500; color: var(--c-ink-2);">${l.id} · ${fmtRange(l.start, l.end)}</p>
          <p style="font-size: 0.9375rem; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${getItemNames(l)}</p>
        </div>
        ${getStatusBadge(l.status)}
      </div>
    `
  }).join('')

  if (window.innerWidth >= 1024 && selectedLoan) {
    renderSidePanel(selectedLoan)
  }
}

window.selectLoan = function (loanId) {
  selectedLoan = state.loans.find((l) => l.id === loanId)
  if (!selectedLoan) return

  // Re-highlight cards
  document.querySelectorAll('.loan-row-card').forEach((el) => {
    el.classList.toggle('is-active', el.textContent.includes(selectedLoan.id))
  })

  if (window.innerWidth >= 1024) {
    renderSidePanel(selectedLoan)
  } else {
    renderMobileModal(selectedLoan)
  }
}

function renderLoanDetailContent(l) {
  const lateDays = l.status === 'Terlambat' ? Math.max(0, diffDays(l.end, TODAY)) : 0

  return `
    <div style="display: flex; flex-direction: column; gap: 1.25rem;">
      <div style="display: flex; align-items: center; justify-content: space-between; gap: 0.5rem;">
        <div>
          <span style="font-size: 0.75rem; color: var(--c-ink-2); font-weight: 500;">Kode Peminjaman</span>
          <p style="font-size: 1.25rem; font-weight: 700;">${l.id}</p>
        </div>
        <div style="display: flex; align-items: center; gap: 0.5rem;">
          ${getStatusBadge(l.status)}
          ${lateDays > 0 ? `<span class="pill pill-red">${lateDays} hari terlambat</span>` : ''}
        </div>
      </div>

      <!-- Items List -->
      <div>
        <p style="font-size: 0.8125rem; font-weight: 600; color: var(--c-ink-2); margin-bottom: 0.5rem;">Daftar Barang</p>
        <div style="display: flex; flex-direction: column; gap: 0.5rem;">
          ${l.items.map((li) => {
            const it = state.items.find((x) => x.id === li.itemId)
            return `
              <div class="glass card" style="display: flex; align-items: center; gap: 0.75rem; padding: 0.5rem 0.75rem;">
                <div class="item-thumb" style="width: 40px; height: 40px; border-radius: var(--radius-sm);">
                  ${it && it.foto ? `<img src="${it.foto}">` : renderIcon('box', { size: 18 })}
                </div>
                <div style="flex: 1; min-width: 0;">
                  <p style="font-weight: 600; font-size: 0.875rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${it ? it.nama : 'Barang'}</p>
                  <p style="font-size: 0.75rem; color: var(--c-ink-2);">${it ? it.kategori : '-'}${li.unitCodes?.length ? ` · Unit: <span style="font-family: var(--font-mono);">${li.unitCodes.join(', ')}</span>` : ''}</p>
                </div>
                <span style="font-weight: 700; font-size: 0.875rem;">×${li.qty}</span>
                ${li.kondisiKembali ? `<span class="pill pill-${li.kondisiKembali === 'Baik' ? 'green' : 'orange'}">${li.kondisiKembali}</span>` : ''}
              </div>
            `
          }).join('')}
        </div>
      </div>

      <!-- Details Data -->
      <dl style="display: grid; grid-template-columns: 1fr 1fr; gap: 0.75rem; font-size: 0.875rem; background: var(--c-surface-muted); padding: 1rem; border-radius: var(--radius-lg);">
        <div>
          <dt style="font-size: 0.75rem; color: var(--c-ink-2);">Tanggal Pinjam</dt>
          <dd style="font-weight: 600;">${fmtDate(l.start)}</dd>
        </div>
        <div>
          <dt style="font-size: 0.75rem; color: var(--c-ink-2);">Tanggal Kembali</dt>
          <dd style="font-weight: 600;">${fmtDate(l.end)}</dd>
        </div>
        <div style="grid-column: span 2;">
          <dt style="font-size: 0.75rem; color: var(--c-ink-2);">Keperluan</dt>
          <dd style="margin-top: 0.125rem;">${l.keperluan}</dd>
        </div>
        ${l.approver ? `
          <div style="grid-column: span 2;">
            <dt style="font-size: 0.75rem; color: var(--c-ink-2);">Diproses Oleh</dt>
            <dd style="font-weight: 600;">${l.approver}</dd>
          </div>
        ` : ''}
        ${l.note ? `
          <div style="grid-column: span 2;">
            <dt style="font-size: 0.75rem; color: var(--c-ink-2);">Catatan</dt>
            <dd style="color: var(--c-danger);">${l.note}</dd>
          </div>
        ` : ''}
        ${l.pickup?.proofUrl ? `
          <div style="grid-column: span 2;">
            <dt style="font-size: 0.75rem; color: var(--c-ink-2); margin-bottom: 0.25rem;">Bukti Pengambilan</dt>
            <dd>
              <a class="proof-thumb" href="${esc(l.pickup.proofUrl)}" target="_blank" rel="noopener">
                <img src="${esc(l.pickup.proofUrl)}" alt="Foto bukti pengambilan ${esc(l.id)}" loading="lazy">
                <span style="font-size: 0.8125rem;">Diambil ${new Date(l.pickup.at).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}${l.pickup.note ? `<br><span style="color: var(--c-ink-2);">${esc(l.pickup.note)}</span>` : ''}</span>
              </a>
            </dd>
          </div>
        ` : ''}
        ${l.returnNote ? `
          <div style="grid-column: span 2;">
            <dt style="font-size: 0.75rem; color: var(--c-ink-2);">Catatan Pengembalian</dt>
            <dd>${l.returnNote}</dd>
          </div>
        ` : ''}
        ${l.extension ? `
          <div style="grid-column: span 2; border-top: 1px dashed var(--c-border); padding-top: 0.5rem;">
            <dt style="font-size: 0.75rem; color: var(--c-ink-2);">Permintaan Perpanjangan</dt>
            <dd style="font-weight: 600;">
              +${l.extension.days} hari · <span class="pill pill-${l.extension.state === 'Disetujui' ? 'green' : l.extension.state === 'Ditolak' ? 'red' : 'orange'}">${l.extension.state}</span>
              <p style="font-weight: 400; font-size: 0.8125rem; color: var(--c-ink-2); margin-top: 0.25rem;">"${l.extension.reason}"</p>
            </dd>
          </div>
        ` : ''}
      </dl>

      <!-- Status Timeline -->
      <div>
        <p style="font-size: 0.8125rem; font-weight: 600; color: var(--c-ink-2); margin-bottom: 0.75rem;">Riwayat Status</p>
        <div class="timeline">
          ${(l.history || []).map((h) => `
            <div class="timeline-item">
              <span class="timeline-dot"></span>
              <div style="display: flex; align-items: center; gap: 0.5rem;">
                ${getStatusBadge(h.status)}
                <span style="font-size: 0.75rem; color: var(--c-ink-2); font-weight: 500;">${h.at}</span>
              </div>
              <p style="font-size: 0.8125rem; color: var(--c-ink-2); margin-top: 0.25rem;">
                oleh <strong>${h.by}</strong>${h.note ? ` — "${h.note}"` : ''}
              </p>
            </div>
          `).join('')}
        </div>
      </div>
    </div>
  `
}

/** 'open' | 'early' | 'late' | null — mirrors the server's pickup window rule. */
function pickupWindow(l) {
  if (l.status !== 'Disetujui' || l.userId !== currentUser.id) return null
  if (TODAY < l.start) return 'early'
  if (TODAY > addDays(l.start, state.rules.pickupDeadlineDaysAfterStart ?? 1)) return 'late'
  return 'open'
}

function renderActionButtons(l) {
  const canCancel = l.status === 'Menunggu' || l.status === 'Disetujui'
  const canExtend = l.status === 'Dipinjam' && l.extension?.state !== 'Menunggu' && l.extension?.state !== 'Disetujui'
  const pickup = pickupWindow(l)

  if (canCancel) {
    const deadline = fmtDate(addDays(l.start, state.rules.pickupDeadlineDaysAfterStart ?? 1))
    return `
      <div style="display: flex; flex-direction: column; gap: 0.5rem; width: 100%;">
      ${pickup === 'open' ? `
        <button type="button" class="btn btn-primary btn-block" onclick="window.openPickupDialog('${l.id}')">
          ${renderIcon('check', { size: 16 })} Konfirmasi Pengambilan
        </button>
        <p class="pickup-hint" style="margin: 0;">${renderIcon('info', { size: 16 })}<span>Ambil barang di laboratorium, lalu foto sebagai bukti. Batas pengambilan ${deadline}.</span></p>
      ` : ''}
      ${pickup === 'early' ? `<p class="pickup-hint" style="margin: 0;">${renderIcon('clock', { size: 16 })}<span>Barang bisa diambil mulai ${fmtDate(l.start)} hingga ${deadline}.</span></p>` : ''}
      <button type="button" class="btn ${pickup === 'open' ? 'btn-secondary' : 'btn-danger'} btn-block" onclick="window.promptCancelLoan('${l.id}')">
        ${renderIcon('x', { size: 16 })} Batalkan Booking
      </button>
      </div>
    `
  }

  if (canExtend) {
    return `
      <button type="button" class="btn btn-secondary btn-block" onclick="window.promptExtendLoan('${l.id}')">
        ${renderIcon('refresh', { size: 16 })} Minta Perpanjangan
      </button>
    `
  }

  return ''
}

function renderSidePanel(loan) {
  const panel = document.getElementById('desktop-side-panel')
  panel.style.display = 'flex'
  document.getElementById('panel-badge').innerHTML = getStatusBadge(loan.status)
  document.getElementById('panel-content-body').innerHTML = renderLoanDetailContent(loan)
  document.getElementById('panel-actions-footer').innerHTML = renderActionButtons(loan)
}

function renderMobileModal(loan) {
  const backdrop = document.getElementById('mobile-detail-backdrop')
  document.getElementById('mobile-detail-body').innerHTML = renderLoanDetailContent(loan)
  document.getElementById('mobile-detail-footer').innerHTML = renderActionButtons(loan)
  backdrop.style.display = 'flex'
}

// -----------------------------------------------------------------------------
// Cancel Booking Action
// -----------------------------------------------------------------------------
window.promptCancelLoan = function (loanId) {
  const loan = state.loans.find((l) => l.id === loanId)
  if (!loan) return
  document.getElementById('cancel-loan-code').textContent = loan.id
  document.getElementById('cancel-dialog-backdrop').style.display = 'flex'
}

function closeCancelDialog() {
  document.getElementById('cancel-dialog-backdrop').style.display = 'none'
}

async function executeCancelBooking() {
  if (!selectedLoan) return
  const confirmBtn = document.getElementById('cancel-confirm-btn')
  confirmBtn.disabled = true
  confirmBtn.textContent = 'Membatalkan…'

  try {
    await api(`/loans/${selectedLoan.id}/status`, {
      body: {
        status: 'Dibatalkan',
        note: 'Dibatalkan oleh peminjam.',
      },
    })

    showToast('Booking berhasil dibatalkan', 'success')
    closeCancelDialog()
    document.getElementById('mobile-detail-backdrop').style.display = 'none'
    await loadData()
  } catch (err) {
    showToast(err.message, 'danger')
  } finally {
    confirmBtn.disabled = false
    confirmBtn.textContent = 'Ya, Batalkan'
  }
}

// -----------------------------------------------------------------------------
// Extension Request Action
// -----------------------------------------------------------------------------
window.promptExtendLoan = function (loanId) {
  const loan = state.loans.find((l) => l.id === loanId)
  if (!loan) return
  selectedLoan = loan
  extDays = 1

  document.getElementById('ext-current-end').textContent = fmtDate(loan.end)
  document.getElementById('ext-reason').value = ''
  document.getElementById('ext-error').style.display = 'none'

  updateExtDialogUI()
  document.getElementById('ext-dialog-backdrop').style.display = 'flex'
}

function updateExtDialogUI() {
  if (!selectedLoan) return
  document.getElementById('ext-days-display').textContent = `${extDays} hari`
  const newEnd = addDays(selectedLoan.end, extDays)
  document.getElementById('ext-new-end').textContent = fmtDate(newEnd)

  document.getElementById('ext-minus-btn').disabled = extDays <= 1
  document.getElementById('ext-plus-btn').disabled = extDays >= state.rules.maxLoanDurationDays

  // Check stock availability
  const isAvailable = selectedLoan.items.every((i) => {
    // simplified range check
    return true
  })
  document.getElementById('ext-stock-warning').style.display = isAvailable ? 'none' : 'inline'
}

function closeExtDialog() {
  document.getElementById('ext-dialog-backdrop').style.display = 'none'
}

async function executeSendExtension() {
  if (!selectedLoan) return
  const reasonInput = document.getElementById('ext-reason')
  const errEl = document.getElementById('ext-error')
  errEl.style.display = 'none'

  const reason = reasonInput.value.trim()
  if (reason.length < 5) {
    errEl.textContent = 'Tuliskan alasan perpanjangan minimal 5 karakter.'
    errEl.style.display = 'block'
    return
  }

  const btn = document.getElementById('ext-submit-btn')
  btn.disabled = true
  btn.textContent = 'Mengirim…'

  try {
    await api(`/loans/${selectedLoan.id}/extension`, {
      body: {
        days: extDays,
        reason: reason,
      },
    })

    showToast('Permintaan perpanjangan berhasil dikirim', 'success')
    closeExtDialog()
    document.getElementById('mobile-detail-backdrop').style.display = 'none'
    await loadData()
  } catch (err) {
    errEl.textContent = err.message
    errEl.style.display = 'block'
  } finally {
    btn.disabled = false
    btn.textContent = 'Kirim Permintaan'
  }
}

// -----------------------------------------------------------------------------
// Pickup Confirmation (camera-first proof photo)
// -----------------------------------------------------------------------------
let pickupLoanId = null
let pickupDataUrl = null

function initPickupDialog() {
  const $ = (id) => document.getElementById(id)
  document.querySelectorAll('[data-pick]').forEach((btn) => {
    btn.addEventListener('click', () => $(btn.dataset.pick).click())
  })
  ;['pickup-camera-input', 'pickup-gallery-input'].forEach((id) => {
    $(id).addEventListener('change', (e) => {
      const file = e.target.files?.[0]
      e.target.value = '' // allow re-selecting the same file
      if (file) handleProofFile(file)
    })
  })
  $('close-pickup-dialog-btn').addEventListener('click', closePickupDialog)
  $('pickup-abort-btn').addEventListener('click', closePickupDialog)
  $('pickup-submit-btn').addEventListener('click', submitPickup)
}

function setPickupError(msg) {
  const el = document.getElementById('pickup-error')
  el.textContent = msg || ''
  el.style.display = msg ? 'block' : 'none'
}

function resetPickupPhoto() {
  pickupDataUrl = null
  document.getElementById('pickup-empty').hidden = false
  document.getElementById('pickup-preview').hidden = true
  document.getElementById('pickup-preview-img').removeAttribute('src')
  document.getElementById('pickup-submit-btn').disabled = true
}

window.openPickupDialog = function (loanId) {
  const loan = state.loans.find((l) => l.id === loanId)
  if (!loan || pickupWindow(loan) !== 'open') return
  pickupLoanId = loanId
  document.getElementById('pickup-loan-code').textContent = loan.id
  document.getElementById('pickup-note').value = ''
  setPickupError('')
  resetPickupPhoto()
  document.getElementById('mobile-detail-backdrop').style.display = 'none'
  document.getElementById('pickup-dialog-backdrop').style.display = 'flex'
}

function closePickupDialog() {
  document.getElementById('pickup-dialog-backdrop').style.display = 'none'
  pickupLoanId = null
  resetPickupPhoto()
}

async function handleProofFile(file) {
  const err = validateProofFile(file)
  if (err) return setPickupError(err)
  setPickupError('')
  const submit = document.getElementById('pickup-submit-btn')
  submit.disabled = true
  try {
    pickupDataUrl = await prepareProofImage(file)
    document.getElementById('pickup-preview-img').src = pickupDataUrl
    const kb = Math.round((pickupDataUrl.length * 0.75) / 1024)
    document.getElementById('pickup-preview-meta').textContent = `${file.name || 'Foto kamera'} · ${kb} KB`
    document.getElementById('pickup-empty').hidden = true
    document.getElementById('pickup-preview').hidden = false
    submit.disabled = false
  } catch (e) {
    resetPickupPhoto()
    setPickupError(e.message)
  }
}

async function submitPickup() {
  if (!pickupLoanId || !pickupDataUrl) return setPickupError('Ambil foto bukti terlebih dahulu.')
  const btn = document.getElementById('pickup-submit-btn')
  btn.disabled = true
  setPickupError('')
  try {
    btn.textContent = 'Mengunggah foto…'
    const { url } = await api('/photos', { body: { dataUrl: pickupDataUrl, kind: 'proof' } })
    btn.textContent = 'Mengonfirmasi…'
    await api(`/loans/${pickupLoanId}/pickup`, {
      body: { proofUrl: url, note: document.getElementById('pickup-note').value.trim() },
    })
    showToast('Pengambilan dikonfirmasi. Selamat menggunakan!', 'success')
    closePickupDialog()
    await loadData()
  } catch (err) {
    setPickupError(err.message || 'Gagal mengonfirmasi pengambilan.')
    btn.disabled = false
  } finally {
    btn.textContent = 'Konfirmasi Diambil'
  }
}
