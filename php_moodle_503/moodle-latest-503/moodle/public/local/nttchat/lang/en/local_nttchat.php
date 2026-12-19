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
 * English strings for local_nttchat.
 *
 * @package    local_nttchat
 * @copyright  2026 NTTU
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

$string['pluginname'] = 'NTT chat groups';
$string['nttchatgroups'] = 'Chat groups';
$string['nttchat:creategroup'] = 'Create and manage own chat groups';

// Page.
$string['pagetitle'] = 'Chat groups';
$string['pageintro'] = 'Every course has its own chat room automatically. You can also create your own groups, add or remove members and chat in the messaging drawer. Group messages are regular Moodle messages.';
$string['creategroup'] = 'Create group';
$string['newgroup'] = 'New chat group';
$string['groupname'] = 'Group name';
$string['groupnameplaceholder'] = 'For example: TOEIC Part 5 study group';
$string['searchmembers'] = 'Add members';
$string['searchplaceholder'] = 'Type at least 2 characters of a name';
$string['nosearchresults'] = 'No one found.';
$string['selectedmembers'] = 'Selected members';
$string['nomembersselected'] = 'No members selected yet.';
$string['yourgroups'] = 'Your groups';
$string['nogroups'] = 'You are not in any chat group yet.';
$string['membercount'] = '{$a} members';
$string['owner'] = 'Owner';
$string['openchat'] = 'Open chat';
$string['manage'] = 'Manage';
$string['closemanage'] = 'Close';
$string['save'] = 'Save';
$string['cancel'] = 'Cancel';
$string['add'] = 'Add';
$string['remove'] = 'Remove';
$string['members'] = 'Members';
$string['leavegroup'] = 'Leave group';
$string['leaveconfirm'] = 'Leave this group? You will stop receiving its messages.';
$string['deletegroup'] = 'Delete group';
$string['deleteconfirm'] = 'Delete this group and all of its messages for everyone? This cannot be undone.';
$string['removeconfirm'] = 'Remove {$a} from this group?';
$string['directmessage'] = 'Direct message';
$string['directmessagehelp'] = 'Search for someone and start a private chat.';
$string['sendmessage'] = 'Send message';
$string['messagingdisabled'] = 'Messaging is disabled on this site.';

// Errors.
$string['invalidname'] = 'The group name must be between 1 and {$a} characters.';
$string['invaliduser'] = 'User {$a} cannot be added to a group.';
$string['cannotaddmember'] = '{$a} does not accept messages from you, so they cannot be added.';
$string['needmembers'] = 'Choose at least one other member.';
$string['toomanymembers'] = 'A group can have at most {$a} members.';
$string['toomanygroups'] = 'You can own at most {$a} groups.';
$string['groupnotfound'] = 'Group not found.';
$string['onlyowner'] = 'Only the group owner can do this.';
$string['cannotremoveowner'] = 'The owner cannot be removed. Leave the group or delete it instead.';
$string['notmember'] = 'This person is not in the group.';

// Real-time notifications.
$string['newmessagefrom'] = 'New message from {$a}';
$string['newgroupmessage'] = '{$a->from} in {$a->group}';

// Settings.
$string['settingschatpageicon'] = 'Message icon opens the chat page';
$string['settingschatpageicon_desc'] = 'The message icon in the top bar opens the full-screen chat page instead of the standard Moodle messaging drawer. Turn off to keep the drawer.';
$string['settingsrealtime'] = 'Real-time new message alerts';
$string['settingsrealtime_desc'] = 'Show a notice and refresh the unread counter when a new message arrives. Needs Redis (see README).';
$string['settingspollinterval'] = 'Check interval (seconds)';
$string['settingspollinterval_desc'] = 'How often an open tab asks for new messages. Each check costs one Redis command when there is nothing new. Between 2 and 60.';
$string['settingsmaxgroupmembers'] = 'Maximum members per group';
$string['settingsmaxgroupsperuser'] = 'Maximum groups one person can own';
$string['redisstatus'] = 'Redis connection';
$string['redisstatus_ok'] = 'Connected.';
$string['redisstatus_notconfigured'] = 'Not configured. Add $CFG->local_nttchat_redis to config.php (see the README of this plugin).';
$string['redisstatus_noext'] = 'The PHP "redis" extension is not installed.';
$string['redisstatus_failed'] = 'Configured but the server is not reachable. Chat still works; alerts are delayed to the core refresh.';

// Course chat rooms.
$string['courseroom'] = 'Course';
$string['courseroomhelp'] = 'Everyone enrolled in this course is in this room automatically.';
$string['courseroomreadonly'] = 'A course chat room follows the course enrolment list, so it cannot be edited here.';
$string['courseroomleave'] = 'You cannot leave a course chat room while you are enrolled. Use "Mute" in the messaging drawer to stop its notifications.';
$string['settingscourserooms'] = 'Automatic course chat rooms';
$string['settingscourserooms_desc'] = 'Each course gets one group chat room whose members are the people with an active enrolment. Members follow enrolment changes automatically. Turning this off keeps existing rooms but stops updating them.';
$string['tasksynccourserooms'] = 'Sync course chat rooms with enrolments';

