<?php
// Visitor counter behind js/counter.js. GET returns {"count": n}; POST adds one first.
// Plesk only: Cloudflare can't run PHP, and there the footer keeps the counter hidden.
header('Content-Type: application/json');
header('Cache-Control: no-store');

// Kept above httpdocs so a deploy never touches it. If the host doesn't let PHP
// write there, fall back to a dotfile that Apache refuses to serve (.ht*).
$file = @fopen(dirname(__DIR__) . '/visitor-count.txt', 'c+') ?: @fopen(__DIR__ . '/.ht-visitor-count', 'c+');
if (!$file || !flock($file, LOCK_EX)) {
    http_response_code(500);
    exit('{}');
}
$count = (int) stream_get_contents($file);
$sameSite = ($_SERVER['HTTP_SEC_FETCH_SITE'] ?? 'same-origin') === 'same-origin';
if ($_SERVER['REQUEST_METHOD'] === 'POST' && $sameSite) {
    $count++;
    // The number never gets shorter, so overwriting in place needs no truncate
    // and the file is never empty, even if the process dies here.
    rewind($file);
    fwrite($file, (string) $count);
}
fclose($file);
echo json_encode(['count' => $count]);
