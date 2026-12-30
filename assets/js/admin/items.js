/**
 * Pinjam.in - Admin Items Management Controller
 * Handles inventory table, category filter, item CRUD with photo upload, and category management.
 */

import { api, showToast } from '../core/api.js'
import { Auth } from '../core/auth.js'
import { renderIcon } from '../core/icons.js'
import { CATEGORY_ICONS, CATEGORY_COLORS, categoryStyle, categoryChip, categoryBadge } from '../core/categories.js'

let currentUser = null
let state = {
  items: [],
  categories: [],
  categoryMeta: {},
}

let activeCat = 'Semua'
let activeCond = 'Semua'
let searchQuery = ''
let editingItem = null
let deletingItem = null
let inspectingItemId = null
let editingCatOldName = null
let currentUploadedPhoto = null

document.addEventListener('DOMContentLoaded', async () => {
  currentUser = Auth.requireAuth({ roles: ['Admin'] })
  if (!currentUser) return

  Auth.renderShell('admin-items', currentUser)

  // Header buttons
  document.getElementById('add-item-btn').addEventListener('click', openAddItemModal)
  document.getElementById('manage-cats-btn').addEventListener('click', openCatsModal)

  // Search & Condition filter
  document.getElementById('admin-items-search').addEventListener('input', (e) => {
    searchQuery = e.target.value
    renderItemsTable()
  })
  document.getElementById('admin-cond-filter')?.addEventListener('change', (e) => {
    activeCond = e.target.value
    renderItemsTable()
  })

  // Item form modal events
  document.getElementById('close-item-form-btn').addEventListener('click', closeItemForm)
  document.getElementById('abort-item-form-btn').addEventListener('click', closeItemForm)
  document.getElementById('save-item-form-btn').addEventListener('click', executeSaveItem)

  // Photo upload
  const fileInput = document.getElementById('photo-file-input')
  document.getElementById('upload-photo-btn').addEventListener('click', () => fileInput.click())
  fileInput.addEventListener('change', handlePhotoPicked)
  document.getElementById('delete-photo-btn').addEventListener('click', () => {
    currentUploadedPhoto = null
    updatePhotoPreviewUI(null)
  })

  // Delete modal events
  document.getElementById('close-delete-dialog-btn').addEventListener('click', closeDeleteDialog)
  document.getElementById('abort-delete-btn').addEventListener('click', closeDeleteDialog)
  document.getElementById('confirm-delete-btn').addEventListener('click', executeDeleteItem)

  // Categories modal events
  document.getElementById('close-cats-modal-btn').addEventListener('click', closeCatsModal)
  document.getElementById('add-cat-btn').addEventListener('click', executeAddCategory)

  // Units (Cek Stok) modal events
  document.getElementById('close-units-modal-btn')?.addEventListener('click', closeUnitsModal)
  document.getElementById('done-units-modal-btn')?.addEventListener('click', closeUnitsModal)
  document.getElementById('units-modal-backdrop')?.addEventListener('click', (e) => {
    if (e.target.id === 'units-modal-backdrop') closeUnitsModal()
  })
  document.getElementById('add-unit-btn')?.addEventListener('click', executeAddUnit)

  await loadData()
})

async function loadData() {
  try {
    const data = await api('/state')
    state.items = data.items || []
    state.categories = data.categories || []
    state.categoryMeta = data.categoryMeta || {}

    document.getElementById('items-stat-subtitle').textContent =
      `${state.items.length} jenis barang · ${state.categories.length} kategori`

    renderCategoryChips()
    renderItemsTable()
  } catch (err) {
    showToast('Gagal memuat barang: ' + err.message, 'danger')
  }
}

// -----------------------------------------------------------------------------
// Category Filter Chips
// -----------------------------------------------------------------------------
function renderCategoryChips() {
  const container = document.getElementById('admin-category-chips')
  const cats = ['Semua', ...state.categories]

  container.innerHTML = cats.map((c) => c === 'Semua'
    ? categoryChip(c, { plain: true, active: activeCat === c })
    : categoryChip(c, { meta: state.categoryMeta, active: activeCat === c })).join('')

  container.querySelectorAll('.chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeCat = btn.dataset.cat
      container.querySelectorAll('.chip').forEach((b) => b.classList.remove('is-active'))
      btn.classList.add('is-active')
      renderItemsTable()
    })
  })
}

