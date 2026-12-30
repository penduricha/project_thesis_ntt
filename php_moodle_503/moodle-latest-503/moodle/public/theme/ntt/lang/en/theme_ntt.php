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
 * Language strings (English) for theme_ntt.
 *
 * @package    theme_ntt
 * @copyright  2026 NTT
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

$string['brandcolor'] = 'Brand colour';
$string['brandcolor_desc'] = 'Overrides the primary colour. Leave empty to use the project blue (#004b87).';
$string['choosereadme'] = 'NTT is the thesis project theme. It is a child of Boost: same layouts and templates, with the project colours, Be Vietnam Pro font and rounded components.';
$string['configtitle'] = 'NTT';
$string['pluginname'] = 'NTT';
$string['privacy:metadata'] = 'The NTT theme does not store any personal data.';
$string['rawscss'] = 'Raw SCSS';
$string['rawscss_desc'] = 'SCSS or CSS added at the very end of the stylesheet.';
$string['rawscsspre'] = 'Raw initial SCSS';
$string['rawscsspre_desc'] = 'SCSS added before everything else, normally used to define variables.';

$string['drawer_current'] = 'Now viewing';
$string['profile_nav_title'] = 'Profile overview';
$string['profile_nav_hint'] = 'Jump to a section';
$string['calendar_quick_title'] = 'Month overview';
$string['calendar_quick_hint'] = 'Select a date to find it in Moodle’s calendar. Dots mark days with events.';
$string['calendar_quick_toggle'] = 'Show or hide month overview';
$string['grader_density'] = 'Compact rows';
$string['privatefiles_expand'] = 'Expand file list';

$string['grader_visible_students'] = 'Students on this page';
$string['qbank_view'] = 'Question list view';
$string['qbank_view_cards'] = 'Cards';
$string['qbank_view_table'] = 'Table';
$string['qbank_details'] = 'Details';
$string['qbank_expand_all'] = 'Expand all';
$string['qbank_collapse_all'] = 'Collapse all';
$string['qbank_count'] = 'Questions on this page';
$string['qbank_sort_by'] = 'Sort by';

$string['qr_title'] = 'Results overview';
$string['qr_options'] = 'Report options';
$string['qr_kpi_attempts'] = 'Attempts';
$string['qr_kpi_attempts_hint'] = '{$a} graded';
$string['qr_kpi_students'] = 'Students with a grade';
$string['qr_kpi_students_hint'] = 'Grading method: {$a}';
$string['qr_kpi_average'] = 'Average grade';
$string['qr_kpi_average_hint'] = '{$a} of the maximum';
$string['qr_kpi_pass'] = 'Scored 50% or more';
$string['qr_kpi_pass_hint'] = '{$a->count} of {$a->total} students';
$string['qr_kpi_hardest'] = 'Hardest question';
$string['qr_kpi_hardest_hint'] = '{$a->pct} on average. Easiest: {$a->easy}';
$string['qr_ds_distribution'] = 'Grade distribution';
$string['qr_ds_questions'] = 'Average per question';
$string['qr_type_bar'] = 'Columns';
$string['qr_type_line'] = 'Line';
$string['qr_type_pie'] = 'Pie';
$string['qr_chart_type'] = 'Chart type';
$string['qr_data_shown'] = 'Data shown';
$string['qr_export_png'] = 'Save image (PNG)';
$string['qr_export_csv'] = 'Download data (CSV)';
$string['qr_show_table'] = 'Show data table';
$string['qr_students'] = 'Students';
$string['qr_average'] = 'Average';
$string['qr_questions'] = 'Questions';
$string['qr_x_grade'] = 'Grade (out of {$a})';
$string['qr_x_question'] = 'Question';
$string['qr_tier_high'] = 'Excellent';
$string['qr_tier_good'] = 'Good';
$string['qr_tier_fair'] = 'Average';
$string['qr_tier_low'] = 'Weak';
$string['qr_level_easy'] = 'Easy';
$string['qr_level_medium'] = 'Medium';
$string['qr_level_hard'] = 'Hard';
$string['qr_fig_distribution'] = 'Grade distribution';
$string['qr_fig_distribution_sub'] = 'Number of students in each grade range, by final grade. The dashed line is the average grade.';
$string['qr_fig_tiers'] = 'Students by tier';
$string['qr_fig_tiers_sub'] = 'Share of students by tier of the maximum grade.';
$string['qr_fig_questions'] = 'Average mark per question';
$string['qr_fig_questions_sub'] = 'Average mark as a percentage of each question’s maximum. The dashed line is the overall average.';
$string['qr_fig_levels'] = 'Questions by difficulty';
$string['qr_fig_levels_sub'] = 'Share of questions by average success rate.';
$string['qr_col_range'] = 'Grade range';
$string['qr_col_students'] = 'Students';
$string['qr_col_share'] = 'Share';
$string['qr_col_question'] = 'Question';
$string['qr_col_average'] = 'Average mark';
$string['qr_col_max'] = 'Maximum mark';
$string['qr_col_percent'] = 'Average, % of maximum';
$string['qr_col_tier'] = 'Tier';
$string['qr_col_class'] = 'Class';
$string['qr_col_questions'] = 'Questions';
$string['qr_note_bin'] = 'Each bar (or point) covers grades in a range of width {$a}.';
$string['qr_approximate'] = 'Tiers are approximate: a grade range that straddles a limit is placed by its midpoint.';
$string['qr_empty'] = 'There is no grade to chart yet.';

$string['ql_summary'] = 'Quiz summary';
$string['ql_grade_label'] = 'Your grade';
$string['ql_attempts_made'] = 'Attempts made';
$string['ql_open_report'] = 'Open results report';
$string['ql_none'] = 'You have not attempted this quiz yet.';
$string['ql_attempts_title'] = 'Your attempts';
$string['ql_trend'] = 'Grade by attempt';
$string['ql_col_attempt'] = 'Attempt';
$string['ql_col_actions'] = 'Actions';
$string['qs_overview'] = 'Attempt overview';
$string['qs_banner_todo'] = 'Some questions are not answered yet.';
$string['qs_banner_done'] = 'All questions are answered.';
$string['qs_banner_info'] = 'Check the status of your questions before you submit.';
$string['qs_go_first'] = 'Go to question {$a}';
$string['qs_answered'] = 'Answered';
$string['qs_unanswered'] = 'Not answered';
$string['qs_flagged'] = 'Flagged';
$string['qs_questions'] = 'Questions';
$string['qs_show_details'] = 'Show question details';
$string['qs_hide_details'] = 'Hide question details';

// Trang Messages (island MessagesEmpty).
$string['msg_title'] = 'Select a conversation';
$string['msg_text'] = 'Pick a conversation from the list, or search for a person to start a new one.';
$string['msg_action'] = 'Find people';
$string['msg_back'] = 'Back to Messages';
