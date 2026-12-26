<?php
// This file is part of Moodle - http://moodle.org/
//
// Moodle is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.

/**
 * Theme NTT hook callbacks: nạp JS bổ trợ cho treeview của block Navigation và gắn bảng điều khiển React vào trang
 * Quiz > Results > Grades.
 *
 * Chỉ nạp tài sản của theme và in thêm một khung rỗng (host) cho React; không thay đổi logic PHP của Moodle.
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
}
