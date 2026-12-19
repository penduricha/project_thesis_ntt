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
 * Chuyển mật khẩu viết thẳng trong config.php sang config.local.php (một lần).
 *
 * Chạy từ thư mục gốc Moodle (nơi có config.php):
 *
 *   php migrate_config_secrets.php            # chuyển
 *   php migrate_config_secrets.php --dry-run  # chỉ báo sẽ làm gì
 *
 * Việc làm:
 *  1. Đọc mật khẩu CSDL ($CFG->dbpass) và mật khẩu Redis ('pass' trong $CFG->local_nttchat_redis) đang nằm trong
 *     config.php, ghi vào config.local.php (quyền 600, đã .gitignore). Giá trị đã có sẵn trong config.local.php được giữ.
 *  2. Sửa config.php để đọc mật khẩu từ biến môi trường MOODLE_DB_PASS / MOODLE_REDIS_PASS hoặc config.local.php.
 *  3. Không bao giờ in mật khẩu ra màn hình. Chạy lại lần nữa thì không làm gì (đã chuyển).
 *
 * Sau đó: git add config.php && git commit. Mật khẩu cũ vẫn còn trong lịch sử git, nên hãy đổi mật khẩu MariaDB và
 * Redis (hoặc dọn lịch sử nếu repo từng được đẩy lên nơi người khác đọc được).
 *
 * @package    core
 * @copyright  2026 NTTU
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit(1);
}

$dryrun = in_array('--dry-run', $argv, true);
$configfile = __DIR__ . '/config.php';
$localfile = __DIR__ . '/config.local.php';

$fail = static function (string $message): void {
    fwrite(STDERR, $message . "\n");
    exit(1);
};

/**
 * Giải mã một chuỗi PHP viết thẳng ('...' hoặc "..." không nội suy), hoặc null nếu quá phức tạp để làm an toàn.
 *
 * @param string $quote ' hoặc "
 * @param string $inner Phần giữa hai dấu nháy, đúng như trong file.
 * @return string|null
 */
$decode = static function (string $quote, string $inner): ?string {
    if ($quote === "'") {
        return str_replace(['\\\\', "\\'"], ['\\', "'"], $inner);
    }
    return (strpbrk($inner, '$\\{') === false) ? $inner : null;
};

if (!is_readable($configfile)) {
    $fail('Không đọc được config.php. Chạy script này từ thư mục gốc Moodle.');
}
$source = (string) file_get_contents($configfile);
$literal = '(?:\'((?:[^\'\\\\]|\\\\.)*)\'|"((?:[^"\\\\]|\\\\.)*)")';

// 1. Tìm hai mật khẩu viết thẳng.
$found = [];
if (preg_match('/\$CFG->local_nttchat_redis\s*=\s*\[/', $source, $m, PREG_OFFSET_CAPTURE)) {
    $redisstart = $m[0][1];
}
$replacements = [];
if (preg_match('/^(\$CFG->dbpass\s*=\s*)' . $literal . '(\s*;)/m', $source, $m, PREG_OFFSET_CAPTURE)) {
    $quote = $m[2][1] >= 0 ? "'" : '"';
    $inner = $quote === "'" ? $m[2][0] : $m[3][0];
    $value = $decode($quote, $inner);
    if ($value === null) {
        $fail('$CFG->dbpass dùng chuỗi có ký tự đặc biệt ($, \\ hoặc {) trong dấu nháy kép; hãy tự chuyển sang config.local.php.');
    }
    $found['dbpass'] = $value;
    $replacements[] = [$m[0][1], strlen($m[0][0]), $m[1][0] . '$nttsecret(\'MOODLE_DB_PASS\', \'dbpass\')' . $m[4][0]];
}
if (isset($redisstart)) {
    $rest = substr($source, $redisstart);
    if (preg_match('/(\'pass\'\s*=>\s*)' . $literal . '(\s*,)/', $rest, $m, PREG_OFFSET_CAPTURE)) {
        $quote = $m[2][1] >= 0 ? "'" : '"';
        $inner = $quote === "'" ? $m[2][0] : $m[3][0];
        $value = $decode($quote, $inner);
        if ($value === null) {
            $fail("'pass' của local_nttchat_redis dùng chuỗi có ký tự đặc biệt; hãy tự chuyển sang config.local.php.");
        }
        $found['redis_pass'] = $value;
        $replacements[] = [$redisstart + $m[0][1], strlen($m[0][0]),
            $m[1][0] . '$nttsecret(\'MOODLE_REDIS_PASS\', \'redis_pass\')' . $m[4][0]];
    }
}

