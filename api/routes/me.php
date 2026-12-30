<?php
// ---------- Akun sendiri: profil, password, keranjang, favorit ----------

route('GET', '/me', function () {
    $u = need();
    return ['user' => public_user($u), 'favorites' => favorites_of($u)];
});

route('PUT', '/me', function () {
    $u = need();
    $b = body();
    // Hanya field yang dikirim yang diubah, sehingga ganti foto tidak perlu mengirim nama/HP/kota.
    $nama = $u['nama'];
    if (array_key_exists('nama', $b)) {
        $nama = str_in($b, 'nama', 100);
        if (mb_strlen($nama) < 3) fail(400, 'Nama minimal 3 karakter.');
    }
    $hp = $u['hp'];
    if (array_key_exists('hp', $b)) {
        $hp = str_in($b, 'hp');
        if ($hp !== '' && !preg_match('/^\+?[0-9 ]{8,16}$/', $hp)) fail(400, 'Nomor HP tidak valid.');
    }
    $kota = array_key_exists('kota', $b) ? str_in($b, 'kota', 40) : $u['kota'];
    $kelas = array_key_exists('kelas', $b) ? str_in($b, 'kelas', 20) : ($u['kelas'] ?? '');
    // `foto` boleh dikosongkan ("") untuk menghapus foto profil; tidak dikirim = tidak diubah.
    $foto = array_key_exists('foto', $b) ? stored_path(str_in($b, 'foto', 600)) : $u['foto'];

    q('UPDATE users SET nama = ?, hp = ?, kota = ?, kelas = ?, foto = ? WHERE id = ?', [$nama, $hp, $kota, $kelas, $foto, $u['id']]);
    $onlyFoto = !array_diff(array_keys($b), ['foto']);
    log_activity(['userId' => $u['id'], 'actor' => $nama, 'action' => 'profil_diubah',
        'detail' => $onlyFoto ? ($foto === '' ? 'Foto profil dihapus' : 'Foto profil diganti') : null]);
    return ['user' => public_user(row('SELECT * FROM users WHERE id = ?', [$u['id']]))];
});

route('POST', '/me/password', function () {
    $u = need();
    $b = body();
    $current = is_string($b['current'] ?? null) ? $b['current'] : '';
    $password = is_string($b['password'] ?? null) ? $b['password'] : '';
    if (mb_strlen($password) < 6) fail(400, 'Password baru minimal 6 karakter.');
    if (!password_verify($current, $u['password_hash'])) fail(400, 'Password saat ini salah.');
    q('UPDATE users SET password_hash = ? WHERE id = ?', [password_hash($password, PASSWORD_DEFAULT), $u['id']]);
    log_activity(['userId' => $u['id'], 'actor' => $u['nama'], 'action' => 'password_diubah']);
    return ['ok' => true];
});

// Keranjang disimpan di server agar bertahan lintas perangkat.
route('PUT', '/me/cart', function () {
    $u = need();
    $b = body();
    $cart = is_array($b['cart'] ?? null) ? $b['cart'] : [];
    $dates = is_array($b['cartDates'] ?? null) ? $b['cartDates'] : null;
    $start = $dates && is_iso_date($dates['start'] ?? null) ? $dates['start'] : null;
    $end = $dates && is_iso_date($dates['end'] ?? null) ? $dates['end'] : null;

    $merged = [];
    foreach ($cart as $c) {
        if (!is_array($c) || !is_string($c['itemId'] ?? null)) continue;
        $qty = (int) ($c['qty'] ?? 0);
        if ($qty < 1) continue;
        $codes = is_array($c['unitCodes'] ?? null)
            ? array_values(array_unique(array_filter(array_map('strval', $c['unitCodes']), fn ($x) => $x !== '')))
            : [];
        $prev = $merged[$c['itemId']] ?? ['qty' => 0, 'codes' => []];
        $merged[$c['itemId']] = [
            'qty'   => $prev['qty'] + $qty,
            'codes' => array_values(array_unique(array_merge($prev['codes'], $codes))),
        ];
    }
    tx(function () use ($u, $merged, $start, $end) {
        q('DELETE FROM carts WHERE user_id = ?', [$u['id']]);
        foreach ($merged as $itemId => $entry) {
            q('INSERT INTO carts (user_id, item_id, qty, unit_codes)
               SELECT ?, id, ?, ? FROM items WHERE id = ? AND dihapus = 0',
                [$u['id'], $entry['qty'], mb_substr(implode(',', $entry['codes']), 0, 500), $itemId]);
        }
        q('UPDATE users SET cart_start = ?, cart_end = ? WHERE id = ?', [$start, $end, $u['id']]);
    });
    return ['ok' => true];
});

route('PUT', '/me/favorites', function () {
    $u = need();
    $favs = body()['favorites'] ?? null;
    if (!is_array($favs) || count($favs) > 200) fail(400, 'Daftar favorit tidak valid.');
    foreach ($favs as $f) {
        if (!is_string($f) || $f === '' || strlen($f) > 64) fail(400, 'Daftar favorit tidak valid.');
    }
    $favs = array_values(array_unique($favs));
    tx(function () use ($u, $favs) {
        q('DELETE FROM favorites WHERE user_id = ?', [$u['id']]);
        foreach ($favs as $itemId) {
            q('INSERT INTO favorites (user_id, item_id) SELECT ?, id FROM items WHERE id = ? AND dihapus = 0', [$u['id'], $itemId]);
        }
        q('UPDATE users SET favorites_saved = 1 WHERE id = ?', [$u['id']]);
    });
    return ['ok' => true, 'favorites' => favorites_of(row('SELECT * FROM users WHERE id = ?', [$u['id']]))];
});
