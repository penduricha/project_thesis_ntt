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

namespace local_nttchat;

defined('MOODLE_INTERNAL') || die();

/**
 * Pure-PHP RESP TCP client fallback for {@see redis_store} when the PHP `redis` extension is not installed.
 *
 * Implements only the subset of `\Redis` methods used by `local_nttchat` (including pipelining), speaking RESP2
 * directly over a blocking TCP stream socket so chat notifications, Redis Streams, Lua ticket consumption, and
 * WebSocket pub/sub work even without `php-redis`.
 *
 * @package    local_nttchat
 * @copyright  2026 NTTU
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class redis_resp_client {
    /** @var int Matches \Redis::OPT_READ_TIMEOUT. */
    public const OPT_READ_TIMEOUT = 3;

    /** @var int Matches \Redis::PIPELINE. */
    public const PIPELINE = 2;

    /** @var resource|null */
    private $socket = null;

    /** @var bool */
    private bool $inpipeline = false;

    /** @var array<int, array{cmd: string[], transform: ?callable}> */
    private array $queue = [];

    /**
     * Close the socket on destruction.
     */
    public function __destruct() {
        if ($this->socket !== null) {
            @fclose($this->socket);
            $this->socket = null;
        }
    }

    /**
     * Connect to Redis over TCP.
     *
     * @param string $host
     * @param int $port
     * @param float $timeout
     * @return bool
     */
    public function connect(string $host, int $port = 6379, float $timeout = 0.3): bool {
        $timeout = max(0.05, $timeout);
        $socket = @stream_socket_client("tcp://{$host}:{$port}", $errno, $errstr, $timeout);
        if (!$socket) {
            throw new \RuntimeException("Cannot connect to Redis {$host}:{$port} ({$errstr})");
        }
        stream_set_blocking($socket, true);
        $this->apply_timeout($socket, $timeout);
        $this->socket = $socket;
        return true;
    }

    /**
     * Authenticate using password or [user, pass] ACL credentials.
     *
     * @param string|array $auth
     * @return bool
     */
    public function auth(string|array $auth): bool {
        if (is_array($auth)) {
            $args = ['AUTH', (string) ($auth[0] ?? 'default'), (string) ($auth[1] ?? '')];
        } else {
            $args = ['AUTH', $auth];
        }
        return $this->execute($args) === 'OK';
    }

    /**
     * Select Redis logical database index.
     *
     * @param int $db
     * @return bool
     */
    public function select(int $db): bool {
        return $this->execute(['SELECT', (string) $db]) === 'OK';
    }

    /**
     * Set client option (supports OPT_READ_TIMEOUT).
     *
     * @param int $option
     * @param mixed $value
     * @return bool
     */
    public function setOption(int $option, mixed $value): bool {
        if ($option === self::OPT_READ_TIMEOUT && $this->socket !== null) {
            $this->apply_timeout($this->socket, max(0.05, (float) $value));
        }
        return true;
    }

    /**
     * Send PING command.
     *
     * @return string|bool
     */
    public function ping(): string|bool {
        return $this->execute(['PING']);
    }

    /**
     * SET key value with optional ['nx', 'ex' => ttl].
     *
     * @param string $key
     * @param string $value
     * @param array|int|null $options
     * @return bool
     */
    public function set(string $key, string $value, array|int|null $options = null): bool {
        $args = ['SET', $key, $value];
        if (is_int($options)) {
            $args[] = 'EX';
            $args[] = (string) $options;
        } else if (is_array($options)) {
            if (in_array('nx', $options, true) || in_array('NX', $options, true)) {
                $args[] = 'NX';
            }
            if (isset($options['ex'])) {
                $args[] = 'EX';
                $args[] = (string) (int) $options['ex'];
            } else if (isset($options['EX'])) {
                $args[] = 'EX';
                $args[] = (string) (int) $options['EX'];
            }
        }
        return $this->execute($args, static fn ($reply): bool => $reply === 'OK');
    }

    /**
     * Evaluate a Lua script.
     *
     * @param string $script
     * @param array $args Keys followed by argv.
     * @param int $numkeys
     * @return mixed
     */
    public function eval(string $script, array $args = [], int $numkeys = 0): mixed {
        $cmd = ['EVAL', $script, (string) $numkeys];
        foreach ($args as $arg) {
            $cmd[] = (string) $arg;
        }
        return $this->execute($cmd);
    }

    /**
     * Append an entry to a Redis Stream.
     *
     * @param string $key
     * @param string $id
     * @param array $fields
     * @param int $maxlen
     * @param bool $approximate
     * @return mixed
     */
    public function xAdd(string $key, string $id, array $fields, int $maxlen = 0, bool $approximate = false): mixed {
        $cmd = ['XADD', $key];
        if ($maxlen > 0) {
            $cmd[] = 'MAXLEN';
            if ($approximate) {
                $cmd[] = '~';
            }
            $cmd[] = (string) $maxlen;
        }
        $cmd[] = $id;
        foreach ($fields as $k => $v) {
            $cmd[] = (string) $k;
            $cmd[] = (string) $v;
        }
        return $this->execute($cmd);
    }

    /**
     * Set TTL on a key.
     *
     * @param string $key
     * @param int $ttl
     * @return mixed
     */
    public function expire(string $key, int $ttl): mixed {
        return $this->execute(['EXPIRE', $key, (string) $ttl], static fn ($reply): bool => (int) $reply === 1);
    }

    /**
     * Read stream entries in reverse order.
     *
     * @param string $key
     * @param string $end
     * @param string $start
     * @param int $count
     * @return array
     */
    public function xRevRange(string $key, string $end, string $start, int $count = -1): array {
        $cmd = ['XREVRANGE', $key, $end, $start];
        if ($count > 0) {
            $cmd[] = 'COUNT';
            $cmd[] = (string) $count;
        }
        return $this->execute($cmd, [self::class, 'normalise_stream_rows']);
    }

    /**
     * Read stream entries in forward order.
     *
     * @param string $key
     * @param string $start
     * @param string $end
     * @param int $count
     * @return array
     */
    public function xRange(string $key, string $start, string $end, int $count = -1): array {
        $cmd = ['XRANGE', $key, $start, $end];
        if ($count > 0) {
            $cmd[] = 'COUNT';
            $cmd[] = (string) $count;
        }
        return $this->execute($cmd, [self::class, 'normalise_stream_rows']);
    }

    /**
     * Publish a message to a Redis pub/sub channel.
     *
     * @param string $channel
     * @param string $message
     * @return mixed
     */
    public function publish(string $channel, string $message): mixed {
        return $this->execute(['PUBLISH', $channel, $message]);
    }

    /**
     * Start pipeline mode (compatible with `\Redis::multi(\Redis::PIPELINE)`).
     *
     * @param int $mode
     * @return self
     */
    public function multi(int $mode = self::PIPELINE): self {
        if ($mode !== self::PIPELINE) {
            throw new \InvalidArgumentException('Unsupported multi mode');
        }
        $this->inpipeline = true;
        $this->queue = [];
        return $this;
    }

    /**
     * Flush all queued pipeline commands in a single network batch and collect replies.
     *
     * @return array
     */
    public function exec(): array {
        if (!$this->inpipeline) {
            return [];
        }
        $queue = $this->queue;
        $this->inpipeline = false;
        $this->queue = [];
        if (!$queue) {
            return [];
        }

        $payload = '';
        foreach ($queue as $item) {
            $payload .= self::encode_command($item['cmd']);
        }
        $this->write_all($payload);

        $results = [];
        foreach ($queue as $item) {
            $reply = $this->read_reply();
            $results[] = $item['transform'] ? ($item['transform'])($reply) : $reply;
        }
        return $results;
    }

    /**
     * Discard queued pipeline commands if an exception occurs mid-build.
     */
    public function discard(): void {
        $this->inpipeline = false;
        $this->queue = [];
    }

    /**
     * Execute immediately or enqueue if in pipeline mode.
     *
     * @param string[] $cmd
     * @param callable|null $transform
     * @return mixed
     */
    private function execute(array $cmd, ?callable $transform = null): mixed {
        if ($this->inpipeline) {
            $this->queue[] = ['cmd' => $cmd, 'transform' => $transform];
            return $this;
        }
        $this->write_all(self::encode_command($cmd));
        $reply = $this->read_reply();
        return $transform ? $transform($reply) : $reply;
    }

    /**
     * Convert RESP XRANGE/XREVRANGE pairs into phpredis `[id => [field => value]]` map.
     *
     * @param mixed $reply
     * @return array
     */
    private static function normalise_stream_rows(mixed $reply): array {
        if (!is_array($reply)) {
            return [];
        }
        $rows = [];
        foreach ($reply as $entry) {
            if (!is_array($entry) || count($entry) < 2) {
                continue;
            }
            $id = (string) $entry[0];
            $pairs = is_array($entry[1]) ? $entry[1] : [];
            $fields = [];
            $count = count($pairs);
            for ($i = 0; $i + 1 < $count; $i += 2) {
                $fields[(string) $pairs[$i]] = (string) $pairs[$i + 1];
            }
            $rows[$id] = $fields;
        }
        return $rows;
    }

    /**
     * Encode one RESP2 array command.
     *
     * @param string[] $args
     * @return string
     */
    private static function encode_command(array $args): string {
        $out = '*' . count($args) . "\r\n";
        foreach ($args as $arg) {
            $arg = (string) $arg;
            $out .= '$' . strlen($arg) . "\r\n" . $arg . "\r\n";
        }
        return $out;
    }

    /**
     * Write an entire payload to the blocking socket.
     *
     * @param string $data
     */
    private function write_all(string $data): void {
        if ($this->socket === null) {
            throw new \RuntimeException('Redis socket is closed');
        }
        $total = strlen($data);
        $offset = 0;
        while ($offset < $total) {
            $written = @fwrite($this->socket, $offset === 0 ? $data : substr($data, $offset));
            if ($written === false || $written === 0) {
                throw new \RuntimeException('Failed writing to Redis socket');
            }
            $offset += $written;
        }
    }

    /**
     * Read and decode one RESP2 reply.
     *
     * @return mixed
     */
    private function read_reply(): mixed {
        $line = $this->read_line();
        if ($line === '') {
            throw new \RuntimeException('Empty Redis reply');
        }
        $prefix = $line[0];
        $body = substr($line, 1);
        switch ($prefix) {
            case '+':
                return $body;
            case '-':
                throw new \RuntimeException($body);
            case ':':
                return (int) $body;
            case '$':
                $len = (int) $body;
                if ($len < 0) {
                    return null;
                }
                $data = $len > 0 ? $this->read_exact($len) : '';
                $this->read_exact(2); // Trailing CRLF.
                return $data;
            case '*':
                $count = (int) $body;
                if ($count < 0) {
                    return null;
                }
                $items = [];
                for ($i = 0; $i < $count; $i++) {
                    $items[] = $this->read_reply();
                }
                return $items;
            default:
                throw new \RuntimeException('Invalid RESP prefix: ' . $prefix);
        }
    }

    /**
     * Read one CRLF-terminated line.
     *
     * @return string
     */
    private function read_line(): string {
        if ($this->socket === null) {
            throw new \RuntimeException('Redis socket is closed');
        }
        $line = @fgets($this->socket);
        if ($line === false) {
            $meta = stream_get_meta_data($this->socket);
            throw new \RuntimeException(!empty($meta['timed_out']) ? 'Redis read timed out' : 'Redis connection lost');
        }
        return rtrim($line, "\r\n");
    }

    /**
     * Read an exact number of bytes.
     *
     * @param int $length
     * @return string
     */
    private function read_exact(int $length): string {
        $buffer = '';
        while (strlen($buffer) < $length) {
            $chunk = @fread($this->socket, $length - strlen($buffer));
            if ($chunk === false || $chunk === '') {
                $meta = stream_get_meta_data($this->socket);
                throw new \RuntimeException(!empty($meta['timed_out']) ? 'Redis read timed out' : 'Redis EOF while reading bulk');
            }
            $buffer .= $chunk;
        }
        return $buffer;
    }

    /**
     * Apply seconds+microseconds timeout to stream socket.
     *
     * @param resource $socket
     * @param float $seconds
     */
    private function apply_timeout($socket, float $seconds): void {
        $sec = (int) floor($seconds);
        $usec = (int) round(($seconds - $sec) * 1000000);
        stream_set_timeout($socket, $sec, $usec);
    }
}
