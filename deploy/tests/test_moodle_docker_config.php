<?php
// Isolate the config from Moodle itself: inspect its resulting $CFG using a
// temporary stub setup.php. Does not test FPM, DB connectivity or installation.
$root = dirname(__DIR__, 2);
$temp = sys_get_temp_dir() . '/moodle-config-test-' . bin2hex(random_bytes(8));
mkdir($temp . '/lib', 0700, true);
copy($root . '/deploy/moodle/config.docker.php', $temp . '/config.php');
file_put_contents($temp . '/lib/setup.php', '<?php if ($CFG->dbhost !== "test-db" || $CFG->dboptions["dbport"] !== 3307 || $CFG->dbuser !== "test-user" || $CFG->dbpass !== "test-password" || $CFG->dbname !== "test-database" || $CFG->wwwroot !== "http://moodle.local:8001" || $CFG->directorypermissions !== 02770) { throw new RuntimeException("incorrect config"); }');
try {
    $values = ['MOODLE_DB_HOST' => 'test-db', 'MOODLE_DB_PORT' => '3307',
        'MOODLE_DB_USER' => 'test-user', 'MOODLE_DB_PASS' => 'test-password',
        'MOODLE_DB_NAME' => 'test-database', 'MOODLE_WWWROOT' => 'http://moodle.local:8001/'];
    foreach ($values as $key => $value) { putenv("$key=$value"); }
    require $temp . '/config.php';
    putenv('MOODLE_DB_PASS');
    try {
        require $temp . '/config.php';
        throw new RuntimeException('missing password was accepted');
    } catch (RuntimeException $e) {
        if ($e->getMessage() !== 'Missing required Moodle environment variable: MOODLE_DB_PASS') { throw $e; }
    }
    echo "Moodle Docker config: environment and fail-closed checks OK (stub setup)\n";
} finally {
    unlink($temp . '/lib/setup.php');
    unlink($temp . '/config.php');
    rmdir($temp . '/lib');
    rmdir($temp);
}
