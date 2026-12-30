<?php
// ---------- Peminjaman: booking, status, pengambilan, pengembalian, perpanjangan ----------

function loan_or_404(string $id): array
{
    $l = row('SELECT * FROM loans WHERE id = ?', [$id]);
    if (!$l) fail(404, 'Peminjaman tidak ditemukan.');
    return $l;
}

function next_loan_id(): string
{
    $max = val("SELECT MAX(CAST(SUBSTRING(id, 4) AS UNSIGNED)) FROM loans WHERE id LIKE 'PJ-%'");
    return 'PJ-' . max(1045, ((int) $max) + 1);
}

function latest_extension(string $loanId): ?array
{
    return row('SELECT * FROM loan_extensions WHERE loan_id = ? ORDER BY id DESC LIMIT 1', [$loanId]);
}

route('POST', '/loans', function () {
    $u = need(['Mahasiswa', 'Dosen']);
    $b = body();
    $rules = rules();
    $now = today();

    $wanted = [];
    $wantedUnits = [];
    foreach (is_array($b['items'] ?? null) ? $b['items'] : [] as $i) {
        if (!is_array($i) || !is_string($i['itemId'] ?? null)) continue;
        $wanted[$i['itemId']] = ($wanted[$i['itemId']] ?? 0) + (int) ($i['qty'] ?? 0);
        $codes = is_array($i['unitCodes'] ?? null)
            ? array_values(array_unique(array_filter(array_map('strval', $i['unitCodes']), fn ($x) => $x !== '')))
            : [];
        if ($codes) {
            $wantedUnits[$i['itemId']] = array_values(array_unique(array_merge($wantedUnits[$i['itemId']] ?? [], $codes)));
        }
    }
    if (!$wanted) fail(400, 'Pilih minimal satu barang.');
    $keperluan = str_in($b, 'keperluan', 1000);
    if ($keperluan === '') fail(400, 'Keperluan wajib diisi.');
    $start = $b['start'] ?? '';
    $end = $b['end'] ?? '';
    if (!is_iso_date($start) || !is_iso_date($end)) fail(400, 'Tanggal tidak valid.');
    if ($start < $now || $start > add_days($now, $rules['maxDaysAheadForBooking'])) {
        fail(400, "Tanggal mulai maksimal {$rules['maxDaysAheadForBooking']} hari dari sekarang.");
    }
    if ($end < $start || $end > add_days($start, $rules['maxLoanDurationDays'] - 1)) {
        fail(400, "Durasi maksimal {$rules['maxLoanDurationDays']} hari.");
    }

    return with_lock('pinjamin_stock', function () use ($u, $wanted, $wantedUnits, $keperluan, $start, $end, $rules) {
        $active = array_column(rows('SELECT DISTINCT li.item_id FROM loans l JOIN loan_items li ON li.loan_id = l.id
                                      WHERE l.user_id = ? AND l.status IN (' . in_list(ACTIVE) . ')',
            array_merge([$u['id']], ACTIVE)), 'item_id');
        $types = array_unique(array_merge($active, array_keys($wanted)));
        if (count($types) > $rules['maxActiveItemTypesPerUser']) {
            fail(400, "Maksimal {$rules['maxActiveItemTypesPerUser']} jenis barang aktif.");
        }
        foreach ($wanted as $itemId => $qty) {
            $left = available_range($itemId, $start, $end);
            if ($qty < 1 || $qty > $left) {
                $nama = val('SELECT nama FROM items WHERE id = ?', [$itemId]) ?? $itemId;
                fail(409, "Stok $nama tidak cukup (sisa $left).");
            }
            $codes = $wantedUnits[$itemId] ?? [];
            if ($codes) {
                if (count($codes) !== $qty) {
                    fail(400, 'Jumlah kode unit yang dipilih harus sama dengan jumlah unit yang dipinjam.');
                }
                $validCodes = array_column(rows('SELECT kode_unit FROM item_units WHERE item_id = ?', [$itemId]), 'kode_unit');
                $invalid = array_diff($codes, $validCodes);
                if ($invalid) fail(400, 'Kode unit tidak valid: ' . implode(', ', $invalid));
                $taken = occupied_units_range($itemId, $start, $end);
                $conflict = array_intersect($codes, $taken);
                if ($conflict) {
                    fail(409, 'Unit ' . implode(', ', $conflict) . ' sudah dipesan pada tanggal tersebut.');
                }
            }
        }

        $id = tx(function () use ($u, $wanted, $wantedUnits, $keperluan, $start, $end) {
            $id = next_loan_id();
            q('INSERT INTO loans (id, user_id, start_date, end_date, keperluan, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
                [$id, $u['id'], $start, $end, $keperluan, 'Menunggu', stamp()]);
            foreach ($wanted as $itemId => $qty) {
                $unitCsv = mb_substr(implode(',', $wantedUnits[$itemId] ?? []), 0, 500);
                q('INSERT INTO loan_items (loan_id, item_id, qty, unit_codes) VALUES (?, ?, ?, ?)', [$id, $itemId, $qty, $unitCsv]);
            }
            add_history($id, 'Menunggu', $u['nama']);
            push_notif(['roles' => ['Dosen', 'Admin'], 'kind' => 'booking', 'title' => 'Booking baru masuk',
                'message' => "{$u['nama']} mengajukan $id."]);
            log_activity(['userId' => $u['id'], 'actor' => $u['nama'], 'action' => 'booking_dibuat', 'target' => $id]);
            return $id;
        });
        return ['loan' => fetch_loan($id)];
    });
});

