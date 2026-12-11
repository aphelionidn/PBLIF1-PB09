<?php
// ---------- Admin: log aktivitas, notifikasi global, ekspor data ----------

function activity_json(array $a): array
{
    return without_nulls([
        'id' => 'a' . $a['id'], 'at' => iso($a['at']), 'userId' => $a['user_id'], 'actor' => $a['actor'],
        'action' => $a['action'], 'detail' => $a['detail'], 'target' => $a['target'],
    ]);
}

route('GET', '/admin/activity', function () {
    need(['Admin']);
    return ['activity' => array_map('activity_json', rows('SELECT * FROM activity_log ORDER BY at DESC, id DESC LIMIT 2000'))];
});

function broadcasts_json(array $me): array
{
    $list = rows('SELECT * FROM broadcasts ORDER BY at DESC, id DESC');
    if (!$list) return [];
    $ids = array_column($list, 'id');
    $recipients = [];
    $readBy = [];
    foreach (rows('SELECT n.broadcast_id, n.user_id,
                          EXISTS(SELECT 1 FROM notification_reads r WHERE r.notification_id = n.id AND r.user_id = n.user_id) AS is_read
                     FROM notifications n WHERE n.broadcast_id IN (' . in_list($ids) . ')', $ids) as $n) {
        $recipients[$n['broadcast_id']][] = $n['user_id'];
        if ($n['is_read']) $readBy[$n['broadcast_id']][] = $n['user_id'];
    }
    return array_map(fn ($b) => [
        'id'           => $b['id'],
        'type'         => $b['type'],
        'title'        => $b['title'],
        'message'      => $b['message'],
        'audience'     => $b['audience'],
        'recipientIds' => $recipients[$b['id']] ?? [],
        'recipients'   => count($recipients[$b['id']] ?? []),
        'readBy'       => $readBy[$b['id']] ?? [],
        'read'         => count($readBy[$b['id']] ?? []),
        'at'           => iso($b['at']),
        'by'           => $b['by_name'],
        'byId'         => $b['by_id'],
        'canDelete'    => $b['by_id'] === $me['id'],
    ], $list);
}

route('POST', '/admin/notifs', function () {
    $me = need(['Admin']);
    $b = body();
    $type = str_in($b, 'type');
    $title = str_in($b, 'title', 150);
    $message = str_in($b, 'message', 4000);
    $audience = str_in($b, 'audience') ?: 'semua';
    if (!in_array($type, ['Peringatan', 'Pesan', 'Info'], true)) fail(400, 'Tipe notifikasi tidak valid.');
    if (mb_strlen($title) < 3) fail(400, 'Judul minimal 3 karakter.');
    if (mb_strlen($message) < 3) fail(400, 'Pesan minimal 3 karakter.');

    $ids = is_array($b['recipientIds'] ?? null) ? array_values(array_filter($b['recipientIds'], 'is_string')) : [];
    if ($ids) {
        $targets = array_column(rows('SELECT id FROM users WHERE id IN (' . in_list($ids) . ')', $ids), 'id');
    } elseif ($audience === 'semua') {
        $targets = array_column(rows('SELECT id FROM users WHERE aktif = 1'), 'id');
    } else {
        $targets = array_column(rows('SELECT id FROM users WHERE aktif = 1 AND role = ?', [$audience]), 'id');
    }
    if (!$targets) fail(400, 'Tidak ada penerima untuk audiens tersebut.');

    $bcId = uid('bc-');
    tx(function () use ($me, $bcId, $type, $title, $message, $audience, $targets) {
        q('INSERT INTO broadcasts (id, type, title, message, audience, by_id, by_name, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            [$bcId, $type, $title, $message, mb_substr($audience, 0, 20), $me['id'], $me['nama'], stamp()]);
        foreach ($targets as $uid) {
            push_notif(['userId' => $uid, 'kind' => $type === 'Peringatan' ? 'warning' : 'info', 'title' => $title,
                'message' => $message, 'broadcastId' => $bcId, 'notifType' => $type]);
        }
        log_activity(['userId' => $me['id'], 'actor' => $me['nama'], 'action' => 'notifikasi_global',
            'detail' => "$type → " . count($targets) . ' penerima']);
    });
    foreach (broadcasts_json($me) as $bc) {
        if ($bc['id'] === $bcId) return ['broadcast' => $bc];
    }
    return ['ok' => true];
});

route('GET', '/admin/notifs', function () {
    $me = need(['Admin']);
    return ['broadcasts' => broadcasts_json($me)];
});

route('DELETE', '/admin/notifs/:id', function ($p) {
    $me = need(['Admin']);
    $bc = row('SELECT * FROM broadcasts WHERE id = ?', [$p['id']]);
    if (!$bc) fail(404, 'Notifikasi tidak ditemukan.');
    if ($bc['by_id'] !== $me['id']) fail(403, 'Hanya admin yang mengirim notifikasi ini yang bisa menghapusnya.');
    tx(function () use ($me, $bc) {
        q('DELETE FROM broadcasts WHERE id = ?', [$bc['id']]); // notifikasinya ikut terhapus (CASCADE)
        log_activity(['userId' => $me['id'], 'actor' => $me['nama'], 'action' => 'notifikasi_dihapus',
            'target' => $bc['id'], 'detail' => $bc['title']]);
    });
    return ['ok' => true];
});

// Ekspor seluruh data (cadangan cepat dalam format JSON).
route('GET', '/admin/dump', function () {
    $me = need(['Admin']);
    return [
        'users'        => array_map('public_user', rows('SELECT * FROM users ORDER BY created_at, id')),
        'items'        => all_items(),
        'categories'   => category_names(),
        'categoryMeta' => (object) category_meta(),
        'loans'        => fetch_loans(),
        'rules'        => rules(),
        'activity'     => array_map('activity_json', rows('SELECT * FROM activity_log ORDER BY at DESC, id DESC')),
        'chats'        => fetch_chats($me),
        'broadcasts'   => broadcasts_json($me),
    ];
});
