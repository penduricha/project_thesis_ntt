#!/usr/bin/env bash
# GitHub-hosted, disposable runner only. Never point this at a developer's
# existing Docker engine: installation creates a Moodle database and data.
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == true && "${CI:-}" == true && -n "${GITHUB_RUN_ID:-}" ]] || {
  echo 'This destructive smoke test is restricted to a disposable GitHub Actions runner.' >&2; exit 1;
}
export COMPOSE_PROJECT_NAME="ntt-ci-${GITHUB_RUN_ID}-${GITHUB_RUN_ATTEMPT:-1}"
export MARIADB_PASSWORD='ci-db-only-34Fxa9'
export REDIS_PASSWORD='ci-redis-only-a8DT2p'
export JWT_SECRET='ci-only-jwt-secret-32-bytes-long-test-value'
export TOTP_MASTER_KEY_V2='Y2ktb25seS0zMi1ieXRlLWtleS0wMDAwMDAwMDAwMDA='
export AI_INTERNAL_TOKEN='ci-only-internal-token-not-a-secret-32-byte-test-value'
export MOODLE_WWWROOT='http://moodle.local:8001'
export MOODLE_UID="$(id -u)" MOODLE_GID="$(id -g)"
compose=(docker compose -f deploy/docker-compose.yml)
public=php_moodle_503/moodle-latest-503/moodle/public
probe="$public/__ntt_ci_probe.php"
[[ ! -e "$probe" ]] || { echo 'Refusing to overwrite an existing probe' >&2; exit 1; }
# Compose has fixed container_name values. Refuse collisions, even on CI.
if docker ps -a --format '{{.Names}}' | grep -qE '^ntt_(mariadb|moodle_php|nginx)$'; then
  echo 'Refusing to reuse existing named containers' >&2; exit 1
fi
trap 'rm -f "$probe"' EXIT
printf '%s\n' '<?php header("Content-Type: application/json"); echo json_encode(["sapi" => PHP_SAPI, "db_env_ok" => getenv("MOODLE_DB_HOST") === "mariadb" && getenv("MOODLE_DB_PASS") === "ci-db-only-34Fxa9", "server_port" => $_SERVER["SERVER_PORT"] ?? "", "path_info" => $_SERVER["PATH_INFO"] ?? ""]);' > "$probe"
"${compose[@]}" config --quiet
"${compose[@]}" up -d --wait mariadb
"${compose[@]}" up -d --build --no-deps moodle_php
"${compose[@]}" exec -T -u www-data moodle_php php /var/www/moodle/admin/cli/install_database.php \
    --agree-license --adminuser=admin --adminpass='Ci-only-Admin123!' \
    --adminemail=ci@example.invalid --fullname='CI test site' --shortname='CITest'
# Exercise the NTT child theme on this disposable Moodle, not just Boost.
"${compose[@]}" exec -T -u www-data moodle_php php /var/www/moodle/admin/cli/cfg.php --name=theme --set=ntt
# Real disposable course, created only on this fresh CI database.
export MOODLE_CI_COURSE_ID="$("${compose[@]}" exec -T -u www-data moodle_php php -r '
    define("CLI_SCRIPT", true);
    require "/var/www/moodle/config.php";
    require_once($CFG->dirroot . "/course/lib.php");
    \core\session\manager::set_user(get_admin());
    $category = $DB->get_field("course_categories", "id", ["id" => 1], MUST_EXIST);
    $course = create_course((object)["fullname" => "CI Drawer Course", "shortname" => "CI-Drawer", "category" => $category, "format" => "topics"]);
    echo $course->id;