// -----------------------------------------------------------------------------
// Items Table
// -----------------------------------------------------------------------------
function renderItemsTable() {
  const tbody = document.getElementById('items-tbody')
  const empty = document.getElementById('items-empty')

  const q = searchQuery.toLowerCase().trim()
  const filtered = state.items.filter((item) => {
    const units = item.units || []
    const matchCat = activeCat === 'Semua' || item.kategori === activeCat
    const matchCond =
      activeCond === 'Semua' ||
      item.kondisi === activeCond ||
      units.some((u) => u.kondisi === activeCond)
    const unitText = units.map((u) => `${u.kode_unit || ''} ${u.lokasi || ''}`).join(' ')
    const matchSearch =
      !q ||
      `${item.nama || ''} ${item.kode_barang || ''} ${item.kategori || ''} ${item.lokasi || ''} ${unitText}`
        .toLowerCase()
        .includes(q)
    return matchCat && matchCond && matchSearch
  })

  if (filtered.length === 0) {
    tbody.innerHTML = ''
    empty.style.display = 'flex'
    return
  }

  empty.style.display = 'none'

  tbody.innerHTML = filtered.map((it) => {
    const condTone = it.kondisi === 'Baik' ? 'green' : it.kondisi === 'Rusak Berat' ? 'red' : 'orange'
    const units = it.units || []
    const nonMain = units.filter((u) => u.kondisi !== it.kondisi)
    const summarySub = nonMain.length
      ? `<div style="font-size: 0.75rem; color: var(--c-ink-2); margin-top: 0.25rem;">${['Baik', 'Rusak Ringan', 'Rusak Berat'].map((c) => {
          const n = units.filter((u) => u.kondisi === c).length
          return n ? `${n} ${c}` : ''
        }).filter(Boolean).join(' · ')}</div>`
      : ''

    return `
      <tr>
        <td>
          <div style="display: flex; align-items: center; gap: 0.75rem;">
            <div class="item-thumb" style="width: 44px; height: 44px; border-radius: var(--radius-md);">
              ${it.foto ? `<img src="${it.foto}">` : renderIcon('box', { size: 20 })}
            </div>
            <div>
              <div style="font-weight: 600;">${it.nama}</div>
              ${it.kode_barang ? `<div style="font-family: var(--font-mono); font-size: 0.75rem; color: var(--c-ink-2);">${it.kode_barang}</div>` : ''}
            </div>
          </div>
        </td>
        <td style="color: var(--c-ink-2); font-weight: 500;">${it.kategori}</td>
        <td style="color: var(--c-ink-2); font-size: 0.875rem;">${it.lokasi || '—'}</td>
        <td style="font-weight: 600;">${it.stok_total} unit</td>
        <td><span class="pill pill-${condTone}">${it.kondisi}</span>${summarySub}</td>
        <td style="text-align: right;">
          <div style="display: flex; justify-content: flex-end; align-items: center; gap: 0.25rem;">
            <button type="button" class="btn btn-secondary btn-sm" onclick="window.openUnitsModal('${it.id}')" title="Lihat & kelola unit ${escHtml(it.nama)}">
              Cek Stok
            </button>
            <button type="button" class="icon-btn icon-btn-sm" onclick="window.editItem('${it.id}')" title="Edit ${escHtml(it.nama)}">
              ${renderIcon('edit', { size: 16 })}
            </button>
            <button type="button" class="icon-btn icon-btn-sm" style="color: var(--c-danger);" onclick="window.promptDelete('${it.id}')" title="Hapus ${escHtml(it.nama)}">
              ${renderIcon('trash', { size: 16 })}
            </button>
          </div>
        </td>
      </tr>
    `
  }).join('')
}