if (!$found && strpos($source, '$nttsecret') !== false) {
    echo "config.php đã đọc mật khẩu từ config.local.php / biến môi trường. Không cần chuyển.\n";
    exit(0);
}
if (!$found) {
    $fail('Không thấy mật khẩu viết thẳng nào trong config.php (cũng chưa có bộ nạp bí mật). Kiểm tra file bằng tay.');
}

// 2. Dựng config.php mới (từ vị trí cuối lên đầu để không lệch offset).
usort($replacements, static fn (array $a, array $b): int => $b[0] <=> $a[0]);
$new = $source;
foreach ($replacements as [$offset, $length, $replacement]) {
    $new = substr_replace($new, $replacement, $offset, $length);
}

$loader = <<<'PHP'

// Bí mật (mật khẩu) KHÔNG nằm trong git. Lấy từ biến môi trường MOODLE_DB_PASS / MOODLE_REDIS_PASS, hoặc từ file
// config.local.php cùng thư mục (đã .gitignore; mẫu: config.local.php.example). Biến môi trường được ưu tiên.
$nttlocalsecrets = [];
if (is_readable(__DIR__ . '/config.local.php')) {
    $nttlocalsecrets = (array) (require(__DIR__ . '/config.local.php'));
}
$nttsecret = static function (string $env, string $key) use ($nttlocalsecrets): string {
    $value = getenv($env);
    return ($value !== false && $value !== '') ? $value : (string) ($nttlocalsecrets[$key] ?? '');
};

PHP;
$anchor = '$CFG = new stdClass();' . "\n";
if (substr_count($new, $anchor) !== 1) {
    $fail('Không tìm thấy đúng một dòng "$CFG = new stdClass();" trong config.php; hãy sửa bằng tay theo config.local.php.example.');
}
$new = str_replace($anchor, $anchor . $loader, $new);

$tail = <<<'PHP'
if ($CFG->dbpass === '') {
    // Rõ ràng hơn thông báo "Database connection failed" của Moodle.
    error_log('Moodle config.php: mật khẩu CSDL đang trống. Đặt MOODLE_DB_PASS hoặc tạo config.local.php (xem config.local.php.example).');
}
unset($nttlocalsecrets, $nttsecret);


PHP;
$setupcomment = "// Include the Moodle setup script which initialises the global \$CFG and other settings\n";
$setupline = "require_once(__DIR__ . '/lib/setup.php');";
if (substr_count($new, $setupcomment) === 1) {
    $new = str_replace($setupcomment, $tail . $setupcomment, $new);
} else if (substr_count($new, $setupline) === 1) {
    $new = str_replace($setupline, $tail . $setupline, $new);
} else {
    $fail('Không tìm thấy dòng require_once(__DIR__ . \'/lib/setup.php\'); trong config.php; hãy sửa bằng tay.');
}

if ($dryrun) {
    echo "[dry-run] Sẽ chuyển: " . implode(', ', array_keys($found)) . " -> config.local.php, và sửa config.php.\n";
    exit(0);
}

// 3. Ghi config.local.php trước (để site vẫn chạy ngay cả khi bước sau lỗi), rồi config.php.
$local = is_readable($localfile) ? (array) (require($localfile)) : [];
foreach ($found as $key => $value) {
    if (!isset($local[$key]) || $local[$key] === '') {
        $local[$key] = $value;
    }
}
$old = umask(0077);
$ok = file_put_contents($localfile . '.tmp', "<?php\n// Bí mật cục bộ. KHÔNG commit (đã nằm trong .gitignore).\nreturn " . var_export($local, true) . ";\n");
umask($old);
if ($ok === false || !rename($localfile . '.tmp', $localfile)) {
    $fail('Không ghi được config.local.php.');
}
chmod($localfile, 0600);
$mode = fileperms($configfile) & 0777;
if (file_put_contents($configfile . '.tmp', $new) === false || !rename($configfile . '.tmp', $configfile)) {
    $fail('Đã ghi config.local.php nhưng không ghi được config.php. Giữ nguyên config.php cũ; chạy lại script.');
}
chmod($configfile, $mode);

echo 'Đã chuyển: ' . implode(', ', array_keys($found)) . " -> config.local.php (quyền 600).\n";
echo "Đã sửa config.php để đọc mật khẩu từ config.local.php / biến môi trường.\n";
echo "Tiếp theo: git add config.php && git commit; rồi đổi mật khẩu MariaDB và Redis (mật khẩu cũ còn trong lịch sử git).\n";
