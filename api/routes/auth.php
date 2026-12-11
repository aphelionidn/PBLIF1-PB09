<?php
// ---------- Login / logout (PHP Session) ----------

route('POST', '/auth/login', function () {
    $b = body();
    $ident = mb_strtolower(str_in($b, 'id'));
    $password = isset($b['password']) && is_string($b['password']) ? $b['password'] : '';
    $kota = city_of_request();

    if ($ident === '' || $password === '') fail(400, 'Email/NIM/NIP dan password wajib diisi.');
    if (strpos($ident, '@') !== false && !is_campus_email($ident)) fail(400, 'Gunakan email @polibatam.ac.id.');

    $u = row('SELECT * FROM users WHERE LOWER(email) = ? OR LOWER(nim_nip) = ? LIMIT 1', [$ident, $ident]);
    if (!$u) {
        log_activity(['actor' => $ident, 'action' => 'login_gagal', 'detail' => "Akun tidak ditemukan · $kota"]);
        fail(401, 'Email/NIM/NIP atau password salah.');
    }
    if ((int) $u['aktif'] !== 1) {
        log_activity(['userId' => $u['id'], 'actor' => $u['nama'], 'action' => 'login_gagal', 'detail' => "Akun nonaktif · $kota"]);
        fail(403, 'Akun ini sedang dinonaktifkan. Hubungi admin.');
    }
    if (!password_verify($password, $u['password_hash'])) {
        log_activity(['userId' => $u['id'], 'actor' => $u['nama'], 'action' => 'login_gagal', 'detail' => "Password salah · $kota"]);
        fail(401, 'Email/NIM/NIP atau password salah.');
    }

    if (password_needs_rehash($u['password_hash'], PASSWORD_DEFAULT)) {
        q('UPDATE users SET password_hash = ? WHERE id = ?', [password_hash($password, PASSWORD_DEFAULT), $u['id']]);
    }
    q('UPDATE users SET last_seen = ?, kota = ? WHERE id = ?',
        [stamp(), $kota !== 'Tidak diketahui' ? $kota : $u['kota'], $u['id']]);

    session_open_write();
    session_regenerate_id(true);
    $_SESSION['uid'] = $u['id'];
    session_write_close();

    log_activity(['userId' => $u['id'], 'actor' => $u['nama'], 'action' => 'login', 'detail' => $kota]);
    return ['user' => public_user(row('SELECT * FROM users WHERE id = ?', [$u['id']]))];
});

route('POST', '/auth/logout', function () {
    $u = current_user();
    if ($u) log_activity(['userId' => $u['id'], 'actor' => $u['nama'], 'action' => 'logout']);
    session_open_write();
    $_SESSION = [];
    $p = session_get_cookie_params();
    setcookie(session_name(), '', ['expires' => time() - 3600, 'path' => $p['path'], 'secure' => $p['secure'],
        'httponly' => true, 'samesite' => 'Lax']);
    session_destroy();
    return ['ok' => true];
});