// -----------------------------------------------------------------------------
// Add / Edit Item Modal
// -----------------------------------------------------------------------------
function openAddItemModal() {
  editingItem = null
  currentUploadedPhoto = null

  document.getElementById('item-form-title').textContent = 'Tambah Barang'
  document.getElementById('item-code-input').value = ''
  document.getElementById('item-name-input').value = ''
  document.getElementById('item-stock-input').value = '1'
  document.getElementById('item-cond-select').value = 'Baik'
  document.getElementById('item-location-input').value = ''
  document.getElementById('item-desc-input').value = ''

  populateCatSelect()
  updatePhotoPreviewUI(null)
  clearFormErrors()

  document.getElementById('item-form-backdrop').style.display = 'flex'
}

window.editItem = function (itemId) {
  const item = state.items.find((i) => i.id === itemId)
  if (!item) return
  editingItem = item
  currentUploadedPhoto = item.foto || null

  document.getElementById('item-form-title').textContent = 'Edit Barang'
  document.getElementById('item-code-input').value = item.kode_barang || ''
  document.getElementById('item-name-input').value = item.nama
  document.getElementById('item-stock-input').value = item.stok_total
  document.getElementById('item-cond-select').value = item.kondisi
  document.getElementById('item-location-input').value = item.lokasi || ''
  document.getElementById('item-desc-input').value = item.deskripsi

  populateCatSelect(item.kategori)
  updatePhotoPreviewUI(currentUploadedPhoto)
  clearFormErrors()

  document.getElementById('item-form-backdrop').style.display = 'flex'
}

function closeItemForm() {
  document.getElementById('item-form-backdrop').style.display = 'none'
  editingItem = null
  currentUploadedPhoto = null
}

function populateCatSelect(selectedCat) {
  const select = document.getElementById('item-cat-select')
  select.innerHTML = state.categories.map((c) => `
    <option value="${c}" ${c === selectedCat ? 'selected' : ''}>${c}</option>
  `).join('')
}

function clearFormErrors() {
  document.getElementById('err-kode').style.display = 'none'
  document.getElementById('err-nama').style.display = 'none'
  document.getElementById('err-cat').style.display = 'none'
  document.getElementById('err-stok').style.display = 'none'
  document.getElementById('err-desc').style.display = 'none'
}

function updatePhotoPreviewUI(photoUrl) {
  const preview = document.getElementById('form-photo-preview')
  const deleteBtn = document.getElementById('delete-photo-btn')
  const helper = document.getElementById('photo-helper')

  if (photoUrl) {
    preview.innerHTML = `<img src="${photoUrl}" alt="Preview">`
    deleteBtn.style.display = 'inline-block'
    helper.textContent = 'Foto sudah dipilih'
  } else {
    preview.innerHTML = renderIcon('box', { size: 24, stroke: 1.8 })
    deleteBtn.style.display = 'none'
    helper.textContent = 'Belum ada foto — placeholder kategori dipakai'
  }
}

async function handlePhotoPicked(e) {
  const file = e.target.files?.[0]
  if (!file) return

  const uploadBtn = document.getElementById('upload-photo-btn')
  uploadBtn.disabled = true
  uploadBtn.textContent = 'Mengunggah…'

  try {
    // Read and resize image via canvas
    const dataUrl = await resizeImage(file, 900, 0.82)
    // Try posting to /photos
    try {
      const res = await api('/photos', { body: { dataUrl, kind: 'item' } })
      currentUploadedPhoto = res.url || dataUrl
    } catch {
      // Fallback: direct dataUrl
      currentUploadedPhoto = dataUrl
    }
    updatePhotoPreviewUI(currentUploadedPhoto)
    showToast('Foto berhasil dimuat', 'success')
  } catch (err) {
    showToast('Gagal memproses foto: ' + err.message, 'danger')
  } finally {
    uploadBtn.disabled = false
    uploadBtn.textContent = 'Unggah'
    e.target.value = ''
  }
}

