<?php
// ---------- Admin: barang, kategori, aturan ----------

/** Generate unit baru (PREFIX-1, PREFIX-2, ...) sampai jumlah unit >= targetQty. */
function sync_item_units(string $itemId, string $prefix, int $targetQty, string $cond, string $loc): void
{
    $existing = rows('SELECT id, urutan FROM item_units WHERE item_id = ? ORDER BY urutan, id', [$itemId]);
    $count = count($existing);
    if ($count >= $targetQty) return;
    $seq = $existing ? max(array_map(fn ($r) => (int) $r['urutan'], $existing)) : 0;
    for ($i = $count; $i < $targetQty; $i++) {
        $seq++;
        while (val('SELECT 1 FROM item_units WHERE kode_unit = ?', [$prefix . '-' . $seq])) {
            $seq++;
        }
        q('INSERT INTO item_units (item_id, kode_unit, kondisi, lokasi, urutan) VALUES (?, ?, ?, ?, ?)',
            [$itemId, $prefix . '-' . $seq, $cond, $loc, $seq]);
    }
}

route('PUT', '/items/:id', function ($p) {
    $u = need(['Admin']);
    $b = body();
    $id = $p['id'];
    if (!preg_match('/^[A-Za-z0-9_-]{1,40}$/', $id)) fail(400, 'ID barang tidak valid.');
    $kode = mb_strtoupper(str_in($b, 'kode_barang', 20));
    if (!preg_match('/^[A-Z0-9_-]{2,20}$/', $kode)) {
        fail(400, 'Kode/prefix barang harus 2–20 karakter huruf, angka, "-" atau "_".');
    }
    if (val('SELECT 1 FROM items WHERE kode_barang = ? AND id <> ?', [$kode, $id])) {
        fail(409, 'Kode/prefix barang sudah dipakai barang lain.');
    }
    $nama = str_in($b, 'nama', 120);
    $stok = $b['stok_total'] ?? null;
    if ($nama === '' || !is_numeric($stok) || (int) $stok < 1) fail(400, 'Nama dan stok (minimal 1) wajib valid.');
    $kategori = str_in($b, 'kategori', 40);
    if (!val('SELECT 1 FROM categories WHERE name = ? AND dihapus = 0', [$kategori])) fail(400, 'Kategori tidak dikenal.');
    $kondisi = in_array($b['kondisi'] ?? '', KONDISI, true) ? $b['kondisi'] : 'Baik';
    $lokasi = str_in($b, 'lokasi', 100);
    $deskripsi = str_in($b, 'deskripsi', 2000);
    $foto = stored_path(str_in($b, 'foto', 600));

    $exists = row('SELECT id FROM items WHERE id = ?', [$id]);
    if ($exists) {
        $unitCount = (int) val('SELECT COUNT(*) FROM item_units WHERE item_id = ?', [$id]);
        if ((int) $stok < $unitCount) {
            fail(400, "Stok saat ini memiliki $unitCount unit. Untuk mengurangi stok, hapus unit tertentu lewat tombol Cek Stok.");
        }
    }
    tx(function () use ($u, $id, $kode, $nama, $stok, $kategori, $kondisi, $lokasi, $deskripsi, $foto, $exists) {
        if ($exists) {
            q('UPDATE items SET kode_barang = ?, nama = ?, kategori = ?, stok_total = ?, kondisi = ?, lokasi = ?, deskripsi = ?, foto = ?, dihapus = 0 WHERE id = ?',
                [$kode, $nama, $kategori, (int) $stok, $kondisi, $lokasi, $deskripsi, $foto, $id]);
        } else {
            q('INSERT INTO items (id, kode_barang, nama, kategori, stok_total, kondisi, lokasi, deskripsi, foto) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
                [$id, $kode, $nama, $kategori, (int) $stok, $kondisi, $lokasi, $deskripsi, $foto]);
        }
        sync_item_units($id, $kode, (int) $stok, $kondisi, $lokasi);
        log_activity(['userId' => $u['id'], 'actor' => $u['nama'], 'action' => $exists ? 'barang_diubah' : 'barang_ditambah',
            'target' => $id, 'detail' => $nama]);
    });
    return ['item' => item_with_units($id)];
});

