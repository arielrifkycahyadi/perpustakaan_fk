<?php

$envGet = static function (array $keys, $default = '') {
    foreach ($keys as $key) {
        $val = getenv($key);
        if ($val !== false && $val !== '') {
            return $val;
        }
        if (isset($_ENV[$key]) && $_ENV[$key] !== '') {
            return $_ENV[$key];
        }
    }
    return $default;
};

$sslEnabled = filter_var($envGet(['DB_SSL', 'MYSQL_SSL'], 'false'), FILTER_VALIDATE_BOOLEAN);
$sslCa = $envGet(['DB_SSL_CA', 'MYSQL_SSL_CA'], '');

return [
    /**
     * Default database node profile
     */
    'default_profile' => 'SLiMS',

    /**
     * SLiMS as Service, One SLiMS for many library
     * ----------------------------------------------------
     *
     * Switching database node access based on rule,
     * such as domain, ip, port etc
     *
     * How to :
     * 1. make file with name database_proxy.php in config/
     * 2. make your own rule in that file.
     * 3. change this value to true
     */
    'proxy' => false,

    /**
     * Nodes profile
     * Reads from environment variables on cloud hosting (Vercel/Railway/etc.)
     * and falls back to local XAMPP/Laragon defaults when unset.
     */
    'nodes' => [
        'SLiMS' => [
            'host' => $envGet(['DB_HOST', 'MYSQLHOST', 'MYSQL_HOST'], 'localhost'),
            'database' => $envGet(['DB_NAME', 'DB_DATABASE', 'MYSQLDATABASE', 'MYSQL_DATABASE'], 'perpustakaan_fk'),
            'port' => (int) $envGet(['DB_PORT', 'MYSQLPORT', 'MYSQL_PORT'], 3306),
            'username' => $envGet(['DB_USER', 'DB_USERNAME', 'MYSQLUSER', 'MYSQL_USER'], 'root'),
            'password' => $envGet(['DB_PASSWORD', 'DB_PASS', 'MYSQLPASSWORD', 'MYSQL_PASSWORD'], ''),
            'ssl' => $sslEnabled,
            'ssl_ca' => $sslCa,
            'options' => [
                'storage_engine' => $envGet(['DB_STORAGE_ENGINE'], 'MyISAM')
            ]
        ]
    ]
];