')"
[[ "$MOODLE_CI_COURSE_ID" =~ ^[0-9]+$ ]] || { echo 'Unexpected course id' >&2; exit 1; }
# Exercise Moodle's real qformat_xml import pipeline against this disposable course/DB.
# The fixture has one synthetic four-option, single-answer question; it is not thesis data.
docker cp deploy/tests/fixtures/moodle-multichoice-smoke.xml ntt_moodle_php:/tmp/ntt-ci-multichoice.xml
"${compose[@]}" exec -T -u www-data moodle_php php -r '
    define("CLI_SCRIPT", true);
    require "/var/www/moodle/config.php";
    require_once($CFG->dirroot . "/lib/testing/generator/lib.php");
    require_once($CFG->dirroot . "/lib/questionlib.php");
    require_once($CFG->dirroot . "/question/format.php");
    require_once($CFG->dirroot . "/question/format/xml/format.php");
    \core\session\manager::set_user(get_admin());
    $course = $DB->get_record("course", ["shortname" => "CI-Drawer"], "*", MUST_EXIST);
    $generator = new testing_data_generator();
    $bank = $generator->create_module("qbank", ["course" => $course->id, "name" => "CI Import Bank"]);
    $context = context_module::instance((int)$bank->cmid);
    $category = question_get_default_category($context->id, true);
    if (!$category) { throw new RuntimeException("Could not create disposable qbank question category"); }
    $format = new qformat_xml();
    $format->setCategory($category);
    $format->setContexts([$context]);
    $format->setCourse($course);
    $format->setFilename("/tmp/ntt-ci-multichoice.xml");
    $format->setRealfilename("ntt-ci-multichoice.xml");
    $format->setMatchgrades("error");
    $format->setCatfromfile(false);
    $format->setContextfromfile(false);
    $format->setStoponerror(true);
    $format->set_display_progress(false);
    if (!$format->importpreprocess() || !$format->importprocess() || !$format->importpostprocess()) {
        throw new RuntimeException("Moodle qformat_xml import pipeline returned false");
    }
    $question = $DB->get_record_sql(
        "SELECT q.*, qbe.questioncategoryid AS importedcategory
           FROM {question} q
           JOIN {question_versions} qv ON qv.questionid = q.id
           JOIN {question_bank_entries} qbe ON qbe.id = qv.questionbankentryid
          WHERE q.name = :name",
        ["name" => "NTT CI Moodle XML Import Smoke"], MUST_EXIST);
    if ($question->qtype !== "multichoice" || (int)$question->importedcategory !== (int)$category->id) {
        throw new RuntimeException("Imported question type/category did not match the disposable target");
    }
    $answers = $DB->get_records("question_answers", ["question" => $question->id]);
    $correct = count(array_filter($answers, fn($answer) => abs((float)$answer->fraction - 1.0) < 0.000001));
    if (count($answers) !== 4 || $correct !== 1) {
        throw new RuntimeException("Imported question did not retain four answers and exactly one 100-percent answer");
    }
    echo "PASS: disposable Moodle qformat_xml import persisted one multichoice question with four options and one correct answer\n";
'
# Create only a disposable empty quiz and a teacher enrolment for UI checks.
export MOODLE_CI_QUIZ_CMID="$("${compose[@]}" exec -T -u www-data moodle_php php -r '
    define("CLI_SCRIPT", true);
    require "/var/www/moodle/config.php";
    require_once($CFG->dirroot . "/lib/testing/generator/lib.php");
    \core\session\manager::set_user(get_admin());
    $generator = new testing_data_generator();
    $course = $DB->get_record("course", ["shortname" => "CI-Drawer"], "*", MUST_EXIST);
    if (!$generator->enrol_user(get_admin()->id, $course->id, "editingteacher")) {
        throw new RuntimeException("Could not enrol CI teacher");
    }
    // Do not send welcome mail or mix generator output into the numeric fixture id.
    $DB->set_field("enrol", "customint1", 0, ["courseid" => $course->id, "enrol" => "manual"]);
    ob_start();
    $student = $generator->create_user(["firstname" => "CI", "lastname" => "GradeStudent"]);
    if (!$generator->enrol_user($student->id, $course->id, "student")) {
        throw new RuntimeException("Could not enrol CI student");
    }
    $quiz = $generator->create_module("quiz", ["course" => $course->id, "name" => "CI Quiz", "intro" => "Quiz introduction", "introformat" => FORMAT_HTML]);
    $output = ob_get_clean();
    if ($output !== "") { fwrite(STDERR, $output); }
    echo $quiz->cmid;
