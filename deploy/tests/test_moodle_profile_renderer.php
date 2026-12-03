<?php
/** Standalone contract test with stub renderer; not a real Moodle renderer factory. */
namespace core_user\output\myprofile {
    class tree {
        private $categories;
        public function __construct(array $categories) { $this->categories = $categories; }
        public function __get($name) { return $this->$name; }
    }
    class renderer {
        protected $page;
        public function __construct($page) { $this->page = $page; }
        public function render_tree(tree $tree) { return '<div class="profile_tree">CORE</div>'; }
        public function render_react_component(string $name, \stdClass $props): string {
            return '<react name="' . $name . '">' . $props->title . '</react>';
        }
    }
}
namespace {
    define('MOODLE_INTERNAL', true);
    function get_string($id, $component) { return $id; }
    require dirname(__DIR__, 2) . '/php_moodle_503/moodle-latest-503/moodle/public/theme/ntt/classes/output/core_user/myprofile/renderer.php';
    $page = (object)['pagetype' => 'user-profile'];
    $renderer = new \theme_ntt\output\core_user\myprofile\renderer($page);
    $tree = new \core_user\output\myprofile\tree(['example']);
    $out = $renderer->render_tree($tree);
    if (substr_count($out, 'CORE') !== 1 || !str_contains($out, 'theme_ntt/ProfileNavigation') || !str_contains($out, 'profile_nav_title')) {
        throw new \RuntimeException('Core tree must remain intact and React placeholder must be present');
    }
    $page->pagetype = 'user-view';
    if ($renderer->render_tree($tree) !== '<div class="profile_tree">CORE</div>') {
        throw new \RuntimeException('Other page types must retain the core renderer');
    }
    $page->pagetype = 'user-profile';
    if ($renderer->render_tree(new \core_user\output\myprofile\tree([])) !== '<div class="profile_tree">CORE</div>') {
        throw new \RuntimeException('Empty profile must not render navigation');
    }
    echo "PASS: profile renderer contract with stubs; not Moodle integration\n";
}
