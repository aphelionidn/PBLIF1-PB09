# Pinjam.in

**Nama:** Aditya Anandika Putra* · Vermita Princessa Br P**

**NIM:** 3312601048* · 3312601049**

**Kelas:** IF 1B Pagi

Aplikasi peminjaman barang kelas (proyektor, kabel HDMI, mikrofon, dll.) untuk **Politeknik Negeri Batam**.
Mahasiswa dan Dosen mengajukan booking, Dosen/Admin menyetujui, peminjam mengambil barang dengan foto bukti,
lalu Admin mencatat pengembalian beserta kondisi barang.

**Stack:** HTML + CSS + JavaScript (ES Modules, tanpa framework/build) · PHP native · MySQL (dikelola lewat phpMyAdmin).

---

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