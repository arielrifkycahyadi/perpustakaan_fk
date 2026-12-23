<?php
/**
 * Health check endpoint for monitoring server, PHP memory, storage, and DB connectivity.
 * Does NOT expose credentials, PII, or internal stack traces.
 */

header('Content-Type: application/json; charset=UTF-8');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('Pragma: no-cache');
header('Expires: Thu, 01 Jan 1970 00:00:00 GMT');

$rootDir = realpath(__DIR__ . '/..');
$dbConfigFile = $rootDir . '/config/database.php';

$result = [
    'status' => 'ok',
    'timestamp' => gmdate('c'),
    'environment' => (getenv('APP_ENV') ?: ($_ENV['APP_ENV'] ?? 'production')),
    'php' => [
        'version' => PHP_VERSION,
        'memory_usage_mb' => round(memory_get_usage(true) / 1048576, 2),
        'memory_peak_mb' => round(memory_get_peak_usage(true) / 1048576, 2),
        'memory_limit' => ini_get('memory_limit'),
    ],
    'extensions' => [
        'mysqli' => extension_loaded('mysqli'),
        'pdo_mysql' => extension_loaded('pdo_mysql'),
        'gd' => extension_loaded('gd'),
        'gettext' => extension_loaded('gettext'),
        'mbstring' => extension_loaded('mbstring'),
    ],
    'storage' => [],
    'database' => [
        'config_readable' => is_file($dbConfigFile),
        'connected' => false,
        'latency_ms' => null,
        'required_tables' => [],
        'row_counts' => [],
    ],
];

$diskFree = @disk_free_space($rootDir ?: '/');
$diskTotal = @disk_total_space($rootDir ?: '/');
if ($diskFree !== false && $diskTotal !== false && $diskTotal > 0) {
    $result['storage'] = [
        'free_mb' => round($diskFree / 1048576, 2),
        'total_mb' => round($diskTotal / 1048576, 2),
        'used_percent' => round((($diskTotal - $diskFree) / $diskTotal) * 100, 1),
    ];
}

if (!$result['database']['config_readable']) {
    $result['status'] = 'degraded';
    $result['database']['error'] = 'Database config file not found';
    http_response_code(503);
    echo json_encode($result, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES);
    exit;
}

$dbConfig = require $dbConfigFile;
$profileName = $dbConfig['default_profile'] ?? 'SLiMS';
$node = $dbConfig['nodes'][$profileName] ?? null;

if (!$node || empty($node['host']) || empty($node['database'])) {
    $result['status'] = 'degraded';
    $result['database']['error'] = 'Database profile incomplete';
    http_response_code(503);
    echo json_encode($result, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES);
    exit;
}

mysqli_report(MYSQLI_REPORT_OFF);
$start = microtime(true);
$conn = mysqli_init();
$conn->options(MYSQLI_OPT_CONNECT_TIMEOUT, 5);

$flags = 0;
if (!empty($node['ssl'])) {
    $flags = MYSQLI_CLIENT_SSL;
    if (!empty($node['ssl_ca']) && file_exists($node['ssl_ca'])) {
        $conn->ssl_set(null, null, $node['ssl_ca'], null, null);
    }
}

$connected = @$conn->real_connect(
    $node['host'],
    $node['username'],
    $node['password'],
    $node['database'],
    (int) ($node['port'] ?? 3306),
    null,
    $flags
);

if (!$connected) {
    $result['status'] = 'degraded';
    $result['database']['latency_ms'] = round((microtime(true) - $start) * 1000, 2);
    $result['database']['error'] = 'Connection failed (code ' . $conn->connect_errno . ')';
    http_response_code(503);
    echo json_encode($result, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES);
    exit;
}

$conn->query('SELECT 1');
$result['database']['connected'] = true;
$result['database']['latency_ms'] = round((microtime(true) - $start) * 1000, 2);

$requiredTables = ['user', 'user_group', 'biblio', 'item', 'member', 'setting'];
foreach ($requiredTables as $table) {
    $res = @$conn->query("SELECT COUNT(*) AS cnt FROM `{$table}`");
    if ($res) {
        $row = $res->fetch_assoc();
        $result['database']['required_tables'][$table] = true;
        $result['database']['row_counts'][$table] = (int) ($row['cnt'] ?? 0);
        $res->free();
    } else {
        $result['database']['required_tables'][$table] = false;
        $result['status'] = 'degraded';
    }
}

$sizeRes = @$conn->query(
    "SELECT ROUND(SUM(data_length + index_length) / 1048576, 2) AS size_mb
     FROM information_schema.tables
     WHERE table_schema = DATABASE()"
);
if ($sizeRes && ($sizeRow = $sizeRes->fetch_assoc())) {
    $result['database']['size_mb'] = (float) ($sizeRow['size_mb'] ?? 0);
    $sizeRes->free();
}

$conn->close();

http_response_code($result['status'] === 'ok' ? 200 : 503);
echo json_encode($result, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES);