const TRANSITIONS = [
    'Disetujui'  => ['from' => ['Menunggu'], 'roles' => ['Dosen', 'Admin']],
    'Ditolak'    => ['from' => ['Menunggu'], 'roles' => ['Dosen', 'Admin']],
    'Dipinjam'   => ['from' => ['Disetujui'], 'roles' => ['Admin']],
    'Dibatalkan' => ['from' => ['Menunggu', 'Disetujui'], 'roles' => ['Mahasiswa', 'Dosen', 'Admin']],
];

route('POST', '/loans/:id/status', function ($p) {
    $u = need();
    $b = body();
    $status = str_in($b, 'status');
    $note = str_in($b, 'note', 1000);
    $l = loan_or_404($p['id']);
    $t = TRANSITIONS[$status] ?? null;
    if (!$t || !in_array($l['status'], $t['from'], true) || !in_array($u['role'], $t['roles'], true)) {
        fail(400, "Tidak bisa mengubah {$l['status']} → $status.");
    }
    if ($status === 'Dibatalkan' && $u['role'] !== 'Admin' && $l['user_id'] !== $u['id']) fail(403, 'Hanya peminjam yang bisa membatalkan.');
    if ($status === 'Ditolak' && $note === '') fail(400, 'Alasan penolakan wajib diisi.');

    tx(function () use ($u, $l, $status, $note) {
        $approver = in_array($status, ['Disetujui', 'Ditolak'], true) ? $u['nama'] : $l['approver'];
        q('UPDATE loans SET status = ?, note = ?, approver = ? WHERE id = ?',
            [$status, $note !== '' ? $note : $l['note'], $approver, $l['id']]);
        add_history($l['id'], $status, $u['nama'], $note);
        if ($status === 'Disetujui') {
            push_notif(['userId' => $l['user_id'], 'kind' => 'approved', 'title' => 'Booking disetujui',
                'message' => "{$l['id']} disetujui oleh {$u['nama']}."]);
        }
        if ($status === 'Ditolak') {
            push_notif(['userId' => $l['user_id'], 'kind' => 'rejected', 'title' => 'Booking ditolak',
                'message' => "{$l['id']} ditolak: $note"]);
        }
        log_activity(['userId' => $u['id'], 'actor' => $u['nama'], 'action' => "status_$status", 'target' => $l['id']]);
    });
    return ['loan' => fetch_loan($l['id'])];
});

