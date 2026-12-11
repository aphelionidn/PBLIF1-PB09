/**
 * Pinjam.in - Proof-of-pickup photo helpers.
 * Only JPG/JPEG/PNG are accepted; the image is re-encoded as JPEG under the 3 MB server limit.
 */

const ALLOWED_TYPES = ['image/jpeg', 'image/jpg', 'image/png']
const ALLOWED_EXT = /\.(jpe?g|png)$/i
const MAX_BYTES = 2_800_000 // stay under the server's 3 MB cap after base64 decoding

/** @returns {string|null} error message, or null when the file is acceptable */
export function validateProofFile(file) {
  if (!file) return 'Pilih atau ambil foto terlebih dahulu.'
  // Some camera apps omit the MIME type; fall back to the file extension.
  const typeOk = file.type ? ALLOWED_TYPES.includes(file.type.toLowerCase()) : ALLOWED_EXT.test(file.name || '')
  if (!typeOk) return 'Format foto harus JPG, JPEG, atau PNG.'
  if (file.size > 25_000_000) return 'Ukuran foto terlalu besar (maks. 25 MB sebelum dikompresi).'
  return null
}

/** Decode, downscale, and re-encode to a JPEG data URL suitable for POST /photos. */
export function prepareProofImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Foto tidak bisa dibaca. Coba ambil ulang.'))
    }
    img.onload = () => {
      URL.revokeObjectURL(url)
      const encode = (maxSide, quality) => {
        const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight))
        const canvas = document.createElement('canvas')
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale))
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale))
        const ctx = canvas.getContext('2d')
        ctx.fillStyle = '#FFFFFF' // flatten PNG transparency
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
        return canvas.toDataURL('image/jpeg', quality)
      }
      const bytes = (d) => Math.ceil(((d.length - d.indexOf(',') - 1) * 3) / 4)
      for (const [side, q] of [[1600, 0.82], [1280, 0.75], [1024, 0.68], [800, 0.6]]) {
        const dataUrl = encode(side, q)
        if (bytes(dataUrl) <= MAX_BYTES) return resolve(dataUrl)
      }
      reject(new Error('Foto terlalu besar setelah dikompresi.'))
    }
    img.src = url
  })
}