route('POST', '/items/:id/units', function ($p) {
    $u = need(['Admin']);
    $it = row('SELECT * FROM items WHERE id = ? AND dihapus = 0', [$p['id']]);
    if (!$it) fail(404, 'Barang tidak ditemukan.');
    $b = body();
    $cond = in_array($b['kondisi'] ?? '', KONDISI, true) ? $b['kondisi'] : $it['kondisi'];
    $loc = array_key_exists('lokasi', $b) ? str_in($b, 'lokasi', 100) : ($it['lokasi'] ?? '');

    tx(function () use ($u, $it, $cond, $loc) {
        $nextSeq = (int) val('SELECT COALESCE(MAX(urutan), 0) FROM item_units WHERE item_id = ?', [$it['id']]) + 1;
        while (val('SELECT 1 FROM item_units WHERE kode_unit = ?', [$it['kode_barang'] . '-' . $nextSeq])) {
            $nextSeq++;
        }
        $kodeUnit = $it['kode_barang'] . '-' . $nextSeq;
        q('INSERT INTO item_units (item_id, kode_unit, kondisi, lokasi, urutan) VALUES (?, ?, ?, ?, ?)',
            [$it['id'], $kodeUnit, $cond, $loc, $nextSeq]);
        $cnt = (int) val('SELECT COUNT(*) FROM item_units WHERE item_id = ?', [$it['id']]);
        q('UPDATE items SET stok_total = ? WHERE id = ?', [$cnt, $it['id']]);
        log_activity(['userId' => $u['id'], 'actor' => $u['nama'], 'action' => 'barang_diubah',
            'target' => $it['id'], 'detail' => "Tambah unit $kodeUnit"]);
    });
    return ['item' => item_with_units($it['id'])];
});

route('PUT', '/items/:id/units/:unitId', function ($p) {
    $u = need(['Admin']);
    $unit = row('SELECT * FROM item_units WHERE id = ? AND item_id = ?', [(int) $p['unitId'], $p['id']]);
    if (!$unit) fail(404, 'Unit barang tidak ditemukan.');
    $b = body();
    $cond = $b['kondisi'] ?? $unit['kondisi'];
    if (!in_array($cond, KONDISI, true)) fail(400, 'Kondisi unit tidak valid.');
    $loc = array_key_exists('lokasi', $b) ? str_in($b, 'lokasi', 100) : ($unit['lokasi'] ?? '');

    q('UPDATE item_units SET kondisi = ?, lokasi = ? WHERE id = ?', [$cond, $loc, $unit['id']]);
    log_activity(['userId' => $u['id'], 'actor' => $u['nama'], 'action' => 'barang_diubah',
        'target' => $p['id'], 'detail' => "Update unit {$unit['kode_unit']} ($cond)"]);
    return ['item' => item_with_units($p['id'])];
});

route('DELETE', '/items/:id/units/:unitId', function ($p) {
    $u = need(['Admin']);
    $unit = row('SELECT * FROM item_units WHERE id = ? AND item_id = ?', [(int) $p['unitId'], $p['id']]);
    if (!$unit) fail(404, 'Unit barang tidak ditemukan.');

    $totalUnits = (int) val('SELECT COUNT(*) FROM item_units WHERE item_id = ?', [$p['id']]);
    if ($totalUnits <= 1) fail(400, 'Minimal harus tersisa 1 unit pada barang.');

    $maxActiveQty = (int) val(
        'SELECT COALESCE(MAX(li.qty), 0) FROM loans l JOIN loan_items li ON li.loan_id = l.id
          WHERE li.item_id = ? AND l.status IN (' . in_list(ACTIVE) . ')',
        array_merge([$p['id']], ACTIVE)
    );
    if ($totalUnits - 1 < $maxActiveQty) {
        fail(409, "Tidak bisa menghapus unit karena masih ada peminjaman aktif sebanyak $maxActiveQty unit.");
    }

    tx(function () use ($u, $p, $unit) {
        q('DELETE FROM item_units WHERE id = ?', [$unit['id']]);
        $cnt = (int) val('SELECT COUNT(*) FROM item_units WHERE item_id = ?', [$p['id']]);
        q('UPDATE items SET stok_total = ? WHERE id = ?', [$cnt, $p['id']]);
        log_activity(['userId' => $u['id'], 'actor' => $u['nama'], 'action' => 'barang_diubah',
            'target' => $p['id'], 'detail' => "Hapus unit {$unit['kode_unit']}"]);
    });
    return ['item' => item_with_units($p['id'])];
});

