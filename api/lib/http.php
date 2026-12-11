<?php
/**
 * Utilitas HTTP: respons JSON, error API, body request, dan URL publik untuk file unggahan.
 */

/** Error yang dikirim ke klien sebagai { "error": "..." } dengan status HTTP tertentu. */
class ApiError extends Exception
{
    public int $status;

    public function __construct(int $status, string $message)
    {
        parent::__construct($message);
        $this->status = $status;
    }
}

function config(): array
{
    static $cfg = null;
    if ($cfg === null) {
        $cfg = require __DIR__ . '/../config.php';
    }
    return $cfg;
}

/** Lempar error API (dibulatkan oleh router menjadi respons JSON). */
function fail(int $status, string $message): void
{
    throw new ApiError($status, $message);
}

function json_out($data, int $status = 200): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

/** Body JSON request sebagai array (kosong jika tidak ada / tidak valid). */
function body(): array
{
    static $data = null;
    if ($data === null) {
        $raw = file_get_contents('php://input');
        $parsed = $raw ? json_decode($raw, true) : null;
        $data = is_array($parsed) ? $parsed : [];
    }
    return $data;
}

/** Ambil string dari body, sudah di-trim. */
function str_in(array $b, string $key, int $max = 0): string
{
    $v = isset($b[$key]) && is_scalar($b[$key]) ? trim((string) $b[$key]) : '';
    return $max > 0 ? mb_substr($v, 0, $max) : $v;
}

/**
 * Path dasar aplikasi relatif terhadap domain, mis. "/pinjamin" (atau "" jika di root).
 * Diturunkan dari lokasi api/index.php sehingga folder project boleh diganti namanya.
 */
function base_path(): string
{
    $script = str_replace('\\', '/', $_SERVER['SCRIPT_NAME'] ?? '/api/index.php');
    $base = rtrim(dirname(dirname($script)), '/');
    return $base === '.' ? '' : $base;
}

/** Path tersimpan ("uploads/...") → URL yang bisa dipakai browser ("/pinjamin/uploads/..."). */
function public_url(?string $path): string
{
    $path = (string) $path;
    if ($path === '') return '';
    if (strncmp($path, 'uploads/', 8) === 0) return base_path() . '/' . $path;
    return $path;
}

/** Kebalikan public_url(): URL dari klien → path yang disimpan di database. */
function stored_path(string $url): string
{
    $url = trim($url);
    if ($url === '') return '';
    $path = $url;
    if (preg_match('#^https?://#i', $url)) {
        $host = parse_url($url, PHP_URL_HOST);
        if ($host && strcasecmp($host, explode(':', $_SERVER['HTTP_HOST'] ?? '')[0]) === 0) {
            $path = (string) parse_url($url, PHP_URL_PATH);
        } else {
            return mb_substr($url, 0, 600); // URL eksternal disimpan apa adanya
        }
    }
    $prefix = base_path() . '/uploads/';
    if (strncmp($path, $prefix, strlen($prefix)) === 0) {
        return 'uploads/' . substr($path, strlen($prefix));
    }
    if (strncmp($path, 'uploads/', 8) === 0) return $path;
    return mb_substr($url, 0, 600);
}

/** Hapus kunci bernilai null agar bentuk JSON sama dengan API lama (field opsional tidak muncul). */
function without_nulls(array $a): array
{
    return array_filter($a, fn ($v) => $v !== null);
}
