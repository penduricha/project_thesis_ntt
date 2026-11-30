<?php
/**
 * Standalone checks for the merged Moodle plugin's pure WS primitives.
 * Run: php deploy/tests/test_moodle_ws_primitives.php
 * No Moodle runtime, network, Redis, DB, authorization or replay test is implied.
 */
define('MOODLE_INTERNAL', true);
$plugin = dirname(__DIR__, 2) . '/php_moodle_503/moodle-latest-503/moodle/public/local/nttchat/classes/ws/';
require_once $plugin . 'protocol_exception.php';
require_once $plugin . 'protocol.php';
require_once $plugin . 'token.php';

use local_nttchat\ws\protocol;
use local_nttchat\ws\protocol_exception;
use local_nttchat\ws\token;

function check(bool $condition, string $message): void {
    if (!$condition) {
        throw new RuntimeException($message);
    }
}
function rejects(callable $callback, string $message): void {
    try {
        $callback();
    } catch (protocol_exception $expected) {
        return;
    }
    throw new RuntimeException($message);
}

$secret = str_repeat('test-secret-', 4);
$issued = token::issue(7, 'Test user', 'test-session', $secret, 60, 1000);
$claims = token::verify($issued['token'], $secret, 1001);
check($claims !== null && $claims['u'] === 7 && $claims['s'] === token::session_tag('test-session'), 'valid ticket');
check(token::verify($issued['token'], $secret . 'x', 1001) === null, 'wrong signing key');
check(token::verify($issued['token'] . 'x', $secret, 1001) === null, 'tampered ticket');
check(token::verify($issued['token'], $secret, 1061) === null, 'expired ticket');
check(token::verify(str_repeat('x', 2049), $secret, 1001) === null, 'oversized ticket');

$key = 'dGhlIHNhbXBsZSBub25jZQ==';
check(protocol::accept_key($key) === 's3pPLMBiTxaQ9kYGzzhZRbK+xOo=', 'RFC 6455 accept');
$request = protocol::parse_request("GET /ws HTTP/1.1\r\nHost: example.test\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: $key\r\n\r\n");
check($request !== null && protocol::websocket_key($request) === $key, 'handshake parser');
check(protocol::parse_request("GET /ws HTTP/1.1\r\n") === null, 'partial HTTP header');
rejects(static fn() => protocol::parse_request(str_repeat('x', protocol::MAX_HEADER_BYTES + 1)), 'oversized header');

$mask = "\x01\x02\x03\x04";
$payload = 'hello';
$masked = $payload ^ substr(str_repeat($mask, 2), 0, strlen($payload));
$buffer = "\x81\x85" . $mask . $masked;
$frame = protocol::decode($buffer, 100);
check($frame !== null && $frame['payload'] === $payload && $buffer === '', 'masked text frame');
$unmasked = protocol::encode(protocol::OP_TEXT, 'hello');
rejects(static function() use (&$unmasked) { protocol::decode($unmasked, 100); }, 'unmasked frame');
$oversized = "\x81\x85" . $mask . $masked;
rejects(static function() use (&$oversized) { protocol::decode($oversized, 4); }, 'oversized frame');
check(!protocol::is_valid_close_code(1005) && protocol::is_valid_close_code(1000), 'close codes');
echo "PASS Moodle WS token and frame primitives; no live Moodle/Redis/auth/replay test\n";
