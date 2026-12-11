<?php
// ---------- Snapshot data untuk semua halaman ----------

route('GET', '/state', function () {
    $u = need();
    sweep();

    // Denyut kehadiran: perbarui last_seen maksimal tiap 20 detik.
    if (empty($u['last_seen']) || time() - strtotime($u['last_seen']) > 20) {
        q('UPDATE users SET last_seen = ? WHERE id = ?', [stamp(), $u['id']]);
        $u['last_seen'] = stamp();
    }

    $items = all_items();
    return [
        'users'        => array_map('public_user', rows('SELECT * FROM users ORDER BY created_at, id')),
        'items'        => $items,
        'categories'   => category_names(),
        'categoryMeta' => (object) category_meta(),
        'loans'        => $u['role'] === 'Mahasiswa' ? fetch_loans('l.user_id = ?', [$u['id']]) : fetch_loans(),
        'notifs'       => notifs_for($u),
        'rules'        => rules(),
        'chats'        => fetch_chats($u),
        'today'        => today(),
        'me'           => public_user($u),
        'cart'         => cart_of($u),
        'cartDates'    => $u['cart_start'] ? ['start' => $u['cart_start'], 'end' => $u['cart_end']] : null,
        'favorites'    => favorites_of($u),
    ];
});
