<?php
// api/auth.php — Login, logout, register, session check
require_once 'config.php';
require_once 'security_lib.php';
require_once 'roster_lib.php';
setHeaders();
startSession();
prism_guard_mutating_request(['login', 'register', 'register_teacher', 'logout', 'resend_verification']);

$method = $_SERVER['REQUEST_METHOD'];
$action = $_GET['action'] ?? '';

// ── LOGIN ──────────────────────────────────────────────
if ($method === 'POST' && $action === 'login') {
    prism_rate_limit('login', 8, 900);
    $b    = getBody();
    $id   = trim($b['id']       ?? '');
    $pw   = $b['password'] ?? '';
    $role = trim($b['role']     ?? '');
    $email = prism_normalize_ctu_email($b['email'] ?? '');

    if (!$id || $pw === '' || !$role) fail('Missing credentials');
    if (!in_array($role, ['student', 'teacher', 'admin'], true)) fail('Incorrect credentials', 401);
    if (prism_portal_locked() && $role !== prism_portal_role()) fail('This portal does not accept that sign-in.', 403);
    if ($role === 'student' && !prism_is_ctu_student_id($id)) {
        fail('Enter your 7-digit CTU student ID');
    }
    if (in_array($role, ['student', 'teacher', 'admin'], true) && !prism_is_ctu_email($email)) {
        fail('Enter your CTU email (@ctu.edu.ph)');
    }

    $db   = getDB();
    $locked = prism_login_locked_message($db, $role, $id);
    if ($locked) fail($locked, 423);
    $stmt = $db->prepare('SELECT id, password, role, name, section, email FROM users WHERE LOWER(id) = LOWER(?) AND role = ?');
    $stmt->execute([$id, $role]);
    $user = $stmt->fetch();

    if (!$user) {
        prism_login_note_failure($db, $role, $id);
        fail('Incorrect credentials', 401);
    }

    $hash = $user['password'];
    $valid = false;

    if (password_verify($pw, $hash)) {
        $valid = true;
    } elseif (hash_equals((string) $hash, (string) $pw)) {
        $valid = true;
        $newHash = password_hash($pw, PASSWORD_DEFAULT);
        $db->prepare('UPDATE users SET `password` = ? WHERE id = ?')->execute([$newHash, $user['id']]);
    }

    if (!$valid) {
        prism_login_note_failure($db, $role, $id);
        fail('Incorrect credentials', 401);
    }

    if ($role === 'student' && prism_student_needs_email_verify($db, (string) $user['id'])) {
        fail('Check your CTU email for a verification link before signing in.');
    }

    if ($role === 'admin') {
        prism_ensure_superadmin_email($db);
        if (prism_is_superadmin_id((string) $user['id'])) {
            $freshEmail = $db->prepare('SELECT email FROM users WHERE id = ?');
            $freshEmail->execute([$user['id']]);
            $user['email'] = (string) $freshEmail->fetchColumn();
        }
    }

    if ($role === 'student' || $role === 'teacher' || $role === 'admin') {
        $storedEmail = prism_normalize_ctu_email($user['email'] ?? '');
        if ($storedEmail === '') {
            fail('An administrator has not assigned a CTU email to this account yet.');
        }
        if (!prism_is_ctu_email($email) || $storedEmail !== $email) {
            prism_login_note_failure($db, $role, $id);
            fail('Incorrect credentials', 401);
        }
    }

    session_regenerate_id(true);
    $_SESSION['user_id'] = $user['id'];
    $_SESSION['role']    = $user['role'];
    $_SESSION['name']    = $user['name'];
    $_SESSION['section'] = $user['section'] ?? '';
    $_SESSION['remember'] = !empty($b['remember']);
    $_SESSION['remember_set'] = 1;
    unset($_SESSION['csrf_token']);
    prism_commit_session_cookie(!empty($_SESSION['remember']));
    $csrf = prism_csrf_token();

    prism_login_note_success($db, $role, (string) $user['id']);
    $payload = prism_user_client_payload($db, $user, false);
    $payload['csrf_token'] = $csrf;
    ok($payload);
}

// ── LOGOUT ─────────────────────────────────────────────
if ($method === 'POST' && $action === 'logout') {
    prism_logout_session();
    ok();
}

