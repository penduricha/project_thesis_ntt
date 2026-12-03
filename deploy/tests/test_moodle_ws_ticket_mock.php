<?php
/** Local wiring test with fake Redis. Does not exercise Redis, Moodle, logout or WebSocket. */
define('MOODLE_INTERNAL', true);
define('DEBUG_DEVELOPER', 0);
function debugging($message, $level = 0): void {}
class Redis {
    public const OPT_READ_TIMEOUT = 1;
    public array $values = [];
    public bool $broken = false;
    public function connect(...$args) { return true; }
    public function select(...$args) { return true; }
    public function setOption(...$args) { return true; }
    public function set($key, $value, $options) {
        if ($this->broken) { throw new RuntimeException('offline'); }
        if (isset($this->values[$key]) || !in_array('nx', $options, true) || $options['ex'] < 1) { return false; }
        $this->values[$key] = $value;
        return true;
    }
    public function eval($script, $keys, $count) {
        if ($this->broken) { throw new RuntimeException('offline'); }
        $key = $keys[0];
        if (($this->values[$key] ?? null) !== '1') { return 0; }
        unset($this->values[$key]);
        return 1;
    }
}
$dir = dirname(__DIR__, 2) . '/php_moodle_503/moodle-latest-503/moodle/public/local/nttchat/classes/';
require $dir . 'ws/token.php';
require $dir . 'redis_store.php';
$CFG = (object) ['local_nttchat_redis' => ['host' => 'fake', 'prefix' => 'test:']];
$store = \local_nttchat\redis_store::instance();
$reflection = new ReflectionProperty($store, 'redis');
$redis = $reflection->getValue($store);
$ticket = \local_nttchat\ws\token::issue(7, 'Fixture', 'sid', str_repeat('x', 32));
function check($condition, $description) { if (!$condition) { throw new RuntimeException($description); } }
check($store->register_ws_ticket($ticket['token'], $ticket['expires']), 'register');
check(!str_contains(implode('', array_keys($redis->values)), $ticket['token']), 'no bearer token in key');
check(!$store->register_ws_ticket($ticket['token'], $ticket['expires']), 'duplicate');
check($store->consume_ws_ticket($ticket['token']), 'first consume');
check(!$store->consume_ws_ticket($ticket['token']), 'replay');
check(!$store->register_ws_ticket('fixture', time() - 5), 'expired registration');
check(!$store->register_ws_ticket('fixture', time() + 601), 'too-long registration');
$redis->broken = true;
check(!$store->register_ws_ticket('fixture', time() + 10), 'registration outage');
check(!$store->consume_ws_ticket('fixture'), 'consumption outage');
echo "PASS: PHP ticket store wiring with fake Redis only\n";
