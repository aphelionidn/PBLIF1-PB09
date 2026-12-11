<?php
// Cek kesehatan server & koneksi database (buka api/index.php?r=/health di browser).
route('GET', '/health', function () {
    return ['status' => 'ok', 'db' => (int) val('SELECT 1') === 1, 'today' => today()];
});
