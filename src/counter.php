<?php
// Visitor counter behind js/counter.js. GET returns the figures; POST adds a visit first.
// Plesk only: Cloudflare can't run PHP, and there the footer keeps the counter hidden.
date_default_timezone_set('Asia/Bangkok');
header('Content-Type: application/json');
header('Cache-Control: no-store');

function fail(): never {
    http_response_code(500);
    exit('{}');
}

// Kept above httpdocs so a deploy never touches it. If the host doesn't let PHP
// write there, fall back to a dotfile that Apache refuses to serve (.ht*).
$file = @fopen(dirname(__DIR__) . '/visitor-count.json', 'c+') ?: @fopen(__DIR__ . '/.ht-visitor-count', 'c+');
if (!$file || !flock($file, LOCK_EX)) fail();

$today = date('Y-m-d');
$raw = stream_get_contents($file);
$data = trim($raw) === '' ? ['since' => $today, 'total' => 0, 'days' => []] : json_decode($raw, true);
// A typo made while editing the file by hand must not wipe the totals.
if (!isset($data['since'], $data['total'], $data['days'])) fail();

$sameSite = ($_SERVER['HTTP_SEC_FETCH_SITE'] ?? 'same-origin') === 'same-origin';
if ($_SERVER['REQUEST_METHOD'] === 'POST' && $sameSite) {
    $data['total']++;
    $data['days'][$today] = ($data['days'][$today] ?? 0) + 1;
    // Only this week and this month are ever added up.
    $oldest = date('Y-m-d', strtotime('-40 days'));
    $data['days'] = array_filter($data['days'], fn($day) => $day >= $oldest, ARRAY_FILTER_USE_KEY);
    $json = json_encode($data, JSON_PRETTY_PRINT);
    rewind($file);
    fwrite($file, $json);
    ftruncate($file, strlen($json));
}
fclose($file);

$from = fn($first) => array_sum(array_filter($data['days'], fn($day) => $day >= $first, ARRAY_FILTER_USE_KEY));
echo json_encode([
    'since' => $data['since'],
    'today' => $from($today),
    'week' => $from(date('Y-m-d', strtotime('monday this week'))),
    'month' => $from(date('Y-m-01')),
    'total' => $data['total'],
]);
