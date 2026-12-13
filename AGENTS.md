# AGENTS.md — Aturan kerja untuk agen AI

> **SELALU SERAHKAN KE SUB-AGENT. JANGAN MENGERJAKAN TUGAS BESAR SENDIRI.**
> Tugas yang lebih dari perubahan kecil wajib didelegasikan ke sub-agent khusus.

Baca `CONTEXT.md` dulu untuk memahami domain, model data, dan daftar endpoint.

---

## 1. Stack (wajib dipatuhi)

| Lapisan | Teknologi |
|---|---|
| Frontend | HTML5 + CSS (custom properties) + JavaScript ES Modules native. **Multipage**, tanpa framework, tanpa build step |
| Backend | **PHP native** (PHP 8.0+), tanpa framework dan tanpa Composer |
| Database | **MySQL/MariaDB** lewat PDO; dikelola dengan **phpMyAdmin** |
| Server lokal | **Laragon** (Apache + MySQL), diakses di `http://localhost/pinjamin/` |

Dilarang menambahkan: npm/Node, bundler (Vite, Webpack), framework JS/CSS (React, Vue, Tailwind, Bootstrap),
framework PHP (Laravel, CodeIgniter), Composer, atau ORM.

---

## 2. Struktur & konvensi frontend

- Satu halaman = satu file `.html` di `auth/`, `pages/`, atau `admin/`, dengan controller bernama sama di
  `assets/js/<folder>/<nama>.js` (dimuat via `<script type="module">`).
- Modul bersama di `assets/js/core/`:
  - `api.js`: `api(path, { method, body })` memanggil `api/index.php?r=<path>` dengan cookie sesi.
    Berisi juga helper tanggal (`fmtDate`, `addDays`, …), `toList()`, `showToast()`, `whenActivated()`.
  - `auth.js`: `Auth.requireAuth({ roles })`, `Auth.renderShell(activePage, user)`, `Auth.logout()`.
  - `routes.js`: **peta semua URL**. Jangan menulis URL halaman langsung di JS; pakai `url('catalog')`,
    `homeFor(role)`. Halaman baru wajib didaftarkan di `ROUTES`.
  - `guard.js` dan `theme.js` adalah **classic script** di `<head>` (bukan module) dan tanpa dependensi.
    Biarkan tetap begitu.
  - `icons.js`, `skeleton.js`, `preload.js`, `report.js`, `proof.js`, `categories.js`.
- Halaman terproteksi memuat guard di `<head>` sebelum `theme.js`:
  `<script src="../assets/js/core/guard.js" data-roles="Admin"></script>` (tanpa `data-roles` = semua yang login).
- Import module wajib memakai ekstensi `.js`.
- Path statis di HTML memakai `../assets/...` (halaman berada satu folder di bawah root). `404.html` memakai `<base href="/pinjamin/">`.
- Teks UI dan komentar dalam **Bahasa Indonesia**.

### Desain

- Pakai token di `assets/css/tokens.css` (`--c-primary`, `--c-surface`, `--c-ink`, `--radius-md`, `--font-sans`, …).
  Komponen di `components.css`; gaya khusus halaman di `<style>` halaman tersebut.
- **Tanpa animasi**: tidak ada fade-in, slide-in, stagger, transisi halaman, maupun `transition` CSS.
  Efek hover/fokus berubah instan. Yang boleh bergerak hanya indikator loading (shimmer skeleton dan spinner).
- Pengecualian: `@view-transition { navigation: auto }` di `components.css` dengan **semua animasi dimatikan**.
  Gunanya menahan tampilan lama sampai halaman baru siap (mencegah sidebar berkedip), bukan efek visual.
- Status sidebar diciutkan disimpan sebagai class `sidebar-collapsed` di `<html>` oleh `theme.js` (sebelum
  halaman tampil). Jangan memindahkannya kembali ke elemen sidebar. Setelah render pertama, perbarui data pengguna
  di shell dengan `Auth.updateShellUser()`, jangan memanggil `renderShell()` berulang.

---

## 3. Konvensi backend PHP

- Semua request masuk lewat `api/index.php` (router). Endpoint didaftarkan dengan
  `route('METHOD', '/path/:param', function ($p) { ... return [...]; })` di `api/routes/<fitur>.php`.
- Respons selalu JSON. Error: `fail(status, 'pesan Indonesia')` → `{ "error": "..." }`.
- **Otorisasi wajib di setiap endpoint**: `$u = need();` atau `need(['Admin'])`. Pengecekan di browser
  (`guard.js`) hanya untuk tampilan; keamanan sesungguhnya ada di `need()`.
- Query **selalu prepared statement** lewat helper `q()`, `rows()`, `row()`, `val()` (`api/lib/db.php`).
  Jangan menyambung input pengguna ke dalam SQL.
- Perubahan yang menyentuh lebih dari satu tabel dibungkus `tx(function () { ... })`.
  Booking dan perpanjangan juga memakai `with_lock('pinjamin_stock', ...)` agar stok tidak dobel terpakai.
- Setiap aksi penting dicatat dengan `log_activity([...])`. Notifikasi dibuat dengan `push_notif([...])`.
- Bentuk JSON harus sama dengan yang dipakai frontend (lihat serializer di `api/lib/domain.php`:
  `fetch_loans`, `fetch_chats`, `notifs_for`, `item_json`, `public_user`).
- Request yang mengubah data wajib membawa header `X-Requested-With: XMLHttpRequest` (sudah otomatis di `api.js`).
- Foto disimpan sebagai file di `uploads/<jenis>/`; database hanya menyimpan path `uploads/...`.
  Konversi lewat `public_url()` / `stored_path()`.
- Tanggal: zona waktu `Asia/Jakarta`. Helper `today()`, `stamp()`, `add_days()`, `iso()`.

### Database

- Skema lengkap + data contoh ada di `database.sql`. **Setiap perubahan skema wajib diperbarui di file ini**
  (tabel, kolom, foreign key, data contoh), karena pengguna meng-import ulang lewat phpMyAdmin.
- Barang dan kategori memakai *soft delete* (`dihapus = 1`) agar riwayat peminjaman tetap utuh.
- Jangan mengubah skema atau menghapus data tanpa diminta.

---

## 4. Verifikasi

- Lint PHP: `php -l <file>` untuk setiap file PHP yang diubah.
- Uji API dengan `curl` + cookie jar, contoh:
  `curl -c jar -b jar -H 'Content-Type: application/json' -H 'X-Requested-With: XMLHttpRequest' -d '{"id":"admin@polibatam.ac.id","password":"password123"}' "http://localhost/pinjamin/api/index.php?r=/auth/login"`
- Preview Figma Make menjalankan `php -S` tanpa MySQL, sehingga halaman tampil tetapi API mengembalikan
  error koneksi database. Uji alur lengkap di Laragon.

---

## 5. Aturan operasional

1. **Delegasi sub-agent**: selalu serahkan tugas besar ke sub-agent.
2. **Kemurnian stack**: tetap HTML/CSS/JS vanilla + PHP native + MySQL. Tidak ada dependensi tambahan.
3. **Keamanan**: prepared statement, `need()` di setiap endpoint, password dengan `password_hash()`,
   jangan menampilkan isi `config.php` atau data sensitif.
4. **Kualitas kode**: HTML semantik dan valid, escape string dengan benar, setiap pemanggilan `api()` punya
   penanganan error dengan `showToast()` berisi pesan yang jelas.