// WebSocket.
$string['wsstatus'] = 'WebSocket server';
$string['wsstatus_running'] = 'Running: {$a->connections} connections from {$a->users} people, Redis channel connected: {$a->redis}.';
$string['wsstatus_down'] = 'Not running on port {$a}. Chat still works: browsers fall back to checking for new messages every few seconds. Start it with: php public/local/nttchat/cli/ws_server.php --verbose (see the README).';
$string['settingswsenabled'] = 'WebSocket push';
$string['settingswsenabled_desc'] = 'Deliver new messages and "typing" signals instantly over WebSocket. Needs the server in cli/ws_server.php running (see the README); when it is not running the chat falls back to polling automatically.';
$string['settingswsurl'] = 'Public WebSocket address';
$string['settingswsurl_desc'] = 'Address the browser connects to, for example wss://lms.example.com/nttchat-ws behind a reverse proxy. Leave empty to use the site host with the port below (ws:// for http sites, wss:// for https).';
$string['settingswsbind'] = 'Listen address';
$string['settingswsbind_desc'] = '127.0.0.1 (default) accepts only the reverse proxy on the same machine. Use 0.0.0.0 to accept connections from the network directly (development only; there is no TLS).';
$string['settingswsport'] = 'WebSocket port';
$string['settingswsorigins'] = 'Extra allowed origins';
$string['settingswsorigins_desc'] = 'One origin per line (for example https://lms.example.com). The site address is always allowed. Browsers from any other origin are refused, which stops other websites from using a visitor\'s session.';
$string['settingswsmaxconn'] = 'Maximum connections';
$string['settingswsmaxconn_desc'] = 'Per server process. The operating system limit of select() is about 1000.';

// More errors.
$string['errorconversationnotfound'] = 'Conversation not found.';
$string['errorinvaliduser'] = 'You cannot start a chat with this person.';
$string['errorcannotmessage'] = 'This person does not accept messages from you.';

// Chat page.
$string['chatmenuitem'] = 'Chat';
$string['chatpagetitle'] = 'Chat';
$string['chatsearchplaceholder'] = 'Search chats';
$string['chatnewchat'] = 'New chat';
$string['chatnewgroup'] = 'New group';
$string['chattabsall'] = 'All';
$string['chattabsdirect'] = 'Direct';
$string['chattabsgroups'] = 'Groups';
$string['chatnoconversations'] = 'No chats yet. Start one with the pencil button.';
$string['chatnomatches'] = 'No chat matches your search.';
$string['chatemptytitle'] = 'Your messages';
$string['chatemptytext'] = 'Pick a chat on the left or start a new one.';
$string['chatplaceholder'] = 'Write a message';
$string['chatsend'] = 'Send';
$string['chattyping'] = '{$a} is typing';
$string['chattypingmany'] = 'Several people are typing';
$string['chatonline'] = 'Online';
$string['chatlive'] = 'Live';
$string['chatreconnecting'] = 'Reconnecting';
$string['chatdelayed'] = 'Live updates are off, so this page refreshes every few seconds.';
$string['chatpolling'] = 'Auto-refresh';
$string['chatloadolder'] = 'Earlier messages';
$string['chatnomessages'] = 'No messages yet. Say hello!';
$string['chatsendfailed'] = 'Delivery not confirmed. Check before retrying.';
$string['chatsendreason'] = 'Send error: {$a}';
$string['chatsendnotallowed'] = 'Moodle does not currently allow you to send in this conversation. Check messaging permissions and the recipient’s privacy or contact settings with an administrator.';
$string['chatunknownsenderror'] = 'No error details were returned. Check your connection and session.';
$string['chatdetails'] = 'Details';
$string['chattoday'] = 'Today';
$string['chatyesterday'] = 'Yesterday';
$string['chatstartchat'] = 'Start a chat';
$string['chatback'] = 'Back';
$string['chatyou'] = 'You';
$string['chatmanagegroups'] = 'Manage groups';
$string['chatpicker'] = 'Search people';
$string['chatpickerempty'] = 'Type a name to search.';
$string['chatloaderror'] = 'Could not load. Try again.';
$string['chatretry'] = 'Retry';
$string['chatgroupdetails'] = 'Group details';
$string['chatconversationmuted'] = 'Muted';

$string['filtergroups'] = 'Filter groups by name';
$string['filtergroupsnomatches'] = 'No groups match your search.';

// Privacy.
$string['privacy:metadata:redis'] = 'Short-lived "new message" alerts are kept in Redis for at most one day (and at most 100 per recipient) so that the chat can catch up after a dropped connection. The messages themselves are stored by the core messaging system.';
$string['privacy:metadata:redis:userid'] = 'The ID of the user who receives the alert (the alert is stored in that user\'s inbox).';
$string['privacy:metadata:redis:conversationid'] = 'The ID of the conversation the message belongs to.';
$string['privacy:metadata:redis:messageid'] = 'The ID of the new message.';
$string['privacy:metadata:redis:senderid'] = 'The ID of the user who sent the message.';
$string['privacy:metadata:redis:sendername'] = 'The full name of the user who sent the message.';
$string['privacy:metadata:redis:groupname'] = 'The name of the group conversation (empty for one-to-one chats).';
$string['privacy:metadata:redis:preview'] = 'A preview of the message text (up to 120 characters).';
$string['privacy:metadata:redis:timecreated'] = 'The time the message was sent.';
$string['privacy:path:inbox'] = 'New-message alerts (Redis)';

$string['chatjumplatest'] = 'Jump to latest messages';
