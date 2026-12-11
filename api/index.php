<?php
/**
 * Pinjam.in — REST API (PHP native + MySQL).
 *
 * Semua endpoint melewati file ini:  api/index.php?r=/loans/PJ-1045/status
 * (frontend memanggilnya lewat assets/js/core/api.js). Respons selalu JSON;
 * error berbentuk { "error": "pesan" } dengan status HTTP yang sesuai.
 */

declare(strict_types=1);

ini_set('display_errors', '0');
error_reporting(E_ALL);

require __DIR__ . '/lib/http.php';
require __DIR__ . '/lib/db.php';
require __DIR__ . '/lib/auth.php';
require __DIR__ . '/lib/domain.php';

date_default_timezone_set(config()['timezone']);
mb_internal_encoding('UTF-8');

// Warning/notice PHP diubah menjadi exception agar tidak merusak output JSON.
set_error_handler(function (int $no, string $msg, string $file, int $line) {
    if (!(error_reporting() & $no)) return false;
    throw new ErrorException($msg, 0, $no, $file, $line);
});

// ---------- Router ----------
$ROUTES = [];
function route(string $method, string $pattern, callable $handler): void
{
    global $ROUTES;
    $regex = '#^' . preg_replace('#:([a-zA-Z]+)#', '(?P<$1>[^/]+)', $pattern) . '$#';
    $ROUTES[] = [$method, $regex, $handler];
}

foreach (['system', 'auth', 'me', 'users', 'photos', 'state', 'loans', 'catalog', 'notifs', 'chats', 'admin'] as $file) {
    require __DIR__ . "/routes/$file.php";
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$path = '/' . trim((string) ($_GET['r'] ?? ($_SERVER['PATH_INFO'] ?? '/')), '/');

try {
    if ($method === 'OPTIONS') {
        http_response_code(204);
        exit;
    }
    // Perlindungan CSRF sederhana: request yang mengubah data wajib dikirim lewat fetch() aplikasi.
    if ($method !== 'GET' && ($_SERVER['HTTP_X_REQUESTED_WITH'] ?? '') !== 'XMLHttpRequest') {
        fail(403, 'Permintaan ditolak.');
    }

    session_boot();

    foreach ($ROUTES as [$m, $regex, $handler]) {
        if ($m !== $method || !preg_match($regex, $path, $match)) continue;
        $params = array_map('urldecode', array_filter($match, 'is_string', ARRAY_FILTER_USE_KEY));
        json_out($handler($params) ?? ['ok' => true]);
    }
    fail(404, 'Endpoint belum tersedia.');
} catch (ApiError $e) {
    json_out(['error' => $e->getMessage()], $e->status);
} catch (PDOException $e) {
    error_log('[pinjamin] ' . $e->getMessage());
    json_out(['error' => config()['debug'] ? 'Kesalahan database: ' . $e->getMessage() : 'Terjadi kesalahan database.'], 500);
} catch (Throwable $e) {
    error_log('[pinjamin] ' . $e->getMessage() . ' @ ' . $e->getFile() . ':' . $e->getLine());
    json_out(['error' => config()['debug'] ? 'Kesalahan server: ' . $e->getMessage() : 'Terjadi kesalahan server.'], 500);
}
