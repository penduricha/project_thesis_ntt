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

namespace local_nttchat\privacy;

use core_privacy\local\metadata\collection;
use core_privacy\local\request\approved_contextlist;
use core_privacy\local\request\approved_userlist;
use core_privacy\local\request\contextlist;
use core_privacy\local\request\transform;
use core_privacy\local\request\userlist;
use core_privacy\local\request\writer;
use local_nttchat\redis_store;

defined('MOODLE_INTERNAL') || die();

/**
 * Privacy provider.
 *
 * The plugin has no database tables: chats, groups and messages belong to core_message, which already exports and
 * deletes them. The only personal data the plugin writes itself is the short-lived "new message" inbox in Redis
 * (see {@see redis_store}): at most {@see redis_store::MAXLEN} entries per recipient, expiring after
 * {@see redis_store::TTL} seconds. It is declared here as an external location, and can be exported and erased
 * through the recipient's user context.
 *
 * Entries also hold the sender's name and a preview of the text, so they sit in the *recipient's* inbox. A sender's
 * data in other people's inboxes cannot be located by sender and simply expires with the TTL.
 *
 * @package    local_nttchat
 * @copyright  2026 NTTU
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class provider implements
    \core_privacy\local\metadata\provider,
    \core_privacy\local\request\core_userlist_provider,
    \core_privacy\local\request\plugin\provider {
    /**
     * Describe the data sent to Redis.
     *
     * @param collection $collection
     * @return collection
     */
    public static function get_metadata(collection $collection): collection {
        $collection->add_external_location_link('redis', [
            'userid' => 'privacy:metadata:redis:userid',
            'conversationid' => 'privacy:metadata:redis:conversationid',
            'messageid' => 'privacy:metadata:redis:messageid',
            'senderid' => 'privacy:metadata:redis:senderid',
            'sendername' => 'privacy:metadata:redis:sendername',
            'groupname' => 'privacy:metadata:redis:groupname',
            'preview' => 'privacy:metadata:redis:preview',
            'timecreated' => 'privacy:metadata:redis:timecreated',
        ], 'privacy:metadata:redis');
        return $collection;
    }

    /**
     * The user context of every user who currently has entries in the Redis inbox.
     *
     * @param int $userid
     * @return contextlist
     */
    public static function get_contexts_for_userid(int $userid): contextlist {
        $contextlist = new contextlist();
        $store = redis_store::instance();
        if ($store && $store->has_inbox($userid)) {
            $contextlist->add_user_context($userid);
        }
        return $contextlist;
    }

    /**
     * Users who have entries in the Redis inbox, for the given user context.
     *
     * @param userlist $userlist
     */
    public static function get_users_in_context(userlist $userlist): void {
        $context = $userlist->get_context();
        if ($context->contextlevel !== CONTEXT_USER) {
            return;
        }
        $store = redis_store::instance();
        if ($store && $store->has_inbox((int) $context->instanceid)) {
            $userlist->add_user((int) $context->instanceid);
        }
    }

    /**
     * Export the user's Redis inbox.
     *
     * @param approved_contextlist $contextlist
     */
    public static function export_user_data(approved_contextlist $contextlist): void {
        $userid = (int) $contextlist->get_user()->id;
        $store = redis_store::instance();
        if (!$store) {
            return;
        }
        foreach ($contextlist->get_contexts() as $context) {
            if ($context->contextlevel !== CONTEXT_USER || (int) $context->instanceid !== $userid) {
                continue;
            }
            $messages = [];
            foreach ($store->read($userid, '0-0', redis_store::MAXLEN) ?? [] as $entry) {
                $fields = $entry['fields'];
                $messages[] = (object) [
                    'conversationid' => (int) ($fields['cid'] ?? 0),
                    'messageid' => (int) ($fields['mid'] ?? 0),
                    'senderid' => (int) ($fields['from'] ?? 0),
                    'sendername' => (string) ($fields['fromname'] ?? ''),
                    'groupname' => (string) ($fields['group'] ?? ''),
                    'preview' => (string) ($fields['text'] ?? ''),
                    'timecreated' => transform::datetime((int) ($fields['time'] ?? 0)),
                ];
            }
            if ($messages) {
                writer::with_context($context)->export_data(
                    [get_string('privacy:path:inbox', 'local_nttchat')],
                    (object) ['messages' => $messages]
                );
            }
        }
    }

    /**
     * Delete the Redis inbox of everyone in the given context.
     *
     * @param \context $context
     */
    public static function delete_data_for_all_users_in_context(\context $context): void {
        if ($context->contextlevel !== CONTEXT_USER) {
            return;
        }
        $store = redis_store::instance();
        if ($store) {
            $store->delete_inbox((int) $context->instanceid);
        }
    }

    /**
     * Delete the user's Redis inbox.
     *
     * @param approved_contextlist $contextlist
     */
    public static function delete_data_for_user(approved_contextlist $contextlist): void {
        $userid = (int) $contextlist->get_user()->id;
        $store = redis_store::instance();
        if (!$store) {
            return;
        }
        foreach ($contextlist->get_contexts() as $context) {
            if ($context->contextlevel === CONTEXT_USER && (int) $context->instanceid === $userid) {
                $store->delete_inbox($userid);
            }
        }
    }

    /**
     * Delete the Redis inbox of several users.
     *
     * @param approved_userlist $userlist
     */
    public static function delete_data_for_users(approved_userlist $userlist): void {
        $context = $userlist->get_context();
        if ($context->contextlevel !== CONTEXT_USER) {
            return;
        }
        $store = redis_store::instance();
        if ($store && in_array((int) $context->instanceid, array_map('intval', $userlist->get_userids()), true)) {
            $store->delete_inbox((int) $context->instanceid);
        }
    }
}