')"
[[ "$MOODLE_CI_QUIZ_CMID" =~ ^[0-9]+$ ]] || { echo 'Unexpected quiz cmid' >&2; exit 1; }
# NGINX's unrelated QBank upstream must resolve even though Spring is not part
# of this targeted smoke test. A disposable stub is never exposed to clients.
docker run -d --name ntt-ci-http-stub --network "${COMPOSE_PROJECT_NAME}_edge" \
    --network-alias be_web_admin nginx:1.27-alpine > /dev/null
"${compose[@]}" up -d --build --no-deps nginx
printf '127.0.0.1 moodle.local\n' | sudo tee -a /etc/hosts >/dev/null
# Browser integration exercises Moodle's own course drawer and the React mount, not a synthetic DOM.
npm install --prefix "$RUNNER_TEMP/moodle-real-browser" --no-save --no-audit --no-fund playwright-core@1.65.1 >/dev/null
export PLAYWRIGHT_MODULE="$RUNNER_TEMP/moodle-real-browser/node_modules/playwright-core/index.mjs"
export CHROMIUM_PATH="$(command -v google-chrome || command -v chromium || command -v chromium-browser || true)"
[[ -n "$CHROMIUM_PATH" ]] || { echo 'No Chrome/Chromium on CI runner' >&2; exit 1; }
# Profile test does not depend on the separate chat and drawer fixtures below.
node deploy/tests/test-moodle-real-profile.mjs
node deploy/tests/test-moodle-real-calendar.mjs
node deploy/tests/test-moodle-real-quiz-grade.mjs
node deploy/tests/test-moodle-real-grader-files.mjs
node deploy/tests/test-moodle-real-report-pages.mjs
# A separate disposable numeric grade item and two students for actual grading.
# This modifies only the fresh CI database, never a developer or production Moodle.
export MOODLE_CI_GRADE_FIXTURE="$("${compose[@]}" exec -T -u www-data moodle_php php -r '
    define("CLI_SCRIPT", true);
    require "/var/www/moodle/config.php";
    require_once($CFG->dirroot . "/lib/testing/generator/lib.php");
    require_once($CFG->libdir . "/gradelib.php");
    \core\session\manager::set_user(get_admin());
    $generator = new testing_data_generator();
    $course = $DB->get_record("course", ["shortname" => "CI-Drawer"], "*", MUST_EXIST);
    $first = $DB->get_record("user", ["firstname" => "CI", "lastname" => "GradeStudent"], "*", MUST_EXIST);
    ob_start();
    $second = $generator->create_user(["username" => "ci_grade_control", "firstname" => "CI", "lastname" => "GradeControl"]);
    if (!$generator->enrol_user($second->id, $course->id, "student")) {
        throw new RuntimeException("Could not enrol grade control student");
    }
    $item = $generator->create_grade_item(["courseid" => $course->id, "itemname" => "CI Manual Grade", "grademin" => 0, "grademax" => 100]);
    $generator->create_grade_grade(["itemid" => $item->id, "userid" => $first->id, "grade" => 64]);
    $generator->create_grade_grade(["itemid" => $item->id, "userid" => $second->id, "grade" => 88]);
    grade_regrade_final_grades($course->id);
    set_user_preference("grade_report_quickgrading", 1, get_admin()->id);
    $output = ob_get_clean();
    if ($output !== "") { fwrite(STDERR, $output); }
    echo json_encode(["course" => (int)$course->id, "item" => (int)$item->id, "first" => (int)$first->id, "second" => (int)$second->id]);
