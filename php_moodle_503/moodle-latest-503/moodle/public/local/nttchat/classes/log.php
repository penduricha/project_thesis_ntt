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
 * Logging for failures that must not break the caller.
 *
 * Several code paths swallow every exception on purpose: sending a message, enrolling a user or deleting a course must
 * never fail because Redis is down. Those paths used to report only through debugging(..., DEBUG_DEVELOPER), which prints
 * nothing on a production site, so an outage was invisible. This writes to the PHP error log (always) and keeps the
 * developer-level debugging() message.
 *
 * @package    local_nttchat
 * @copyright  2026 NTTU
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class log {
    /** @var int Distinct messages remembered per request; stops a long-running CLI process from growing without bound. */
    private const MAX_REMEMBERED = 100;

    /** @var bool[] Messages already written in this request, so an outage logs once per request instead of per call. */
    private static array $seen = [];

    /**
     * Report a failure that has been handled (the caller carries on).
     *
     * Never include secrets in $message; the exception's own message is appended.
     *
     * @param string $message What failed, in English, without a trailing full stop.
     * @param \Throwable|null $e The caught exception, if any.
     */
    public static function warning(string $message, ?\Throwable $e = null): void {
        $line = 'local_nttchat: ' . $message . ($e ? ' (' . get_class($e) . ': ' . $e->getMessage() . ')' : '');
        if (isset(self::$seen[$line])) {
            return;
        }
        if (count(self::$seen) < self::MAX_REMEMBERED) {
            self::$seen[$line] = true;
        }
        error_log($line);
        debugging($line, DEBUG_DEVELOPER);
    }

    /**
     * Forget the messages already written (for tests).
     */
    public static function reset(): void {
        self::$seen = [];
    }
}
