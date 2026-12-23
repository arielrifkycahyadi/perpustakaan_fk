<?php
/**
 * Session variables check
 *
 * Copyright (C) 2007,2008  Arie Nugraha (dicarve@yahoo.com)
 *
 * This program is free software; you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation; either version 2 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program; if not, write to the Free Software
 * Foundation, Inc., 51 Franklin Street, Fifth Floor, Boston, MA  02110-1301  USA
 *
 */

// be sure that this file not accessed directly
if (INDEX_AUTH != 1) {
    die("can not access this file directly");
}

// Prevent browser caching of authenticated pages (blocks viewing content via Back button after logout)
if (!headers_sent()) {
    header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
    header('Cache-Control: post-check=0, pre-check=0', false);
    header('Pragma: no-cache');
    header('Expires: Thu, 01 Jan 1970 00:00:00 GMT');
}

$isHttpsCookie = (
    (isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ||
    (isset($_SERVER['HTTP_X_FORWARDED_PROTO']) && $_SERVER['HTTP_X_FORWARDED_PROTO'] === 'https') ||
    getenv('VERCEL') === '1'
);

$clearAdminFlag = static function () use ($isHttpsCookie): void {
    setcookie('admin_logged_in', '', [
        'expires' => time() - 86400,
        'path' => SWB,
        'domain' => '',
        'secure' => $isHttpsCookie,
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
};

// check session
$unauthorized = !isset($_SESSION['uid']) || !isset($_SESSION['uname']) || !isset($_SESSION['realname']);
if ($unauthorized) {
    $msg = '<script type="text/javascript">'."\n";
    $msg .= 'alert(\''.__('You are not authorized to view this section').'\');'."\n";
    $msg .= 'top.location.replace(\''.SWB.'index.php?p=login\');'."\n";
    $msg .= '</script>'."\n";
    $clearAdminFlag();
    simbio_security::destroySessionCookie($msg, COOKIES_NAME, SWB.'admin/', true);
}

// checking session checksum (stable across serverless instances)
if ($sysconf['load_balanced_env'] || getenv('VERCEL') === '1') {
    $server_addr = getenv('APP_SECRET') ?: ($_SERVER['HTTP_HOST'] ?? 'slims');
} else {
    $server_addr = isset($_SERVER['SERVER_ADDR']) ? $_SERVER['SERVER_ADDR'] : (isset($_SERVER['LOCAL_ADDR']) ? $_SERVER['LOCAL_ADDR'] : gethostbyname($_SERVER['SERVER_NAME'] ?? 'localhost'));
}

$unauthorized = !isset($_SESSION['checksum']) || $_SESSION['checksum'] != md5($server_addr.SB.'admin');
if ($unauthorized) {
    $msg = '<div style="padding: 5px; border: 1px dotted #FF0000; color: #FF0000;">';
    $msg .= __('You are not authorized to view this section');
    $msg .= '</div>'."\n";
    $clearAdminFlag();
    simbio_security::destroySessionCookie($msg, COOKIES_NAME, SWB.'admin/', true);
}

// check for session timeout
$curr_timestamp = time();
$timeout = !isset($_SESSION['logintime']) || ($curr_timestamp - $_SESSION['logintime']) >= $sysconf['session_timeout'];
if ($timeout && !isset($_SESSION['remember_me'])) {
    $msg = '<div style="font-family: Arial, sans-serif; text-align:center; padding: 20px; margin: 20px; border: 2px solid #F00; color: #F00;">';
    $msg .= __('Your Login session has timed out.').' <a target="_top" href="'.SWB.'index.php?p=login" style="text-decoration: underline; color: #000;">'.__('Click here to Login again').'</a>';
    $msg .= '</div>'."\n";
    $clearAdminFlag();
    simbio_security::destroySessionCookie($msg, COOKIES_NAME, SWB.'admin/', true);
} else {
    // renew session logintime
    $_SESSION['logintime'] = time();
}