function resizeImage(file, maxDimension, quality) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = (readerEvent) => {
      const img = new Image()
      img.onload = () => {
        let width = img.width
        let height = img.height

        if (width > height) {
          if (width > maxDimension) {
            height = Math.round((height * maxDimension) / width)
            width = maxDimension
          }
        } else {
          if (height > maxDimension) {
            width = Math.round((width * maxDimension) / height)
            height = maxDimension
          }
        }

        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        ctx.drawImage(img, 0, 0, width, height)
        resolve(canvas.toDataURL('image/jpeg', quality))
      }
      img.onerror = reject
      img.src = readerEvent.target.result
    }
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}

async function executeSaveItem() {
  const code = document.getElementById('item-code-input').value.trim().toUpperCase()
  const name = document.getElementById('item-name-input').value.trim()
  const cat = document.getElementById('item-cat-select').value
  const stock = parseInt(document.getElementById('item-stock-input').value, 10)
  const cond = document.getElementById('item-cond-select').value
  const lokasi = document.getElementById('item-location-input').value.trim()
  const desc = document.getElementById('item-desc-input').value.trim()

  clearFormErrors()
  let hasErr = false

  if (!/^[A-Z0-9_-]{2,20}$/.test(code)) {
    const el = document.getElementById('err-kode')
    el.textContent = 'Kode/prefix 2–20 karakter huruf, angka, "-" atau "_".'
    el.style.display = 'flex'
    hasErr = true
  }
  if (name.length < 3) {
    const el = document.getElementById('err-nama')
    el.textContent = 'Nama barang minimal 3 karakter.'
    el.style.display = 'flex'
    hasErr = true
  }
  if (!cat) {
    const el = document.getElementById('err-cat')
    el.textContent = 'Pilih kategori barang.'
    el.style.display = 'flex'
    hasErr = true
  }
  if (isNaN(stock) || stock < 1) {
    const el = document.getElementById('err-stok')
    el.textContent = 'Stok total minimal 1 unit.'
    el.style.display = 'flex'
    hasErr = true
  }
  if (desc.length < 10) {
    const el = document.getElementById('err-desc')
    el.textContent = 'Deskripsi barang minimal 10 karakter.'
    el.style.display = 'flex'
    hasErr = true
  }

  if (hasErr) return

  const itemPayload = {
    id: editingItem ? editingItem.id : 'i' + Date.now(),
    kode_barang: code,
    nama: name,
    kategori: cat,
    stok_total: stock,
    kondisi: cond,
    lokasi: lokasi,
    deskripsi: desc,
    foto: currentUploadedPhoto || undefined,
  }

  const btn = document.getElementById('save-item-form-btn')
  btn.disabled = true
  btn.textContent = 'Menyimpan…'

  try {
    await api(`/items/${itemPayload.id}`, { method: 'PUT', body: itemPayload })
    showToast(editingItem ? 'Barang berhasil diperbarui' : 'Barang berhasil ditambahkan', 'success')
    closeItemForm()
    await loadData()
  } catch (err) {
    showToast(err.message, 'danger')
  } finally {
    btn.disabled = false
    btn.textContent = 'Simpan Barang'
  }
}

// -----------------------------------------------------------------------------
// Delete Item Dialog
// -----------------------------------------------------------------------------
window.promptDelete = function (itemId) {
  const item = state.items.find((i) => i.id === itemId)
  if (!item) return
  deletingItem = item
  document.getElementById('delete-item-name').textContent = item.nama
  document.getElementById('delete-dialog-backdrop').style.display = 'flex'
}

function closeDeleteDialog() {
  document.getElementById('delete-dialog-backdrop').style.display = 'none'
  deletingItem = null
}

async function executeDeleteItem() {
  if (!deletingItem) return
  const btn = document.getElementById('confirm-delete-btn')
  btn.disabled = true

  try {
    await api(`/items/${deletingItem.id}`, { method: 'DELETE' })
    showToast(`Barang "${deletingItem.nama}" dihapus`, 'info')
    closeDeleteDialog()
    await loadData()
  } catch (err) {
    showToast(err.message, 'danger')
  } finally {
    btn.disabled = false
  }
}

