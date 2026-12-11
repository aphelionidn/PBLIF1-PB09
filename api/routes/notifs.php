<?php
// ---------- Notifikasi: tandai dibaca ----------

// ids = daftar id, atau kosong/null untuk menandai semua notifikasi milik user.
route('POST', '/notifs/read', function () {
    $u = need();
    $ids = body()['ids'] ?? null;
    $ids = is_array($ids) ? array_values(array_filter($ids, 'is_string')) : [];
    $sql = 'INSERT IGNORE INTO notification_reads (notification_id, user_id)
            SELECT n.id, ? FROM notifications n WHERE (n.user_id = ? OR FIND_IN_SET(?, n.roles))';
    $params = [$u['id'], $u['id'], $u['role']];
    if ($ids) {
        $sql .= ' AND n.id IN (' . in_list($ids) . ')';
        $params = array_merge($params, $ids);
    }
    q($sql, $params);
    return ['ok' => true];
});