// Peminjam mengonfirmasi pengambilan sendiri dengan foto bukti (Disetujui → Dipinjam).
route('POST', '/loans/:id/pickup', function ($p) {
    $u = need(['Mahasiswa', 'Dosen']);
    $b = body();
    $proof = stored_path(str_in($b, 'proofUrl', 600));
    $prefix = 'uploads/proof/' . preg_replace('/[^A-Za-z0-9_-]/', '', $u['id']) . '-';
    if (strncmp($proof, $prefix, strlen($prefix)) !== 0 || strpos($proof, '..') !== false
        || !is_file(__DIR__ . '/../../' . $proof)) {
        fail(400, 'Foto bukti pengambilan wajib diunggah.');
    }
    $l = loan_or_404($p['id']);
    if ($l['user_id'] !== $u['id']) fail(403, 'Hanya peminjam yang bisa mengonfirmasi pengambilan.');
    if ($l['status'] !== 'Disetujui') fail(400, "Peminjaman berstatus {$l['status']}, tidak bisa diambil.");
    $now = today();
    if ($now < $l['start_date']) fail(400, "Barang baru bisa diambil mulai {$l['start_date']}.");
    if ($now > add_days($l['start_date'], rules()['pickupDeadlineDaysAfterStart'])) fail(400, 'Batas waktu pengambilan sudah lewat.');

    $note = str_in($b, 'note', 300);
    tx(function () use ($u, $l, $proof, $note) {
        q("UPDATE loans SET status = 'Dipinjam', pickup_at = ?, pickup_by = ?, pickup_proof = ?, pickup_note = ? WHERE id = ?",
            [stamp(), $u['nama'], $proof, $note !== '' ? $note : null, $l['id']]);
        add_history($l['id'], 'Dipinjam', $u['nama'], $note !== '' ? "Diambil dengan foto bukti · $note" : 'Diambil dengan foto bukti.');
        push_notif(['roles' => ['Admin'], 'kind' => 'info', 'title' => 'Barang diambil',
            'message' => "{$u['nama']} mengonfirmasi pengambilan {$l['id']} dengan foto bukti."]);
        log_activity(['userId' => $u['id'], 'actor' => $u['nama'], 'action' => 'pengambilan', 'target' => $l['id']]);
    });
    return ['loan' => fetch_loan($l['id'])];
});

route('POST', '/loans/:id/return', function ($p) {
    $u = need(['Admin']);
    $b = body();
    $conds = is_array($b['conds'] ?? null) ? $b['conds'] : [];
    $note = str_in($b, 'note', 1000);
    $l = row('SELECT * FROM loans WHERE id = ?', [$p['id']]);
    if (!$l || !in_array($l['status'], ['Dipinjam', 'Terlambat'], true)) fail(400, 'Peminjaman tidak dalam status dipinjam.');

    tx(function () use ($u, $l, $conds, $note) {
        q("UPDATE loans SET status = 'Dikembalikan', return_note = ? WHERE id = ?", [$note !== '' ? $note : null, $l['id']]);
        foreach (rows('SELECT item_id, qty FROM loan_items WHERE loan_id = ?', [$l['id']]) as $li) {
            $cond = in_array($conds[$li['item_id']] ?? '', KONDISI_KEMBALI, true) ? $conds[$li['item_id']] : 'Baik';
            q('UPDATE loan_items SET kondisi_kembali = ? WHERE loan_id = ? AND item_id = ?', [$cond, $l['id'], $li['item_id']]);
            if ($cond === 'Hilang') {
                q('UPDATE items SET stok_total = GREATEST(0, CAST(stok_total AS SIGNED) - ?) WHERE id = ?', [(int) $li['qty'], $li['item_id']]);
            } elseif ($cond !== 'Baik') {
                q('UPDATE items SET kondisi = ? WHERE id = ?', [$cond, $li['item_id']]);
            }
        }
        add_history($l['id'], 'Dikembalikan', $u['nama'], $note);
        log_activity(['userId' => $u['id'], 'actor' => $u['nama'], 'action' => 'pengembalian', 'target' => $l['id']]);
    });
    return ['loan' => fetch_loan($l['id'])];
});

