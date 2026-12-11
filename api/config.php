<?php
/**
 * Pinjam.in — Konfigurasi server.
 * Default sudah cocok untuk Laragon (MySQL di 127.0.0.1, user root tanpa password).
 * Ubah nilai di bawah jika database/kredensial kamu berbeda.
 */
return [
    'db' => [
        'host'    => '127.0.0.1',
        'port'    => 3306,
        'name'    => 'pinjamin',
        'user'    => 'root',
        'pass'    => '',
        'charset' => 'utf8mb4',
    ],

    // Zona waktu aplikasi (WIB) — dipakai untuk "hari ini", batas ambil, keterlambatan.
    'timezone' => 'Asia/Jakarta',

    // true = pesan error database lengkap dikirim ke browser (matikan di server produksi).
    'debug' => true,

    // Sesi login (cookie HttpOnly). Lama sesi dalam detik (default 7 hari).
    'session_name'     => 'PINJAMINSESS',
    'session_lifetime' => 60 * 60 * 24 * 7,

    // Batas ukuran foto unggahan (byte).
    'upload_max_bytes' => 3000000,
];
