<?php

$baseUrl = getenv('APP_BASEURL');
if ($baseUrl === false) {
    $baseUrl = $_ENV['APP_BASEURL'] ?? '';
}

$isHttpsProxy = (isset($_SERVER['HTTP_X_FORWARDED_PROTO']) && $_SERVER['HTTP_X_FORWARDED_PROTO'] === 'https');
$isVercel = (getenv('VERCEL') === '1' || getenv('VERCEL') === 'true');
$forceHttpsEnv = filter_var(getenv('FORCE_HTTPS') ?: ($_ENV['FORCE_HTTPS'] ?? 'false'), FILTER_VALIDATE_BOOLEAN);

return [
    /**
     * Configure base path of SLiMS (leave empty for domain root).
     */
    'base' => rtrim((string) $baseUrl, '/'),

    /**
     * Force HTTPS schema behind reverse proxy / Vercel.
     */
    'force_https' => ($forceHttpsEnv || $isVercel || $isHttpsProxy)
];
