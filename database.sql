-- =============================================================================
-- Pinjam.in — Skema database + data contoh untuk Laragon
-- Target   : Laragon Full 6.0 (MySQL 8.0.30, PHP 8.1) — juga jalan di MariaDB 10.4+
-- Database : pinjamin  (user root, tanpa password — sama dengan api/config.php)
--
-- Cara import (phpMyAdmin di http://localhost/phpmyadmin):
--   1. Laragon → "Start All" (Apache + MySQL harus hijau).
--   2. Buka phpMyAdmin → tab "Import" (tidak perlu memilih/membuat database dulu).
--   3. Pilih file database.sql ini → klik "Import"/"Go".
-- Alternatif lewat Terminal Laragon:  mysql -u root < database.sql
--
-- Aman di-import ulang: database `pinjamin` dihapus lalu dibuat kembali
-- (SEMUA data lama HILANG). Folder uploads/ tidak tersentuh.
--
-- Akun demo (semua password: password123)
--   Admin      : admin@polibatam.ac.id        / NIP 198001012005011001
--   Dosen      : rina.kartika@polibatam.ac.id / NIP 198503122010122002
--   Mahasiswa  : budi@students.polibatam.ac.id / NIM 4342201001
--   Mahasiswa  : siti@students.polibatam.ac.id / NIM 4342201002
-- =============================================================================

SET NAMES utf8mb4;
SET SESSION sql_mode = 'STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION';
SET time_zone = '+07:00';
SET FOREIGN_KEY_CHECKS = 0;

DROP DATABASE IF EXISTS `pinjamin`;
CREATE DATABASE `pinjamin` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE `pinjamin`;

SET FOREIGN_KEY_CHECKS = 1;

-- -----------------------------------------------------------------------------
-- Pengguna
-- -----------------------------------------------------------------------------
CREATE TABLE `users` (
  `id`              VARCHAR(40)  NOT NULL,
  `nama`            VARCHAR(100) NOT NULL,
  `nim_nip`         VARCHAR(30)  NOT NULL,
  `kelas`           VARCHAR(20)  NOT NULL DEFAULT '',
  `email`           VARCHAR(120) NOT NULL,
  `password_hash`   VARCHAR(255) NOT NULL,
  `role`            ENUM('Mahasiswa','Dosen','Admin') NOT NULL DEFAULT 'Mahasiswa',
  `aktif`           TINYINT(1)   NOT NULL DEFAULT 1,
  `hp`              VARCHAR(20)  NOT NULL DEFAULT '',
  `kota`            VARCHAR(60)  NOT NULL DEFAULT '',
  `foto`            VARCHAR(600) NOT NULL DEFAULT '',
  `last_seen`       DATETIME     NULL,
  `cart_start`      DATE         NULL COMMENT 'Rentang tanggal keranjang',
  `cart_end`        DATE         NULL,
  `favorites_saved` TINYINT(1)   NOT NULL DEFAULT 0 COMMENT '0 = favorit belum pernah disimpan di server',
  `created_at`      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_users_email` (`email`),
  UNIQUE KEY `uq_users_nim_nip` (`nim_nip`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- Katalog
-- -----------------------------------------------------------------------------
CREATE TABLE `categories` (
  `name`    VARCHAR(40) NOT NULL,
  `icon`    VARCHAR(32) NULL,
  `color`   CHAR(7)     NULL,
  `urutan`  INT         NOT NULL DEFAULT 0,
  `dihapus` TINYINT(1)  NOT NULL DEFAULT 0 COMMENT 'Soft delete: barang lama tetap punya kategori',
  PRIMARY KEY (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `items` (
  `id`          VARCHAR(40)  NOT NULL,
  `kode_barang` VARCHAR(20)  NOT NULL,
  `nama`        VARCHAR(120) NOT NULL,
  `kategori`    VARCHAR(40)  NOT NULL,
  `stok_total`  INT UNSIGNED NOT NULL DEFAULT 0,
  `kondisi`     ENUM('Baik','Rusak Ringan','Rusak Berat') NOT NULL DEFAULT 'Baik',
  `lokasi`      VARCHAR(100) NOT NULL DEFAULT '',
  `deskripsi`   TEXT         NULL,
  `foto`        VARCHAR(600) NOT NULL DEFAULT '',
  `dihapus`     TINYINT(1)   NOT NULL DEFAULT 0 COMMENT 'Soft delete: riwayat peminjaman tetap utuh',
  `created_at`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_items_kode` (`kode_barang`),
  KEY `idx_items_kategori` (`kategori`),
  CONSTRAINT `fk_items_category` FOREIGN KEY (`kategori`) REFERENCES `categories` (`name`)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `item_units` (
  `id`         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `item_id`    VARCHAR(40)  NOT NULL,
  `kode_unit`  VARCHAR(30)  NOT NULL,
  `kondisi`    ENUM('Baik','Rusak Ringan','Rusak Berat') NOT NULL DEFAULT 'Baik',
  `lokasi`     VARCHAR(100) NOT NULL DEFAULT '',
  `urutan`     INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_item_units_kode` (`kode_unit`),
  KEY `idx_iu_item` (`item_id`),
  CONSTRAINT `fk_iu_item` FOREIGN KEY (`item_id`) REFERENCES `items` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `carts` (
  `user_id`    VARCHAR(40)  NOT NULL,
  `item_id`    VARCHAR(40)  NOT NULL,
  `qty`        INT UNSIGNED NOT NULL DEFAULT 1,
  `unit_codes` VARCHAR(500) NOT NULL DEFAULT '',
  PRIMARY KEY (`user_id`, `item_id`),
  CONSTRAINT `fk_carts_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_carts_item` FOREIGN KEY (`item_id`) REFERENCES `items` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `favorites` (
  `user_id`    VARCHAR(40) NOT NULL,
  `item_id`    VARCHAR(40) NOT NULL,
  `created_at` DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`, `item_id`),
  CONSTRAINT `fk_fav_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_fav_item` FOREIGN KEY (`item_id`) REFERENCES `items` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- Peminjaman
-- -----------------------------------------------------------------------------
CREATE TABLE `loans` (
  `id`           VARCHAR(20)  NOT NULL COMMENT 'Format PJ-1045',
  `user_id`      VARCHAR(40)  NOT NULL,
  `start_date`   DATE         NOT NULL,
  `end_date`     DATE         NOT NULL,
  `keperluan`    TEXT         NOT NULL,
  `status`       ENUM('Menunggu','Disetujui','Ditolak','Dipinjam','Dikembalikan','Terlambat','Dibatalkan','Kedaluwarsa') NOT NULL DEFAULT 'Menunggu',
  `note`         TEXT         NULL COMMENT 'Catatan persetujuan/penolakan',
  `approver`     VARCHAR(100) NULL,
  `return_note`  TEXT         NULL,
  `reminded_for` DATE         NULL COMMENT 'Pengingat H-1 sudah dikirim untuk tanggal ini',
  `pickup_at`    DATETIME     NULL,
  `pickup_by`    VARCHAR(100) NULL,
  `pickup_proof` VARCHAR(600) NULL COMMENT 'Path foto bukti di folder uploads/',
  `pickup_note`  VARCHAR(300) NULL,
  `created_at`   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_loans_user` (`user_id`),
  KEY `idx_loans_status` (`status`),
  CONSTRAINT `fk_loans_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `loan_items` (
  `loan_id`         VARCHAR(20)  NOT NULL,
  `item_id`         VARCHAR(40)  NOT NULL,
  `qty`             INT UNSIGNED NOT NULL DEFAULT 1,
  `unit_codes`      VARCHAR(500) NOT NULL DEFAULT '',
  `kondisi_kembali` ENUM('Baik','Rusak Ringan','Rusak Berat','Hilang') NULL,
  PRIMARY KEY (`loan_id`, `item_id`),
  KEY `idx_loan_items_item` (`item_id`),
  CONSTRAINT `fk_li_loan` FOREIGN KEY (`loan_id`) REFERENCES `loans` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_li_item` FOREIGN KEY (`item_id`) REFERENCES `items` (`id`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `loan_history` (
  `id`      INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `loan_id` VARCHAR(20)  NOT NULL,
  `status`  VARCHAR(20)  NOT NULL,
  `at`      DATETIME     NOT NULL,
  `by_name` VARCHAR(100) NOT NULL,
  `note`    TEXT         NULL,
  PRIMARY KEY (`id`),
  KEY `idx_lh_loan` (`loan_id`),
  CONSTRAINT `fk_lh_loan` FOREIGN KEY (`loan_id`) REFERENCES `loans` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `loan_extensions` (
  `id`         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `loan_id`    VARCHAR(20)  NOT NULL,
  `days`       TINYINT UNSIGNED NOT NULL,
  `reason`     TEXT         NULL,
  `state`      ENUM('Menunggu','Disetujui','Ditolak') NOT NULL DEFAULT 'Menunggu',
  `decided_by` VARCHAR(100) NULL,
  `created_at` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `decided_at` DATETIME     NULL,
  PRIMARY KEY (`id`),
  KEY `idx_ext_loan` (`loan_id`),
  CONSTRAINT `fk_ext_loan` FOREIGN KEY (`loan_id`) REFERENCES `loans` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- Notifikasi
-- -----------------------------------------------------------------------------
CREATE TABLE `broadcasts` (
  `id`       VARCHAR(40)  NOT NULL,
  `type`     ENUM('Peringatan','Pesan','Info') NOT NULL,
  `title`    VARCHAR(150) NOT NULL,
  `message`  TEXT         NOT NULL,
  `audience` VARCHAR(20)  NOT NULL DEFAULT 'semua',
  `by_id`    VARCHAR(40)  NULL,
  `by_name`  VARCHAR(100) NOT NULL,
  `at`       DATETIME     NOT NULL,
  PRIMARY KEY (`id`),
  CONSTRAINT `fk_bc_user` FOREIGN KEY (`by_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `notifications` (
  `id`           VARCHAR(40)  NOT NULL,
  `user_id`      VARCHAR(40)  NULL COMMENT 'Penerima langsung',
  `roles`        SET('Mahasiswa','Dosen','Admin') NULL COMMENT 'Atau semua pengguna dengan peran ini',
  `kind`         VARCHAR(20)  NOT NULL DEFAULT 'info',
  `title`        VARCHAR(150) NOT NULL,
  `message`      TEXT         NOT NULL,
  `broadcast_id` VARCHAR(40)  NULL,
  `notif_type`   VARCHAR(20)  NULL,
  `at`           DATETIME     NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_notif_user` (`user_id`),
  KEY `idx_notif_at` (`at`),
  CONSTRAINT `fk_notif_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_notif_bc` FOREIGN KEY (`broadcast_id`) REFERENCES `broadcasts` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `notification_reads` (
  `notification_id` VARCHAR(40) NOT NULL,
  `user_id`         VARCHAR(40) NOT NULL,
  `read_at`         DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`notification_id`, `user_id`),
  CONSTRAINT `fk_nr_notif` FOREIGN KEY (`notification_id`) REFERENCES `notifications` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_nr_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- Log aktivitas & aturan
-- -----------------------------------------------------------------------------
CREATE TABLE `activity_log` (
  `id`      INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` VARCHAR(40)  NULL,
  `actor`   VARCHAR(120) NOT NULL,
  `action`  VARCHAR(40)  NOT NULL,
  `detail`  VARCHAR(255) NULL,
  `target`  VARCHAR(60)  NULL,
  `at`      DATETIME     NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_act_at` (`at`),
  KEY `idx_act_user` (`user_id`),
  CONSTRAINT `fk_act_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `rules` (
  `rule_key` VARCHAR(40)  NOT NULL,
  `value`    INT          NOT NULL,
  `label`    VARCHAR(150) NOT NULL DEFAULT '',
  PRIMARY KEY (`rule_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- =============================================================================
-- DATA CONTOH
-- =============================================================================

START TRANSACTION;

-- Hash bcrypt untuk "password123"
SET @pw = '$2y$10$LXcac0ae5S0Ov/O.NCjy5eG.qsTkVMPcNfCVUxN5rpytEbmVocIQS';

INSERT INTO `users` (`id`, `nama`, `nim_nip`, `kelas`, `email`, `password_hash`, `role`, `aktif`, `hp`, `kota`) VALUES
  ('u-admin',  'Admin Pinjam.in',  '198001012005011001', '',        'admin@polibatam.ac.id',          @pw, 'Admin',     1, '081200000001', 'Batam'),
  ('u-dosen',  'Dr. Rina Kartika', '198503122010122002', '',        'rina.kartika@polibatam.ac.id',   @pw, 'Dosen',     1, '081200000002', 'Batam'),
  ('u-dosen2', 'Ahmad Fauzi, M.Kom','198807192014041003','',        'ahmad.fauzi@polibatam.ac.id',    @pw, 'Dosen',     1, '081200000004', 'Batam'),
  ('u-mhs1',   'Budi Santoso',     '4342201001',         'IF-1A',   'budi@students.polibatam.ac.id',  @pw, 'Mahasiswa', 1, '081200000003', 'Batam'),
  ('u-mhs2',   'Siti Aminah',      '4342201002',         'IF-1B',   'siti@students.polibatam.ac.id',  @pw, 'Mahasiswa', 1, '',             'Batam'),
  ('u-mhs3',   'Dimas Pratama',    '4342201003',         'IF-1A',   'dimas@students.polibatam.ac.id', @pw, 'Mahasiswa', 1, '081200000005', 'Batam'),
  ('u-mhs4',   'Nadia Putri',      '4342201004',         'IF-2A',   'nadia@students.polibatam.ac.id', @pw, 'Mahasiswa', 1, '081200000006', 'Batam'),
  ('u-mhs5',   'Rizky Ramadhan',   '4342201005',         'TRPL-1A', 'rizky@students.polibatam.ac.id', @pw, 'Mahasiswa', 1, '081200000007', 'Batam');

INSERT INTO `rules` (`rule_key`, `value`, `label`) VALUES
  ('maxDaysAheadForBooking',       7, 'Booking paling jauh (hari dari sekarang)'),
  ('maxLoanDurationDays',          3, 'Durasi pinjam maksimal (hari)'),
  ('pickupDeadlineDaysAfterStart', 1, 'Batas ambil setelah tanggal mulai (hari)'),
  ('maxActiveItemTypesPerUser',    3, 'Maksimal jenis barang aktif per pengguna');

INSERT INTO `categories` (`name`, `icon`, `color`, `urutan`) VALUES
  ('Proyektor',       'monitor', '#2563EB', 1),
  ('Kabel & Adaptor', 'cable',   '#0F766E', 2),
  ('Audio',           'mic',     '#7C3AED', 3),
  ('Laptop',          'laptop',  '#4F46E5', 4),
  ('Kamera',          'camera',  '#BE185D', 5),
  ('Alat Tulis',      'pen',     '#B45309', 6);

INSERT INTO `items` (`id`, `kode_barang`, `nama`, `kategori`, `stok_total`, `kondisi`, `lokasi`, `deskripsi`) VALUES
  ('i-proj-epson',  'PRJ',  'Proyektor Epson EB-X51',      'Proyektor',       6, 'Baik',         'Lemari AV Lab TA 10.4', 'Proyektor XGA 3800 lumen, lengkap dengan kabel power dan tas.'),
  ('i-proj-benq',   'PRJB', 'Proyektor BenQ MS560',        'Proyektor',       3, 'Rusak Ringan', 'Lemari AV Lab TA 10.4', 'Proyektor SVGA 4000 lumen. Lampu agak redup, masih layak pakai.'),
  ('i-hdmi-5m',     'HDM',  'Kabel HDMI 5 meter',          'Kabel & Adaptor', 15,'Baik',         'Rak Kabel Ruang Teknisi','Kabel HDMI 2.0 panjang 5 meter untuk ruang kelas besar.'),
  ('i-usbc-hdmi',   'USC',  'Adaptor USB-C ke HDMI',       'Kabel & Adaptor', 8, 'Baik',         'Rak Kabel Ruang Teknisi','Adaptor USB-C ke HDMI 4K untuk laptop dan MacBook.'),
  ('i-roll-cable',  'KBL',  'Kabel Roll 10 meter',         'Kabel & Adaptor', 10,'Baik',         'Rak Listrik Gudang B',  'Kabel roll 4 lubang dengan pengaman arus, panjang 10 meter.'),
  ('i-mic-wireless','MIC',  'Mikrofon Wireless Shure',     'Audio',           4, 'Baik',         'Lemari Audio GU 601',   'Sepasang mikrofon wireless genggam beserta receiver.'),
  ('i-speaker',     'SPK',  'Speaker Portable JBL',        'Audio',           2, 'Baik',         'Lemari Audio GU 601',   'Speaker Bluetooth portable untuk presentasi dan acara kecil.'),
  ('i-laptop',      'LPT',  'Laptop Lenovo ThinkPad',      'Laptop',          5, 'Baik',         'Brankas Lab Komputer 2','Laptop Core i5, RAM 8 GB, sudah terpasang Office dan aplikasi presentasi.'),
  ('i-camera',      'KMR',  'Kamera Canon EOS M50',        'Kamera',          2, 'Baik',         'Dry Box Studio MM',     'Kamera mirrorless dengan lensa kit 15-45 mm dan tripod.'),
  ('i-pointer',     'PTR',  'Laser Pointer Logitech',      'Alat Tulis',      12,'Baik',         'Laci Meja Admin Kelas', 'Presenter wireless dengan laser merah dan tombol slide.'),
  ('i-vga-hdmi',    'VGA',  'Konverter VGA ke HDMI',       'Kabel & Adaptor', 6, 'Baik',         'Rak Kabel Ruang Teknisi','Konverter VGA ke HDMI aktif dengan kabel audio 3.5 mm.'),
  ('i-tripod',      'TRP',  'Tripod Takara Spirit',        'Kamera',          4, 'Baik',         'Dry Box Studio MM',     'Tripod aluminium tinggi maksimal 160 cm dengan ball head.'),
  ('i-mic-clip',    'MCP',  'Clip-On Mic Boya BY-M1',      'Audio',           5, 'Rusak Ringan', 'Lemari Audio GU 601',   'Mikrofon lavalier kabel 6 meter, busa pelindung agak longgar.'),
  ('i-laptop-asus', 'LPTA', 'Laptop ASUS VivoBook',        'Laptop',          4, 'Baik',         'Brankas Lab Komputer 2','Laptop Ryzen 5, RAM 16 GB untuk demo proyek dan desain.'),
  ('i-spidol-set',  'SPD',  'Set Spidol Papan Tulis',      'Alat Tulis',      20,'Baik',         'Laci Meja Admin Kelas', 'Paket 3 spidol whiteboard (hitam, biru, merah) + penghapus.'),
  ('i-proj-mini',   'PRJM', 'Proyektor Mini Xiaomi',       'Proyektor',       2, 'Rusak Berat',  'Gudang Servis Teknisi', 'Port HDMI longgar, menunggu penggantian modul.');

INSERT INTO `item_units` (`item_id`, `kode_unit`, `kondisi`, `lokasi`, `urutan`) VALUES
  ('i-proj-epson','PRJ-1','Baik','Lemari AV Lab TA 10.4',1),('i-proj-epson','PRJ-2','Baik','Lemari AV Lab TA 10.4',2),('i-proj-epson','PRJ-3','Baik','Lemari AV Lab TA 10.4',3),('i-proj-epson','PRJ-4','Baik','Lemari AV Lab TA 10.4',4),('i-proj-epson','PRJ-5','Baik','Lemari AV Lab TA 10.4',5),('i-proj-epson','PRJ-6','Rusak Ringan','Ruang Teknisi',6),
  ('i-proj-benq','PRJB-1','Rusak Ringan','Lemari AV Lab TA 10.4',1),('i-proj-benq','PRJB-2','Rusak Ringan','Lemari AV Lab TA 10.4',2),('i-proj-benq','PRJB-3','Baik','Ruang GU 701',3),
  ('i-hdmi-5m','HDM-1','Baik','Rak Kabel Ruang Teknisi',1),('i-hdmi-5m','HDM-2','Baik','Rak Kabel Ruang Teknisi',2),('i-hdmi-5m','HDM-3','Baik','Rak Kabel Ruang Teknisi',3),('i-hdmi-5m','HDM-4','Baik','Rak Kabel Ruang Teknisi',4),('i-hdmi-5m','HDM-5','Baik','Rak Kabel Ruang Teknisi',5),('i-hdmi-5m','HDM-6','Baik','Rak Kabel Ruang Teknisi',6),('i-hdmi-5m','HDM-7','Baik','Rak Kabel Ruang Teknisi',7),('i-hdmi-5m','HDM-8','Baik','Rak Kabel Ruang Teknisi',8),('i-hdmi-5m','HDM-9','Baik','Rak Kabel Ruang Teknisi',9),('i-hdmi-5m','HDM-10','Baik','Rak Kabel Ruang Teknisi',10),('i-hdmi-5m','HDM-11','Baik','Rak Kabel Ruang Teknisi',11),('i-hdmi-5m','HDM-12','Baik','Rak Kabel Ruang Teknisi',12),('i-hdmi-5m','HDM-13','Baik','Rak Kabel Ruang Teknisi',13),('i-hdmi-5m','HDM-14','Baik','Rak Kabel Ruang Teknisi',14),('i-hdmi-5m','HDM-15','Baik','Rak Kabel Ruang Teknisi',15),
  ('i-usbc-hdmi','USC-1','Baik','Rak Kabel Ruang Teknisi',1),('i-usbc-hdmi','USC-2','Baik','Rak Kabel Ruang Teknisi',2),('i-usbc-hdmi','USC-3','Baik','Rak Kabel Ruang Teknisi',3),('i-usbc-hdmi','USC-4','Baik','Rak Kabel Ruang Teknisi',4),('i-usbc-hdmi','USC-5','Baik','Rak Kabel Ruang Teknisi',5),('i-usbc-hdmi','USC-6','Baik','Rak Kabel Ruang Teknisi',6),('i-usbc-hdmi','USC-7','Baik','Rak Kabel Ruang Teknisi',7),('i-usbc-hdmi','USC-8','Baik','Rak Kabel Ruang Teknisi',8),
  ('i-roll-cable','KBL-1','Baik','Rak Listrik Gudang B',1),('i-roll-cable','KBL-2','Baik','Rak Listrik Gudang B',2),('i-roll-cable','KBL-3','Baik','Rak Listrik Gudang B',3),('i-roll-cable','KBL-4','Baik','Rak Listrik Gudang B',4),('i-roll-cable','KBL-5','Baik','Rak Listrik Gudang B',5),('i-roll-cable','KBL-6','Baik','Rak Listrik Gudang B',6),('i-roll-cable','KBL-7','Baik','Rak Listrik Gudang B',7),('i-roll-cable','KBL-8','Baik','Rak Listrik Gudang B',8),('i-roll-cable','KBL-9','Baik','Rak Listrik Gudang B',9),('i-roll-cable','KBL-10','Baik','Rak Listrik Gudang B',10),
  ('i-mic-wireless','MIC-1','Baik','Lemari Audio GU 601',1),('i-mic-wireless','MIC-2','Baik','Lemari Audio GU 601',2),('i-mic-wireless','MIC-3','Baik','Lemari Audio GU 601',3),('i-mic-wireless','MIC-4','Baik','Lemari Audio GU 601',4),
  ('i-speaker','SPK-1','Baik','Lemari Audio GU 601',1),('i-speaker','SPK-2','Baik','Lemari Audio GU 601',2),
  ('i-laptop','LPT-1','Baik','Brankas Lab Komputer 2',1),('i-laptop','LPT-2','Rusak Ringan','Meja Teknisi Lab 2',2),('i-laptop','LPT-3','Baik','Brankas Lab Komputer 2',3),('i-laptop','LPT-4','Baik','Brankas Lab Komputer 2',4),('i-laptop','LPT-5','Baik','Brankas Lab Komputer 2',5),
  ('i-camera','KMR-1','Baik','Dry Box Studio MM',1),('i-camera','KMR-2','Baik','Dry Box Studio MM',2),
  ('i-pointer','PTR-1','Baik','Laci Meja Admin Kelas',1),('i-pointer','PTR-2','Baik','Laci Meja Admin Kelas',2),('i-pointer','PTR-3','Baik','Laci Meja Admin Kelas',3),('i-pointer','PTR-4','Baik','Laci Meja Admin Kelas',4),('i-pointer','PTR-5','Baik','Laci Meja Admin Kelas',5),('i-pointer','PTR-6','Baik','Laci Meja Admin Kelas',6),('i-pointer','PTR-7','Baik','Laci Meja Admin Kelas',7),('i-pointer','PTR-8','Baik','Laci Meja Admin Kelas',8),('i-pointer','PTR-9','Baik','Laci Meja Admin Kelas',9),('i-pointer','PTR-10','Baik','Laci Meja Admin Kelas',10),('i-pointer','PTR-11','Baik','Laci Meja Admin Kelas',11),('i-pointer','PTR-12','Baik','Laci Meja Admin Kelas',12),
  ('i-vga-hdmi','VGA-1','Baik','Rak Kabel Ruang Teknisi',1),('i-vga-hdmi','VGA-2','Baik','Rak Kabel Ruang Teknisi',2),('i-vga-hdmi','VGA-3','Baik','Rak Kabel Ruang Teknisi',3),('i-vga-hdmi','VGA-4','Baik','Rak Kabel Ruang Teknisi',4),('i-vga-hdmi','VGA-5','Baik','Rak Kabel Ruang Teknisi',5),('i-vga-hdmi','VGA-6','Baik','Rak Kabel Ruang Teknisi',6),
  ('i-tripod','TRP-1','Baik','Dry Box Studio MM',1),('i-tripod','TRP-2','Baik','Dry Box Studio MM',2),('i-tripod','TRP-3','Baik','Dry Box Studio MM',3),('i-tripod','TRP-4','Baik','Dry Box Studio MM',4),
  ('i-mic-clip','MCP-1','Rusak Ringan','Lemari Audio GU 601',1),('i-mic-clip','MCP-2','Baik','Lemari Audio GU 601',2),('i-mic-clip','MCP-3','Baik','Lemari Audio GU 601',3),('i-mic-clip','MCP-4','Baik','Lemari Audio GU 601',4),('i-mic-clip','MCP-5','Baik','Lemari Audio GU 601',5),
  ('i-laptop-asus','LPTA-1','Baik','Brankas Lab Komputer 2',1),('i-laptop-asus','LPTA-2','Baik','Brankas Lab Komputer 2',2),('i-laptop-asus','LPTA-3','Rusak Ringan','Gudang Servis Teknisi',3),('i-laptop-asus','LPTA-4','Baik','Brankas Lab Komputer 2',4),
  ('i-spidol-set','SPD-1','Baik','Laci Meja Admin Kelas',1),('i-spidol-set','SPD-2','Baik','Laci Meja Admin Kelas',2),('i-spidol-set','SPD-3','Baik','Laci Meja Admin Kelas',3),('i-spidol-set','SPD-4','Baik','Laci Meja Admin Kelas',4),('i-spidol-set','SPD-5','Baik','Laci Meja Admin Kelas',5),('i-spidol-set','SPD-6','Baik','Laci Meja Admin Kelas',6),('i-spidol-set','SPD-7','Baik','Laci Meja Admin Kelas',7),('i-spidol-set','SPD-8','Baik','Laci Meja Admin Kelas',8),('i-spidol-set','SPD-9','Baik','Laci Meja Admin Kelas',9),('i-spidol-set','SPD-10','Baik','Laci Meja Admin Kelas',10),('i-spidol-set','SPD-11','Baik','Laci Meja Admin Kelas',11),('i-spidol-set','SPD-12','Baik','Laci Meja Admin Kelas',12),('i-spidol-set','SPD-13','Baik','Laci Meja Admin Kelas',13),('i-spidol-set','SPD-14','Baik','Laci Meja Admin Kelas',14),('i-spidol-set','SPD-15','Baik','Laci Meja Admin Kelas',15),('i-spidol-set','SPD-16','Baik','Laci Meja Admin Kelas',16),('i-spidol-set','SPD-17','Baik','Laci Meja Admin Kelas',17),('i-spidol-set','SPD-18','Baik','Laci Meja Admin Kelas',18),('i-spidol-set','SPD-19','Baik','Laci Meja Admin Kelas',19),('i-spidol-set','SPD-20','Baik','Laci Meja Admin Kelas',20),
  ('i-proj-mini','PRJM-1','Rusak Berat','Gudang Servis Teknisi',1),('i-proj-mini','PRJM-2','Rusak Ringan','Gudang Servis Teknisi',2);

-- Peminjaman contoh (16 transaksi tersebar di 8 minggu terakhir)
INSERT INTO `loans` (`id`, `user_id`, `start_date`, `end_date`, `keperluan`, `status`, `approver`, `return_note`) VALUES
  ('PJ-1034', 'u-mhs3', DATE_SUB(CURDATE(), INTERVAL 48 DAY), DATE_SUB(CURDATE(), INTERVAL 47 DAY), 'Presentasi matkul Pemrograman Web di GU 502.',     'Dikembalikan', 'Dr. Rina Kartika', 'Kembali lengkap.'),
  ('PJ-1035', 'u-mhs4', DATE_SUB(CURDATE(), INTERVAL 42 DAY), DATE_SUB(CURDATE(), INTERVAL 40 DAY), 'Dokumentasi kunjungan industri mahasiswa.',         'Dikembalikan', 'Admin Pinjam.in',  'Kamera aman.'),
  ('PJ-1036', 'u-mhs5', DATE_SUB(CURDATE(), INTERVAL 36 DAY), DATE_SUB(CURDATE(), INTERVAL 35 DAY), 'Workshop UI/UX himpunan di ruang seminar.',        'Dikembalikan', 'Ahmad Fauzi, M.Kom','Lengkap.'),
  ('PJ-1037', 'u-mhs1', DATE_SUB(CURDATE(), INTERVAL 30 DAY), DATE_SUB(CURDATE(), INTERVAL 29 DAY), 'Praktikum basis data kelas IF-1A.',                'Dikembalikan', 'Dr. Rina Kartika', 'Baik.'),
  ('PJ-1038', 'u-mhs2', DATE_SUB(CURDATE(), INTERVAL 28 DAY), DATE_SUB(CURDATE(), INTERVAL 27 DAY), 'Rapat koordinasi panitia PBL.',                    'Ditolak',      'Admin Pinjam.in',  NULL),
  ('PJ-1039', 'u-mhs3', DATE_SUB(CURDATE(), INTERVAL 23 DAY), DATE_SUB(CURDATE(), INTERVAL 21 DAY), 'Sidang mini proyek semester 1.',                   'Dikembalikan', 'Ahmad Fauzi, M.Kom','Tepat waktu.'),
  ('PJ-1040', 'u-mhs4', DATE_SUB(CURDATE(), INTERVAL 18 DAY), DATE_SUB(CURDATE(), INTERVAL 16 DAY), 'Rekam video demo aplikasi kelompok.',              'Dikembalikan', 'Admin Pinjam.in',  'Kembali bersih.'),
  ('PJ-1041', 'u-mhs5', DATE_SUB(CURDATE(), INTERVAL 16 DAY), DATE_SUB(CURDATE(), INTERVAL 15 DAY), 'Kuliah tamu keamanan siber.',                      'Dibatalkan',   NULL,               NULL),
  ('PJ-1042', 'u-mhs3', DATE_SUB(CURDATE(), INTERVAL 14 DAY), DATE_SUB(CURDATE(), INTERVAL 13 DAY), 'Presentasi algoritma di ruang TA 11.2.',           'Dikembalikan', 'Dr. Rina Kartika', 'Lengkap.'),
  ('PJ-1043', 'u-mhs4', DATE_SUB(CURDATE(), INTERVAL 11 DAY), DATE_SUB(CURDATE(), INTERVAL 10 DAY), 'Pelatihan desain grafis UKM.',                     'Dikembalikan', 'Admin Pinjam.in',  'Ada goresan halus di bodi.'),
  ('PJ-1044', 'u-mhs5', DATE_SUB(CURDATE(), INTERVAL 2 DAY),  CURDATE(),                            'Pengambilan foto dokumentasi laboratorium.',       'Dipinjam',     'Ahmad Fauzi, M.Kom',NULL),
  ('PJ-1045', 'u-mhs1', DATE_SUB(CURDATE(), INTERVAL 10 DAY), DATE_SUB(CURDATE(), INTERVAL 8 DAY),  'Presentasi tugas akhir kelompok di GU 701.',       'Dikembalikan', 'Dr. Rina Kartika', 'Lengkap dan bersih.'),
  ('PJ-1046', 'u-mhs2', DATE_ADD(CURDATE(), INTERVAL 1 DAY),  DATE_ADD(CURDATE(), INTERVAL 2 DAY),  'Seminar himpunan mahasiswa di auditorium.',        'Menunggu',     NULL,               NULL),
  ('PJ-1047', 'u-mhs1', CURDATE(),                            DATE_ADD(CURDATE(), INTERVAL 1 DAY),  'Praktikum multimedia di lab TA 10.4.',             'Disetujui',    'Admin Pinjam.in',  NULL),
  ('PJ-1048', 'u-mhs3', DATE_SUB(CURDATE(), INTERVAL 1 DAY),  DATE_ADD(CURDATE(), INTERVAL 1 DAY),  'Presentasi review sprint di kelas IF-1A.',         'Dipinjam',     'Dr. Rina Kartika', NULL),
  ('PJ-1049', 'u-mhs4', DATE_ADD(CURDATE(), INTERVAL 2 DAY),  DATE_ADD(CURDATE(), INTERVAL 3 DAY),  'Latihan presentasi lomba inovasi.',                'Menunggu',     NULL,               NULL);

INSERT INTO `loan_items` (`loan_id`, `item_id`, `qty`, `kondisi_kembali`) VALUES
  ('PJ-1034', 'i-proj-epson',   1, 'Baik'),
  ('PJ-1034', 'i-pointer',      1, 'Baik'),
  ('PJ-1035', 'i-camera',       1, 'Baik'),
  ('PJ-1035', 'i-tripod',       1, 'Baik'),
  ('PJ-1036', 'i-mic-wireless', 1, 'Baik'),
  ('PJ-1036', 'i-speaker',      1, 'Baik'),
  ('PJ-1037', 'i-laptop',       2, 'Baik'),
  ('PJ-1037', 'i-hdmi-5m',      2, 'Baik'),
  ('PJ-1038', 'i-proj-benq',    1, NULL),
  ('PJ-1039', 'i-proj-epson',   1, 'Baik'),
  ('PJ-1039', 'i-usbc-hdmi',    2, 'Baik'),
  ('PJ-1040', 'i-tripod',       1, 'Baik'),
  ('PJ-1040', 'i-mic-clip',     1, 'Baik'),
  ('PJ-1041', 'i-roll-cable',   2, NULL),
  ('PJ-1042', 'i-vga-hdmi',     1, 'Baik'),
  ('PJ-1042', 'i-spidol-set',   2, 'Baik'),
  ('PJ-1043', 'i-laptop-asus',  1, 'Rusak Ringan'),
  ('PJ-1044', 'i-tripod',       1, NULL),
  ('PJ-1045', 'i-proj-epson',   1, 'Baik'),
  ('PJ-1045', 'i-hdmi-5m',      1, 'Baik'),
  ('PJ-1046', 'i-mic-wireless', 2, NULL),
  ('PJ-1046', 'i-speaker',      1, NULL),
  ('PJ-1047', 'i-camera',       1, NULL),
  ('PJ-1048', 'i-proj-epson',   1, NULL),
  ('PJ-1048', 'i-hdmi-5m',      2, NULL),
  ('PJ-1049', 'i-laptop',       1, NULL);

INSERT INTO `loan_history` (`loan_id`, `status`, `at`, `by_name`, `note`) VALUES
  ('PJ-1034', 'Menunggu',     DATE_SUB(NOW(), INTERVAL 50 DAY), 'Dimas Pratama',     NULL),
  ('PJ-1034', 'Disetujui',    DATE_SUB(NOW(), INTERVAL 49 DAY), 'Dr. Rina Kartika',  NULL),
  ('PJ-1034', 'Dipinjam',     DATE_SUB(NOW(), INTERVAL 48 DAY), 'Admin Pinjam.in',   NULL),
  ('PJ-1034', 'Dikembalikan', DATE_SUB(NOW(), INTERVAL 47 DAY), 'Admin Pinjam.in',   'Kembali lengkap.'),
  ('PJ-1035', 'Menunggu',     DATE_SUB(NOW(), INTERVAL 43 DAY), 'Nadia Putri',       NULL),
  ('PJ-1035', 'Disetujui',    DATE_SUB(NOW(), INTERVAL 42 DAY), 'Admin Pinjam.in',   NULL),
  ('PJ-1035', 'Dipinjam',     DATE_SUB(NOW(), INTERVAL 42 DAY), 'Nadia Putri',       NULL),
  ('PJ-1035', 'Dikembalikan', DATE_SUB(NOW(), INTERVAL 40 DAY), 'Admin Pinjam.in',   'Kamera aman.'),
  ('PJ-1036', 'Menunggu',     DATE_SUB(NOW(), INTERVAL 37 DAY), 'Rizky Ramadhan',    NULL),
  ('PJ-1036', 'Disetujui',    DATE_SUB(NOW(), INTERVAL 36 DAY), 'Ahmad Fauzi, M.Kom',NULL),
  ('PJ-1036', 'Dipinjam',     DATE_SUB(NOW(), INTERVAL 36 DAY), 'Rizky Ramadhan',    NULL),
  ('PJ-1036', 'Dikembalikan', DATE_SUB(NOW(), INTERVAL 35 DAY), 'Admin Pinjam.in',   'Lengkap.'),
  ('PJ-1037', 'Menunggu',     DATE_SUB(NOW(), INTERVAL 31 DAY), 'Budi Santoso',      NULL),
  ('PJ-1037', 'Disetujui',    DATE_SUB(NOW(), INTERVAL 30 DAY), 'Dr. Rina Kartika',  NULL),
  ('PJ-1037', 'Dipinjam',     DATE_SUB(NOW(), INTERVAL 30 DAY), 'Budi Santoso',      NULL),
  ('PJ-1037', 'Dikembalikan', DATE_SUB(NOW(), INTERVAL 29 DAY), 'Admin Pinjam.in',   'Baik.'),
  ('PJ-1038', 'Menunggu',     DATE_SUB(NOW(), INTERVAL 29 DAY), 'Siti Aminah',       NULL),
  ('PJ-1038', 'Ditolak',      DATE_SUB(NOW(), INTERVAL 28 DAY), 'Admin Pinjam.in',   'Bentrok jadwal perawatan.'),
  ('PJ-1039', 'Menunggu',     DATE_SUB(NOW(), INTERVAL 24 DAY), 'Dimas Pratama',     NULL),
  ('PJ-1039', 'Disetujui',    DATE_SUB(NOW(), INTERVAL 23 DAY), 'Ahmad Fauzi, M.Kom',NULL),
  ('PJ-1039', 'Dipinjam',     DATE_SUB(NOW(), INTERVAL 23 DAY), 'Dimas Pratama',     NULL),
  ('PJ-1039', 'Dikembalikan', DATE_SUB(NOW(), INTERVAL 21 DAY), 'Admin Pinjam.in',   'Tepat waktu.'),
  ('PJ-1040', 'Menunggu',     DATE_SUB(NOW(), INTERVAL 19 DAY), 'Nadia Putri',       NULL),
  ('PJ-1040', 'Disetujui',    DATE_SUB(NOW(), INTERVAL 18 DAY), 'Admin Pinjam.in',   NULL),
  ('PJ-1040', 'Dipinjam',     DATE_SUB(NOW(), INTERVAL 18 DAY), 'Nadia Putri',       NULL),
  ('PJ-1040', 'Dikembalikan', DATE_SUB(NOW(), INTERVAL 16 DAY), 'Admin Pinjam.in',   'Kembali bersih.'),
  ('PJ-1041', 'Menunggu',     DATE_SUB(NOW(), INTERVAL 17 DAY), 'Rizky Ramadhan',    NULL),
  ('PJ-1041', 'Dibatalkan',   DATE_SUB(NOW(), INTERVAL 16 DAY), 'Rizky Ramadhan',    'Acara dijadwal ulang.'),
  ('PJ-1042', 'Menunggu',     DATE_SUB(NOW(), INTERVAL 15 DAY), 'Dimas Pratama',     NULL),
  ('PJ-1042', 'Disetujui',    DATE_SUB(NOW(), INTERVAL 14 DAY), 'Dr. Rina Kartika',  NULL),
  ('PJ-1042', 'Dipinjam',     DATE_SUB(NOW(), INTERVAL 14 DAY), 'Dimas Pratama',     NULL),
  ('PJ-1042', 'Dikembalikan', DATE_SUB(NOW(), INTERVAL 13 DAY), 'Admin Pinjam.in',   'Lengkap.'),
  ('PJ-1043', 'Menunggu',     DATE_SUB(NOW(), INTERVAL 12 DAY), 'Nadia Putri',       NULL),
  ('PJ-1043', 'Disetujui',    DATE_SUB(NOW(), INTERVAL 11 DAY), 'Admin Pinjam.in',   NULL),
  ('PJ-1043', 'Dipinjam',     DATE_SUB(NOW(), INTERVAL 11 DAY), 'Nadia Putri',       NULL),
  ('PJ-1043', 'Dikembalikan', DATE_SUB(NOW(), INTERVAL 10 DAY), 'Admin Pinjam.in',   'Ada goresan halus di bodi.'),
  ('PJ-1044', 'Menunggu',     DATE_SUB(NOW(), INTERVAL 3 DAY),  'Rizky Ramadhan',    NULL),
  ('PJ-1044', 'Disetujui',    DATE_SUB(NOW(), INTERVAL 2 DAY),  'Ahmad Fauzi, M.Kom',NULL),
  ('PJ-1044', 'Dipinjam',     DATE_SUB(NOW(), INTERVAL 2 DAY),  'Rizky Ramadhan',    NULL),
  ('PJ-1045', 'Menunggu',     DATE_SUB(NOW(), INTERVAL 12 DAY), 'Budi Santoso',      NULL),
  ('PJ-1045', 'Disetujui',    DATE_SUB(NOW(), INTERVAL 11 DAY), 'Dr. Rina Kartika',  NULL),
  ('PJ-1045', 'Dipinjam',     DATE_SUB(NOW(), INTERVAL 10 DAY), 'Admin Pinjam.in',   NULL),
  ('PJ-1045', 'Dikembalikan', DATE_SUB(NOW(), INTERVAL 8 DAY),  'Admin Pinjam.in',   'Lengkap dan bersih.'),
  ('PJ-1046', 'Menunggu',     DATE_SUB(NOW(), INTERVAL 2 HOUR), 'Siti Aminah',       NULL),
  ('PJ-1047', 'Menunggu',     DATE_SUB(NOW(), INTERVAL 1 DAY),  'Budi Santoso',      NULL),
  ('PJ-1047', 'Disetujui',    DATE_SUB(NOW(), INTERVAL 20 HOUR),'Admin Pinjam.in',   NULL),
  ('PJ-1048', 'Menunggu',     DATE_SUB(NOW(), INTERVAL 2 DAY),  'Dimas Pratama',     NULL),
  ('PJ-1048', 'Disetujui',    DATE_SUB(NOW(), INTERVAL 1 DAY),  'Dr. Rina Kartika',  NULL),
  ('PJ-1048', 'Dipinjam',     DATE_SUB(NOW(), INTERVAL 1 DAY),  'Dimas Pratama',     NULL),
  ('PJ-1049', 'Menunggu',     DATE_SUB(NOW(), INTERVAL 1 HOUR), 'Nadia Putri',       NULL);

INSERT INTO `notifications` (`id`, `user_id`, `roles`, `kind`, `title`, `message`, `at`) VALUES
  ('n-seed-1', NULL,     'Dosen,Admin', 'booking',  'Booking baru masuk', 'Siti Aminah mengajukan PJ-1046.',          DATE_SUB(NOW(), INTERVAL 2 HOUR)),
  ('n-seed-2', 'u-mhs1', NULL,          'approved', 'Booking disetujui',  'PJ-1047 disetujui oleh Admin Pinjam.in.',  DATE_SUB(NOW(), INTERVAL 20 HOUR));

INSERT INTO `activity_log` (`user_id`, `actor`, `action`, `detail`, `target`, `at`) VALUES
  (NULL,     'Sistem',          'seed',            '4 akun dibuat', NULL,      DATE_SUB(NOW(), INTERVAL 13 DAY)),
  ('u-mhs2', 'Siti Aminah',     'booking_dibuat',  NULL,            'PJ-1046', DATE_SUB(NOW(), INTERVAL 2 HOUR)),
  ('u-admin','Admin Pinjam.in', 'status_Disetujui',NULL,            'PJ-1047', DATE_SUB(NOW(), INTERVAL 20 HOUR));

COMMIT;