')"
node deploy/tests/test-moodle-real-grade-save.mjs
# Check persistence independently in Moodle's database, including an untouched student.
read -r grade_item grade_first grade_second <<< "$(node -e 'const f=JSON.parse(process.env.MOODLE_CI_GRADE_FIXTURE); console.log(f.item, f.first, f.second)')"
"${compose[@]}" exec -T -u www-data moodle_php php -r '
    define("CLI_SCRIPT", true);
    require "/var/www/moodle/config.php";
    [$itemid, $firstid, $secondid] = array_map("intval", array_slice($argv, 1));
    $first = $DB->get_field("grade_grades", "finalgrade", ["itemid" => $itemid, "userid" => $firstid], MUST_EXIST);
    $second = $DB->get_field("grade_grades", "finalgrade", ["itemid" => $itemid, "userid" => $secondid], MUST_EXIST);
    if (abs((float)$first - 82.5) > 0.00001 || abs((float)$second - 88) > 0.00001) {
        throw new RuntimeException("Unexpected saved grades in Moodle database: first=$first, second=$second");
    }
    echo "PASS: Moodle database confirms saved 82.5 and untouched 88\n";
' "$grade_item" "$grade_first" "$grade_second"
# Create only disposable CI accounts/conversations and exercise the deployed chat against core_message.
export MOODLE_CI_CHAT_FIXTURE="$("${compose[@]}" exec -T -u www-data moodle_php php -r '
    define("CLI_SCRIPT", true);
    require "/var/www/moodle/config.php";
    require_once($CFG->dirroot . "/user/lib.php");
    \core\session\manager::set_user(get_admin());
    set_config("messagingallusers", 1);
    $user = (object)["username" => "ci_chat_user", "firstname" => "Chat", "lastname" => "Tester", "email" => "chat@example.invalid", "confirmed" => 1, "auth" => "manual", "mnethostid" => $CFG->mnet_localhost_id, "password" => "Ci-only-Chat123!"];
    $uid = \core\user::create_user($user);
    set_user_preference("message_blocknoncontacts", \core_message\api::MESSAGE_PRIVACY_ONLYCONTACTS, (int)get_admin()->id);
    $direct = \core_message\api::create_conversation(\core_message\api::MESSAGE_CONVERSATION_TYPE_INDIVIDUAL, [(int)get_admin()->id, $uid]);
    $group = \core_message\api::create_conversation(\core_message\api::MESSAGE_CONVERSATION_TYPE_GROUP, [(int)get_admin()->id, $uid], "CI Chat Group");
    \core_message\api::send_message_to_conversation((int)get_admin()->id, $direct->id, "CI direct seed", FORMAT_PLAIN);
    \core_message\api::send_message_to_conversation((int)get_admin()->id, $group->id, "CI group seed", FORMAT_PLAIN);
    echo json_encode(["user" => $uid, "direct" => $direct->id, "group" => $group->id]);
')"
# Verify the exact reported scenario: recipient restricts contact; Moodle must deny, never bypass privacy.
read -r chat_user chat_direct <<< "$(node -e 'const f=JSON.parse(process.env.MOODLE_CI_CHAT_FIXTURE); console.log(f.user, f.direct)')"
diagnosis="$("${compose[@]}" exec -T -u www-data moodle_php php /var/www/moodle/public/local/nttchat/cli/diagnose_send.php --user="$chat_user" --conversation="$chat_direct")"
printf '%s\n' "$diagnosis" | grep -q 'Recipient effective privacy: contacts only'
printf '%s\n' "$diagnosis" | grep -q 'Moodle can_send_message_to_conversation: no'
node deploy/tests/test-moodle-real-chat-denied.mjs
# Recipient explicitly permits site users, then verify sending works in both directions.
"${compose[@]}" exec -T -u www-data moodle_php php -r '
    define("CLI_SCRIPT", true); require "/var/www/moodle/config.php";
    set_user_preference("message_blocknoncontacts", \core_message\api::MESSAGE_PRIVACY_SITE, (int)get_admin()->id);
'
diagnosis="$("${compose[@]}" exec -T -u www-data moodle_php php /var/www/moodle/public/local/nttchat/cli/diagnose_send.php --user="$chat_user" --conversation="$chat_direct")"
printf '%s\n' "$diagnosis" | grep -q 'Moodle can_send_message_to_conversation: yes'
node deploy/tests/test-moodle-real-chat.mjs
node deploy/tests/test-moodle-real-drawer.mjs
python3 deploy/tests/test_moodle_compose_http.py
