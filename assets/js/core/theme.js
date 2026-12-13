/**
 * Pinjam.in Theme & Customization Engine
 * Manages Dark Mode, Performance Mode, Wireframe Mode, Time-of-Day, Wallpapers,
 * wallpaper blur and glass panels.
 *
 * Loaded as a classic (non-module) script in <head> on purpose: it must apply the
 * saved theme synchronously before first paint, otherwise every page navigation
 * flashes the light theme. Exposes `window.Theme`.
 */
;(function () {
  const THEME_KEY = 'pinjamin.theme'
  const WALL_KEY = 'pinjamin.wall'
  const WALL_IMAGE_KEY = 'pinjamin.wall.image'
  const PERF_KEY = 'pinjamin.performance'
  const WIRE_KEY = 'pinjamin.wireframe'

  const PRESETS = ['aurora', 'sunset', 'ocean', 'forest', 'plain']
  const DEFAULT_WALL = { id: 'default', blur: 0, glass: false, color: '#0A84FF', color2: '#8E7CFF' }
  const root = document.documentElement
  let imageObjectUrl = null

  const clampBlur = (n) => Math.max(0, Math.min(24, Math.round(Number(n) || 0)))

  // Relative luminance (0..1) of a #RRGGBB color.
  function luminance(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''))
    if (!m) return 1
    const v = parseInt(m[1], 16)
    const ch = [(v >> 16) & 255, (v >> 8) & 255, v & 255].map((c) => {
      c /= 255
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
    })
    return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2]
  }

  // Convert a stored data URL to a blob URL so the DOM doesn't carry a huge inline string.
  function dataUrlToObjectUrl(dataUrl) {
    try {
      const [head, b64] = dataUrl.split(',')
      const mime = (/data:([^;]+)/.exec(head) || [])[1] || 'image/jpeg'
      const bin = atob(b64)
      const bytes = new Uint8Array(bin.length)
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
      return URL.createObjectURL(new Blob([bytes], { type: mime }))
    } catch {
      return null
    }
  }


  /* ---------- Accent helpers ---------- */
  function hexToRgb(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''))
    if (!m) return null
    const v = parseInt(m[1], 16)
    return [(v >> 16) & 255, (v >> 8) & 255, v & 255]
  }
  const toHex = (r, g, b) => '#' + [r, g, b].map((c) => Math.round(Math.max(0, Math.min(255, c))).toString(16).padStart(2, '0')).join('').toUpperCase()

  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255
    const max = Math.max(r, g, b)
    const min = Math.min(r, g, b)
    const l = (max + min) / 2
    if (max === min) return [0, 0, l]
    const d = max - min
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
    let h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4
    return [h * 60, s, l]
  }

  function hslToHex(h, s, l) {
    const k = (n) => (n + h / 30) % 12
    const a = s * Math.min(l, 1 - l)
    const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))
    return toHex(f(0) * 255, f(8) * 255, f(4) * 255)
  }

  /**
   * Turn any background color into a usable UI accent: keeps the hue, but clamps
   * saturation/lightness so buttons stay readable with white text in both modes.
   */
  function normalizeAccent(hex) {
    const rgb = hexToRgb(hex)
    if (!rgb) return null
    const [h, s, l] = rgbToHsl(...rgb)
    if (s < 0.08) return hslToHex(h, 0.04, Math.min(0.5, Math.max(0.36, l))) // near-gray stays neutral
    return hslToHex(h, Math.max(0.45, Math.min(0.9, s)), Math.min(0.56, Math.max(0.4, l)))
  }

  /** Dominant vivid colors of an image → { accent, accent2 }. */
  function extractAccent(src) {
    return new Promise((resolve) => {
      const img = new Image()
      img.onerror = () => resolve(null)
      img.onload = () => {
        try {
          const N = 40
          const c = document.createElement('canvas')
          c.width = N
          c.height = N
          const ctx = c.getContext('2d', { willReadFrequently: true })
          ctx.drawImage(img, 0, 0, N, N)
          const px = ctx.getImageData(0, 0, N, N).data
          const bins = Array.from({ length: 12 }, () => ({ w: 0, r: 0, g: 0, b: 0 }))
          for (let i = 0; i < px.length; i += 4) {
            const [h, s, l] = rgbToHsl(px[i], px[i + 1], px[i + 2])
            if (s < 0.18 || l < 0.12 || l > 0.9) continue
            const w = s * (1 - Math.abs(l - 0.5) * 1.3)
            const bin = bins[Math.floor(h / 30) % 12]
            bin.w += w
            bin.r += px[i] * w
            bin.g += px[i + 1] * w
            bin.b += px[i + 2] * w
          }
          const ranked = bins.filter((b) => b.w > 0).sort((a, b) => b.w - a.w)
          if (!ranked.length || ranked[0].w < 4) return resolve({ accent: '#636366', accent2: '#8E8E93' })
          const avg = (b) => toHex(b.r / b.w, b.g / b.w, b.b / b.w)
          const accent = normalizeAccent(avg(ranked[0]))
          const accent2 = normalizeAccent(ranked[1] && ranked[1].w > ranked[0].w * 0.2 ? avg(ranked[1]) : accent)
          resolve({ accent, accent2 })
        } catch {
          resolve(null)
        }
      }
      img.src = src
    })
  }
  let accentJob = null

  const Theme = {
    PRESETS,
    normalizeAccent,
    extractAccent,

    init() {
      this.updateTOD()
      this.applyTheme(this.getTheme())
      this.applyPerformance(this.getPerformance())
      this.applyWireframe(this.getWireframe())
      this.applyWallpaper(this.getWallpaper())

      setInterval(() => this.updateTOD(), 60000)

      const mq = window.matchMedia('(prefers-color-scheme: dark)')
      mq.addEventListener('change', () => {
        if (this.getTheme() === 'system') this.applyTheme('system')
      })

      // Keep tabs in sync when settings change in another tab.
      window.addEventListener('storage', (e) => {
        if (e.key === THEME_KEY) this.applyTheme(this.getTheme())
        if (e.key === WALL_KEY || e.key === WALL_IMAGE_KEY) this.applyWallpaper(this.getWallpaper())
      })
    },

    emit() {
      window.dispatchEvent(new CustomEvent('pinjamin:themechange', {
        detail: { theme: this.getTheme(), dark: this.isDark(), wallpaper: this.getWallpaper() },
      }))
    },

    updateTOD() {
      const h = new Date().getHours()
      root.dataset.tod = h < 10 ? 'pagi' : h < 15 ? 'siang' : h < 19 ? 'sore' : 'malam'
    },

    /* ---------------- Light / Dark ---------------- */
    getTheme() {
      const t = localStorage.getItem(THEME_KEY)
      return t === 'dark' || t === 'system' || t === 'light' ? t : 'light'
    },

    setTheme(theme) {
      localStorage.setItem(THEME_KEY, theme)
      this.applyTheme(theme)
      this.emit()
    },

    isDark() {
      const t = this.getTheme()
      if (t === 'dark') return true
      if (t === 'system') return window.matchMedia('(prefers-color-scheme: dark)').matches
      return false
    },

    toggleDark() {
      const next = this.isDark() ? 'light' : 'dark'
      this.setTheme(next)
      return next === 'dark'
    },

    applyTheme(theme) {
      const isDark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
      root.classList.toggle('dark', isDark)
    },

    /* ---------------- Performance / Wireframe ---------------- */
    getPerformance() {
      return localStorage.getItem(PERF_KEY) === 'true'
    },
    setPerformance(enabled) {
      localStorage.setItem(PERF_KEY, String(enabled))
      this.applyPerformance(enabled)
    },
    applyPerformance(enabled) {
      root.classList.toggle('performance-mode', enabled)
    },

    getWireframe() {
      return localStorage.getItem(WIRE_KEY) === 'true'
    },
    setWireframe(enabled) {
      localStorage.setItem(WIRE_KEY, String(enabled))
      this.applyWireframe(enabled)
    },
    applyWireframe(enabled) {
      root.classList.toggle('wireframe', enabled)
    },

    /* ---------------- Wallpaper ---------------- */
    getWallpaper() {
      let w = null
      try {
        const v = localStorage.getItem(WALL_KEY)
        w = v ? JSON.parse(v) : null
      } catch {
        w = null
      }
      // Older builds stored a bare preset name string.
      if (typeof w === 'string') w = { id: w }
      if (!w || typeof w !== 'object') w = {}
      const out = { ...DEFAULT_WALL, ...w }
      out.blur = clampBlur(out.blur)
      out.glass = !!out.glass
      const valid = out.id === 'default' || out.id === 'solid' || out.id === 'gradient' || out.id === 'image' || PRESETS.includes(out.id)
      if (!valid) out.id = 'default'
      if (out.id === 'image' && !this.getWallpaperImage()) out.id = 'default'
      return out
    },

    /** Merge a partial update (or a preset id string) into the saved wallpaper. */
    setWallpaper(update) {
      const patch = typeof update === 'string' ? { id: update } : (update || {})
      const next = { ...this.getWallpaper(), ...patch }
      next.blur = clampBlur(next.blur)
      try {
        localStorage.setItem(WALL_KEY, JSON.stringify(next))
      } catch {
        // localStorage full — still apply for this page.
      }
      this.applyWallpaper(next)
      this.emit()
      return next
    },

    getWallpaperImage() {
      return localStorage.getItem(WALL_IMAGE_KEY) || ''
    },

    /** Stores an image data URL. Returns false when browser storage is full. */
    setWallpaperImage(dataUrl) {
      try {
        localStorage.setItem(WALL_IMAGE_KEY, dataUrl)
      } catch {
        return false
      }
      if (imageObjectUrl) {
        URL.revokeObjectURL(imageObjectUrl)
        imageObjectUrl = null
      }
      this.setWallpaper({ id: 'image', accent: null, accent2: null })
      return true
    },

    removeWallpaperImage() {
      localStorage.removeItem(WALL_IMAGE_KEY)
      if (imageObjectUrl) {
        URL.revokeObjectURL(imageObjectUrl)
        imageObjectUrl = null
      }
      if (this.getWallpaper().id === 'image') this.setWallpaper({ id: 'default' })
      else this.emit()
    },

    applyWallpaper(w) {
      w = w || this.getWallpaper()
      const el = root
      el.style.removeProperty('--wall-bg')
      el.style.removeProperty('--wall-a')
      el.style.removeProperty('--wall-b')
      el.style.setProperty('--wall-blur', `${clampBlur(w.blur)}px`)
      delete el.dataset.wallTone

      if (!w.id || w.id === 'default') {
        delete el.dataset.wall
        el.classList.remove('glass-ui')
        return
      }

      el.dataset.wall = w.id
      el.classList.toggle('glass-ui', !!w.glass)

      if (w.id === 'solid' || w.id === 'gradient') {
        const a = w.color || DEFAULT_WALL.color
        const b = w.id === 'solid' ? a : (w.color2 || DEFAULT_WALL.color2)
        el.style.setProperty('--wall-bg', w.id === 'solid' ? a : `linear-gradient(135deg, ${a}, ${b})`)
        // The background uses the raw colors; the UI accent uses a readable version.
        el.style.setProperty('--wall-a', normalizeAccent(a) || a)
        el.style.setProperty('--wall-b', normalizeAccent(b) || b)
        el.dataset.wallTone = (luminance(a) + luminance(b)) / 2 < 0.35 ? 'dark' : 'light'
      } else if (w.id === 'image') {
        const data = this.getWallpaperImage()
        if (!imageObjectUrl && data) imageObjectUrl = dataUrlToObjectUrl(data)
        const url = imageObjectUrl || data
        el.style.setProperty('--wall-bg', `url("${url}") center / cover no-repeat`)
        el.dataset.wallTone = w.tone === 'dark' ? 'dark' : 'light'
        if (w.accent) {
          el.style.setProperty('--wall-a', w.accent)
          el.style.setProperty('--wall-b', w.accent2 || w.accent)
        } else if (url && !accentJob) {
          // Photos picked before accent detection existed (or just uploaded): derive it once.
          accentJob = extractAccent(url).then((res) => {
            accentJob = null
            if (res && this.getWallpaper().id === 'image') this.setWallpaper(res)
          })
        }
      }
    },

    bindThemeToggles() {
      document.querySelectorAll('[data-action="toggle-theme"]').forEach((btn) => {
        if (btn.dataset.themeBound) return
        btn.dataset.themeBound = 'true'
        btn.addEventListener('click', () => Theme.toggleDark())
      })
    },
  }

  Theme.init()
  window.Theme = Theme

  // ---------- Sidebar desktop: status ciut ----------
  // Dipasang sebagai class di <html> sebelum halaman tampil, sehingga lebar sidebar dan
  // padding konten utama sudah benar sejak frame pertama (sebelum auth.js merender sidebar).
  const SIDEBAR_KEY = 'pinjamin.sidebar_collapsed'
  function syncSidebarState() {
    let collapsed = false
    try {
      collapsed = localStorage.getItem(SIDEBAR_KEY) === 'true'
    } catch (e) {
      collapsed = false
    }
    root.classList.toggle('sidebar-collapsed', collapsed)
  }
  syncSidebarState()
  // Halaman hasil prerender / back-forward cache bisa membawa status lama:
  // sinkronkan lagi tepat saat halaman benar-benar ditampilkan.
  document.addEventListener('prerenderingchange', syncSidebarState)
  window.addEventListener('pagereveal', syncSidebarState)
  window.addEventListener('pageshow', syncSidebarState)
  window.addEventListener('storage', (e) => {
    if (e.key === SIDEBAR_KEY) syncSidebarState()
  })
})()
