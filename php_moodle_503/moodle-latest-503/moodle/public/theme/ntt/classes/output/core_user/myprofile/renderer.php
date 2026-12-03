<?php
// This file is part of Moodle - http://moodle.org/
//
// Moodle is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.

namespace theme_ntt\output\core_user\myprofile;

use core_user\output\myprofile\tree;

defined('MOODLE_INTERNAL') || die();

/**
 * Add a presentation-only React island before Moodle's unchanged profile tree.
 * Moodle still builds and renders every category, field, link and permission.
 *
 * @package theme_ntt
 * @license http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class renderer extends \core_user\output\myprofile\renderer {
    /**
     * @param tree $tree Moodle's already-authorised profile tree.
     * @return string
     */
    public function render_tree(tree $tree) {
        $content = parent::render_tree($tree);
        $categories = $tree->categories;
        if ($this->page->pagetype !== 'user-profile' || empty($categories)) {
            return $content;
        }
        $props = (object) [
            'title' => get_string('profile_nav_title', 'theme_ntt'),
            'hint' => get_string('profile_nav_hint', 'theme_ntt'),
        ];
        return $this->render_react_component('theme_ntt/ProfileNavigation', $props) . $content;
    }
}
