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
  `id`         VARCHAR(40)  NOT NULL,
  `nama`       VARCHAR(120) NOT NULL,
  `kategori`   VARCHAR(40)  NOT NULL,
  `stok_total` INT UNSIGNED NOT NULL DEFAULT 0,
  `kondisi`    ENUM('Baik','Rusak Ringan','Rusak Berat') NOT NULL DEFAULT 'Baik',
  `deskripsi`  TEXT         NULL,
  `foto`       VARCHAR(600) NOT NULL DEFAULT '',
  `dihapus`    TINYINT(1)   NOT NULL DEFAULT 0 COMMENT 'Soft delete: riwayat peminjaman tetap utuh',
  `created_at` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_items_kategori` (`kategori`),
  CONSTRAINT `fk_items_category` FOREIGN KEY (`kategori`) REFERENCES `categories` (`name`)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `carts` (
  `user_id` VARCHAR(40)  NOT NULL,
  `item_id` VARCHAR(40)  NOT NULL,
  `qty`     INT UNSIGNED NOT NULL DEFAULT 1,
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
-- Tolong.in (tiket bantuan)
-- -----------------------------------------------------------------------------
CREATE TABLE `chats` (
  `id`         VARCHAR(40)  NOT NULL,
  `user_id`    VARCHAR(40)  NOT NULL,
  `subject`    VARCHAR(150) NOT NULL,
  `status`     ENUM('Terbuka','Selesai') NOT NULL DEFAULT 'Terbuka',
  `at`         DATETIME     NOT NULL,
  `updated_at` DATETIME     NOT NULL,
  `closed_at`  DATETIME     NULL,
  `closed_by`  VARCHAR(100) NULL,
  PRIMARY KEY (`id`),
  KEY `idx_chats_user` (`user_id`),
  CONSTRAINT `fk_chats_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `chat_messages` (
  `id`      VARCHAR(40)  NOT NULL,
  `chat_id` VARCHAR(40)  NOT NULL,
  `user_id` VARCHAR(40)  NULL,
  `by_name` VARCHAR(100) NOT NULL,
  `role`    VARCHAR(20)  NOT NULL,
  `text`    TEXT         NOT NULL,
  `at`      DATETIME     NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_cm_chat` (`chat_id`),
  CONSTRAINT `fk_cm_chat` FOREIGN KEY (`chat_id`) REFERENCES `chats` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_cm_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `chat_message_reads` (
  `message_id` VARCHAR(40) NOT NULL,
  `user_id`    VARCHAR(40) NOT NULL,
  PRIMARY KEY (`message_id`, `user_id`),
  CONSTRAINT `fk_cmr_msg` FOREIGN KEY (`message_id`) REFERENCES `chat_messages` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_cmr_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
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

INSERT INTO `users` (`id`, `nama`, `nim_nip`, `email`, `password_hash`, `role`, `aktif`, `hp`, `kota`) VALUES
  ('u-admin', 'Admin Pinjam.in',  '198001012005011001', 'admin@polibatam.ac.id',          @pw, 'Admin',     1, '081200000001', 'Batam'),
  ('u-dosen', 'Dr. Rina Kartika', '198503122010122002', 'rina.kartika@polibatam.ac.id',   @pw, 'Dosen',     1, '081200000002', 'Batam'),
  ('u-mhs1',  'Budi Santoso',     '4342201001',         'budi@students.polibatam.ac.id',  @pw, 'Mahasiswa', 1, '081200000003', 'Batam'),
  ('u-mhs2',  'Siti Aminah',      '4342201002',         'siti@students.polibatam.ac.id',  @pw, 'Mahasiswa', 1, '',             '');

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

INSERT INTO `items` (`id`, `nama`, `kategori`, `stok_total`, `kondisi`, `deskripsi`) VALUES
  ('i-proj-epson',  'Proyektor Epson EB-X51',   'Proyektor',       6, 'Baik',         'Proyektor XGA 3800 lumen, lengkap dengan kabel power dan tas.'),
  ('i-proj-benq',   'Proyektor BenQ MS560',     'Proyektor',       3, 'Rusak Ringan', 'Proyektor SVGA 4000 lumen. Lampu agak redup, masih layak pakai.'),
  ('i-hdmi-5m',     'Kabel HDMI 5 meter',       'Kabel & Adaptor', 15, 'Baik',        'Kabel HDMI 2.0 panjang 5 meter untuk ruang kelas besar.'),
  ('i-usbc-hdmi',   'Adaptor USB-C ke HDMI',    'Kabel & Adaptor', 8, 'Baik',         'Adaptor USB-C ke HDMI 4K untuk laptop dan MacBook.'),
  ('i-roll-cable',  'Kabel Roll 10 meter',      'Kabel & Adaptor', 10, 'Baik',        'Kabel roll 4 lubang dengan pengaman arus, panjang 10 meter.'),
  ('i-mic-wireless','Mikrofon Wireless Shure',  'Audio',           4, 'Baik',         'Sepasang mikrofon wireless genggam beserta receiver.'),
  ('i-speaker',     'Speaker Portable JBL',     'Audio',           2, 'Baik',         'Speaker Bluetooth portable untuk presentasi dan acara kecil.'),
  ('i-laptop',      'Laptop Lenovo ThinkPad',   'Laptop',          5, 'Baik',         'Laptop Core i5, RAM 8 GB, sudah terpasang Office dan aplikasi presentasi.'),
  ('i-camera',      'Kamera Canon EOS M50',     'Kamera',          2, 'Baik',         'Kamera mirrorless dengan lensa kit 15-45 mm dan tripod.'),
  ('i-pointer',     'Laser Pointer Logitech',   'Alat Tulis',      12, 'Baik',        'Presenter wireless dengan laser merah dan tombol slide.');

-- Peminjaman contoh (tanggal relatif terhadap hari import)
INSERT INTO `loans` (`id`, `user_id`, `start_date`, `end_date`, `keperluan`, `status`, `approver`, `return_note`) VALUES
  ('PJ-1045', 'u-mhs1', DATE_SUB(CURDATE(), INTERVAL 10 DAY), DATE_SUB(CURDATE(), INTERVAL 8 DAY), 'Presentasi tugas akhir kelompok di GU 701.', 'Dikembalikan', 'Dr. Rina Kartika', 'Lengkap dan bersih.'),
  ('PJ-1046', 'u-mhs2', DATE_ADD(CURDATE(), INTERVAL 1 DAY),  DATE_ADD(CURDATE(), INTERVAL 2 DAY),  'Seminar himpunan mahasiswa di auditorium.',   'Menunggu',     NULL, NULL),
  ('PJ-1047', 'u-mhs1', CURDATE(),                            DATE_ADD(CURDATE(), INTERVAL 1 DAY),  'Praktikum multimedia di lab TA 10.4.',        'Disetujui',    'Admin Pinjam.in', NULL);

INSERT INTO `loan_items` (`loan_id`, `item_id`, `qty`, `kondisi_kembali`) VALUES
  ('PJ-1045', 'i-proj-epson',   1, 'Baik'),
  ('PJ-1045', 'i-hdmi-5m',      1, 'Baik'),
  ('PJ-1046', 'i-mic-wireless', 2, NULL),
  ('PJ-1046', 'i-speaker',      1, NULL),
  ('PJ-1047', 'i-camera',       1, NULL);

INSERT INTO `loan_history` (`loan_id`, `status`, `at`, `by_name`, `note`) VALUES
  ('PJ-1045', 'Menunggu',     DATE_SUB(NOW(), INTERVAL 12 DAY), 'Budi Santoso',     NULL),
  ('PJ-1045', 'Disetujui',    DATE_SUB(NOW(), INTERVAL 11 DAY), 'Dr. Rina Kartika', NULL),
  ('PJ-1045', 'Dipinjam',     DATE_SUB(NOW(), INTERVAL 10 DAY), 'Admin Pinjam.in',  NULL),
  ('PJ-1045', 'Dikembalikan', DATE_SUB(NOW(), INTERVAL 8 DAY),  'Admin Pinjam.in',  'Lengkap dan bersih.'),
  ('PJ-1046', 'Menunggu',     DATE_SUB(NOW(), INTERVAL 2 HOUR), 'Siti Aminah',      NULL),
  ('PJ-1047', 'Menunggu',     DATE_SUB(NOW(), INTERVAL 1 DAY),  'Budi Santoso',     NULL),
  ('PJ-1047', 'Disetujui',    DATE_SUB(NOW(), INTERVAL 20 HOUR),'Admin Pinjam.in',  NULL);

INSERT INTO `notifications` (`id`, `user_id`, `roles`, `kind`, `title`, `message`, `at`) VALUES
  ('n-seed-1', NULL,     'Dosen,Admin', 'booking',  'Booking baru masuk', 'Siti Aminah mengajukan PJ-1046.',          DATE_SUB(NOW(), INTERVAL 2 HOUR)),
  ('n-seed-2', 'u-mhs1', NULL,          'approved', 'Booking disetujui',  'PJ-1047 disetujui oleh Admin Pinjam.in.',  DATE_SUB(NOW(), INTERVAL 20 HOUR));

INSERT INTO `activity_log` (`user_id`, `actor`, `action`, `detail`, `target`, `at`) VALUES
  (NULL,     'Sistem',          'seed',            '4 akun dibuat', NULL,      DATE_SUB(NOW(), INTERVAL 13 DAY)),
  ('u-mhs2', 'Siti Aminah',     'booking_dibuat',  NULL,            'PJ-1046', DATE_SUB(NOW(), INTERVAL 2 HOUR)),
  ('u-admin','Admin Pinjam.in', 'status_Disetujui',NULL,            'PJ-1047', DATE_SUB(NOW(), INTERVAL 20 HOUR));

COMMIT;
