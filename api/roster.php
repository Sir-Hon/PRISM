<?php
require_once 'config.php';
require_once 'security_lib.php';
require_once 'roster_lib.php';
setHeaders();
startSession();
prism_guard_mutating_request();

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$action = (string) ($_GET['action'] ?? '');
$admin = prism_current_admin();
if (!$admin) {
    fail('Forbidden', 403);
}
$db = getDB();
prism_require_admin_perm($db, $admin, 'roster');
$ip = prism_client_ip();

if ($method === 'GET' && $action === 'catalog') {
    ok([
        'colleges' => prism_ctu_programs_by_college(),
        'years' => ['1', '2', '3', '4'],
        'sections' => ['A', 'B', 'C', 'D', 'E', 'F'],
        'current_school_year' => prism_roster_school_year_now()[1],
    ]);
}

if ($method === 'GET' && $action === 'sections') {
    try {
        $listed = prism_roster_sections(
            $db,
            (string) ($_GET['college'] ?? ''),
            (string) ($_GET['program'] ?? ''),
            (string) ($_GET['school_year'] ?? '')
        );
    } catch (Throwable $e) {
        error_log('PRISM roster sections: ' . $e->getMessage());
        fail('The sections could not be loaded. ' . $e->getMessage(), 500);
    }
    ok($listed);
}

if ($method === 'GET' && $action === 'list') {
    $q = trim((string) ($_GET['q'] ?? ''));
    $status = strtolower(trim((string) ($_GET['status'] ?? '')));
    $page = (int) ($_GET['page'] ?? 1);
    $see = prism_roster_can_see_passwords($db, $admin);
    try {
        $listed = prism_roster_list(
            $db,
            $q,
            $status,
            $page,
            20,
            (string) ($_GET['college'] ?? ''),
            (string) ($_GET['program'] ?? ''),
            (string) ($_GET['year'] ?? ''),
            (string) ($_GET['section'] ?? ''),
            $see,
            (string) ($_GET['school_year'] ?? '')
        );
    } catch (Throwable $e) {
        error_log('PRISM roster list: ' . $e->getMessage());
        fail('The student list could not be loaded. ' . $e->getMessage(), 500);
    }
    $listed['can_view_passwords'] = $see;
    ok($listed);
}

if ($method === 'GET' && $action === 'teacher_list') {
    $see = prism_roster_can_see_passwords($db, $admin);
    $listed = prism_teacher_list(
        $db,
        trim((string) ($_GET['q'] ?? '')),
        (string) ($_GET['college'] ?? ''),
        (int) ($_GET['page'] ?? 1),
        20,
        $see
    );
    $listed['can_view_passwords'] = $see;
    ok($listed);
}

if ($method === 'POST' && $action === 'teacher_add') {
    prism_require_fine($db, $admin, 'teachers.create');
    $result = prism_teacher_add($db, $admin, getBody());
    if (empty($result['ok'])) {
        fail($result['error'], (int) ($result['status'] ?? 400));
    }
    ok($result);
}

if ($method === 'POST' && $action === 'teacher_update') {
    prism_require_fine($db, $admin, 'teachers.edit');
    $result = prism_teacher_update($db, getBody());
    if (empty($result['ok'])) {
        fail($result['error'], (int) ($result['status'] ?? 400));
    }
    ok($result);
}

if ($method === 'POST' && $action === 'teacher_delete') {
    prism_require_fine($db, $admin, 'teachers.delete');
    $result = prism_teacher_delete($db, (string) (getBody()['id'] ?? ''));
    if (empty($result['ok'])) {
        fail($result['error'], (int) ($result['status'] ?? 400));
    }
    ok($result);
}

if ($method === 'GET' && $action === 'admin_list') {
    $denied = prism_admin_roster_denied($admin);
    if ($denied) {
        fail($denied['error'], (int) $denied['status']);
    }
    $listed = prism_admin_roster_list(
        $db,
        trim((string) ($_GET['q'] ?? '')),
        (string) ($_GET['type'] ?? ''),
        (int) ($_GET['page'] ?? 1),
        20,
        true
    );
    $listed['can_view_passwords'] = true;
    ok($listed);
}

if ($method === 'POST' && $action === 'admin_add') {
    $result = prism_admin_roster_add($db, $admin, getBody());
    if (empty($result['ok'])) {
        fail($result['error'], (int) ($result['status'] ?? 400));
    }
    ok($result);
}

if ($method === 'POST' && $action === 'admin_update') {
    $result = prism_admin_roster_update($db, $admin, getBody());
    if (empty($result['ok'])) {
        fail($result['error'], (int) ($result['status'] ?? 400));
    }
    ok($result);
}

if ($method === 'POST' && $action === 'admin_delete') {
    $result = prism_admin_roster_delete($db, $admin, (string) (getBody()['id'] ?? ''));
    if (empty($result['ok'])) {
        fail($result['error'], (int) ($result['status'] ?? 400));
    }
    ok($result);
}

if ($method === 'POST' && $action === 'add') {
    prism_require_fine($db, $admin, 'students.create');
    $result = prism_roster_add($db, $admin, getBody(), $ip);
    if (empty($result['ok'])) {
        fail($result['error'], (int) ($result['status'] ?? 400));
    }
    ok($result);
}

if ($method === 'POST' && $action === 'update') {
    prism_require_fine($db, $admin, 'students.edit');
    $result = prism_roster_update($db, $admin, getBody(), $ip);
    if (empty($result['ok'])) {
        fail($result['error'], (int) ($result['status'] ?? 400));
    }
    ok($result);
}

if ($method === 'POST' && $action === 'preview') {
    $upload = prism_read_csv_upload($_FILES);
    if (empty($upload['ok'])) {
        fail($upload['error'], 400);
    }
    $parsed = prism_parse_csv_text($upload['text']);
    $preview = prism_roster_preview_rows($db, $parsed);
    if (empty($preview['ok'])) {
        fail($preview['error'], 400);
    }
    ok($preview);
}

if ($method === 'POST' && $action === 'import') {
    prism_require_fine($db, $admin, 'students.create');
    $upload = prism_read_csv_upload($_FILES);
    if (empty($upload['ok'])) {
        fail($upload['error'], 400);
    }
    $parsed = prism_parse_csv_text($upload['text']);
    $result = prism_roster_import($db, $admin, $parsed, $ip);
    if (empty($result['ok'])) {
        fail($result['error'] ?? 'Import failed', (int) ($result['status'] ?? 400));
    }
    ok($result);
}

if ($method === 'POST' && $action === 'regenerate') {
    prism_require_fine($db, $admin, 'students.edit');
    $result = prism_roster_regenerate($db, $admin, (string) (getBody()['id_number'] ?? ''), $ip);
    if (empty($result['ok'])) {
        fail($result['error'], (int) ($result['status'] ?? 400));
    }
    ok($result);
}

if ($method === 'POST' && $action === 'revoke') {
    prism_require_fine($db, $admin, 'students.edit');
    $result = prism_roster_revoke($db, $admin, (string) (getBody()['id_number'] ?? ''), $ip);
    if (empty($result['ok'])) {
        fail($result['error'], (int) ($result['status'] ?? 400));
    }
    ok($result);
}

if ($method === 'POST' && $action === 'delete') {
    prism_require_fine($db, $admin, 'students.delete');
    $result = prism_roster_delete($db, $admin, (string) (getBody()['id_number'] ?? ''), $ip);
    if (empty($result['ok'])) {
        fail($result['error'], (int) ($result['status'] ?? 400));
    }
    ok($result);
}

fail('Unknown action');
