<?php
// This file is part of Moodle - http://moodle.org/
//
// Moodle is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.
//
// Moodle is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU General Public License for more details.
//
// You should have received a copy of the GNU General Public License
// along with Moodle.  If not, see <http://www.gnu.org/licenses/>.

/**
 * Chạy máy chủ WebSocket của chat (một tiến trình chạy lâu; dùng systemd / supervisor để giữ cho chạy).
 *
 *   php local/nttchat/cli/ws_server.php --verbose
 *
 * Nên chạy bằng CÙNG tài khoản hệ điều hành với web server (vd. sudo -u www-data), vì Moodle ghi cache vào dataroot.
 *
 * @package    local_nttchat
 * @copyright  2026 NTTU
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

define('CLI_SCRIPT', true);

require(__DIR__ . '/../../../config.php');
require_once($CFG->libdir . '/clilib.php');

use local_nttchat\ws\server;
use local_nttchat\ws\token;

[$options, $unrecognised] = cli_get_params([
    'help' => false,
    'verbose' => false,
    'host' => null,
    'port' => null,
    'origin' => null,
    'allow-empty-origin' => false,
    'max-connections' => null,
    'pidfile' => null,
], ['h' => 'help', 'v' => 'verbose']);

if ($unrecognised) {
    cli_error(get_string('cliunknowoption', 'admin', implode(PHP_EOL . '  ', $unrecognised)));
}

if ($options['help']) {
    echo <<<HELP
Máy chủ WebSocket cho local_nttchat.

Tuỳ chọn:
  -h, --help              Hiện trợ giúp.
  -v, --verbose           In nhật ký ra màn hình.
      --host=ADDR         Địa chỉ lắng nghe (mặc định: cài đặt "wsbind", thường 127.0.0.1; 0.0.0.0 để mở ra mạng).
      --port=N            Cổng (mặc định: cài đặt "wsport", 8081).
      --origin=URL[,URL]  Thêm Origin được phép (mặc định đã gồm wwwroot và cài đặt "wsorigins").
      --allow-empty-origin  Cho phép kết nối không có Origin (chỉ để kiểm thử bằng công cụ dòng lệnh).
      --max-connections=N Số kết nối tối đa (mặc định 900, giới hạn của select() là ~1000).
      --pidfile=FILE      Ghi PID vào tệp này (xoá khi dừng).

Ví dụ:
  sudo -u www-data php public/local/nttchat/cli/ws_server.php --verbose

HELP;
    exit(0);
}

if (!function_exists('stream_socket_server')) {
    cli_error('PHP này không có stream_socket_server.');
}
if (!\local_nttchat\redis_store::is_configured()) {
    cli_error('Chưa cấu hình Redis ($CFG->local_nttchat_redis trong config.php, cần cả ext-redis cho phía Moodle). '
        . 'Máy chủ WebSocket nhận sự kiện qua Redis pub/sub nên không chạy được nếu thiếu.');
}

$bind = $options['host'] ?? (get_config('local_nttchat', 'wsbind') ?: '127.0.0.1');
$port = (int) ($options['port'] ?? (get_config('local_nttchat', 'wsport') ?: 8081));
$maxconn = (int) ($options['max-connections'] ?? (get_config('local_nttchat', 'wsmaxconn') ?: 900));
if ($port < 1 || $port > 65535) {
    cli_error('Cổng không hợp lệ.');
}

// Origin được phép: wwwroot + cài đặt + tuỳ chọn dòng lệnh.
$origins = [$CFG->wwwroot];
foreach (preg_split('/[\s,]+/', (string) get_config('local_nttchat', 'wsorigins'), -1, PREG_SPLIT_NO_EMPTY) as $extra) {
    $origins[] = $extra;
}
foreach (preg_split('/[\s,]+/', (string) $options['origin'], -1, PREG_SPLIT_NO_EMPTY) as $extra) {
    $origins[] = $extra;
}

$redis = $CFG->local_nttchat_redis;
$secret = token::secret();

// Đã đọc xong mọi thứ cần từ cơ sở dữ liệu. Từ đây máy chủ không đụng tới MariaDB nữa nên không lo kết nối bị MariaDB cắt
// vì quá hạn (wait_timeout) sau nhiều ngày chạy.
$DB->dispose();

$verbose = !empty($options['verbose']);
$logger = function (string $line) use ($verbose): void {
    if ($verbose) {
        fwrite(STDOUT, '[' . date('Y-m-d H:i:s') . '] ' . $line . PHP_EOL);
    }
};

try {
    $server = new server([
        'host' => $bind,
        'port' => $port,
        'secret' => $secret,
        'redis' => $redis,
        'channel' => ($redis['prefix'] ?? 'nttchat:') . 'ws',
        'origins' => $origins,
        'allowemptyorigin' => !empty($options['allow-empty-origin']),
        'maxconnections' => max(10, min(1000, $maxconn)),
    ], $logger);

    if (!empty($options['pidfile'])) {
        file_put_contents($options['pidfile'], getmypid() . PHP_EOL);
        register_shutdown_function(static function () use ($options) {
            @unlink($options['pidfile']);
        });
    }
    set_time_limit(0);
    $verbose || fwrite(STDOUT, "WebSocket: đang nghe $bind:$port (thêm --verbose để xem nhật ký)" . PHP_EOL);
    $server->run();
} catch (\Throwable $e) {
    cli_error($e->getMessage());
}
exit(0);