// -----------------------------------------------------------------------------
// Cek Stok / Kelola Unit Modal
// -----------------------------------------------------------------------------
function replaceUpdatedItem(updated) {
  if (!updated) return
  const idx = state.items.findIndex((i) => i.id === updated.id)
  if (idx >= 0) state.items[idx] = updated
  renderItemsTable()
}

window.openUnitsModal = function (itemId) {
  const item = state.items.find((i) => i.id === itemId)
  if (!item) return
  inspectingItemId = itemId
  renderUnitsModal()
  document.getElementById('units-modal-backdrop').style.display = 'flex'
}

function closeUnitsModal() {
  document.getElementById('units-modal-backdrop').style.display = 'none'
  inspectingItemId = null
}

function renderUnitsModal() {
  const item = state.items.find((i) => i.id === inspectingItemId)
  if (!item) return
  const units = item.units || []

  document.getElementById('units-modal-title').textContent = `Cek Stok — ${item.nama}`
  document.getElementById('units-modal-subtitle').textContent =
    `Prefix: ${item.kode_barang || '-'} · ${units.length} unit tercatat`

  const cBaik = units.filter((u) => u.kondisi === 'Baik').length
  const cRingan = units.filter((u) => u.kondisi === 'Rusak Ringan').length
  const cBerat = units.filter((u) => u.kondisi === 'Rusak Berat').length
  document.getElementById('units-summary').innerHTML = `
    <span class="pill pill-green">Baik: ${cBaik}</span>
    <span class="pill pill-orange">Rusak Ringan: ${cRingan}</span>
    <span class="pill pill-red">Rusak Berat: ${cBerat}</span>
  `

  const listEl = document.getElementById('units-list-container')
  if (units.length === 0) {
    listEl.innerHTML = '<p style="font-size: 0.875rem; color: var(--c-ink-2); text-align: center; padding: 1.5rem;">Belum ada unit terdaftar.</p>'
    return
  }

  listEl.innerHTML = units.map((u) => `
    <div class="card" data-unit-row="${u.id}" style="padding: 0.625rem 0.75rem; background: var(--c-surface-muted); display: grid; grid-template-columns: minmax(90px, auto) 140px 1fr auto; gap: 0.5rem; align-items: center;">
      <span style="font-family: var(--font-mono); font-weight: 700; font-size: 0.875rem;">${escHtml(u.kode_unit)}</span>
      <select class="select" data-unit-cond="${u.id}" style="min-height: 36px; font-size: 0.8125rem;">
        <option value="Baik" ${u.kondisi === 'Baik' ? 'selected' : ''}>Baik</option>
        <option value="Rusak Ringan" ${u.kondisi === 'Rusak Ringan' ? 'selected' : ''}>Rusak Ringan</option>
        <option value="Rusak Berat" ${u.kondisi === 'Rusak Berat' ? 'selected' : ''}>Rusak Berat</option>
      </select>
      <input type="text" class="input" data-unit-loc="${u.id}" value="${escHtml(u.lokasi || '')}" placeholder="Lokasi (opsional)…" maxlength="100" style="min-height: 36px; font-size: 0.8125rem;">
      <div style="display: flex; gap: 0.25rem;">
        <button type="button" class="btn btn-primary btn-sm" data-unit-save="${u.id}">Simpan</button>
        <button type="button" class="icon-btn icon-btn-sm" style="color: var(--c-danger);" data-unit-del="${u.id}" title="Hapus ${escHtml(u.kode_unit)}">
          ${renderIcon('trash', { size: 15 })}
        </button>
      </div>
    </div>
  `).join('')

  listEl.querySelectorAll('[data-unit-save]').forEach((btn) => {
    btn.addEventListener('click', () => saveUnitRow(Number(btn.dataset.unitSave)))
  })
  listEl.querySelectorAll('[data-unit-del]').forEach((btn) => {
    btn.addEventListener('click', () => deleteUnitRow(Number(btn.dataset.unitDel)))
  })
}

