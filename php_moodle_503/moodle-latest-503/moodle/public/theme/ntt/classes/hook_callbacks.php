<?php
// This file is part of Moodle - http://moodle.org/
//
// Moodle is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.

/**
 * Theme NTT hook callbacks: nạp JS bổ trợ cho treeview của block Navigation và gắn các island React vào trang quiz
 * (Results > Grades, trang vào quiz, trang tóm tắt trước khi nộp bài) và trang Messages (thông báo "chọn một cuộc trò chuyện").
 *
 * Chỉ nạp tài sản của theme, chuyển chuỗi ngôn ngữ và in thêm một khung rỗng (host) cho React; không thay đổi logic PHP của
 * Moodle.
 *
 * @package    theme_ntt
 * @copyright  2026 NTT
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace theme_ntt;

defined('MOODLE_INTERNAL') || die();

/**
 * Hook callbacks của theme.
 */
class hook_callbacks {

    /**
     * Các chuỗi của bảng điều khiển báo cáo quiz. Mỗi khoá <tên> là chuỗi qr_<tên> trong lang/<ngôn ngữ>/theme_ntt.php và là
     * thuộc tính cùng tên trong js/esm/src/quizReportModel.ts (DEFAULT_STRINGS).
     */
    private const QUIZ_REPORT_STRINGS = [
        'title', 'options', 'kpi_attempts', 'kpi_attempts_hint', 'kpi_students', 'kpi_students_hint', 'kpi_average',
        'kpi_average_hint', 'kpi_pass', 'kpi_pass_hint', 'kpi_hardest', 'kpi_hardest_hint', 'ds_distribution',
        'ds_questions', 'type_bar', 'type_line', 'type_pie', 'chart_type', 'data_shown', 'export_png', 'export_csv',
        'show_table', 'students', 'average', 'questions', 'x_grade', 'x_question',
        'tier_high', 'tier_good', 'tier_fair', 'tier_low', 'level_easy', 'level_medium', 'level_hard',
        'fig_distribution', 'fig_distribution_sub', 'fig_tiers', 'fig_tiers_sub', 'fig_questions',
        'fig_questions_sub', 'fig_levels', 'fig_levels_sub', 'col_range', 'col_students', 'col_share', 'col_question',
        'col_average', 'col_max', 'col_percent', 'col_tier', 'col_class', 'col_questions', 'note_bin', 'approximate',
        'empty',
    ];

    /**
     * Các chuỗi của trang vào quiz. Mỗi khoá <tên> là chuỗi ql_<tên> trong lang/<ngôn ngữ>/theme_ntt.php và là thuộc tính cùng
     * tên trong js/esm/src/QuizLanding.tsx (DEFAULT_STRINGS).
     */
    private const QUIZ_LANDING_STRINGS = [
        'summary', 'grade_label', 'attempts_made', 'open_report', 'none', 'attempts_title', 'trend', 'col_attempt',
        'col_actions',
    ];

    /**
     * Trạng thái của một lượt làm: khoá <tên> là chuỗi state<tên> của mod_quiz (chính chuỗi Moodle in ở dòng "Status") và là
     * thuộc tính state_<tên> của DEFAULT_STRINGS. React so khớp ô trạng thái với các tên này để nhận ra trạng thái ở mọi ngôn ngữ.
     */
    private const QUIZ_ATTEMPT_STATES = ['inprogress', 'overdue', 'finished', 'abandoned'];

    /**
     * Các chuỗi của trang tóm tắt trước khi nộp bài. Mỗi khoá <tên> là chuỗi qs_<tên> trong lang/<ngôn ngữ>/theme_ntt.php và là
     * thuộc tính cùng tên trong js/esm/src/QuizSummary.tsx (DEFAULT_STRINGS).
     */
    private const QUIZ_SUMMARY_STRINGS = [
        'overview', 'banner_todo', 'banner_done', 'banner_info', 'go_first', 'answered', 'unanswered', 'flagged',
        'questions', 'show_details', 'hide_details',
    ];