// Soft delete: barang hilang dari katalog, tapi riwayat peminjaman lama tetap utuh.
route('DELETE', '/items/:id', function ($p) {
    $u = need(['Admin']);
    $id = $p['id'];
    $busy = val('SELECT 1 FROM loans l JOIN loan_items li ON li.loan_id = l.id
                  WHERE li.item_id = ? AND l.status IN (' . in_list(ACTIVE) . ') LIMIT 1', array_merge([$id], ACTIVE));
    if ($busy) fail(409, 'Barang masih dipakai di peminjaman aktif.');
    tx(function () use ($u, $id) {
        q('UPDATE items SET dihapus = 1 WHERE id = ?', [$id]);
        q('DELETE FROM favorites WHERE item_id = ?', [$id]);
        q('DELETE FROM carts WHERE item_id = ?', [$id]);
        log_activity(['userId' => $u['id'], 'actor' => $u['nama'], 'action' => 'barang_dihapus', 'target' => $id]);
    });
    return ['ok' => true];
});

route('PUT', '/categories', function () {
    $u = need(['Admin']);
    $b = body();
    $cats = $b['categories'] ?? null;
    if (!is_array($cats)) fail(400, 'Daftar kategori tidak valid.');
    foreach ($cats as $c) {
        if (!is_string($c) || trim($c) === '' || mb_strlen($c) > 40) fail(400, 'Daftar kategori tidak valid.');
    }
    $cats = array_values(array_unique($cats));
    // Metadata opsional { [nama]: { icon, color } } — jika tidak dikirim, ikon/warna lama dipertahankan.
    $meta = is_array($b['meta'] ?? null) ? $b['meta'] : null;

    tx(function () use ($u, $cats, $meta) {
        $removed = array_diff(category_names(), $cats);
        foreach ($removed as $name) {
            $count = (int) val('SELECT COUNT(*) FROM items WHERE kategori = ? AND dihapus = 0', [$name]);
            if ($count > 0) fail(409, "Kategori \"$name\" masih digunakan oleh $count barang.");
            q('UPDATE categories SET dihapus = 1 WHERE name = ?', [$name]);
        }
        foreach ($cats as $i => $name) {
            q('INSERT INTO categories (name, urutan, dihapus) VALUES (?, ?, 0)
               ON DUPLICATE KEY UPDATE urutan = VALUES(urutan), dihapus = 0', [$name, $i]);
            if ($meta !== null) {
                $m = is_array($meta[$name] ?? null) ? $meta[$name] : null;
                $icon = $m && preg_match('/^[a-z0-9-]{1,32}$/', (string) ($m['icon'] ?? '')) ? $m['icon'] : ($m ? 'box' : null);
                $color = $m && preg_match('/^#[0-9a-f]{6}$/i', (string) ($m['color'] ?? '')) ? $m['color'] : null;
                q('UPDATE categories SET icon = ?, color = ? WHERE name = ?', [$icon, $color, $name]);
            }
        }
        log_activity(['userId' => $u['id'], 'actor' => $u['nama'], 'action' => 'kategori_diubah']);
    });
    return ['ok' => true];
});

route('PUT', '/rules', function () {
    $u = need(['Admin']);
    $b = body();
    $min = ['maxDaysAheadForBooking' => 0, 'maxLoanDurationDays' => 1, 'pickupDeadlineDaysAfterStart' => 0, 'maxActiveItemTypesPerUser' => 1];
    tx(function () use ($u, $b, $min) {
        foreach ($min as $key => $lo) {
            if (!array_key_exists($key, $b)) continue;
            if (!is_numeric($b[$key]) || (int) $b[$key] < $lo || (int) $b[$key] > 365) fail(400, "Nilai aturan $key tidak valid.");
            q('INSERT INTO rules (rule_key, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)', [$key, (int) $b[$key]]);
        }
        log_activity(['userId' => $u['id'], 'actor' => $u['nama'], 'action' => 'aturan_diubah']);
    });
    return ['rules' => rules()];
});
