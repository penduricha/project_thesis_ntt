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
 * Defines the import questions form.
 *
 * @package    qbank_importquestions
 * @copyright  1999 onwards Martin Dougiamas  {@link http://moodle.com}
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */


require_once(__DIR__ . '/../../../config.php');
require_once($CFG->dirroot . '/question/editlib.php');
require_once($CFG->dirroot . '/question/format.php');
require_once($CFG->dirroot . '/question/renderer.php');
require_once($CFG->libdir . '/filelib.php');

use qbank_importquestions\form\question_import_form;
use qbank_importquestions\form\server_import_form;

/**
 * Load and validate the question format handler before downloading or parsing content.
 *
 * @param string $format short name of the format plugin (e.g. gift, xml).
 * @param moodle_url $returnurl redirect target for errors.
 * @return qformat_default
 * @throws moodle_exception if the format plugin is missing or cannot import.
 */
function qbank_importquestions_load_format(string $format, moodle_url $returnurl): qformat_default
{
    global $CFG;

    $cleanformat = clean_param($format, PARAM_PLUGIN);
    $formatfile = $CFG->dirroot . '/question/format/' . $cleanformat . '/format.php';
    if ($cleanformat === '' || !is_readable($formatfile)) {
        throw new moodle_exception('formatnotfound', 'question', $returnurl->out(), $format);
    }

    require_once($formatfile);
    $classname = 'qformat_' . $cleanformat;
    if (!class_exists($classname)) {
        throw new moodle_exception('formatnotfound', 'question', $returnurl->out(), $format);
    }

    $qformat = new $classname();
    if (!$qformat->provide_import()) {
        throw new moodle_exception('cannotimportformat', 'question', $returnurl->out());
    }
    return $qformat;
}

/**
 * Determine an appropriate local temporary filename for a server download.
 *
 * @param qformat_default $qformat instantiated format plugin.
 * @param stdClass $form submitted server form data.
 * @return string
 */
function qbank_importquestions_server_filename(qformat_default $qformat, stdClass $form): string
{
    $urlpath = (string) parse_url(trim((string) ($form->serverpath ?? '')), PHP_URL_PATH);
    $urlext = strtolower(pathinfo($urlpath, PATHINFO_EXTENSION));
    $expectedmime = $qformat->mime_type();

    if ($expectedmime === 'application/zip') {
        $ext = ($urlext === 'dat') ? 'dat' : 'zip';
    } else {
        $formatext = ltrim((string) $qformat->export_file_extension(), '.');
        $ext = $formatext !== '' ? $formatext : ($urlext !== '' ? $urlext : 'txt');
    }

    return 'server_import.' . $ext;
}

/**
 * Build the sanitized target URL for the remote question server request.
 *
 * @param stdClass $form submitted server form data.
 * @return moodle_url
 */
function qbank_importquestions_build_server_url(stdClass $form): moodle_url
{
    $scheme = ($form->serverscheme ?? 'http') === 'https' ? 'https' : 'http';
    $host = trim((string) ($form->serverhost ?? ''));
    $port = (int) ($form->serverport ?? 0);
    $rawpath = preg_replace('/#.*$/', '', trim((string) ($form->serverpath ?? '/')));
    $path = '/' . ltrim((string) $rawpath, '/');

    $url = new moodle_url("{$scheme}://{$host}:{$port}{$path}");

    // Query parameters are only meaningful for a REST API; a direct file URL is downloaded as is.
    if (($form->servertype ?? 'rest') === 'rest') {
        $params = ['format' => $form->serverformat];
        if (!empty($form->serverbankid)) {
            $params['bank'] = $form->serverbankid;
        }
        if (!empty($form->servertopic)) {
            $params['topic'] = $form->servertopic;
        }
        if (!empty($form->serverlimit)) {
            $params['limit'] = (int) $form->serverlimit;
        }
        $url->params($params);
    }

    return $url;
}

/**
 * Validate the downloaded file before passing it into the question format parser.
 *
 * Catches empty payloads, accidental HTML error/login pages with HTTP 200, JSON error
 * responses, invalid UTF-8 text, and malformed XML using constant memory where possible.
 *
 * @param string $targetfile local path where response bytes were written.
 * @param string $format chosen import format name.
 * @param string $contenttype HTTP Content-Type header value.
 * @param ?qformat_default $qformat instantiated format plugin, if available.
 * @param moodle_url $returnurl redirect target for error messages.
 * @throws moodle_exception when validation fails.
 */
function qbank_importquestions_validate_downloaded_file(
    string $targetfile,
    string $format,
    string $contenttype,
    ?qformat_default $qformat,
    moodle_url $returnurl
): void {
    $component = 'qbank_importquestions';
    $size = is_file($targetfile) ? filesize($targetfile) : false;
    if ($size === false || $size === 0) {
        @unlink($targetfile);
        throw new moodle_exception('servererror', $component, $returnurl->out(), get_string('servererror_empty', $component));
    }

    $head = file_get_contents($targetfile, false, null, 0, 65536);
    if ($head === false) {
        @unlink($targetfile);
        throw new moodle_exception('uploadproblem');
    }

    $trimmed = ltrim((string) preg_replace('/^\xEF\xBB\xBF/', '', $head));
    $iszip = $qformat && $qformat->mime_type() === 'application/zip';
    if (!$iszip && $trimmed === '' && $size <= 65536) {
        @unlink($targetfile);
        throw new moodle_exception('servererror', $component, $returnurl->out(), get_string('servererror_empty', $component));
    }

    $mime = strtolower(trim(explode(';', $contenttype)[0]));
    if ($format !== 'xhtml' && (
        $mime === 'text/html' ||
        $mime === 'application/xhtml+xml' ||
        preg_match('/^(?:<!doctype\s+html|<html\b)/i', $trimmed)
    )) {
        @unlink($targetfile);
        throw new moodle_exception(
            'servererror',
            $component,
            $returnurl->out(),
            get_string('servererror_htmlresponse', $component, $format)
        );
    }

    if (in_array($mime, ['application/json', 'application/problem+json'], true) || (
        preg_match('/^(?:\{"|\[\{)/', $trimmed) &&
        json_decode((string) file_get_contents($targetfile, false, null, 0, 1048576)) !== null
    )) {
        @unlink($targetfile);
        throw new moodle_exception(
            'servererror',
            $component,
            $returnurl->out(),
            get_string('servererror_jsonresponse', $component, $format)
        );
    }

    if ($format === 'xml' && class_exists('XMLReader')) {
        $prev = libxml_use_internal_errors(true);
        libxml_clear_errors();
        $reader = new XMLReader();
        $opened = @$reader->open($targetfile, null, LIBXML_NONET);
        $valid = $opened;
        if ($valid) {
            while (@$reader->read()) {
                // Stream-validate XML syntax with constant memory.
            }
            $valid = libxml_get_last_error() === false;
        }
        $err = libxml_get_last_error();
        if ($opened) {
            $reader->close();
        }
        libxml_clear_errors();
        libxml_use_internal_errors($prev);
        if (!$valid) {
            @unlink($targetfile);
            $reason = $err ? trim($err->message) : 'malformed XML';
            throw new moodle_exception(
                'servererror',
                $component,
                $returnurl->out(),
                get_string('servererror_invalidxml', $component, $reason)
            );
        }
    }

    if (!$iszip && $size <= 16 * 1024 * 1024 && !mb_check_encoding((string) file_get_contents($targetfile), 'UTF-8')) {
        @unlink($targetfile);
        throw new moodle_exception(
            'servererror',
            $component,
            $returnurl->out(),
            get_string('servererror_invalidutf8', $component)
        );
    }
}

/**
 * Download the questions from the other server into a local file.
 *
 * Uses Moodle's curl class, so the "HTTP security" settings (blocked hosts / allowed ports) still apply.
 *
 * @param stdClass $form the submitted data of the server import form.
 * @param string $targetfile the local file to write to.
 * @param moodle_url $returnurl where the "Continue" link of an error page should go.
 * @param ?qformat_default $qformat instantiated format plugin, used for Accept header & validation.
 * @throws moodle_exception if the server cannot be reached or returns nothing usable.
 */
function qbank_importquestions_fetch_from_server(
    stdClass $form,
    string $targetfile,
    moodle_url $returnurl,
    ?qformat_default $qformat = null
): void {
    $component = 'qbank_importquestions';
    $scheme = ($form->serverscheme ?? 'http') === 'https' ? 'https' : 'http';
    $url = qbank_importquestions_build_server_url($form);

    $headers = [];
    if ($qformat && ($expectedmime = $qformat->mime_type())) {
        $headers[] = 'Accept: ' . $expectedmime . ', */*;q=0.8';
    }

    $timeout = max(1, (int) ($form->servertimeout ?? 15));
    $options = [
        'CURLOPT_TIMEOUT' => $timeout,
        'CURLOPT_CONNECTTIMEOUT' => min(10, $timeout),
        'CURLOPT_ENCODING' => '',
        'filepath' => $targetfile,
    ];

    if (($form->serverauth ?? 'none') === 'token') {
        // Send the token both ways, so the backend can use whichever it prefers.
        $headers[] = 'Authorization: Bearer ' . $form->servertoken;
        $headers[] = 'X-API-Key: ' . $form->servertoken;
    } else if (($form->serverauth ?? 'none') === 'basic') {
        $options['CURLOPT_HTTPAUTH'] = CURLAUTH_BASIC;
        $options['CURLOPT_USERPWD'] = ($form->serverusername ?? '') . ':' . ($form->serverpassword ?? '');
    }

    if ($scheme === 'https' && empty($form->serververifyssl)) {
        $options['CURLOPT_SSL_VERIFYPEER'] = false;
        $options['CURLOPT_SSL_VERIFYHOST'] = 0;
    }

    $curl = new curl();
    $curl->setHeader($headers);
    $result = $curl->download_one($url->out(false), null, $options);

    $info = $curl->get_info();
    $httpcode = (int) ($info['http_code'] ?? 0);
    if ($curl->get_errno() || $result === false) {
        @unlink($targetfile);
        throw new moodle_exception('servererror', $component, $returnurl->out(), $curl->error);
    }
    if (is_string($result) && $result !== '') {
        // Moodle's HTTP security helper blocks disallowed hosts/ports by returning the block reason string.
        @unlink($targetfile);
        throw new moodle_exception('servererror', $component, $returnurl->out(), $result);
    }
    if ($httpcode !== 200) {
        @unlink($targetfile);
        throw new moodle_exception(
            'servererror',
            $component,
            $returnurl->out(),
            get_string('servererror_http', $component, $httpcode)
        );
    }

    qbank_importquestions_validate_downloaded_file(
        $targetfile,
        (string) ($form->serverformat ?? ''),
        (string) ($info['content_type'] ?? ''),
        $qformat,
        $returnurl
    );
}

require_login();
core_question\local\bank\helper::require_plugin_enabled('qbank_importquestions');
list($thispageurl, $contexts, $cmid, $cm, $module, $pagevars) =
    question_edit_setup('import', '/question/bank/importquestions/import.php');

// Get display strings.
$txt = new stdClass();
$txt->importerror = get_string('importerror', 'question');
$txt->importquestions = get_string('importquestions', 'question');

list($catid, $catcontext) = explode(',', $pagevars['cat']);
if (!$category = $DB->get_record("question_categories", ['id' => $catid])) {
    throw new moodle_exception('nocategory', 'question');
}

$categorycontext = context::instance_by_id($category->contextid);
$category->context = $categorycontext;
// This page can be called without cmid in which case.
// We get the context from the category object.
if ($contexts === null) { // Need to get the course from the chosen category.
    $contexts = new core_question\local\bank\question_edit_contexts($categorycontext);
    $thiscontext = $contexts->lowest();
    [$module, $cm] = get_module_from_cmid($thiscontext->instanceid);
    require_login($cm->course, false, $cm);
    $contexts->require_one_edit_tab_cap($edittab);
}

$PAGE->set_url($thispageurl);

$formcustomdata = [
    'contexts' => $contexts->having_one_edit_tab_cap('import'),
    'defaultcategory' => $pagevars['cat'],
];

// Business 1: import questions from a file.
$importform = new question_import_form($thispageurl, $formcustomdata);

// Business 2: import questions from another server.
// Moodle makes a request to a host chosen by the user, so this is limited to site administrators.
$serverform = is_siteadmin() ? new server_import_form($thispageurl, $formcustomdata) : null;

if ($importform->is_cancelled() || ($serverform && $serverform->is_cancelled())) {
    redirect($thispageurl);
}
// Page header.
$PAGE->set_title($txt->importquestions);
$PAGE->set_heading($COURSE->fullname);
$PAGE->activityheader->disable();
$PAGE->set_show_navigation_footer(false);

echo $OUTPUT->header();

// Print horizontal nav if needed.
$renderer = $PAGE->get_renderer('core_question', 'bank');

$qbankaction = new \core_question\output\qbank_action_menu($thispageurl);
echo $renderer->render($qbankaction);

// Work out which of the two forms was submitted. Both end up in the same $import object,
// so the real import below is shared.
$import = null;

if ($form = $importform->get_data()) {
    // Work out if this is an uploaded file.
    // Or one from the filesarea.
    $realfilename = $importform->get_new_filename('newfile');
    $importfile = make_request_directory() . "/{$realfilename}";
    if (!$result = $importform->save_file('newfile', $importfile, true)) {
        throw new moodle_exception('uploadproblem');
    }

    $qformat = qbank_importquestions_load_format($form->format, $thispageurl);

    $import = (object) [
        'format' => $form->format,
        'qformat' => $qformat,
        'category' => $category,
        'importfile' => $importfile,
        'realfilename' => $realfilename,
        'matchgrades' => $form->matchgrades,
        'catfromfile' => !empty($form->catfromfile),
        'contextfromfile' => !empty($form->contextfromfile),
        'stoponerror' => $form->stoponerror,
    ];
} else if ($serverform && ($serverdata = $serverform->get_data())) {
    if (!is_siteadmin()) {
        throw new moodle_exception(
            'nopermissions',
            'error',
            $thispageurl->out(),
            get_string('importfromotherserver', 'qbank_importquestions')
        );
    }

    // Validate the selected question format before reaching out to the remote server.
    $qformat = qbank_importquestions_load_format($serverdata->serverformat, $thispageurl);

    // The category chosen in the server form is "categoryid,contextid".
    [$servercatid] = explode(',', $serverdata->servercategory);
    $servercategory = $DB->get_record('question_categories', ['id' => (int) $servercatid], '*', MUST_EXIST);
    $servercategory->context = context::instance_by_id($servercategory->contextid);

    $realfilename = qbank_importquestions_server_filename($qformat, $serverdata);
    $importfile = make_request_directory() . "/{$realfilename}";
    qbank_importquestions_fetch_from_server($serverdata, $importfile, $thispageurl, $qformat);

    $import = (object) [
        'format' => $serverdata->serverformat,
        'qformat' => $qformat,
        'category' => $servercategory,
        'importfile' => $importfile,
        'realfilename' => $realfilename,
        'matchgrades' => $serverdata->servermatchgrades,
        'catfromfile' => !empty($serverdata->servercatfromfile),
        'contextfromfile' => !empty($serverdata->servercontextfromfile),
        'stoponerror' => $serverdata->serverstoponerror,
    ];
}

// A form was submitted and the data is ready to be imported.
if ($import) {
    $qformat = $import->qformat ?? qbank_importquestions_load_format($import->format, $thispageurl);

    // Load data into class.
    $qformat->setCategory($import->category);
    $qformat->setContexts($contexts->having_one_edit_tab_cap('import'));
    $qformat->setCourse($COURSE);
    $qformat->setFilename($import->importfile);
    $qformat->setRealfilename($import->realfilename);
    $qformat->setMatchgrades($import->matchgrades);
    $qformat->setCatfromfile($import->catfromfile);
    $qformat->setContextfromfile($import->contextfromfile);
    $qformat->setStoponerror($import->stoponerror);

    // Do anything before that we need to.
    if (!$qformat->importpreprocess()) {
        throw new moodle_exception('cannotimport', '', $thispageurl->out());
    }

    // Process the uploaded file.
    if (!$qformat->importprocess()) {
        throw new moodle_exception('cannotimport', '', $thispageurl->out());
    }

    // In case anything needs to be done after.
    if (!$qformat->importpostprocess()) {
        throw new moodle_exception('cannotimport', '', $thispageurl->out());
    }

    // Log the import into this category.
    $eventparams = [
        'contextid' => $qformat->category->contextid,
        'other' => ['format' => $import->format, 'categoryid' => $qformat->category->id],
    ];
    $event = \core\event\questions_imported::create($eventparams);
    $event->trigger();

    $params = $thispageurl->params() + ['category' => $qformat->category->id . ',' . $qformat->category->contextid];
    echo $OUTPUT->continue_button(new moodle_url('/question/edit.php', $params));
    echo $OUTPUT->footer();
    exit;
}

// Business 1: title + form (unchanged).
echo $OUTPUT->heading_with_help($txt->importquestions, 'importquestions', 'question');
$importform->display();

// Business 2: its own title + its own form, with its own "Expand all" link and sub-sections.
if ($serverform) {
    echo html_writer::start_div('mt-5');
    echo $OUTPUT->heading_with_help(
        get_string('importfromotherserver', 'qbank_importquestions'),
        'importfromotherserver',
        'qbank_importquestions'
    );
    $serverform->display();
    echo html_writer::end_div();
}

echo $OUTPUT->footer();