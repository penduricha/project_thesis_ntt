<?php
/** Standalone test adapter: not a Moodle or WebSocket server. Test data only. */
define('MOODLE_INTERNAL', true);
define('DEBUG_DEVELOPER', 0);
function debugging($message, $level = 0): void {}
$plugin = dirname(__DIR__, 2) . '/php_moodle_503/moodle-latest-503/moodle/public/local/nttchat/classes/';
require $plugin . 'ws/token.php';
require $plugin . 'redis_store.php';
$CFG = (object) ['local_nttchat_redis' => ['host' => '127.0.0.1', 'port' => (int)getenv('TEST_REDIS_PORT'),
    'timeout' => 0.2, 'prefix' => 'nttchat-test:']];
$store = \local_nttchat\redis_store::instance();
if (!$store) { echo "unavailable\n"; exit(0); }
$ticket = (string) getenv('TEST_TICKET');
if ($argv[1] === 'register') {
    echo $store->register_ws_ticket($ticket, time() + 20) ? "yes\n" : "no\n";
} else if ($argv[1] === 'consume') {
    echo $store->consume_ws_ticket($ticket) ? "yes\n" : "no\n";
} else {
    exit(2);
}
