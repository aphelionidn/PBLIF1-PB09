<?php
// ---------- Admin: kelola akun pengguna ----------

function find_user_or_404(string $id): array
{
    $u = row('SELECT * FROM users WHERE id = ?', [$id]);
    if (!$u) fail(404, 'Pengguna tidak ditemukan.');
    return $u;
}

route('POST', '/admin/users', function () {
    $me = need(['Admin']);
    $b = body();
    $nama = str_in($b, 'nama', 100);
    $nim = str_in($b, 'nim_nip', 30);
    $kelas = str_in($b, 'kelas', 20);
    $email = mb_strtolower(str_in($b, 'email', 120));
    $role = str_in($b, 'role');
    $password = is_string($b['password'] ?? null) ? $b['password'] : '';

    if (mb_strlen($nama) < 3) fail(400, 'Nama minimal 3 karakter.');
    if ($nim === '') fail(400, 'NIM/NIP wajib diisi.');
    if (!in_array($role, ROLES, true)) fail(400, 'Peran tidak valid.');
    if (!is_campus_email($email)) fail(400, 'Email harus domain polibatam.ac.id.');
    if (val('SELECT 1 FROM users WHERE email = ?', [$email])) fail(400, 'Email sudah dipakai.');
    if (val('SELECT 1 FROM users WHERE nim_nip = ?', [$nim])) fail(400, 'NIM/NIP sudah dipakai.');
    if (mb_strlen($password) < 6) fail(400, 'Password awal minimal 6 karakter.');

    $id = uid('u');
    q('INSERT INTO users (id, nama, nim_nip, kelas, email, password_hash, role, aktif) VALUES (?, ?, ?, ?, ?, ?, ?, 1)',
        [$id, $nama, $nim, $kelas, $email, password_hash($password, PASSWORD_DEFAULT), $role]);
    log_activity(['userId' => $me['id'], 'actor' => $me['nama'], 'action' => 'akun_dibuat', 'target' => $id, 'detail' => "$nama ($role)"]);
    return ['user' => public_user(find_user_or_404($id))];
});

route('PUT', '/users/:id', function ($p) {
    $me = need(['Admin']);
    $b = body();
    $before = find_user_or_404($p['id']);
    if ($before['id'] === $me['id'] && array_key_exists('aktif', $b) && $b['aktif'] === false) {
        fail(400, 'Tidak bisa menonaktifkan akun sendiri.');
    }

    $next = $before;
    if (array_key_exists('nama', $b)) {
        $next['nama'] = str_in($b, 'nama', 100);
        if (mb_strlen($next['nama']) < 3) fail(400, 'Nama minimal 3 karakter.');
    }
    if (array_key_exists('nim_nip', $b)) {
        $next['nim_nip'] = str_in($b, 'nim_nip', 30);
        if ($next['nim_nip'] === '') fail(400, 'NIM/NIP wajib diisi.');
        if (val('SELECT 1 FROM users WHERE nim_nip = ? AND id <> ?', [$next['nim_nip'], $before['id']])) fail(400, 'NIM/NIP sudah dipakai.');
    }
    if (!empty($b['email'])) {
        $next['email'] = mb_strtolower(str_in($b, 'email', 120));
    }
    if (!is_campus_email($next['email'])) fail(400, 'Email harus domain polibatam.ac.id.');
    if (val('SELECT 1 FROM users WHERE email = ? AND id <> ?', [$next['email'], $before['id']])) fail(400, 'Email sudah dipakai.');
    if (array_key_exists('role', $b)) {
        if (!in_array($b['role'], ROLES, true)) fail(400, 'Peran tidak valid.');
        $next['role'] = $b['role'];
    }
    if (array_key_exists('aktif', $b)) $next['aktif'] = $b['aktif'] ? 1 : 0;
    if (array_key_exists('hp', $b)) $next['hp'] = str_in($b, 'hp', 20);
    if (array_key_exists('kota', $b)) $next['kota'] = str_in($b, 'kota', 40);
    if (array_key_exists('kelas', $b)) $next['kelas'] = str_in($b, 'kelas', 20);

    q('UPDATE users SET nama = ?, nim_nip = ?, kelas = ?, email = ?, role = ?, aktif = ?, hp = ?, kota = ? WHERE id = ?',
        [$next['nama'], $next['nim_nip'], $next['kelas'], $next['email'], $next['role'], (int) $next['aktif'], $next['hp'], $next['kota'], $before['id']]);

    $changes = [];
    if ($before['role'] !== $next['role']) $changes[] = "peran: {$before['role']} → {$next['role']}";
    if ((int) $before['aktif'] !== (int) $next['aktif']) $changes[] = $next['aktif'] ? 'diaktifkan' : 'dinonaktifkan';
    log_activity(['userId' => $me['id'], 'actor' => $me['nama'], 'action' => 'akun_diubah', 'target' => $before['id'],
        'detail' => $next['nama'] . ($changes ? ' · ' . implode(', ', $changes) : '')]);
    return ['user' => public_user(find_user_or_404($before['id']))];
});

route('POST', '/admin/users/:id/password', function ($p) {
    $me = need(['Admin']);
    $password = is_string(body()['password'] ?? null) ? body()['password'] : '';
    if (mb_strlen($password) < 6) fail(400, 'Password minimal 6 karakter.');
    $t = find_user_or_404($p['id']);
    tx(function () use ($me, $t, $password) {
        q('UPDATE users SET password_hash = ? WHERE id = ?', [password_hash($password, PASSWORD_DEFAULT), $t['id']]);
        log_activity(['userId' => $me['id'], 'actor' => $me['nama'], 'action' => 'password_direset', 'target' => $t['id'], 'detail' => $t['nama']]);
        push_notif(['userId' => $t['id'], 'kind' => 'info', 'title' => 'Password direset',
            'message' => "Password akun kamu direset oleh {$me['nama']}. Segera ganti di Profil."]);
    });
    return ['ok' => true];
});

// Hapus akun beserta data pribadinya (notifikasi, peminjaman — lewat ON DELETE CASCADE).
route('DELETE', '/admin/users/:id', function ($p) {
    $me = need(['Admin']);
    $t = find_user_or_404($p['id']);
    if ($t['id'] === $me['id']) fail(400, 'Tidak bisa menghapus akun sendiri.');
    if ($t['role'] === 'Admin' && (int) val("SELECT COUNT(*) FROM users WHERE role = 'Admin'") <= 1) {
        fail(400, 'Minimal harus ada satu akun Admin.');
    }
    tx(function () use ($me, $t) {
        q('DELETE FROM users WHERE id = ?', [$t['id']]);
        log_activity(['userId' => $me['id'], 'actor' => $me['nama'], 'action' => 'akun_dihapus', 'target' => $t['id'],
            'detail' => "{$t['nama']} ({$t['role']})"]);
    });
    return ['ok' => true];
});
