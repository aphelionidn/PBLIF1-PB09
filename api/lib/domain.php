<?php
/**
 * Logika bisnis bersama: tanggal, aturan, stok, status otomatis, notifikasi,
 * log aktivitas, dan serialisasi data ke bentuk JSON yang dipakai frontend.
 */

const OCCUPYING   = ['Disetujui', 'Dipinjam', 'Terlambat'];
const ACTIVE      = ['Menunggu', 'Disetujui', 'Dipinjam', 'Terlambat'];
const KONDISI     = ['Baik', 'Rusak Ringan', 'Rusak Berat'];
const KONDISI_KEMBALI = ['Baik', 'Rusak Ringan', 'Rusak Berat', 'Hilang'];
const DEFAULT_RULES = [
    'maxDaysAheadForBooking'       => 7,
    'maxLoanDurationDays'          => 3,
    'pickupDeadlineDaysAfterStart' => 1,
    'maxActiveItemTypesPerUser'    => 3,
];

// ---------- Tanggal (WIB) ----------
function today(): string { return date('Y-m-d'); }
function stamp(): string { return date('Y-m-d H:i:s'); }

function add_days(string $iso, int $n): string
{
    return (new DateTime($iso))->modify(($n >= 0 ? '+' : '') . $n . ' day')->format('Y-m-d');
}

function is_iso_date($v): bool
{
    return is_string($v) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $v) && strtotime($v) !== false;
}

/** DATETIME MySQL → ISO 8601 dengan offset, mis. 2025-05-01T09:30:00+07:00 */
function iso(?string $dt): ?string
{
    return $dt ? date('c', strtotime($dt)) : null;
}

function uid(string $prefix): string
{
    return $prefix . base_convert((string) (int) (microtime(true) * 1000), 10, 36) . bin2hex(random_bytes(2));
}

// ---------- Aturan ----------
function rules(): array
{
    $r = DEFAULT_RULES;
    foreach (rows('SELECT rule_key, value FROM rules') as $x) {
        if (array_key_exists($x['rule_key'], $r)) $r[$x['rule_key']] = (int) $x['value'];
    }
    return $r;
}

// ---------- Stok ----------
/** Sisa stok minimum suatu barang di rentang tanggal (opsional mengabaikan satu peminjaman). */
function available_range(string $itemId, string $start, string $end, ?string $skipLoanId = null): int
{
    $stok = val('SELECT stok_total FROM items WHERE id = ? AND dihapus = 0', [$itemId]);
    if ($stok === null) return 0;
    $stok = (int) $stok;

    $sql = 'SELECT l.start_date, l.end_date, l.status, li.qty
              FROM loans l JOIN loan_items li ON li.loan_id = l.id
             WHERE li.item_id = ? AND l.status IN (' . in_list(OCCUPYING) . ')';
    $params = array_merge([$itemId], OCCUPYING);
    if ($skipLoanId) {
        $sql .= ' AND l.id <> ?';
        $params[] = $skipLoanId;
    }
    $loans = rows($sql, $params);

    $now = today();
    $min = $stok;
    $guard = 0;
    for ($d = $start; $d <= $end && $guard < 400; $d = add_days($d, 1), $guard++) {
        $used = 0;
        foreach ($loans as $l) {
            // Peminjaman terlambat tetap memakai stok sampai benar-benar dikembalikan.
            $until = ($l['status'] === 'Terlambat' && $l['end_date'] < $now) ? $now : $l['end_date'];
            if ($d >= $l['start_date'] && $d <= $until) $used += (int) $l['qty'];
        }
        $min = min($min, $stok - $used);
    }
    return max(0, $min);
}

