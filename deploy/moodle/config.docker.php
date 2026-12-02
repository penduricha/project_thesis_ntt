<?php
// Docker-only configuration. This file is mounted over config.php inside the
// Moodle containers; it does not change the local host installation.
unset($CFG);
global $CFG;
$CFG = new stdClass();

$required = static function(string $name): string {
    $value = getenv($name);
    if ($value === false || $value === '') {
        // Never include the value of a secret in an error message.
        throw new RuntimeException('Missing required Moodle environment variable: ' . $name);
    }
    return $value;
};

$CFG->dbtype = 'mariadb';
$CFG->dblibrary = 'native';
$CFG->dbhost = $required('MOODLE_DB_HOST');
$CFG->dbname = $required('MOODLE_DB_NAME');
$CFG->dbuser = $required('MOODLE_DB_USER');
$CFG->dbpass = $required('MOODLE_DB_PASS');
$CFG->prefix = 'mdl_';
$CFG->dboptions = [
    'dbpersist' => 0,
    'dbport' => (int) $required('MOODLE_DB_PORT'),
    'dbsocket' => '',
    'dbcollation' => 'utf8mb4_unicode_ci',
];
$CFG->wwwroot = rtrim($required('MOODLE_WWWROOT'), '/');
$CFG->dataroot = '/var/www/moodledata';
$CFG->admin = 'admin';
$CFG->directorypermissions = 02770;

require_once(__DIR__ . '/lib/setup.php');
