<?php
/**
 * Koneksi PDO MySQL + helper query singkat.
 */

function db(): PDO
{
    static $pdo = null;
    if ($pdo) return $pdo;
    $c = config()['db'];
    $dsn = sprintf('mysql:host=%s;port=%d;dbname=%s;charset=%s', $c['host'], $c['port'], $c['name'], $c['charset']);
    try {
        $pdo = new PDO($dsn, $c['user'], $c['pass'], [
            PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES   => false,
        ]);
    } catch (PDOException $e) {
        $hint = 'Tidak bisa terhubung ke database. Pastikan MySQL di Laragon sudah berjalan dan database.sql sudah di-import lewat phpMyAdmin.';
        throw new ApiError(500, config()['debug'] ? $hint . ' (' . $e->getMessage() . ')' : $hint);
    }
    // Samakan NOW()/CURDATE() MySQL dengan zona waktu aplikasi (WIB).
    $pdo->exec("SET time_zone = '" . (new DateTime())->format('P') . "'");
    return $pdo;
}

function q(string $sql, array $params = []): PDOStatement
{
    $st = db()->prepare($sql);
    $st->execute(array_values($params));
    return $st;
}

function rows(string $sql, array $params = []): array
{
    return q($sql, $params)->fetchAll();
}

function row(string $sql, array $params = []): ?array
{
    $r = q($sql, $params)->fetch();
    return $r === false ? null : $r;
}

function val(string $sql, array $params = [])
{
    $v = q($sql, $params)->fetchColumn();
    return $v === false ? null : $v;
}

/** Placeholder "?, ?, ?" untuk klausa IN. */
function in_list(array $values): string
{
    return implode(', ', array_fill(0, max(1, count($values)), '?'));
}

/** Jalankan $fn dalam transaksi; rollback otomatis jika terjadi error. */
function tx(callable $fn)
{
    $pdo = db();
    if ($pdo->inTransaction()) return $fn();
    $pdo->beginTransaction();
    try {
        $result = $fn();
        $pdo->commit();
        return $result;
    } catch (Throwable $e) {
        $pdo->rollBack();
        throw $e;
    }
}

/**
 * Kunci bernama MySQL (GET_LOCK) agar dua booking bersamaan tidak sama-sama
 * mengambil sisa stok terakhir.
 */
function with_lock(string $name, callable $fn)
{
    if ((int) val('SELECT GET_LOCK(?, 5)', [$name]) !== 1) {
        fail(503, 'Server sedang sibuk. Coba lagi sebentar.');
    }
    try {
        return $fn();
    } finally {
        val('SELECT RELEASE_LOCK(?)', [$name]);
    }
}