async function saveUnitRow(unitId) {
  if (!inspectingItemId) return
  const cond = document.querySelector(`[data-unit-cond="${unitId}"]`)?.value
  const loc = document.querySelector(`[data-unit-loc="${unitId}"]`)?.value.trim() ?? ''
  try {
    const res = await api(`/items/${inspectingItemId}/units/${unitId}`, {
      method: 'PUT',
      body: { kondisi: cond, lokasi: loc },
    })
    replaceUpdatedItem(res.item)
    renderUnitsModal()
    showToast('Unit berhasil diperbarui', 'success')
  } catch (err) {
    showToast(err.message || 'Gagal memperbarui unit', 'danger')
  }
}

async function deleteUnitRow(unitId) {
  if (!inspectingItemId) return
  const item = state.items.find((i) => i.id === inspectingItemId)
  const unit = (item?.units || []).find((u) => u.id === unitId)
  if (!confirm(`Hapus unit ${unit?.kode_unit || ''} dari stok?`)) return
  try {
    const res = await api(`/items/${inspectingItemId}/units/${unitId}`, { method: 'DELETE' })
    replaceUpdatedItem(res.item)
    renderUnitsModal()
    showToast('Unit dihapus dan stok diperbarui', 'info')
  } catch (err) {
    showToast(err.message || 'Gagal menghapus unit', 'danger')
  }
}

async function executeAddUnit() {
  if (!inspectingItemId) return
  const btn = document.getElementById('add-unit-btn')
  btn.disabled = true
  try {
    const res = await api(`/items/${inspectingItemId}/units`, { method: 'POST', body: {} })
    replaceUpdatedItem(res.item)
    renderUnitsModal()
    showToast('Unit baru ditambahkan', 'success')
  } catch (err) {
    showToast(err.message || 'Gagal menambah unit', 'danger')
  } finally {
    btn.disabled = false
  }
}

// -----------------------------------------------------------------------------
// Manage Categories Modal
// -----------------------------------------------------------------------------
function openCatsModal() {
  editingCat = null
  renderCatsList()
  document.getElementById('new-cat-input').value = ''
  document.getElementById('new-cat-error').style.display = 'none'
  document.getElementById('cats-modal-backdrop').style.display = 'flex'
}

function closeCatsModal() {
  document.getElementById('cats-modal-backdrop').style.display = 'none'
}

let editingCat = null

const escHtml = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

function renderCatsList() {
  const container = document.getElementById('cats-list-container')
  container.innerHTML = state.categories.map((c, i) => {
    const count = state.items.filter((it) => it.kategori === c).length
    const st = categoryStyle(c, state.categoryMeta)
    const open = editingCat === c
    return `
      <div class="glass card" style="display: flex; flex-direction: column; gap: 0.625rem; padding: 0.5rem 0.75rem;">
        <div style="display: flex; align-items: center; gap: 0.625rem;">
          ${categoryBadge(c, state.categoryMeta, 30)}
          <span style="flex: 1; min-width: 0; font-weight: 600; font-size: 0.9375rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${escHtml(c)}</span>
          <span style="font-size: 0.75rem; color: var(--c-ink-2); white-space: nowrap;">${count} barang</span>
          <button type="button" class="icon-btn icon-btn-sm" data-cat-edit="${i}" aria-expanded="${open}" title="Ubah ikon & warna" aria-label="Ubah ikon dan warna ${escHtml(c)}">
            ${renderIcon('sliders', { size: 15 })}
          </button>
          <button type="button" class="icon-btn icon-btn-sm" style="color: var(--c-danger);" data-cat-del="${i}" title="Hapus kategori" aria-label="Hapus ${escHtml(c)}">
            ${renderIcon('trash', { size: 15 })}
          </button>
        </div>
        ${open ? `
          <div class="cat-editor" style="--cat: ${st.color};">
            <span class="cat-editor-label" id="cat-icon-label-${i}">Ikon</span>
            <div class="cat-icon-grid" role="radiogroup" aria-labelledby="cat-icon-label-${i}">
              ${CATEGORY_ICONS.map((ic) => `<button type="button" class="cat-icon-opt" role="radio" aria-checked="${ic === st.icon}" aria-label="${ic}" data-cat-icon="${ic}" data-cat-idx="${i}">${renderIcon(ic, { size: 16 })}</button>`).join('')}
            </div>
            <span class="cat-editor-label" id="cat-color-label-${i}">Warna</span>
            <div class="cat-color-row" role="radiogroup" aria-labelledby="cat-color-label-${i}">
              ${CATEGORY_COLORS.map((col) => `<button type="button" class="cat-color-opt" role="radio" aria-checked="${col.toLowerCase() === st.color.toLowerCase()}" aria-label="Warna ${col}" style="--swatch: ${col};" data-cat-color="${col}" data-cat-idx="${i}"></button>`).join('')}
            </div>
          </div>
        ` : ''}
      </div>
    `
  }).join('')

  container.querySelectorAll('[data-cat-edit]').forEach((b) => b.addEventListener('click', () => {
    const name = state.categories[Number(b.dataset.catEdit)]
    editingCat = editingCat === name ? null : name
    renderCatsList()
  }))
  container.querySelectorAll('[data-cat-del]').forEach((b) => b.addEventListener('click', () => {
    window.deleteCategory(state.categories[Number(b.dataset.catDel)])
  }))
  container.querySelectorAll('[data-cat-icon], [data-cat-color]').forEach((b) => b.addEventListener('click', () => {
    const name = state.categories[Number(b.dataset.catIdx)]
    const cur = categoryStyle(name, state.categoryMeta)
    updateCategoryStyle(name, { icon: b.dataset.catIcon || cur.icon, color: b.dataset.catColor || cur.color })
  }))
}

