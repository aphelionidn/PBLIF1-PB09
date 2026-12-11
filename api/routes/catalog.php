<?php
// ---------- Admin: barang, kategori, aturan ----------

route('PUT', '/items/:id', function ($p) {
    $u = need(['Admin']);
    $b = body();
    $id = $p['id'];
    if (!preg_match('/^[A-Za-z0-9_-]{1,40}$/', $id)) fail(400, 'ID barang tidak valid.');
    $nama = str_in($b, 'nama', 120);
    $stok = $b['stok_total'] ?? null;
    if ($nama === '' || !is_numeric($stok) || (int) $stok < 0) fail(400, 'Nama dan stok wajib valid.');
    $kategori = str_in($b, 'kategori', 40);
    if (!val('SELECT 1 FROM categories WHERE name = ? AND dihapus = 0', [$kategori])) fail(400, 'Kategori tidak dikenal.');
    $kondisi = in_array($b['kondisi'] ?? '', KONDISI, true) ? $b['kondisi'] : 'Baik';
    $deskripsi = str_in($b, 'deskripsi', 2000);
    $foto = stored_path(str_in($b, 'foto', 600));

    $exists = row('SELECT id FROM items WHERE id = ?', [$id]);
    tx(function () use ($u, $id, $nama, $stok, $kategori, $kondisi, $deskripsi, $foto, $exists) {
        if ($exists) {
            q('UPDATE items SET nama = ?, kategori = ?, stok_total = ?, kondisi = ?, deskripsi = ?, foto = ?, dihapus = 0 WHERE id = ?',
                [$nama, $kategori, (int) $stok, $kondisi, $deskripsi, $foto, $id]);
        } else {
            q('INSERT INTO items (id, nama, kategori, stok_total, kondisi, deskripsi, foto) VALUES (?, ?, ?, ?, ?, ?, ?)',
                [$id, $nama, $kategori, (int) $stok, $kondisi, $deskripsi, $foto]);
        }
        log_activity(['userId' => $u['id'], 'actor' => $u['nama'], 'action' => $exists ? 'barang_diubah' : 'barang_ditambah',
            'target' => $id, 'detail' => $nama]);
    });
    return ['item' => item_json(row('SELECT * FROM items WHERE id = ?', [$id]))];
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