// ── SESSION CHECK ──────────────────────────────────────
if ($method === 'GET' && $action === 'session') {
    if (empty($_SESSION['user_id'])) {
        ok(['loggedIn' => false]);
    }
    $user = [
        'id'      => (string) $_SESSION['user_id'],
        'role'    => (string) ($_SESSION['role'] ?? ''),
        'name'    => (string) ($_SESSION['name'] ?? ''),
        'section' => (string) ($_SESSION['section'] ?? ''),
    ];
    try {
        $db   = getDB();
        $stmt = $db->prepare('SELECT id, role, name, section FROM users WHERE id = ?');
        $stmt->execute([$_SESSION['user_id']]);
        $row = $stmt->fetch();
        if ($row) {
            $user = prism_user_client_payload($db, $row, false);
            $_SESSION['role']    = $row['role'];
            $_SESSION['name']    = $row['name'];
            $_SESSION['section'] = $row['section'] ?? '';
        }
    } catch (Throwable $e) {
        error_log('PRISM session lookup: ' . $e->getMessage());
    }
    if (prism_portal_locked() && ($user['role'] ?? '') !== prism_portal_role()) {
        ok(['loggedIn' => false]);
    }
    ok(['loggedIn' => true, 'user' => $user, 'csrf_token' => prism_csrf_token()]);
}

// ── REGISTER STUDENT (roster match only) ───────────────
if ($method === 'POST' && $action === 'register') {
    fail('Student accounts are created by an administrator.', 403);
}

if ($method === 'POST' && $action === 'resend_verification') {
    $b = getBody();
    prism_resend_verification(getDB(), (string) ($b['id'] ?? ''), (string) ($b['email'] ?? ''), prism_client_ip());
    ok(['message' => 'If that account is waiting for verification, a new link was sent.']);
}

if ($method === 'GET' && $action === 'verify_email') {
    $okVerify = prism_consume_verification(getDB(), (string) ($_GET['token'] ?? ''));
    if (!$okVerify) {
        fail('This verification link is invalid or has expired.', 400);
    }
    ok(['verified' => true]);
}

// ── REGISTER TEACHER (closed: admins create teacher accounts) ──
if ($method === 'POST' && $action === 'register_teacher') {
    fail('Teacher accounts are created by an administrator.', 403);
}

// ── CREATE ACCOUNT (admin creates teacher/admin directly) ──
if ($method === 'POST' && $action === 'register_admin') {
    startSession();
    if (empty($_SESSION['role']) || $_SESSION['role'] !== 'admin') fail('Forbidden', 403);
    if (prism_portal_locked() && $_SESSION['role'] !== prism_portal_role()) fail('Forbidden', 403);
    $b    = getBody();
    $id   = trim($b['id']       ?? '');
    $pw   = trim($b['password'] ?? '');
    $name = trim($b['name']     ?? '');
    $role = ($b['role'] ?? '') === 'admin' ? 'admin' : '';
    $section = trim($b['section'] ?? '');
    $email = prism_normalize_ctu_email($b['email'] ?? '');
    $actor = ['id' => (string) $_SESSION['user_id'], 'role' => 'admin'];
    if ($role !== 'admin') fail('Teacher and student accounts are created on the Roster', 403);
    if (!prism_is_superadmin_id($actor['id'])) fail('Only the superadmin can create administrators', 403);
    prism_require_admin_perm(getDB(), $actor, 'users');

    if (!$id || !$pw || !$name) fail('Missing required fields');
    if (prism_is_superadmin_id($id)) fail('That ID is reserved for the superadmin');
    if (!isset(prism_admin_types()[$section])) fail('Choose an admin type');
    if (!prism_is_ctu_email($email)) fail('Enter a CTU email (@ctu.edu.ph)');
    $pwError = prism_password_format_error($pw, (string) ($b['confirm_password'] ?? $pw));
    if ($pwError) fail($pwError);

    $db = getDB();
    $check = $db->prepare('SELECT id FROM users WHERE LOWER(id) = LOWER(?)');
    $check->execute([$id]);
    if ($check->fetch()) fail('That ID is already in use');
    $emCheck = $db->prepare('SELECT id FROM users WHERE LOWER(email) = ? AND email <> \'\'');
    $emCheck->execute([$email]);
    if ($emCheck->fetch()) fail('That CTU email is already used on another account');

    $incoming = is_array($b['permissions'] ?? null) ? $b['permissions'] : [];
    $perms = [];
    foreach (array_keys(prism_admin_catalog()) as $key) {
        $perms[$key] = !empty($incoming[$key]);
    }
    $perms['dashboard'] = true;

    $hash = password_hash($pw, PASSWORD_DEFAULT);
    prism_ensure_admin_perms($db);
    $db->prepare('INSERT INTO users (id, `password`, role, name, section, email, admin_perms) VALUES (?, ?, ?, ?, ?, ?, ?)')
        ->execute([$id, $hash, 'admin', $name, $section, $email, json_encode($perms)]);
    ok(['id' => $id, 'permissions' => $perms]);
}

fail('Unknown action');