function saveCategories(categories, meta) {
  const clean = Object.fromEntries(categories.filter((c) => meta[c]).map((c) => [c, meta[c]]))
  return api('/categories', { method: 'PUT', body: { categories, meta: clean } })
}

async function updateCategoryStyle(name, style) {
  const prev = state.categoryMeta
  state.categoryMeta = { ...prev, [name]: style }
  renderCatsList()
  renderCategoryChips()
  try {
    await saveCategories(state.categories, state.categoryMeta)
  } catch (err) {
    state.categoryMeta = prev
    renderCatsList()
    renderCategoryChips()
    showToast('Gagal menyimpan gaya kategori: ' + err.message, 'danger')
  }
}

async function executeAddCategory() {
  const input = document.getElementById('new-cat-input')
  const errEl = document.getElementById('new-cat-error')
  errEl.style.display = 'none'

  const val = input.value.trim()
  if (!val) {
    errEl.textContent = 'Nama kategori wajib diisi.'
    errEl.style.display = 'block'
    return
  }
  if (state.categories.includes(val)) {
    errEl.textContent = 'Kategori sudah ada.'
    errEl.style.display = 'block'
    return
  }

  const nextCats = [...state.categories, val]
  // Freeze the suggested style so it stays stable even if the palette/keyword rules change later.
  const nextMeta = { ...state.categoryMeta, [val]: categoryStyle(val, state.categoryMeta) }
  try {
    await saveCategories(nextCats, nextMeta)
    state.categories = nextCats
    state.categoryMeta = nextMeta
    editingCat = val
    input.value = ''
    renderCatsList()
    renderCategoryChips()
    showToast('Kategori baru ditambahkan', 'success')
  } catch (err) {
    errEl.textContent = err.message
    errEl.style.display = 'block'
  }
}

window.deleteCategory = async function (catName) {
  const usedCount = state.items.filter((i) => i.kategori === catName).length
  if (usedCount > 0) {
    alert(`Kategori "${catName}" masih digunakan oleh ${usedCount} barang. Pindahkan barangnya terlebih dahulu.`)
    return
  }

  if (confirm(`Yakin ingin menghapus kategori "${catName}"?`)) {
    const nextCats = state.categories.filter((c) => c !== catName)
    const { [catName]: _removed, ...nextMeta } = state.categoryMeta
    try {
      await saveCategories(nextCats, nextMeta)
      state.categories = nextCats
      state.categoryMeta = nextMeta
      if (editingCat === catName) editingCat = null
      renderCatsList()
      renderCategoryChips()
      showToast('Kategori dihapus', 'info')
    } catch (err) {
      showToast(err.message, 'danger')
    }
  }
}