/** Kode unit yang sedang dipakai oleh peminjaman aktif pada rentang tanggal tertentu. */
function occupied_units_range(string $itemId, string $start, string $end, ?string $skipLoanId = null): array
{
    $sql = "SELECT l.start_date, l.end_date, l.status, li.unit_codes
              FROM loans l JOIN loan_items li ON li.loan_id = l.id
             WHERE li.item_id = ? AND li.unit_codes <> '' AND l.status IN (" . in_list(OCCUPYING) . ')';
    $params = array_merge([$itemId], OCCUPYING);
    if ($skipLoanId) {
        $sql .= ' AND l.id <> ?';
        $params[] = $skipLoanId;
    }
    $now = today();
    $taken = [];
    foreach (rows($sql, $params) as $l) {
        $until = ($l['status'] === 'Terlambat' && $l['end_date'] < $now) ? $now : $l['end_date'];
        if ($start <= $until && $end >= $l['start_date']) {
            foreach (explode(',', $l['unit_codes']) as $c) {
                if ($c !== '') $taken[$c] = true;
            }
        }
    }
    return array_keys($taken);
}

// ---------- Notifikasi & log ----------
function push_notif(array $n): void
{
    q('INSERT INTO notifications (id, user_id, roles, kind, title, message, broadcast_id, notif_type, at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', [
        uid('n'),
        $n['userId'] ?? null,
        !empty($n['roles']) ? implode(',', $n['roles']) : null,
        $n['kind'] ?? 'info',
        mb_substr((string) $n['title'], 0, 150),
        (string) $n['message'],
        $n['broadcastId'] ?? null,
        $n['notifType'] ?? null,
        stamp(),
    ]);
}

function log_activity(array $e): void
{
    q('INSERT INTO activity_log (user_id, actor, action, detail, target, at) VALUES (?, ?, ?, ?, ?, ?)', [
        $e['userId'] ?? null,
        mb_substr((string) ($e['actor'] ?? '-'), 0, 120),
        $e['action'],
        isset($e['detail']) ? mb_substr((string) $e['detail'], 0, 255) : null,
        isset($e['target']) ? mb_substr((string) $e['target'], 0, 60) : null,
        stamp(),
    ]);
}

function add_history(string $loanId, string $status, string $by, ?string $note = null): void
{
    q('INSERT INTO loan_history (loan_id, status, at, by_name, note) VALUES (?, ?, ?, ?, ?)',
        [$loanId, $status, stamp(), $by, ($note !== null && $note !== '') ? $note : null]);
}

/** Status otomatis: Dipinjam → Terlambat, Disetujui lewat batas ambil → Kedaluwarsa, plus pengingat H-1. */
function sweep(): void
{
    $now = today();
    $rules = rules();
    tx(function () use ($now, $rules) {
        foreach (rows("SELECT id, user_id FROM loans WHERE status = 'Dipinjam' AND end_date < ?", [$now]) as $l) {
            q("UPDATE loans SET status = 'Terlambat' WHERE id = ?", [$l['id']]);
            add_history($l['id'], 'Terlambat', 'Sistem', 'Melewati tanggal kembali.');
            push_notif(['userId' => $l['user_id'], 'roles' => ['Admin'], 'kind' => 'overdue',
                'title' => 'Peminjaman terlambat', 'message' => "{$l['id']} melewati tanggal kembali."]);
        }
        $deadline = add_days($now, -$rules['pickupDeadlineDaysAfterStart']);
        foreach (rows("SELECT id, user_id FROM loans WHERE status = 'Disetujui' AND start_date < ?", [$deadline]) as $l) {
            q("UPDATE loans SET status = 'Kedaluwarsa' WHERE id = ?", [$l['id']]);
            add_history($l['id'], 'Kedaluwarsa', 'Sistem', 'Barang tidak diambil tepat waktu.');
            push_notif(['userId' => $l['user_id'], 'kind' => 'rejected', 'title' => 'Booking kedaluwarsa',
                'message' => "{$l['id']} tidak diambil sebelum batas pengambilan."]);
        }
        $tomorrow = add_days($now, 1);
        foreach (rows("SELECT id, user_id FROM loans WHERE status = 'Dipinjam' AND end_date = ?
                        AND (reminded_for IS NULL OR reminded_for <> end_date)", [$tomorrow]) as $l) {
            q('UPDATE loans SET reminded_for = end_date WHERE id = ?', [$l['id']]);
            push_notif(['userId' => $l['user_id'], 'kind' => 'reminder', 'title' => 'Pengingat: kembalikan besok',
                'message' => "{$l['id']} harus dikembalikan besok."]);
        }
    });
}

// ---------- Serialisasi ----------
function item_json(array $it, array $units = []): array
{
    return [
        'id'          => $it['id'],
        'kode_barang' => $it['kode_barang'] ?? '',
        'nama'        => $it['nama'],
        'kategori'    => $it['kategori'],
        'stok_total'  => (int) $it['stok_total'],
        'kondisi'     => $it['kondisi'],
        'lokasi'      => $it['lokasi'] ?? '',
        'deskripsi'   => $it['deskripsi'] ?? '',
        'foto'        => public_url($it['foto'] ?? ''),
        'units'       => $units,
    ];
}

function units_by_item(array $itemIds): array
{
    if (!$itemIds) return [];
    $out = [];
    foreach (rows('SELECT id, item_id, kode_unit, kondisi, lokasi, urutan FROM item_units
                   WHERE item_id IN (' . in_list($itemIds) . ') ORDER BY urutan, id', $itemIds) as $u) {
        $out[$u['item_id']][] = [
            'id'        => (int) $u['id'],
            'kode_unit' => $u['kode_unit'],
            'kondisi'   => $u['kondisi'],
            'lokasi'    => $u['lokasi'] ?? '',
        ];
    }
    return $out;
}

function item_with_units(string $id): ?array
{
    $it = row('SELECT * FROM items WHERE id = ?', [$id]);
    if (!$it) return null;
    $units = units_by_item([$id])[$id] ?? [];
    return item_json($it, $units);
}

function all_items(): array
{
    $items = rows('SELECT * FROM items WHERE dihapus = 0 ORDER BY created_at, id');
    if (!$items) return [];
    $units = units_by_item(array_column($items, 'id'));
    return array_map(fn ($it) => item_json($it, $units[$it['id']] ?? []), $items);
}

function category_names(): array
{
    return array_column(rows('SELECT name FROM categories WHERE dihapus = 0 ORDER BY urutan, name'), 'name');
}

function category_meta(): array
{
    $out = [];
    foreach (rows('SELECT name, icon, color FROM categories WHERE dihapus = 0 AND (icon IS NOT NULL OR color IS NOT NULL)') as $c) {
        $out[$c['name']] = ['icon' => $c['icon'] ?? 'box', 'color' => $c['color'] ?? ''];
    }
    return $out;
}

/** Ambil peminjaman lengkap (barang, riwayat, perpanjangan terakhir, pengambilan). */
function fetch_loans(string $where = '1 = 1', array $params = []): array
{
    $loans = rows("SELECT * FROM loans l WHERE $where ORDER BY l.created_at DESC, l.id DESC", $params);
    if (!$loans) return [];
    $ids = array_column($loans, 'id');
    $ph = in_list($ids);

    $items = [];
    foreach (rows("SELECT * FROM loan_items WHERE loan_id IN ($ph) ORDER BY item_id", $ids) as $r) {
        $items[$r['loan_id']][] = without_nulls([
            'itemId'         => $r['item_id'],
            'qty'            => (int) $r['qty'],
            'unitCodes'      => !empty($r['unit_codes']) ? explode(',', $r['unit_codes']) : null,
            'kondisiKembali' => $r['kondisi_kembali'],
        ]);
    }
    $history = [];
    foreach (rows("SELECT * FROM loan_history WHERE loan_id IN ($ph) ORDER BY at, id", $ids) as $r) {
        $history[$r['loan_id']][] = without_nulls([
            'status' => $r['status'], 'at' => iso($r['at']), 'by' => $r['by_name'], 'note' => $r['note'],
        ]);
    }
    $ext = [];
    foreach (rows("SELECT * FROM loan_extensions WHERE loan_id IN ($ph) ORDER BY id", $ids) as $r) {
        $ext[$r['loan_id']] = without_nulls([
            'days' => (int) $r['days'], 'reason' => $r['reason'] ?? '', 'state' => $r['state'], 'by' => $r['decided_by'],
        ]);
    }

    return array_map(fn ($l) => without_nulls([
        'id'          => $l['id'],
        'userId'      => $l['user_id'],
        'items'       => $items[$l['id']] ?? [],
        'start'       => $l['start_date'],
        'end'         => $l['end_date'],
        'keperluan'   => $l['keperluan'],
        'status'      => $l['status'],
        'note'        => $l['note'],
        'approver'    => $l['approver'],
        'returnNote'  => $l['return_note'],
        'remindedFor' => $l['reminded_for'],
        'history'     => $history[$l['id']] ?? [],
        'extension'   => $ext[$l['id']] ?? null,
        'pickup'      => $l['pickup_at'] ? without_nulls([
            'at' => iso($l['pickup_at']), 'by' => $l['pickup_by'],
            'proofUrl' => public_url($l['pickup_proof']), 'note' => $l['pickup_note'],
        ]) : null,
    ]), $loans);
}

function fetch_loan(string $id): ?array
{
    return fetch_loans('l.id = ?', [$id])[0] ?? null;
}

/** Notifikasi yang boleh dilihat user (langsung atau lewat perannya). */
function notifs_for(array $u): array
{
    $list = rows('SELECT n.*, EXISTS(SELECT 1 FROM notification_reads r WHERE r.notification_id = n.id AND r.user_id = ?) AS me_read
                    FROM notifications n
                   WHERE n.user_id = ? OR FIND_IN_SET(?, n.roles)
                   ORDER BY n.at DESC, n.id DESC LIMIT 500', [$u['id'], $u['id'], $u['role']]);
    return array_map(fn ($n) => without_nulls([
        'id'          => $n['id'],
        'userId'      => $n['user_id'],
        'roles'       => $n['roles'] ? explode(',', $n['roles']) : null,
        'kind'        => $n['kind'],
        'title'       => $n['title'],
        'message'     => $n['message'],
        'broadcastId' => $n['broadcast_id'],
        'notifType'   => $n['notif_type'],
        'at'          => iso($n['at']),
        'read'        => (bool) $n['me_read'],
    ]), $list);
}

function favorites_of(array $u): ?array
{
    if ((int) $u['favorites_saved'] !== 1) return null; // null = klien boleh memigrasikan favorit lokal
    return array_column(rows('SELECT f.item_id FROM favorites f JOIN items i ON i.id = f.item_id
                               WHERE f.user_id = ? AND i.dihapus = 0 ORDER BY f.created_at, f.item_id', [$u['id']]), 'item_id');
}

function cart_of(array $u): array
{
    return array_map(fn ($r) => [
        'itemId'    => $r['item_id'],
        'qty'       => (int) $r['qty'],
        'unitCodes' => !empty($r['unit_codes']) ? explode(',', $r['unit_codes']) : [],
    ], rows('SELECT c.item_id, c.qty, c.unit_codes FROM carts c JOIN items i ON i.id = c.item_id
              WHERE c.user_id = ? AND i.dihapus = 0 ORDER BY c.item_id', [$u['id']]));
}
