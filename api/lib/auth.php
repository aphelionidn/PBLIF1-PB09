<?php
/**
 * Sesi login berbasis PHP Session (cookie HttpOnly) + pemeriksaan peran.
 */

const ROLES = ['Mahasiswa', 'Dosen', 'Admin'];

function session_boot(): void
{
    $cfg = config();
    $dir = __DIR__ . '/../../storage/sessions';
    if (!is_dir($dir)) @mkdir($dir, 0775, true);
    // Folder sesi sendiri agar sesi tidak ikut terhapus oleh aplikasi lain di Laragon.
    if (is_dir($dir) && is_writable($dir)) session_save_path($dir);

    ini_set('session.gc_maxlifetime', (string) $cfg['session_lifetime']);
    ini_set('session.use_strict_mode', '1');
    session_name($cfg['session_name']);
    session_set_cookie_params([
        'lifetime' => $cfg['session_lifetime'],
        'path'     => base_path() . '/',
        'secure'   => !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off',
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    // Hanya baca lalu langsung lepas kunci file sesi supaya request paralel tidak saling menunggu.
    session_start(['read_and_close' => true]);
}

/** Buka sesi untuk ditulis (login/logout). */
function session_open_write(): void
{
    if (session_status() !== PHP_SESSION_ACTIVE) session_start();
}

function current_user(): ?array
{
    static $cache = false;
    if ($cache !== false) return $cache;
    $uid = $_SESSION['uid'] ?? null;
    $u = $uid ? row('SELECT * FROM users WHERE id = ?', [$uid]) : null;
    $cache = ($u && (int) $u['aktif'] === 1) ? $u : null;
    return $cache;
}

/** Wajib login (dan opsional peran tertentu). Mengembalikan baris user. */
function need(?array $roles = null): array
{
    $u = current_user();
    if (!$u) fail(401, 'Sesi tidak valid. Silakan masuk kembali.');
    if ($roles && !in_array($u['role'], $roles, true)) fail(403, 'Akses ditolak untuk peran kamu.');
    return $u;
}

function public_user(?array $u): ?array
{
    if (!$u) return null;
    return [
        'id'       => $u['id'],
        'nama'     => $u['nama'],
        'nim_nip'  => $u['nim_nip'],
        'kelas'    => $u['kelas'] ?? '',
        'email'    => $u['email'],
        'role'     => $u['role'],
        'aktif'    => (int) $u['aktif'] === 1,
        'hp'       => $u['hp'] ?? '',
        'kota'     => $u['kota'] ?? '',
        'foto'     => public_url($u['foto'] ?? ''),
        'lastSeen' => !empty($u['last_seen']) ? iso($u['last_seen']) : '',
    ];
}

function is_campus_email(string $e): bool
{
    return (bool) preg_match('/^[^\s@]+@([a-z0-9-]+\.)*polibatam\.ac\.id$/i', trim($e));
}

/** Kota (tingkat kota saja) dari IP publik, best-effort. IP lokal → "Tidak diketahui". */
function city_of_request(): string
{
    $ip = trim(explode(',', $_SERVER['HTTP_X_FORWARDED_FOR'] ?? ($_SERVER['REMOTE_ADDR'] ?? ''))[0]);
    if (!filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)) {
        return 'Tidak diketahui';
    }
    if (!ini_get('allow_url_fopen')) return 'Tidak diketahui';
    $ctx = stream_context_create(['http' => ['timeout' => 1.5, 'ignore_errors' => true]]);
    $t = @file_get_contents('https://ipapi.co/' . rawurlencode($ip) . '/city/', false, $ctx);
    $t = is_string($t) ? trim($t) : '';
    return ($t !== '' && mb_strlen($t) < 60 && $t[0] !== '{') ? $t : 'Tidak diketahui';
}
