<?php
// Cek kesehatan server & koneksi database (buka api/index.php?r=/health di browser).
route('GET', '/health', function () {
    return ['status' => 'ok', 'db' => (int) val('SELECT 1') === 1, 'today' => today()];
});

// Ringkasan publik inventaris untuk halaman login (tanpa data sensitif).
route('GET', '/public/stats', function () {
    $now = today();
    $itemTypes = (int) val('SELECT COUNT(*) FROM items WHERE dihapus = 0');
    $totalUnits = (int) val('SELECT COALESCE(SUM(stok_total), 0) FROM items WHERE dihapus = 0');
    $usedToday = (int) val(
        "SELECT COALESCE(SUM(li.qty), 0)
           FROM loans l
           JOIN loan_items li ON li.loan_id = l.id
           JOIN items i ON i.id = li.item_id
          WHERE i.dihapus = 0
            AND l.status IN (" . in_list(OCCUPYING) . ")
            AND l.start_date <= ?
            AND (CASE WHEN l.status = 'Terlambat' AND l.end_date < ? THEN ? ELSE l.end_date END) >= ?",
        array_merge(OCCUPYING, [$now, $now, $now, $now])
    );
    return [
        'itemTypes'      => $itemTypes,
        'totalUnits'     => $totalUnits,
        'availableUnits' => max(0, $totalUnits - $usedToday),
    ];
});
