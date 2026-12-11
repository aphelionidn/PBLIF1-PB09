# Pinjam.in

Aplikasi peminjaman barang kelas (proyektor, kabel HDMI, mikrofon, dll.) untuk **Politeknik Negeri Batam**.
Mahasiswa dan Dosen mengajukan booking, Dosen/Admin menyetujui, peminjam mengambil barang dengan foto bukti,
lalu Admin mencatat pengembalian beserta kondisi barang.

**Stack:** HTML + CSS + JavaScript (ES Modules, tanpa framework/build) · PHP native · MySQL (dikelola lewat phpMyAdmin).
Aplikasi tetap **multipage**: setiap halaman adalah file `.html` sendiri.

---

## Menjalankan di Laragon

1. **Salin folder project** ke `C:\laragon\www\pinjamin` (nama folder harus `pinjamin`).
2. Buka Laragon → klik **Start All** (Apache + MySQL).
3. **Siapkan phpMyAdmin.** Kalau belum ada, tambahkan lewat *Menu → Tools → Quick add → phpMyAdmin*.
   Buka `http://localhost/phpmyadmin` (user `root`, password kosong).
4. Di phpMyAdmin buka tab **Import** → pilih file `database.sql` → klik **Go**.
   File ini membuat database `pinjamin`, semua tabel, dan data contoh.
5. Buka **http://localhost/pinjamin/**

> Cek koneksi: buka `http://localhost/pinjamin/api/index.php?r=/health` → harus muncul `{"status":"ok","db":true,...}`.

### Akun demo

Semua password: **`password123`**. Login bisa memakai email atau NIM/NIP.

| Peran | Email | NIM/NIP |
|---|---|---|
| Admin | admin@polibatam.ac.id | 198001012005011001 |
| Dosen | rina.kartika@polibatam.ac.id | 198503122010122002 |
| Mahasiswa | budi@students.polibatam.ac.id | 4342201001 |
| Mahasiswa | siti@students.polibatam.ac.id | 4342201002 |

Import ulang `database.sql` kapan saja untuk mengembalikan data ke kondisi awal (**data lama terhapus**).

---

## Konfigurasi

Semua pengaturan server ada di `api/config.php`:

| Kunci | Default | Keterangan |
|---|---|---|
| `db.host` / `db.port` | `127.0.0.1` / `3306` | Server MySQL |
| `db.name` | `pinjamin` | Nama database |
| `db.user` / `db.pass` | `root` / *(kosong)* | Kredensial MySQL Laragon |
| `timezone` | `Asia/Jakarta` | Dasar "hari ini", keterlambatan, batas ambil |
| `debug` | `true` | Tampilkan detail error database. Matikan di server sungguhan |
| `session_lifetime` | 7 hari | Lama sesi login |
| `upload_max_bytes` | 3 MB | Batas ukuran foto |

**Ganti nama folder?** Ubah `/pinjamin/` di dua tempat: `ErrorDocument` pada `.htaccess` dan `<base href>` pada `404.html`.
Semua bagian lain otomatis mengikuti lokasi folder.

---

## Struktur folder

```
pinjamin/
├── index.html            Pengalih awal (ke login / beranda sesuai peran)
├── 404.html              Halaman tidak ditemukan
├── database.sql          Skema MySQL + data contoh (import lewat phpMyAdmin)
├── .htaccess             URL bersih, halaman 404, proteksi file
├── auth/login.html       Halaman masuk
├── pages/                Halaman Mahasiswa & Dosen (katalog, peminjaman, notifikasi, Tolong.in, profil, persetujuan)
├── admin/                Halaman Admin (dashboard, barang, pengembalian, pengguna, kalender, aktivitas, laporan, notifikasi, aturan)
├── assets/
│   ├── css/              tokens.css (variabel desain) + components.css (komponen)
│   ├── img/              Logo
│   └── js/               core/ (modul bersama) + controller per halaman (auth/, pages/, admin/)
├── api/
│   ├── index.php         Satu-satunya pintu masuk REST API (api/index.php?r=/endpoint)
│   ├── config.php        Pengaturan database & server
│   ├── lib/              Koneksi DB, sesi, logika bisnis
│   └── routes/           Endpoint per fitur
├── uploads/              Foto barang, foto profil, bukti pengambilan (dibuat otomatis)
└── storage/sessions/     File sesi login PHP (dibuat otomatis)
```

---

## Masalah umum

| Gejala | Solusi |
|---|---|
| "Tidak bisa terhubung ke database" | Pastikan MySQL di Laragon berjalan dan `database.sql` sudah di-import. Cek `api/config.php`. |
| Halaman 404 / gaya berantakan | Pastikan folder bernama `pinjamin` dan dibuka lewat `http://localhost/pinjamin/`, bukan dengan membuka file langsung. |
| Langsung kembali ke halaman login | Sesi habis atau cookie diblokir. Login ulang. |
| Gagal unggah foto | Pastikan folder `uploads/` bisa ditulis oleh Apache. |

Panduan teknis untuk pengembang dan agen AI ada di `CONTEXT.md` dan `AGENTS.md`.
