<?php
// This file is part of Moodle - http://moodle.org/
// Moodle is free software: you can redistribute it and/or modify it under the
// terms of the GNU General Public License as published by the Free Software
// Foundation, either version 3 of the License, or (at your option) any later version.

namespace theme_ntt\output\core\files;

defined('MOODLE_INTERNAL') || die();

/** Adds an optional visual file-list control without replacing Moodle's manager.
 * @package theme_ntt
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class renderer extends \core_files_renderer {
    /** @param \form_filemanager $fm Moodle file manager. @return string */
    protected function fm_print_generallayout($fm) {
        $html = parent::fm_print_generallayout($fm);
        if ($this->page->pagetype !== 'user-files') {
            return $html;
        }
        return $html . $this->render_react_component('theme_ntt/PrivateFilesView', (object) [
            'clientId' => $fm->options->client_id,
            'label' => get_string('privatefiles_expand', 'theme_ntt'),
        ]);
    }
}
