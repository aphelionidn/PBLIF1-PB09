<?php
// ---------- Foto: disimpan sebagai file di folder uploads/, database hanya menyimpan path-nya ----------

route('POST', '/photos', function () {
    $u = need();
    $b = body();
    $kind = in_array($b['kind'] ?? '', ['item', 'proof'], true) ? $b['kind'] : 'avatar';
    if ($kind === 'item' && $u['role'] !== 'Admin') fail(403, 'Hanya Admin yang bisa mengunggah foto barang.');

    if (!preg_match('#^data:(image/(png|jpe?g|webp));base64,([A-Za-z0-9+/=]+)$#', (string) ($b['dataUrl'] ?? ''), $m)) {
        fail(400, 'Format gambar tidak didukung (PNG/JPEG/WebP).');
    }
    // Bukti pengambilan hanya menerima foto kamera/galeri biasa (JPG/JPEG/PNG).
    if ($kind === 'proof' && $m[2] === 'webp') fail(400, 'Bukti pengambilan harus berformat JPG, JPEG, atau PNG.');

    $bytes = base64_decode($m[3], true);
    if ($bytes === false) fail(400, 'Data gambar rusak.');
    if (strlen($bytes) < 64) fail(400, 'Gambar terlalu kecil.');
    if (strlen($bytes) > config()['upload_max_bytes']) fail(400, 'Ukuran gambar maksimal 3 MB.');

    // Pastikan isinya benar-benar gambar sesuai tipe yang diklaim.
    $info = @getimagesizefromstring($bytes);
    $mime = $m[1] === 'image/jpg' ? 'image/jpeg' : $m[1];
    if (!$info || $info['mime'] !== $mime) fail(400, 'File bukan gambar yang valid.');

    $ext = $mime === 'image/png' ? 'png' : ($mime === 'image/webp' ? 'webp' : 'jpg');
    $dir = __DIR__ . '/../../uploads/' . $kind;
    if (!is_dir($dir) && !@mkdir($dir, 0775, true)) fail(500, 'Gagal menyiapkan folder uploads/. Periksa izin folder.');

    $safeId = preg_replace('/[^A-Za-z0-9_-]/', '', $u['id']);
    $name = $safeId . '-' . base_convert((string) time(), 10, 36) . bin2hex(random_bytes(3)) . '.' . $ext;
    if (file_put_contents("$dir/$name", $bytes) === false) fail(500, 'Gagal menyimpan foto.');

    log_activity(['userId' => $u['id'], 'actor' => $u['nama'], 'action' => 'foto_diunggah',
        'detail' => $kind === 'item' ? 'Foto barang' : ($kind === 'proof' ? 'Bukti pengambilan' : 'Foto profil')]);
    return ['url' => public_url("uploads/$kind/$name")];
});