route('POST', '/loans/:id/extension', function ($p) {
    $u = need();
    $b = body();
    $days = (int) ($b['days'] ?? 0);
    $reason = str_in($b, 'reason', 1000);
    $l = row('SELECT * FROM loans WHERE id = ?', [$p['id']]);
    if (!$l || $l['user_id'] !== $u['id'] || $l['status'] !== 'Dipinjam') fail(400, 'Perpanjangan hanya untuk peminjaman aktif milikmu.');
    if ($days < 1 || $days > 30) fail(400, 'Lama perpanjangan tidak valid.');
    $ext = latest_extension($l['id']);
    if ($ext && $ext['state'] === 'Menunggu') fail(400, 'Masih ada permintaan perpanjangan yang menunggu.');

    return with_lock('pinjamin_stock', function () use ($u, $l, $days, $reason) {
        foreach (rows('SELECT item_id, qty FROM loan_items WHERE loan_id = ?', [$l['id']]) as $li) {
            if (available_range($li['item_id'], add_days($l['end_date'], 1), add_days($l['end_date'], $days), $l['id']) < (int) $li['qty']) {
                fail(409, 'Stok tidak cukup untuk perpanjangan.');
            }
        }
        tx(function () use ($u, $l, $days, $reason) {
            q("INSERT INTO loan_extensions (loan_id, days, reason, state, created_at) VALUES (?, ?, ?, 'Menunggu', ?)",
                [$l['id'], $days, $reason, stamp()]);
            push_notif(['roles' => ['Dosen', 'Admin'], 'kind' => 'booking', 'title' => 'Permintaan perpanjangan',
                'message' => "{$u['nama']} meminta perpanjangan $days hari untuk {$l['id']}."]);
            log_activity(['userId' => $u['id'], 'actor' => $u['nama'], 'action' => 'perpanjangan_diminta', 'target' => $l['id']]);
        });
        return ['loan' => fetch_loan($l['id'])];
    });
});

route('POST', '/loans/:id/extension/decide', function ($p) {
    $u = need(['Dosen', 'Admin']);
    $ok = !empty(body()['ok']);
    $l = loan_or_404($p['id']);
    $ext = latest_extension($l['id']);
    if (!$ext || $ext['state'] !== 'Menunggu') fail(400, 'Tidak ada perpanjangan yang menunggu.');

    tx(function () use ($u, $l, $ext, $ok) {
        $end = $ok ? add_days($l['end_date'], (int) $ext['days']) : $l['end_date'];
        q('UPDATE loans SET end_date = ? WHERE id = ?', [$end, $l['id']]);
        q('UPDATE loan_extensions SET state = ?, decided_by = ?, decided_at = ? WHERE id = ?',
            [$ok ? 'Disetujui' : 'Ditolak', $u['nama'], stamp(), $ext['id']]);
        add_history($l['id'], $l['status'], $u['nama'], $ok ? "Perpanjangan disetujui, kembali $end." : 'Perpanjangan ditolak.');
        push_notif(['userId' => $l['user_id'], 'kind' => $ok ? 'approved' : 'rejected',
            'title' => $ok ? 'Perpanjangan disetujui' : 'Perpanjangan ditolak',
            'message' => "{$l['id']}: " . ($ok ? 'diperpanjang' : 'ditolak') . " oleh {$u['nama']}."]);
        log_activity(['userId' => $u['id'], 'actor' => $u['nama'],
            'action' => $ok ? 'perpanjangan_disetujui' : 'perpanjangan_ditolak', 'target' => $l['id']]);
    });
    return ['loan' => fetch_loan($l['id'])];
});
