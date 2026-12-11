# CONTEXT.md — Ringkasan project untuk agen AI

Dokumen serah-terima. `AGENTS.md` berisi aturan kerja; file ini menjelaskan **apa aplikasinya dan bagaimana
bagian-bagiannya terhubung**.

---

## 1. Apa ini

**Pinjam.in** adalah aplikasi web peminjaman barang kelas untuk **Politeknik Negeri Batam (Polibatam)**.
Seluruh teks UI dan komentar berbahasa Indonesia.

Peran:

| Peran | Bisa melakukan |
|---|---|
| **Mahasiswa** | Lihat katalog, favorit, keranjang, booking, batal, konfirmasi ambil (foto bukti), minta perpanjangan, Tolong.in, profil, cetak riwayat |
| **Dosen** | Semua milik Mahasiswa + menyetujui/menolak booking dan perpanjangan (halaman Persetujuan) |
| **Admin** | Dashboard, CRUD barang & kategori, kelola pengajuan, catat pengembalian, kelola akun, kalender ketersediaan, log aktivitas, laporan (cetak/PDF/CSV), notifikasi global, aturan, membalas Tolong.in |

Login memakai email `@polibatam.ac.id` (subdomain diizinkan) atau NIM/NIP.

---

## 2. Stack & cara jalan

- Frontend: HTML + CSS + JS ES Modules, multipage, tanpa build.
- Backend: PHP native (8.0+) di `api/`, satu front controller `api/index.php?r=/endpoint`.
- Database: MySQL `pinjamin` (skema + seed di `database.sql`, di-import lewat phpMyAdmin).
- Lokal: Laragon, `C:\laragon\www\pinjamin` → `http://localhost/pinjamin/`.
- Sesi: PHP Session (cookie HttpOnly `PINJAMINSESS`, 7 hari, file sesi di `storage/sessions/`).
  Browser hanya menyimpan profil cache `pinjamin.user` di localStorage untuk render & guard pra-render.
  Jika cookie habis, API membalas 401 → `api.js` menghapus cache dan membuka halaman login.
- Preferensi tampilan (tema, wallpaper, blur, sidebar) tetap di localStorage per browser.
- Tidak ada realtime; halaman memakai polling: Tolong.in tiap 6 detik, Notifikasi tiap 8 detik,
  badge shell tiap 10 detik (berhenti saat tab tersembunyi).

---

## 3. Alur peminjaman & status

```
Menunggu ──(Dosen/Admin setuju)──▶ Disetujui ──(peminjam ambil + foto bukti, atau Admin)──▶ Dipinjam ──(Admin catat)──▶ Dikembalikan
   │                                  │                                                     │
   ├─(Dosen/Admin tolak + alasan)─▶ Ditolak                                                 └─(lewat tanggal kembali)─▶ Terlambat ──▶ Dikembalikan
   └─(peminjam/Admin batal)─▶ Dibatalkan ◀─────┤
                                               └─(tidak diambil sampai batas)─▶ Kedaluwarsa
```

- Status otomatis dihitung oleh `sweep()` setiap `GET /state`: Dipinjam → Terlambat, Disetujui lewat batas ambil
  → Kedaluwarsa, plus notifikasi pengingat H-1 (sekali per tanggal kembali).
- Stok dihitung per tanggal: barang terpakai oleh peminjaman berstatus Disetujui/Dipinjam/Terlambat
  (Terlambat tetap memakai stok sampai dikembalikan). `available_range()` = sisa stok minimum dalam rentang.
- Pengembalian: kondisi per barang `Baik | Rusak Ringan | Rusak Berat | Hilang`. Hilang mengurangi `stok_total`,
  rusak mengubah `kondisi` barang.
- Perpanjangan: satu permintaan aktif per peminjaman; disetujui → `end_date` bertambah.

Aturan (tabel `rules`, dapat diubah Admin):

| Kunci | Default |
|---|---|
| `maxDaysAheadForBooking` | 7 hari |
| `maxLoanDurationDays` | 3 hari |
| `pickupDeadlineDaysAfterStart` | 1 hari |
| `maxActiveItemTypesPerUser` | 3 jenis |

---

## 4. Model data (MySQL)

| Tabel | Isi |
|---|---|
| `users` | Akun, `password_hash` (bcrypt), peran, status aktif, HP, kota, foto, `last_seen`, rentang tanggal keranjang, `favorites_saved` |
| `categories` | Nama (PK), ikon, warna, urutan, soft delete |
| `items` | Barang: nama, kategori (FK), stok_total, kondisi, deskripsi, foto, soft delete |
| `carts` / `favorites` | Keranjang & favorit per pengguna |
| `loans` | Peminjaman `PJ-1045…`: peminjam, tanggal, keperluan, status, catatan, approver, catatan kembali, data pengambilan |
| `loan_items` | Barang per peminjaman + `kondisi_kembali` |
| `loan_history` | Riwayat status (timeline) |
| `loan_extensions` | Permintaan perpanjangan (yang terakhir ditampilkan sebagai `loan.extension`) |
| `notifications` | Notifikasi ke satu user (`user_id`) atau ke peran (`roles` SET) |
| `notification_reads` | Siapa sudah membaca notifikasi apa |
| `broadcasts` | Notifikasi global dari Admin (notifikasinya terhapus otomatis jika broadcast dihapus) |
| `chats` / `chat_messages` / `chat_message_reads` | Tiket Tolong.in, pesan, status baca |
| `activity_log` | Log audit semua aksi |
| `rules` | Aturan peminjaman (key/value) |

