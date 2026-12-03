<?php
// This file is part of Moodle - http://moodle.org/
//
// Moodle is free software: you can redistribute it and/or modify it under the terms of the GNU GPL v3 or later.

/**
 * Read-only diagnosis of Moodle's messaging permission for one sender and conversation.
 * For a trusted administrator with local CLI access only. Does not print message contents or change configuration.
 *
 * @package local_nttchat
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define('CLI_SCRIPT', true);
require(__DIR__ . '/../../../config.php');
require_once($CFG->libdir . '/clilib.php');

[$options, $unrecognised] = cli_get_params(['help' => false, 'user' => null, 'conversation' => null], ['h' => 'help']);
if ($options['help']) {
    echo "Read-only Moodle messaging permission diagnosis. Run as a trusted Moodle administrator.\n";
    echo "php local/nttchat/cli/diagnose_send.php --user=3 --conversation=5\n";
    exit(0);
}
if ($unrecognised || !preg_match('/^[1-9][0-9]*$/D', (string)$options['user']) ||
        !preg_match('/^[1-9][0-9]*$/D', (string)$options['conversation'])) {
    cli_error('Provide positive integer --user and --conversation IDs. Use --help for usage.');
}
$userid = (int)$options['user'];
$conversationid = (int)$options['conversation'];
$user = $DB->get_record('user', ['id' => $userid], '*', MUST_EXIST);
$conversation = $DB->get_record('message_conversations', ['id' => $conversationid], 'id,type', MUST_EXIST);
\core\session\manager::set_user($user);
$api = \core_message\api::class;
$yesno = static function(bool $value): string { return $value ? 'yes' : 'no'; };
$member = $api::is_user_in_conversation($userid, $conversationid);
$capability = has_capability('moodle/site:sendmessage', \context_system::instance(), $userid);
echo "Messaging enabled: " . $yesno(!empty($CFG->messaging)) . "\n";
echo "Sender has moodle/site:sendmessage: " . $yesno($capability) . "\n";
echo "Sender is a member of the conversation: " . $yesno($member) . "\n";
echo "Conversation type (1=direct, 2=group, 3=self): {$conversation->type}\n";

if ((int)$conversation->type === $api::MESSAGE_CONVERSATION_TYPE_INDIVIDUAL && $member) {
    $others = $DB->get_fieldset_select('message_conversation_members', 'userid',
        'conversationid = :cid AND userid <> :uid', ['cid' => $conversationid, 'uid' => $userid]);
    if (count($others) === 1) {
        $recipient = (int)reset($others);
        $privacy = $api::get_user_privacy_messaging_preference($recipient);
        $names = [0 => 'contacts and shared courses', 1 => 'contacts only', 2 => 'anyone on site'];
        $shared = enrol_get_shared_courses($recipient, $userid, true);
        echo "Recipient account is valid: " . $yesno(\core\user::is_real_user($recipient, true)) . "\n";
        echo "Site allows anyone-on-site privacy option: " . $yesno(!empty($CFG->messagingallusers)) . "\n";
        echo "Recipient effective privacy: " . ($names[$privacy] ?? 'unknown') . "\n";
        echo "Sender and recipient are contacts: " . $yesno($api::is_contact($userid, $recipient)) . "\n";
        echo "Recipient blocked sender: " . $yesno($api::is_blocked($recipient, $userid)) . "\n";
        echo "Shared active courses: " . count($shared) . "\n";
        echo "Sender has system messageanyuser: " .
            $yesno(has_capability('moodle/site:messageanyuser', \context_system::instance(), $userid)) . "\n";
    } else {
        echo "Direct conversation does not have exactly one other member.\n";
    }
}
try {
    $allowed = $api::can_send_message_to_conversation($userid, $conversationid);
    echo "Moodle can_send_message_to_conversation: " . $yesno($allowed) . "\n";
} catch (\Throwable $e) {
    echo "Moodle permission check failed: " . $e->getMessage() . "\n";
    exit(1);
}
