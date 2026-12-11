<?php
// ---------- Tolong.in: tiket bantuan ke Admin ----------

/** Tiket + cek akses (pemilik atau Admin). */
function ticket_or_fail(array $u, string $id): array
{
    $t = row('SELECT * FROM chats WHERE id = ?', [$id]);
    if (!$t) fail(404, 'Tiket tidak ditemukan.');
    if ($u['role'] !== 'Admin' && $t['user_id'] !== $u['id']) fail(403, 'Kamu tidak punya akses ke tiket ini.');
    return $t;
}

function add_message(string $chatId, array $u, string $text, string $at): void
{
    $mid = uid('m');
    q('INSERT INTO chat_messages (id, chat_id, user_id, by_name, role, text, at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [$mid, $chatId, $u['id'], $u['nama'], $u['role'], $text, $at]);
    q('INSERT INTO chat_message_reads (message_id, user_id) VALUES (?, ?)', [$mid, $u['id']]);
}

route('POST', '/chats', function () {
    $u = need(['Mahasiswa', 'Dosen']);
    $b = body();
    $subject = str_in($b, 'subject', 150);
    $message = str_in($b, 'message', 4000);
    if (mb_strlen($subject) < 3) fail(400, 'Subjek minimal 3 karakter.');
    if (mb_strlen($message) < 3) fail(400, 'Pesan minimal 3 karakter.');
    $id = uid('tk');
    tx(function () use ($u, $id, $subject, $message) {
        $now = stamp();
        q("INSERT INTO chats (id, user_id, subject, status, at, updated_at) VALUES (?, ?, ?, 'Terbuka', ?, ?)",
            [$id, $u['id'], $subject, $now, $now]);
        add_message($id, $u, $message, $now);
        push_notif(['roles' => ['Admin'], 'kind' => 'info', 'title' => 'Tiket Tolong.in baru', 'message' => "{$u['nama']}: $subject"]);
        log_activity(['userId' => $u['id'], 'actor' => $u['nama'], 'action' => 'tiket_dibuat', 'target' => $id, 'detail' => $subject]);
    });
    return ['ticket' => fetch_chats($u, $id)[0] ?? null];
});

route('POST', '/chats/:id/messages', function ($p) {
    $u = need();
    $text = str_in(body(), 'text', 4000);
    if ($text === '') fail(400, 'Pesan tidak boleh kosong.');
    $t = ticket_or_fail($u, $p['id']);
    tx(function () use ($u, $t, $text) {
        $now = stamp();
        add_message($t['id'], $u, $text, $now);
        q('UPDATE chats SET updated_at = ? WHERE id = ?', [$now, $t['id']]);
        $isAdmin = $u['role'] === 'Admin';
        push_notif(($isAdmin ? ['userId' => $t['user_id']] : ['roles' => ['Admin']]) + [
            'kind' => 'info',
            'title' => $isAdmin ? 'Balasan Tolong.in' : 'Pesan Tolong.in baru',
            'message' => "{$u['nama']}: " . mb_substr($text, 0, 60),
        ]);
        log_activity(['userId' => $u['id'], 'actor' => $u['nama'], 'action' => 'tiket_dibalas', 'target' => $t['id'],
            'detail' => mb_substr($text, 0, 80)]);
    });
    return ['ticket' => fetch_chats($u, $t['id'])[0] ?? null];
});

route('POST', '/chats/:id/status', function ($p) {
    $u = need();
    $status = str_in(body(), 'status');
    if (!in_array($status, ['Terbuka', 'Selesai'], true)) fail(400, 'Status tiket tidak valid.');
    $t = ticket_or_fail($u, $p['id']);
    tx(function () use ($u, $t, $status) {
        $done = $status === 'Selesai';
        q('UPDATE chats SET status = ?, updated_at = ?, closed_at = ?, closed_by = ? WHERE id = ?',
            [$status, stamp(), $done ? stamp() : null, $done ? $u['nama'] : null, $t['id']]);
        push_notif(($u['role'] === 'Admin' ? ['userId' => $t['user_id']] : ['roles' => ['Admin']]) + [
            'kind' => 'info', 'title' => $done ? 'Tiket ditutup' : 'Tiket dibuka kembali', 'message' => $t['subject'],
        ]);
        log_activity(['userId' => $u['id'], 'actor' => $u['nama'], 'action' => $done ? 'tiket_ditutup' : 'tiket_dibuka',
            'target' => $t['id'], 'detail' => $t['subject']]);
    });
    return ['ticket' => fetch_chats($u, $t['id'])[0] ?? null];
});

route('DELETE', '/chats/:id', function ($p) {
    $u = need();
    $t = ticket_or_fail($u, $p['id']);
    tx(function () use ($u, $t) {
        q('DELETE FROM chats WHERE id = ?', [$t['id']]);
        log_activity(['userId' => $u['id'], 'actor' => $u['nama'], 'action' => 'tiket_dihapus', 'target' => $t['id'], 'detail' => $t['subject']]);
    });
    return ['ok' => true];
});

// Tandai pesan di tiket tertentu sudah dibaca (menerima `ids` atau `ticketIds`).
route('POST', '/chats/read', function () {
    $u = need();
    $b = body();
    $ids = $b['ids'] ?? ($b['ticketIds'] ?? []);
    $ids = is_array($ids) ? array_values(array_filter($ids, 'is_string')) : [];
    if (!$ids) return ['ok' => true];
    $sql = 'INSERT IGNORE INTO chat_message_reads (message_id, user_id)
            SELECT m.id, ? FROM chat_messages m JOIN chats c ON c.id = m.chat_id
             WHERE m.chat_id IN (' . in_list($ids) . ') AND (m.user_id IS NULL OR m.user_id <> ?)';
    $params = array_merge([$u['id']], $ids, [$u['id']]);
    if ($u['role'] !== 'Admin') {
        $sql .= ' AND c.user_id = ?';
        $params[] = $u['id'];
    }
    q($sql, $params);
    return ['ok' => true];
});
