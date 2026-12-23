<?php
/**
 * Database-backed PHP session driver for SLiMS 9 (serverless / multi-instance safe).
 * Automatically creates the `php_sessions` table if it does not yet exist.
 */

namespace SLiMS\Session\Driver;

use PDO;
use SessionHandlerInterface;
use SLiMS\DB;

class Database extends Contract implements SessionHandlerInterface
{
    private ?PDO $pdo = null;
    private bool $tableReady = false;
    private string $table = 'php_sessions';

    private function getConnection(): ?PDO
    {
        if ($this->pdo === null) {
            try {
                $conn = DB::getInstance('pdo');
                if ($conn instanceof PDO) {
                    $this->pdo = $conn;
                }
            } catch (\Throwable $e) {
                error_log('Session DB connection failed: ' . $e->getMessage());
                return null;
            }
        }

        if ($this->pdo && !$this->tableReady) {
            try {
                $this->pdo->exec(
                    "CREATE TABLE IF NOT EXISTS `{$this->table}` (
                        `id` VARCHAR(128) NOT NULL PRIMARY KEY,
                        `data` MEDIUMBLOB NOT NULL,
                        `timestamp` INT UNSIGNED NOT NULL,
                        INDEX `idx_php_sessions_timestamp` (`timestamp`)
                    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4"
                );
                $this->tableReady = true;
            } catch (\Throwable $e) {
                error_log('Session table init failed: ' . $e->getMessage());
            }
        }

        return $this->pdo;
    }

    private function isHttps(): bool
    {
        return (
            (isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ||
            (isset($_SERVER['HTTP_X_FORWARDED_PROTO']) && $_SERVER['HTTP_X_FORWARDED_PROTO'] === 'https') ||
            getenv('VERCEL') === '1'
        );
    }

    private function configureCookie(string $name, int $lifetime, string $path): void
    {
        if (session_status() === PHP_SESSION_ACTIVE) {
            return;
        }
        @ini_set('session.use_cookies', '1');
        @ini_set('session.use_only_cookies', '1');
        @ini_set('session.use_strict_mode', '1');
        @session_cache_limiter('nocache');
        @session_set_save_handler($this, true);
        @session_name($name);
        @session_set_cookie_params([
            'lifetime' => $lifetime,
            'path' => $path,
            'domain' => '',
            'secure' => $this->isHttps(),
            'httponly' => true,
            'samesite' => 'Lax',
        ]);
    }

    public function admin()
    {
        $this->configureCookie(COOKIES_NAME, 86400, SWB . 'admin/');
    }

    public function memberArea()
    {
        $this->configureCookie(MEMBER_COOKIES_NAME, 43200, SWB);
    }

    public function open(string $path, string $name): bool
    {
        return $this->getConnection() !== null;
    }

    public function close(): bool
    {
        return true;
    }

    public function read(string $id): string|false
    {
        $pdo = $this->getConnection();
        if (!$pdo) {
            return '';
        }
        try {
            $stmt = $pdo->prepare("SELECT `data` FROM `{$this->table}` WHERE `id` = :id LIMIT 1");
            $stmt->execute([':id' => $id]);
            $row = $stmt->fetch(PDO::FETCH_ASSOC);
            return $row ? (string) $row['data'] : '';
        } catch (\Throwable $e) {
            error_log('Session read failed: ' . $e->getMessage());
            return '';
        }
    }

    public function write(string $id, string $data): bool
    {
        $pdo = $this->getConnection();
        if (!$pdo) {
            return false;
        }
        try {
            $stmt = $pdo->prepare(
                "INSERT INTO `{$this->table}` (`id`, `data`, `timestamp`)
                 VALUES (:id, :data, :ts)
                 ON DUPLICATE KEY UPDATE `data` = VALUES(`data`), `timestamp` = VALUES(`timestamp`)"
            );
            return $stmt->execute([
                ':id' => $id,
                ':data' => $data,
                ':ts' => time(),
            ]);
        } catch (\Throwable $e) {
            error_log('Session write failed: ' . $e->getMessage());
            return false;
        }
    }

    public function destroy(string $id): bool
    {
        $pdo = $this->getConnection();
        if (!$pdo) {
            return false;
        }
        try {
            $stmt = $pdo->prepare("DELETE FROM `{$this->table}` WHERE `id` = :id");
            return $stmt->execute([':id' => $id]);
        } catch (\Throwable $e) {
            error_log('Session destroy failed: ' . $e->getMessage());
            return false;
        }
    }

    public function gc(int $max_lifetime): int|false
    {
        $pdo = $this->getConnection();
        if (!$pdo) {
            return false;
        }
        try {
            $stmt = $pdo->prepare("DELETE FROM `{$this->table}` WHERE `timestamp` < :cutoff");
            $stmt->execute([':cutoff' => time() - $max_lifetime]);
            return $stmt->rowCount();
        } catch (\Throwable $e) {
            error_log('Session gc failed: ' . $e->getMessage());
            return false;
        }
    }
}
