<?php
/** Compile the full NTT theme using Moodle's bundled scssphp, not Dart Sass.
 * Run independently of an installed Moodle: php deploy/tests/test_moodle_theme_scss.php
 */
$public = dirname(__DIR__, 2) . '/php_moodle_503/moodle-latest-503/moodle/public';
spl_autoload_register(static function (string $class) use ($public): void {
    $prefix = 'ScssPhp\\ScssPhp\\';
    if (str_starts_with($class, $prefix)) {
        $file = $public . '/lib/scssphp/src/' . str_replace('\\', '/', substr($class, strlen($prefix))) . '.php';
        if (is_file($file)) {
            require $file;
        }
    }
});
$compiler = new \ScssPhp\ScssPhp\Compiler();
$compiler->setImportPaths([$public . '/theme/ntt/scss', $public . '/theme/boost/scss']);
$scss = file_get_contents($public . '/theme/ntt/scss/pre.scss') . "\n" .
    file_get_contents($public . '/theme/boost/scss/preset/default.scss') . "\n" .
    file_get_contents($public . '/theme/ntt/scss/post.scss');
try {
    $css = $compiler->compileString($scss)->getCss();
    foreach (['--ntt-primary-soft', '.ntt-profile-nav', '#page-user-profile'] as $expected) {
        if (!str_contains($css, $expected)) {
            throw new RuntimeException('Compiled CSS missing ' . $expected);
        }
    }
    echo "PASS: full NTT theme compiles with Moodle's bundled scssphp\n";
} catch (Throwable $e) {
    fwrite(STDERR, 'FAIL: NTT SCSS compile: ' . $e->getMessage() . "\n");
    exit(1);
}