Menghapus user menghapus peminjaman, tiket, notifikasi, keranjang, dan favoritnya (ON DELETE CASCADE).
Log aktivitas tetap ada (`user_id` menjadi NULL).

---

## 5. Daftar endpoint

Semua lewat `api/index.php?r=<path>`. Request selain GET wajib membawa `X-Requested-With: XMLHttpRequest`.

| Method & path | Peran | Fungsi |
|---|---|---|
| `GET /health` | publik | Cek server & database |
| `POST /auth/login` | publik | `{ id, password }` → `{ user }` + cookie sesi |
| `POST /auth/logout` | login | Hapus sesi |
| `GET /me` · `PUT /me` | login | Profil sendiri (nama, hp, kota, foto) |
| `POST /me/password` | login | `{ current, password }` |
| `PUT /me/cart` · `PUT /me/favorites` | login | Simpan keranjang & favorit |
| `GET /state` | login | Snapshot lengkap: users, items, categories, categoryMeta, loans (Mahasiswa: miliknya saja), notifs, rules, chats, today, me, cart, cartDates, favorites |
| `POST /photos` | login | `{ dataUrl, kind: avatar/item/proof }` → `{ url }` (item: Admin saja) |
| `POST /loans` | Mahasiswa, Dosen | Booking baru |
| `POST /loans/:id/status` | sesuai transisi | Disetujui / Ditolak / Dipinjam / Dibatalkan |
| `POST /loans/:id/pickup` | peminjam | Konfirmasi ambil dengan foto bukti |
| `POST /loans/:id/return` | Admin | Catat pengembalian + kondisi |
| `POST /loans/:id/extension` | peminjam | Minta perpanjangan |
| `POST /loans/:id/extension/decide` | Dosen, Admin | `{ ok }` |
| `PUT /items/:id` · `DELETE /items/:id` | Admin | Tambah/ubah, hapus (soft) barang |
| `PUT /categories` | Admin | `{ categories, meta }` daftar kategori + ikon/warna |
| `PUT /rules` | Admin | Ubah aturan |
| `POST /notifs/read` | login | `{ ids }` (kosong = semua) |
| `POST /chats` | Mahasiswa, Dosen | Buat tiket Tolong.in |
| `POST /chats/:id/messages` · `/status` · `DELETE /chats/:id` | pemilik, Admin | Balas, tutup/buka, hapus tiket |
| `POST /chats/read` | login | `{ ids }` atau `{ ticketIds }` |
| `POST /admin/users` · `PUT /users/:id` · `DELETE /admin/users/:id` | Admin | Kelola akun |
| `POST /admin/users/:id/password` | Admin | Reset password |
| `GET /admin/activity` | Admin | Log aktivitas (2000 terbaru) |
| `GET/POST /admin/notifs` · `DELETE /admin/notifs/:id` | Admin | Notifikasi global |
| `GET /admin/dump` | Admin | Ekspor seluruh data (JSON) |

---

## 6. Peta halaman

| URL | Controller | Peran |
|---|---|---|
| `index.html` | inline | Pengalih sesuai sesi |
| `auth/login.html` | `auth/login.js` | publik |
| `pages/catalog.html` | `pages/catalog.js` | semua |
| `pages/my-loans.html` | `pages/my-loans.js` | semua |
| `pages/notifications.html` | `pages/notifications.js` | semua |
| `pages/tolong.html` | `pages/tolong.js` | semua |
| `pages/profile.html` | `pages/profile.js` | semua |
| `pages/queue.html` | `pages/queue.js` | Dosen (Persetujuan), Admin (Pengajuan) |
| `admin/*.html` | `admin/*.js` | Admin |

---

## 7. Keputusan penting

- Pindah dari Supabase (Edge Function + KV store) ke PHP + MySQL. Bentuk JSON API dipertahankan agar
  controller frontend tidak perlu ditulis ulang.
- Endpoint `/seed` lama dihapus; data awal sekarang dari `database.sql`.
- Semua animasi masuk dan transisi dihapus (termasuk View Transitions dan `transition` CSS). Hanya shimmer skeleton
  dan spinner yang tersisa.
- Folder `uploads/` dan `storage/` tidak ikut git (kecuali `.htaccess`-nya).