    /**
     * Các chuỗi của trang Messages. Mỗi khoá <tên> là chuỗi msg_<tên> trong lang/<ngôn ngữ>/theme_ntt.php và là thuộc tính cùng
     * tên trong js/esm/src/MessagesEmpty.tsx (DEFAULT_STRINGS).
     */
    private const MESSAGES_STRINGS = ['title', 'text', 'action', 'back'];

    /**
     * Nạp script cho phép thu gọn node cấp 1 của block Navigation / Settings.
     *
     * @param \core\hook\output\before_standard_top_of_body_html_generation $hook
     */
    public static function before_standard_top_of_body_html_generation(
        \core\hook\output\before_standard_top_of_body_html_generation $hook
    ): void {
        global $PAGE;

        $PAGE->requires->js('/theme/ntt/js/tree-collapsible.js');
        self::add_quiz_report_dashboard($hook);
        self::add_quiz_landing($hook);
        self::add_quiz_summary($hook);
        self::add_messages($hook);
        self::add_logout_dialog($hook);
    }

    /**
     * Trang Quiz > Results > Grades (mod/quiz/report.php?mode=overview): in khung rỗng để React dựng thẻ tổng quan và
     * biểu đồ phía trên báo cáo của Moodle. Số liệu React lấy từ chính HTML Moodle đã in; PHP chỉ chuyển các chuỗi ngôn ngữ.
     *
     * Script nhỏ thêm lớp ntt-qr-pending để ẩn nội dung báo cáo trong lúc React đang nạp (khỏi nhảy bố cục); lớp tự gỡ sau
     * 1,5 giây nếu React không chạy, nên báo cáo của Moodle luôn hiện đầy đủ.
     *
     * @param \core\hook\output\before_standard_top_of_body_html_generation $hook
     */
    private static function add_quiz_report_dashboard(
        \core\hook\output\before_standard_top_of_body_html_generation $hook
    ): void {
        global $PAGE;

        if (!$PAGE->has_set_url() || $PAGE->pagetype !== 'mod-quiz-report' || $PAGE->url->get_param('mode') !== 'overview') {
            return;
        }

        $strings = new \stdClass();
        foreach (self::QUIZ_REPORT_STRINGS as $key) {
            $strings->{$key} = get_string('qr_' . $key, 'theme_ntt');
        }

        $hook->add_html(\html_writer::script(
            "(function(){var b=document.body;b.classList.add('ntt-qr-pending');" .
            "window.setTimeout(function(){b.classList.remove('ntt-qr-pending');},1500);})();"
        ));
        $hook->add_html($hook->renderer->render_react_component(
            'theme_ntt/QuizReportDashboard',
            (object) ['strings' => $strings]
        ));
    }

    /**
     * Trang vào quiz (mod/quiz/view.php): in khung rỗng để React dựng thẻ tóm tắt và bảng các lượt làm. Số liệu React lấy từ chính
     * HTML Moodle đã in; PHP chỉ chuyển các chuỗi ngôn ngữ (kèm tên bốn trạng thái của lượt làm, lấy từ gói ngôn ngữ của quiz).
     *
     * Script nhỏ thêm lớp ntt-ql-pending để ẩn nội dung trang trong lúc React đang nạp (khỏi nhảy bố cục); lớp tự gỡ sau 1,5 giây
     * nếu React không chạy, nên trang của Moodle luôn hiện đầy đủ.
     *
     * @param \core\hook\output\before_standard_top_of_body_html_generation $hook
     */
    private static function add_quiz_landing(
        \core\hook\output\before_standard_top_of_body_html_generation $hook
    ): void {
        global $PAGE;

        if (!$PAGE->has_set_url() || $PAGE->pagetype !== 'mod-quiz-view') {
            return;
        }

        $strings = new \stdClass();
        foreach (self::QUIZ_LANDING_STRINGS as $key) {
            $strings->{$key} = get_string('ql_' . $key, 'theme_ntt');
        }
        foreach (self::QUIZ_ATTEMPT_STATES as $state) {
            $strings->{'state_' . $state} = get_string('state' . $state, 'quiz');
        }

        $hook->add_html(\html_writer::script(
            "(function(){var b=document.body;b.classList.add('ntt-ql-pending');" .
            "window.setTimeout(function(){b.classList.remove('ntt-ql-pending');},1500);})();"
        ));
        $hook->add_html($hook->renderer->render_react_component(
            'theme_ntt/QuizLanding',
            (object) ['strings' => $strings]
        ));
    }

