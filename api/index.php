<?php
/**
 * Vercel PHP Front-Controller Router for SLiMS 9 (Bulian)
 *
 * Routes HTTP requests safely to the target SLiMS PHP entry file while
 * preserving SCRIPT_NAME/PHP_SELF/working directory for relative includes.
 */

$projectRoot = realpath(__DIR__ . '/..');
if ($projectRoot === false) {
    http_response_code(500);
    echo 'Application root not found.';
    exit;
}

// Reconstruct requested path safely
$requestUri = $_SERVER['REQUEST_URI'] ?? '/';
$parsedPath = parse_url($requestUri, PHP_URL_PATH) ?: '/';
if (isset($_GET['__route'])) {
    $routePath = '/' . ltrim((string) $_GET['__route'], '/');
    unset($_GET['__route']);
    // Rebuild QUERY_STRING without internal __route parameter
    if (!empty($_GET)) {
        $_SERVER['QUERY_STRING'] = http_build_query($_GET);
    } else {
        $_SERVER['QUERY_STRING'] = '';
    }
    $parsedPath = $routePath;
}

// Decode and normalize path
$decodedPath = rawurldecode($parsedPath);
$decodedPath = str_replace('\\', '/', $decodedPath);
$decodedPath = '/' . ltrim(preg_replace('#/+#', '/', $decodedPath), '/');

// Block path traversal & sensitive paths
if (
    str_contains($decodedPath, '..') ||
    preg_match('#^/(\.git|\.env|config/|Database perpus/|backup_logo_lama/|vendor/|composer\.(json|lock))#i', $decodedPath) ||
    preg_match('#\.(sql|inc\.php|log|sh|bak|ini)$#i', $decodedPath)
) {
    http_response_code(403);
    header('Content-Type: text/plain; charset=UTF-8');
    echo '403 Forbidden';
    exit;
}

// Health check endpoint
if ($decodedPath === '/health.php' || $decodedPath === '/api/health.php') {
    require __DIR__ . '/health.php';
    exit;
}

// Resolve target file inside project root
$relative = ltrim($decodedPath, '/');
$candidate = $relative === '' ? $projectRoot . '/index.php' : $projectRoot . '/' . $relative;

// Redirect directory requests without trailing slash (e.g. /admin -> /admin/)
if (is_dir($candidate) && !str_ends_with($decodedPath, '/')) {
    $qs = !empty($_SERVER['QUERY_STRING']) ? '?' . $_SERVER['QUERY_STRING'] : '';
    header('Location: ' . $decodedPath . '/' . $qs, true, 301);
    exit;
}

if (is_dir($candidate)) {
    $candidate = rtrim($candidate, '/') . '/index.php';
    $decodedPath = rtrim($decodedPath, '/') . '/index.php';
}

$targetFile = realpath($candidate);
if (
    $targetFile === false ||
    !str_starts_with($targetFile, $projectRoot . DIRECTORY_SEPARATOR) ||
    !is_file($targetFile)
) {
    http_response_code(404);
    header('Content-Type: text/html; charset=UTF-8');
    echo '<!doctype html><html lang="id"><head><meta charset="utf-8"><title>404 - Tidak Ditemukan</title></head><body><h1>404 Halaman Tidak Ditemukan</h1><p><a href="/">Kembali ke Beranda</a></p></body></html>';
    exit;
}

// Serve static file if Vercel somehow forwarded it to the PHP router
$ext = strtolower(pathinfo($targetFile, PATHINFO_EXTENSION));
if ($ext !== 'php') {
    $mimeMap = [
        'css' => 'text/css; charset=UTF-8',
        'js' => 'application/javascript; charset=UTF-8',
        'json' => 'application/json; charset=UTF-8',
        'png' => 'image/png',
        'jpg' => 'image/jpeg',
        'jpeg' => 'image/jpeg',
        'gif' => 'image/gif',
        'svg' => 'image/svg+xml',
        'ico' => 'image/x-icon',
        'webp' => 'image/webp',
        'woff' => 'font/woff',
        'woff2' => 'font/woff2',
        'ttf' => 'font/ttf',
        'eot' => 'application/vnd.ms-fontobject',
        'pdf' => 'application/pdf',
        'xml' => 'application/xml; charset=UTF-8',
        'xsl' => 'application/xslt+xml; charset=UTF-8',
        'txt' => 'text/plain; charset=UTF-8',
        'html' => 'text/html; charset=UTF-8',
    ];
    header('Content-Type: ' . ($mimeMap[$ext] ?? 'application/octet-stream'));
    header('Content-Length: ' . filesize($targetFile));
    readfile($targetFile);
    exit;
}

// Normalize CGI/server variables so SLiMS computes SWB/AWB correctly
$isHttps = (
    (isset($_SERVER['HTTP_X_FORWARDED_PROTO']) && $_SERVER['HTTP_X_FORWARDED_PROTO'] === 'https') ||
    (isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ||
    getenv('VERCEL') === '1'
);
if ($isHttps) {
    $_SERVER['HTTPS'] = 'on';
    $_SERVER['REQUEST_SCHEME'] = 'https';
    $_SERVER['SERVER_PORT'] = 443;
}
if (!empty($_SERVER['HTTP_HOST'])) {
    $_SERVER['SERVER_NAME'] = explode(':', $_SERVER['HTTP_HOST'])[0];
}

$_SERVER['DOCUMENT_ROOT'] = $projectRoot;
$_SERVER['SCRIPT_FILENAME'] = $targetFile;
$_SERVER['SCRIPT_NAME'] = $decodedPath;
$_SERVER['PHP_SELF'] = $decodedPath;

// Switch working directory to target file's directory (required for SLiMS relative includes)
chdir(dirname($targetFile));
require $targetFile;
