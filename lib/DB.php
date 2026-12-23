<?php
/**
 * @Created by          : Waris Agung Widodo (ido.alit@gmail.com)
 * @Date                : 01/10/20 02.07
 * @File name           : DB.php
 */

namespace SLiMS;


use PDO;
use PDOException;
use PHPMailer\PHPMailer\Exception;
use Ifsnop\Mysqldump as IMysqldump;

class DB
{
    /**
     * PDO instance
     * @var null
     */
    private static $instance = null;

    /**
     * MySQLi Instance
     * @var null
     */
    private static $instance_mysqli = null;

    /**
     * Backup const
     */
    const BACKUP_BASED_ON_DAY = 1;
    const BACKUP_BASED_ON_LAST_ITEM = 2;

    /**
     * Intial database instance
     *
     * @param string $driver
     */
    private function __construct($driver = 'pdo')
    {
        try {

            if ($driver === 'mysqli') {
                $profile = $this->getProfile($driver);
                $mysqli = mysqli_init();
                $mysqli->options(MYSQLI_OPT_CONNECT_TIMEOUT, 10);
                $flags = 0;
                $node = $this->getActiveNode();
                if (!empty($node['ssl'])) {
                    $flags = MYSQLI_CLIENT_SSL;
                    if (!empty($node['ssl_ca']) && file_exists($node['ssl_ca'])) {
                        $mysqli->ssl_set(null, null, $node['ssl_ca'], null, null);
                    }
                }
                @$mysqli->real_connect($profile[0], $profile[1], $profile[2], $profile[3], $profile[4], null, $flags);
                if ($mysqli->connect_errno) {
                    throw new \RuntimeException('Database connection failed (code ' . $mysqli->connect_errno . ')');
                }
                self::$instance_mysqli = $mysqli;
            } else {
                $profile = $this->getProfile($driver);
                $pdoOptions = [
                    PDO::ATTR_TIMEOUT => 10,
                    PDO::ATTR_ERRMODE => ENVIRONMENT == 'development' ? PDO::ERRMODE_EXCEPTION : PDO::ERRMODE_SILENT,
                ];
                $node = $this->getActiveNode();
                if (!empty($node['ssl']) && defined('PDO::MYSQL_ATTR_SSL_CA') && !empty($node['ssl_ca']) && file_exists($node['ssl_ca'])) {
                    $pdoOptions[PDO::MYSQL_ATTR_SSL_CA] = $node['ssl_ca'];
                }
                self::$instance = new PDO($profile[0], $profile[1], $profile[2], $pdoOptions);
                self::$instance->query('SET NAMES utf8');
                self::$instance->query('SET CHARACTER SET utf8');
            }

        } catch (\Throwable $error) {
            error_log('SLiMS DB Error: ' . $error->getMessage());
            if (php_sapi_name() !== 'cli' && !headers_sent()) {
                http_response_code(503);
            }
            if (defined('ENVIRONMENT') && ENVIRONMENT === 'development') {
                echo $error->getMessage();
            } else {
                echo 'Service temporarily unavailable: database connection error.';
            }
            exit(1);
        }
    }

    /**
     * An method to get database instance
     * based on database driver PDO | MySQLi
     *
     * @param string $driver
     * @return PDO|MySQLi
     */
    public static function getInstance($driver = 'pdo')
    {
        if ($driver === 'mysqli') {
            if (is_null(self::$instance_mysqli)) new DB('mysqli');
            return self::$instance_mysqli;
        } else {
            if (is_null(self::$instance)) new DB();
            return self::$instance;
        }
    }

    /**
     * Create MySQLDump instance 
     * with default profile provide by
     * this Object.
     *
     * @param array $settings
     * @return IMysqldump\Mysqldump
     */
    public static function backup()
    {
        $static = new static;
        return new IMysqldump\Mysqldump(...array_merge($static->getProfile('pdo'), [config('database_backup.options')]));
    }

    /**
     * Undocumented function
     *
     * @return boolean
     */
    public static function hasBackup($by = self::BACKUP_BASED_ON_DAY)
    {
        $criteria = "substring(backup_time, 1,10) = '" . date('Y-m-d') . "'";

        if ($by === self::BACKUP_BASED_ON_LAST_ITEM) $criteria = 'backup_time >= (SELECT last_update FROM item ORDER BY last_update DESC LIMIT 1)';

        $state = self::getInstance()->query(<<<SQL
            SELECT backup_log_id FROM backup_log WHERE {$criteria}
        SQL);

        return (bool)$state->rowCount();
    }

    /**
     * Retrive database profile 
     * from database.php and 
     * return database parameter as splat
     *
     * @param string $driver
     * @return array
     */
    private function getProfile($driver = 'pdo')
    {
        $config = $this->getConfig();
        $defaultProfile = $config['default_profile'];

        if ($config['proxy']) $defaultProfile = $this->setProxy();

        extract($config['nodes'][$defaultProfile]??[]);

        if (!isset($host)) throw new \Exception("Database " . $defaultProfile . " is not valid!");

        // Casting $port as integer
        $port = (int)$port;

        return $driver === 'pdo' ? 
                ['mysql:host=' . $host . ';port=' . $port . ';dbname=' . $database, $username, $password] 
                :
                [$host, $username, $password, $database, $port];
    }

    /**
     * Get currently active database node config
     *
     * @return array
     */
    private function getActiveNode()
    {
        $config = $this->getConfig();
        $defaultProfile = $config['default_profile'];
        if ($config['proxy']) $defaultProfile = $this->setProxy();
        return $config['nodes'][$defaultProfile] ?? [];
    }

    /**
     * Get database credential
     *
     * @param string $nodeName
     * @return array
     */
    private function getNode(string $nodeName)
    {
        return $this->getConfig()['nodes'][$nodeName]??[];
    }

    /**
     * @return array
     */
    private function getConfig()
    {
        return require SB . 'config/database.php';
    }

    /**
     * Load proxy validator
     * to manage database connection
     *
     * @return string
     */
    private function setProxy()
    {
        if (!file_exists($dbProxy = SB . 'config/database_proxy.php')) return [];
        include $dbProxy;
        return $defaultProfile;
    }
}