    /**
     * Trang tóm tắt bài làm trước khi nộp (mod/quiz/summary.php): in khung rỗng để React dựng thẻ tổng quan (banner, số câu đã
     * trả lời, lưới ô câu hỏi) phía trên bảng của Moodle. Số liệu React lấy từ chính bảng Moodle đã in; PHP chỉ chuyển các chuỗi
     * ngôn ngữ. Hai form "Return to attempt" / "Submit all and finish" và hộp xác nhận nộp bài vẫn là của Moodle.
     *
     * Script nhỏ thêm lớp ntt-qs-pending để ẩn nội dung trang trong lúc React đang nạp (khỏi nhảy bố cục); lớp tự gỡ sau 1,5 giây
     * nếu React không chạy, nên trang của Moodle luôn hiện đầy đủ.
     *
     * @param \core\hook\output\before_standard_top_of_body_html_generation $hook
     */
    private static function add_quiz_summary(
        \core\hook\output\before_standard_top_of_body_html_generation $hook
    ): void {
        global $PAGE;

        if (!$PAGE->has_set_url() || $PAGE->pagetype !== 'mod-quiz-summary') {
            return;
        }

        $strings = new \stdClass();
        foreach (self::QUIZ_SUMMARY_STRINGS as $key) {
            $strings->{$key} = get_string('qs_' . $key, 'theme_ntt');
        }

        $hook->add_html(\html_writer::script(
            "(function(){var b=document.body;b.classList.add('ntt-qs-pending');" .
            "window.setTimeout(function(){b.classList.remove('ntt-qs-pending');},1500);})();"
        ));
        $hook->add_html($hook->renderer->render_react_component(
            'theme_ntt/QuizSummary',
            (object) ['strings' => $strings]
        ));
    }

    /**
     * Trang Messages (message/index.php): in khung rỗng để React thêm vào ô bên phải lời nhắn "chọn một cuộc trò chuyện" (khi
     * chưa mở hội thoại nào; Moodle để trống ô này) và nút quay lại cho điện thoại. React không đọc dữ liệu nào của Moodle; PHP chỉ
     * chuyển các chuỗi ngôn ngữ.
     *
     * @param \core\hook\output\before_standard_top_of_body_html_generation $hook
     */
    private static function add_messages(
        \core\hook\output\before_standard_top_of_body_html_generation $hook
    ): void {
        global $PAGE;

        if (!$PAGE->has_set_url() || $PAGE->pagetype !== 'message-index') {
            return;
        }

        $strings = new \stdClass();
        foreach (self::MESSAGES_STRINGS as $key) {
            $strings->{$key} = get_string('msg_' . $key, 'theme_ntt');
        }

        $hook->add_html($hook->renderer->render_react_component(
            'theme_ntt/MessagesEmpty',
            (object) ['strings' => $strings]
        ));
    }

    /**
     * Mọi trang của người đã đăng nhập: hộp xác nhận trượt từ trên xuống khi bấm "Log out" (island LogoutDialog). Liên kết
     * đăng xuất của Moodle giữ nguyên; dùng chuỗi sẵn có của Moodle nên theo đúng ngôn ngữ người dùng.
     *
     * @param \core\hook\output\before_standard_top_of_body_html_generation $hook
     */
    private static function add_logout_dialog(
        \core\hook\output\before_standard_top_of_body_html_generation $hook
    ): void {
        if (!isloggedin()) {
            return;
        }

        $hook->add_html($hook->renderer->render_react_component('theme_ntt/LogoutDialog', (object) ['strings' => [
            'title' => get_string('confirm'),
            'text' => get_string('logoutconfirm'),
            'cancel' => get_string('cancel'),
            'confirm' => get_string('logout'),
        ]]));
    }
}
