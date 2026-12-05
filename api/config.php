<?php
// ═══════════════════════════════════════════════════════
//  PRISM PORTAL — Database Configuration
//  Place this file at: htdocs/prism/api/config.php
// ═══════════════════════════════════════════════════════

ob_start();

// Optional production DB (InfinityFree, etc.): upload api/config.local.php with your real host/user/pass/db — not committed to git.
if (is_readable(__DIR__ . '/config.local.php')) {
    require __DIR__ . '/config.local.php';
}
if (!defined('DB_HOST')) {
    define('DB_HOST', getenv('DB_HOST') ?: 'localhost');
}
if (!defined('DB_USER')) {
    define('DB_USER', getenv('DB_USER') ?: 'root');
}
if (!defined('DB_PASS')) {
    define('DB_PASS', getenv('DB_PASS') ?: '');
}
if (!defined('DB_NAME')) {
    define('DB_NAME', getenv('DB_NAME') ?: 'prism_db');
}
if (!defined('DB_PORT')) {
    define('DB_PORT', (int) (getenv('DB_PORT') ?: 3306));
}

// Upload directory (relative to this app folder). URL prefix follows the
// deployed path (/prism/uploads/ on XAMPP, /uploads/ at site root).
function prism_app_url_prefix() {
    $script = str_replace('\\', '/', (string) ($_SERVER['SCRIPT_NAME'] ?? ''));
    $apiDir = dirname($script);
    $appDir = str_replace('\\', '/', dirname($apiDir));
    if ($appDir === '/' || $appDir === '.' || $appDir === '') {
        return '';
    }
    return rtrim($appDir, '/');
}
if (!defined('UPLOAD_DIR')) {
    define('UPLOAD_DIR', __DIR__ . '/../uploads/');
}
if (!defined('UPLOAD_URL')) {
    define('UPLOAD_URL', prism_app_url_prefix() . '/uploads/');
}
if (!defined('MAX_FILE_SIZE')) {
    define('MAX_FILE_SIZE', 15 * 1024 * 1024); // 15 MB
}

// Session settings
define('SESSION_NAME', 'prism_session');
define('SESSION_LIFETIME', 86400); // 24 hours

/**
 * Send JSON and discard any buffered warnings/HTML so the client always gets valid JSON.
 */
function prism_exit_json($data, $httpCode = 200) {
    while (ob_get_level() > 0) {
        ob_end_clean();
    }
    http_response_code($httpCode);
    header('Content-Type: application/json; charset=utf-8');
    $flags = JSON_UNESCAPED_UNICODE;
    if (defined('JSON_INVALID_UTF8_SUBSTITUTE')) {
        $flags |= JSON_INVALID_UTF8_SUBSTITUTE;
    }
    echo json_encode($data, $flags);
    exit;
}

function ok($data = []) {
    prism_exit_json(['ok' => true] + $data);
}

function fail($msg, $code = 400) {
    $out = ['error' => $msg];
    if (session_status() === PHP_SESSION_ACTIVE && !empty($_SESSION['csrf_token'])) {
        $out['csrf_token'] = $_SESSION['csrf_token'];
    }
    prism_exit_json($out, $code);
}

function prism_ini_bytes($value): int {
    $value = trim((string) $value);
    if ($value === '') {
        return 0;
    }
    $unit = strtolower(substr($value, -1));
    $number = (float) $value;
    if ($unit === 'g') {
        return (int) round($number * 1073741824);
    }
    if ($unit === 'm') {
        return (int) round($number * 1048576);
    }
    if ($unit === 'k') {
        return (int) round($number * 1024);
    }
    return (int) round($number);
}

$prismPostLength = (int) ($_SERVER['CONTENT_LENGTH'] ?? 0);
$prismPostMax = prism_ini_bytes((string) ini_get('post_max_size'));
if (($_SERVER['REQUEST_METHOD'] ?? '') === 'POST' && $prismPostLength > 0 && $prismPostMax > 0 && $prismPostLength > $prismPostMax) {
    fail('That file is too large for the server. Keep it under 15 MB, or paste a link instead.', 413);
}

set_exception_handler(function (Throwable $e) {
    error_log('PRISM: ' . $e->getMessage());
    fail('Something went wrong. Please try again.', 500);
});

/** CTU Daanbantayan student ID: exactly 7 digits (not UP-style year-xxxxx). */
function prism_is_ctu_student_id($id): bool {
    return (bool) preg_match('/^[0-9]{7}$/', (string) $id);
}

/** College → program list for CTU Daanbantayan student registration. */
function prism_ctu_programs_by_college(): array {
    return [
        'CoED' => ['BEEd', 'BSEd-Mathematics', 'BTLEd-HE'],
        'CoTE' => ['BSFI', 'BSIE', 'BSIT', 'BSHM', 'BIT-ELEC', 'BIT-COMPTECH', 'BIT-AUTO'],
    ];
}

/** CTU Google Workspace / institutional email, e.g. name.surname@ctu.edu.ph */
function prism_normalize_ctu_email($email): string {
    return strtolower(trim((string) $email));
}

function prism_is_ctu_email($email): bool {
    $email = prism_normalize_ctu_email($email);
    return (bool) preg_match('/^[a-z0-9](?:[a-z0-9._+-]*[a-z0-9])?@ctu\.edu\.ph$/', $email);
}

/** Stored as "PROGRAM YEAR-LETTER", e.g. "BSIT 1-A". */
function prism_is_ctu_student_section($section): bool {
    $section = trim((string) $section);
    if (!preg_match('/^(.+) ([1-4])-([A-F])$/', $section, $m)) {
        return false;
    }
    $program = $m[1];
    foreach (prism_ctu_programs_by_college() as $list) {
        if (in_array($program, $list, true)) {
            return true;
        }
    }
    return false;
}

function prism_pdo_options(): array {
    $options = [
        PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES   => false,
    ];
    // TiDB leaves native prepared results open, so the next roster query crashes.
    $host = (string) (defined('DB_HOST') ? DB_HOST : '');
    if (stripos($host, 'tidbcloud.com') !== false) {
        $options[PDO::ATTR_EMULATE_PREPARES] = true;
        if (defined('PDO::MYSQL_ATTR_USE_BUFFERED_QUERY')) {
            $options[PDO::MYSQL_ATTR_USE_BUFFERED_QUERY] = true;
        }
    }
    // Aiven rejects plaintext MySQL. MYSQL_ATTR_SSL_CA on Render is the switch.
    $sslCa = getenv('MYSQL_ATTR_SSL_CA');
    if (!is_string($sslCa) || $sslCa === '') {
        $host = (string) DB_HOST;
        if (stripos($host, 'aivencloud.com') !== false || stripos($host, 'aiven.io') !== false) {
            $sslCa = '/etc/ssl/certs/ca-certificates.crt';
        }
    }
    if (is_string($sslCa) && $sslCa !== '' && defined('PDO::MYSQL_ATTR_SSL_CA')) {
        $options[PDO::MYSQL_ATTR_SSL_CA] = $sslCa;
        if (defined('PDO::MYSQL_ATTR_SSL_VERIFY_SERVER_CERT')) {
            // Aiven's certificate is signed by Aiven, not by the public bundle at that path.
            $verify = getenv('MYSQL_ATTR_SSL_VERIFY_SERVER_CERT');
            $options[PDO::MYSQL_ATTR_SSL_VERIFY_SERVER_CERT] = ($verify === '1' || strcasecmp((string) $verify, 'true') === 0);
        }
    }
    return $options;
}

function prism_db_fail_message(string $detail): string {
    $tail = 'so the password was not checked.';
    if (stripos($detail, 'SSL') !== false || stripos($detail, 'certificate') !== false) {
        return 'Database connection failed. MySQL refused the secure connection, ' . $tail;
    }
    if (stripos($detail, 'Access denied') !== false) {
        return 'Database connection failed. MySQL rejected DB_USER or DB_PASS, ' . $tail;
    }
    if (stripos($detail, 'timed out') !== false || stripos($detail, 'Connection refused') !== false || stripos($detail, 'getaddrinfo') !== false || stripos($detail, 'Name or service not known') !== false) {
        return 'Database connection failed. The database host did not accept a connection, ' . $tail . ' Confirm the Aiven service is running.';
    }
    return 'Database connection failed. The portal could not open MySQL, ' . $tail;
}

function getDB() {
    static $pdo = null;
    if ($pdo === null) {
        try {
            $dsn = 'mysql:host='.DB_HOST.';port='.DB_PORT.';dbname='.DB_NAME.';charset=utf8mb4';
            $pdo = new PDO($dsn, DB_USER, DB_PASS, prism_pdo_options());
            // Render's MySQL treats double quotes as column names. Keep strings as strings.
            $pdo->exec("SET SESSION sql_mode = REPLACE(@@SESSION.sql_mode, 'ANSI_QUOTES', '')");
        } catch (PDOException $e) {
            error_log('PRISM DB connection failed: ' . $e->getMessage());
            fail(prism_db_fail_message($e->getMessage()), 500);
        }
    }
    return $pdo;
}

function prism_is_https(): bool {
    if (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') {
        return true;
    }
    if ((int) ($_SERVER['SERVER_PORT'] ?? 0) === 443) {
        return true;
    }
    $fwd = strtolower((string) ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? ''));
    return $fwd === 'https';
}

function prism_request_host(): string {
    $host = (string) ($_SERVER['HTTP_HOST'] ?? '');
    $host = strtolower(explode(':', $host)[0]);
    return $host;
}

function prism_host_from_url(string $url): string {
    $h = parse_url($url, PHP_URL_HOST);
    return strtolower((string) $h);
}

/** Public portal name => account role. teacher/admin stay the account roles. */
function prism_portal_map(): array {
    return [
        'student' => 'student',
        'faculty' => 'teacher',
        'registry' => 'admin',
    ];
}

function prism_portal_slug(): string {
    $map = prism_portal_map();
    $label = explode('.', prism_request_host())[0] ?? '';
    if (isset($map[$label])) {
        return $label;
    }
    $uri = (string) ($_SERVER['REQUEST_URI'] ?? '');
    if (preg_match('#/(student|faculty|registry)(/|$)#', $uri, $m)) {
        return $m[1];
    }
    $ref = (string) (parse_url((string) ($_SERVER['HTTP_REFERER'] ?? ''), PHP_URL_PATH) ?? '');
    if (preg_match('#/(student|faculty|registry)(/|$)#', $ref, $m)) {
        return $m[1];
    }
    // Shared host (apex domain / localhost): no dedicated portal lock.
    return '';
}

/** True when this request is on student/faculty/registry host or path. */
function prism_portal_locked(): bool {
    return prism_portal_slug() !== '';
}

function prism_portal_role(): string {
    $map = prism_portal_map();
    $slug = prism_portal_slug();
    if ($slug !== '' && isset($map[$slug])) {
        return $map[$slug];
    }
    return 'student';
}

function prism_session_cookie_name(): string {
    if (!prism_portal_locked()) {
        return 'prism_app';
    }
    return 'prism_' . prism_portal_role();
}

function prism_admin_catalog(): array {
    return [
        'dashboard' => 'Dashboard',
        'users' => 'Teachers and students',
        'roster' => 'Roster',
        'cor' => 'Certificates of registration',
        'calendar' => 'Calendar',
        'security' => 'Security',
        'announcements' => 'Announcements',
    ];
}

function prism_is_superadmin_id(string $id): bool {
    return strcasecmp($id, 'admin001') === 0;
}

function prism_superadmin_email(): string {
    return 'superadmin.access@ctu.edu.ph';
}

function prism_admin_types(): array {
    return [
        'Administrator' => ['users', 'roster', 'cor', 'calendar', 'security', 'announcements'],
        'Academic Admin' => ['users', 'calendar', 'announcements'],
        'Records Admin' => ['users', 'roster', 'cor'],
        'Support Admin' => ['users'],
        'Security' => ['security'],
        'User management' => ['users'],
        'Roster' => ['roster'],
        'COR' => ['cor'],
        'Calendar' => ['calendar'],
        'Announcements' => ['announcements'],
    ];
}

function prism_ensure_superadmin_email(PDO $db): void {
    $email = prism_superadmin_email();
    $taken = $db->prepare('SELECT id FROM users WHERE LOWER(email) = ? AND LOWER(id) <> ?');
    $taken->execute([$email, 'admin001']);
    if ($taken->fetch()) {
        return;
    }
    $db->prepare('UPDATE users SET email = ? WHERE LOWER(id) = ? AND role = ?')->execute([$email, 'admin001', 'admin']);
}

function prism_ensure_admin_perms(PDO $db): void {
    static $done = false;
    if ($done) {
        return;
    }
    $flag = sys_get_temp_dir() . DIRECTORY_SEPARATOR . 'prism-admin-perms-v1-' . substr(hash('sha256', DB_HOST . '|' . DB_NAME), 0, 16) . '.ok';
    if (is_file($flag)) {
        $done = true;
        return;
    }
    $has = $db->query("SHOW COLUMNS FROM users LIKE 'admin_perms'")->fetch();
    if (!$has) {
        $db->exec('ALTER TABLE users ADD COLUMN admin_perms TEXT NULL');
    }
    @file_put_contents($flag, '1');
    $done = true;
}

function prism_admin_permissions(PDO $db, string $id): array {
    $keys = array_keys(prism_admin_catalog());
    $all = array_fill_keys($keys, true);
    if (!function_exists('prism_empty_fine')) {
        require_once __DIR__ . '/security_lib.php';
    }
    foreach (prism_empty_fine(true) as $key => $on) {
        $all[$key] = $on;
    }
    if (prism_is_superadmin_id($id)) {
        return $all;
    }
    prism_ensure_admin_perms($db);
    $st = $db->prepare('SELECT admin_perms FROM users WHERE id = ?');
    $st->execute([$id]);
    $raw = $st->fetchColumn();
    if ($raw === null || $raw === false || $raw === '') {
        return $all;
    }
    $decoded = json_decode((string) $raw, true);
    if (!is_array($decoded)) {
        return $all;
    }
    $fine = prism_effective_fine($db, $decoded);
    $out = prism_coarse_from_fine($fine);
    $out['dashboard'] = true;
    foreach ($fine as $key => $on) {
        $out[$key] = (bool) $on;
    }
    return $out;
}

function prism_require_admin_perm(PDO $db, array $user, string $perm): void {
    if (($user['role'] ?? '') !== 'admin') {
        fail('Forbidden', 403);
    }
    if (prism_is_superadmin_id((string) ($user['id'] ?? ''))) {
        return;
    }
    $perms = prism_admin_permissions($db, (string) $user['id']);
    if (empty($perms[$perm])) {
        fail('You do not have access to that feature', 403);
    }
}

function prism_user_client_payload(PDO $db, array $row, bool $withAvatar = true): array {
    $out = [
        'id' => (string) ($row['id'] ?? ''),
        'role' => (string) ($row['role'] ?? ''),
        'name' => (string) ($row['name'] ?? ''),
        'section' => (string) ($row['section'] ?? ''),
    ];
    if ($out['role'] === 'admin') {
        $out['superadmin'] = prism_is_superadmin_id($out['id']);
        $out['permissions'] = prism_admin_permissions($db, $out['id']);
    }
    if ($out['id'] !== '') {
        try {
            $av = $db->prepare('SELECT 1 FROM users WHERE id = ? AND avatar IS NOT NULL LIMIT 1');
            $av->execute([$out['id']]);
            $out['has_avatar'] = $av->fetchColumn() ? 1 : 0;
        } catch (Throwable $e) {
            $out['has_avatar'] = 0;
        }
    }
    if ($withAvatar && $out['has_avatar']) {
        $avatar = array_key_exists('avatar', $row) ? $row['avatar'] : null;
        if (!is_string($avatar) && $out['id'] !== '') {
            $full = $db->prepare('SELECT avatar FROM users WHERE id = ?');
            $full->execute([$out['id']]);
            $avatar = $full->fetchColumn();
        }
        $out['avatar'] = is_string($avatar) ? $avatar : '';
    }
    return $out;
}

/** Block cross-site POSTs from other origins. */
function prism_assert_same_origin(): void {
    $host = prism_request_host();
    if ($host === '') {
        return;
    }
    $origin = (string) ($_SERVER['HTTP_ORIGIN'] ?? '');
    if ($origin !== '') {
        if (prism_host_from_url($origin) !== $host) {
            fail('Forbidden', 403);
        }
        return;
    }
    $referer = (string) ($_SERVER['HTTP_REFERER'] ?? '');
    if ($referer !== '') {
        if (prism_host_from_url($referer) !== $host) {
            fail('Forbidden', 403);
        }
        return;
    }
    // Some browsers omit Origin and Referer on same-site POSTs; session cookie still required.
}

function prism_csrf_token(): string {
    startSession();
    if (empty($_SESSION['csrf_token']) || !is_string($_SESSION['csrf_token'])) {
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    }
    return $_SESSION['csrf_token'];
}

/** CSRF may arrive as a header, multipart field, JSON body, or query (hosts sometimes drop one of them). */
function prism_csrf_candidates(): array {
    $out = [];
    foreach (['HTTP_X_CSRF_TOKEN', 'HTTP_X_CSRFTOKEN'] as $k) {
        if (!empty($_SERVER[$k])) {
            $out[] = (string) $_SERVER[$k];
        }
    }
    if (!empty($_POST['csrf_token'])) {
        $out[] = (string) $_POST['csrf_token'];
    }
    $body = getBody();
    if (!empty($body['csrf_token'])) {
        $out[] = (string) $body['csrf_token'];
    }
    if (!empty($_GET['csrf_token'])) {
        $out[] = (string) $_GET['csrf_token'];
    }
    return $out;
}

/**
 * Write requests must come from this site. Logged-in writes also need the CSRF token.
 * $publicActions skip the token (login/register) but still need same-origin.
 */
function prism_guard_mutating_request(array $publicActions = []): void {
    $method = strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET'));
    if (in_array($method, ['GET', 'HEAD', 'OPTIONS'], true)) {
        return;
    }
    prism_assert_same_origin();
    $action = (string) ($_GET['action'] ?? '');
    if (in_array($action, $publicActions, true)) {
        return;
    }
    startSession();
    $want = (string) ($_SESSION['csrf_token'] ?? '');
    if ($want === '') {
        fail('Session expired. Refresh the page and try again.', 403);
    }
    foreach (prism_csrf_candidates() as $sent) {
        if ($sent !== '' && hash_equals($want, $sent)) {
            return;
        }
    }
    fail('Session expired. Refresh the page and try again.', 403);
}

function prism_client_ip(): string {
    return (string) ($_SERVER['REMOTE_ADDR'] ?? '0.0.0.0');
}

/** Simple per-IP throttle for login/register (stops password spraying). */
function prism_rate_limit(string $bucket, int $max, int $windowSec): void {
    $ip = preg_replace('/[^0-9a-fA-F:.]/', '', prism_client_ip()) ?: '0';
    $dir = sys_get_temp_dir() . DIRECTORY_SEPARATOR . 'prism_rl';
    if (!is_dir($dir)) {
        @mkdir($dir, 0700, true);
    }
    $file = $dir . DIRECTORY_SEPARATOR . hash('sha256', $bucket . '|' . $ip);
    $now = time();
    $hits = [];
    if (is_readable($file)) {
        $decoded = json_decode((string) file_get_contents($file), true);
        if (is_array($decoded)) {
            $hits = $decoded;
        }
    }
    $hits = array_values(array_filter($hits, static function ($t) use ($now, $windowSec) {
        return is_int($t) && $t > ($now - $windowSec);
    }));
    if (count($hits) >= $max) {
        fail('Too many attempts. Please wait a few minutes and try again.', 429);
    }
    $hits[] = $now;
    @file_put_contents($file, json_encode($hits), LOCK_EX);
}

function prism_rate_bucket_file(string $bucket, string $subject): string {
    $dir = sys_get_temp_dir() . DIRECTORY_SEPARATOR . 'prism_rl';
    if (!is_dir($dir)) {
        @mkdir($dir, 0700, true);
    }
    $clean = preg_replace('/[^A-Za-z0-9:._-]/', '', $subject) ?: 'x';
    return $dir . DIRECTORY_SEPARATOR . hash('sha256', $bucket . '|' . $clean);
}

function prism_rate_limit_hits(string $bucket, string $subject, int $windowSec): array {
    $file = prism_rate_bucket_file($bucket, $subject);
    $now = time();
    $hits = [];
    if (is_readable($file)) {
        $decoded = json_decode((string) file_get_contents($file), true);
        if (is_array($decoded)) {
            $hits = $decoded;
        }
    }
    return array_values(array_filter($hits, static function ($t) use ($now, $windowSec) {
        return is_int($t) && $t > ($now - $windowSec);
    }));
}

function prism_rate_limit_blocked(string $bucket, string $subject, int $max, int $windowSec): bool {
    return count(prism_rate_limit_hits($bucket, $subject, $windowSec)) >= $max;
}

function prism_rate_limit_record(string $bucket, string $subject, int $windowSec): void {
    $hits = prism_rate_limit_hits($bucket, $subject, $windowSec);
    $hits[] = time();
    @file_put_contents(prism_rate_bucket_file($bucket, $subject), json_encode($hits), LOCK_EX);
}

function prism_logout_session(): void {
    startSession();
    $_SESSION = [];
    if (ini_get('session.use_cookies')) {
        $p = session_get_cookie_params();
        setcookie(session_name(), '', [
            'expires'  => time() - 42000,
            'path'     => $p['path'] ?? '/',
            'domain'   => $p['domain'] ?? '',
            'secure'   => (bool) ($p['secure'] ?? false),
            'httponly' => true,
            'samesite' => 'Lax',
        ]);
    }
    session_destroy();
}

function prism_commit_session_cookie(bool $persist): void {
    if (session_status() !== PHP_SESSION_ACTIVE || headers_sent()) {
        return;
    }
    $params = session_get_cookie_params();
    setcookie(session_name(), session_id(), [
        'expires'  => $persist ? time() + SESSION_LIFETIME : 0,
        'path'     => $params['path'] ?? '/',
        'domain'   => $params['domain'] ?? '',
        'secure'   => (bool) ($params['secure'] ?? false),
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
}

// ── CORS + JSON headers ──
function setHeaders() {
    header('Content-Type: application/json; charset=utf-8');
    header('X-Content-Type-Options: nosniff');
    header('X-Frame-Options: DENY');
    header('Referrer-Policy: strict-origin-when-cross-origin');
    header('Permissions-Policy: camera=(), microphone=(), geolocation=()');
    header('Cache-Control: no-store');

    $origin = (string) ($_SERVER['HTTP_ORIGIN'] ?? '');
    $host = prism_request_host();
    if ($origin !== '' && $host !== '' && prism_host_from_url($origin) === $host) {
        header('Access-Control-Allow-Origin: ' . $origin);
        header('Vary: Origin');
        header('Access-Control-Allow-Credentials: true');
        header('Access-Control-Allow-Headers: Content-Type, X-CSRF-Token');
        header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
    }
    if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
        http_response_code(204);
        exit;
    }
}

// ── Session helper ──
function startSession() {
    if (session_status() === PHP_SESSION_ACTIVE) {
        return;
    }
    session_name(prism_session_cookie_name());
    session_set_cookie_params([
        'lifetime' => SESSION_LIFETIME,
        'path'     => '/',
        'secure'   => prism_is_https(),
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    session_start();
    $persist = !empty($_SESSION['user_id']) && (empty($_SESSION['remember_set']) || !empty($_SESSION['remember']));
    prism_commit_session_cookie($persist);
}

// ── Auth guard ──
function requireAuth($allowedRoles = []) {
    startSession();
    prism_guard_mutating_request();
    if (empty($_SESSION['user_id'])) {
        fail('Not authenticated', 401);
    }
    if (!empty($allowedRoles) && !in_array($_SESSION['role'], $allowedRoles, true)) {
        fail('Forbidden', 403);
    }
    if (prism_portal_locked() && (string) ($_SESSION['role'] ?? '') !== prism_portal_role()) {
        fail('Forbidden', 403);
    }
    return [
        'id'   => $_SESSION['user_id'],
        'role' => $_SESSION['role'],
        'name' => $_SESSION['name'],
    ];
}

// ── Get JSON body (cached — php://input can only be read once) ──
function getBody() {
    static $cached = null;
    static $done = false;
    if ($done) {
        return is_array($cached) ? $cached : [];
    }
    $done = true;
    $ct = (string) ($_SERVER['CONTENT_TYPE'] ?? $_SERVER['HTTP_CONTENT_TYPE'] ?? '');
    if (stripos($ct, 'multipart/form-data') !== false) {
        $cached = [];
        return $cached;
    }
    $raw = file_get_contents('php://input');
    $decoded = json_decode((string) $raw, true);
    $cached = is_array($decoded) ? $decoded : [];
    return $cached;
}

/** Teacher must own this class (row in classes). */
function prism_assert_teacher_owns_class(PDO $db, string $teacherId, string $classId): void {
    if ($classId === '') {
        fail('class_id required', 400);
    }
    $st = $db->prepare('SELECT id FROM classes WHERE id = ? AND teacher_id = ?');
    $st->execute([$classId, $teacherId]);
    if (!$st->fetch()) {
        fail('Invalid class or not your class', 403);
    }
}

/** Student must be enrolled in this class. */
function prism_assert_student_enrolled(PDO $db, string $studentId, string $classId): void {
    if ($classId === '') {
        fail('class_id required', 400);
    }
    $st = $db->prepare('SELECT 1 FROM enrollments WHERE class_id = ? AND student_id = ?');
    $st->execute([$classId, $studentId]);
    if (!$st->fetch()) {
        fail('You are not enrolled in this class', 403);
    }
}

/**
 * Read access to class-scoped content: teacher owns class, or student is enrolled.
 * Other roles are denied.
 */
/** Null/empty = visible to all sections in the class. */
function prism_target_section_from_body(array $b): ?string {
    $t = trim((string) ($b['target_section'] ?? ''));
    return $t === '' ? null : $t;
}

/** Trimmed profile section for the user (for students). Teachers return null. */
function prism_student_section_for_filter(PDO $db, array $user): ?string {
    if (($user['role'] ?? '') !== 'student') {
        return null;
    }
    static $cache = [];
    $id = (string) ($user['id'] ?? '');
    if (array_key_exists($id, $cache)) {
        return $cache[$id];
    }
    $st = $db->prepare('SELECT section FROM users WHERE id = ?');
    $st->execute([$id]);
    $row = $st->fetch();
    $cache[$id] = trim((string) ($row['section'] ?? ''));
    return $cache[$id];
}

/** Block students when quiz is restricted to another section. */
function prism_assert_student_matches_quiz_section(PDO $db, array $user, array $quizRow): void {
    if (($user['role'] ?? '') !== 'student') {
        return;
    }
    if (!prism_table_has_column($db, 'quizzes', 'target_section')) {
        return;
    }
    $ts = trim((string) ($quizRow['target_section'] ?? ''));
    if ($ts === '') {
        return;
    }
    $su = $db->prepare('SELECT TRIM(COALESCE(section, \'\')) AS sec FROM users WHERE id = ?');
    $su->execute([$user['id']]);
    $sec = trim((string) ($su->fetch()['sec'] ?? ''));
    if ($sec !== $ts) {
        fail('This quiz is not assigned to your section.', 403);
    }
}

function prism_assert_class_access(PDO $db, array $user, string $classId): void {
    $role = $user['role'] ?? '';
    if ($role === 'teacher') {
        prism_assert_teacher_owns_class($db, $user['id'], $classId);

        return;
    }
    if ($role === 'student') {
        prism_assert_student_enrolled($db, $user['id'], $classId);

        return;
    }
    fail('Forbidden', 403);
}

/** End of deadline as Y-m-d H:i:s (server time). Empty time = 23:59:59 that day. */
function prism_due_end_datetime(?string $date, $time = null): ?string {
    if (!$date) {
        return null;
    }
    $t = ($time !== null && $time !== '') ? trim((string) $time) : '';
    if ($t === '') {
        return $date . ' 23:59:59';
    }
    if (strlen($t) === 5 && preg_match('/^\d{2}:\d{2}$/', $t)) {
        $t .= ':00';
    }

    return $date . ' ' . $t;
}

function prism_now_manila(): string {
    return (new DateTime('now', new DateTimeZone('Asia/Manila')))->format('Y-m-d H:i:s');
}

function prism_is_past_deadline(?string $date, $time = null): bool {
    $end = prism_due_end_datetime($date, $time);
    if (!$end) {
        return false;
    }

    return prism_now_manila() > $end;
}

function prism_ensure_work_gate(PDO $db, string $table): void {
    if ($table !== 'assignments' && $table !== 'quizzes') {
        return;
    }
    static $done = [];
    if (!empty($done[$table])) {
        return;
    }
    try {
        if (!prism_table_has_column($db, $table, 'closed')) {
            $db->exec('ALTER TABLE `' . $table . '` ADD COLUMN closed TINYINT(1) NOT NULL DEFAULT 0');
            prism_table_columns($db, $table, true);
        }
        if (!prism_table_has_column($db, $table, 'reopen_json')) {
            $db->exec('ALTER TABLE `' . $table . '` ADD COLUMN reopen_json TEXT NULL');
            prism_table_columns($db, $table, true);
        }
        if (!prism_table_has_column($db, $table, 'updated_at')) {
            $db->exec('ALTER TABLE `' . $table . '` ADD COLUMN updated_at DATETIME NULL DEFAULT NULL');
            prism_table_columns($db, $table, true);
        }
    } catch (Throwable $e) {
        error_log('PRISM work gate: ' . $e->getMessage());
    }
    $done[$table] = true;
}

function prism_reopen_list($raw): array {
    $data = is_array($raw) ? $raw : json_decode((string) $raw, true);
    if (!is_array($data)) {
        $data = [];
    }
    $sections = [];
    $students = [];
    foreach (($data['sections'] ?? []) as $section) {
        $section = trim((string) $section);
        if ($section !== '' && !in_array($section, $sections, true)) {
            $sections[] = $section;
        }
    }
    foreach (($data['students'] ?? []) as $studentId) {
        $studentId = trim((string) $studentId);
        if ($studentId !== '' && !in_array($studentId, $students, true)) {
            $students[] = $studentId;
        }
    }
    return ['sections' => $sections, 'students' => $students];
}

function prism_work_locked_for_student(PDO $db, array $row, array $user): bool {
    $manual = isset($row['closed']) && (string) $row['closed'] !== '' && (string) $row['closed'] !== '0';
    $past = prism_is_past_deadline($row['due_date'] ?? null, $row['due_time'] ?? null);
    if (!$manual && !$past) {
        return false;
    }
    $reopen = prism_reopen_list($row['reopen_json'] ?? '');
    $id = (string) ($user['id'] ?? '');
    if ($id !== '' && in_array($id, $reopen['students'], true)) {
        return false;
    }
    $section = prism_student_section_for_filter($db, $user);
    if ($section && in_array($section, $reopen['sections'], true)) {
        return false;
    }
    return true;
}

function prism_ensure_work_notices(PDO $db): bool {
    static $ready = null;
    if ($ready !== null) {
        return $ready;
    }
    try {
        $db->exec(
            'CREATE TABLE IF NOT EXISTS work_notices (
                id INT AUTO_INCREMENT PRIMARY KEY,
                teacher_id VARCHAR(64) NOT NULL,
                class_id VARCHAR(64) NOT NULL,
                student_id VARCHAR(64) NOT NULL,
                kind VARCHAR(20) NOT NULL,
                ref_id VARCHAR(64) NOT NULL,
                title VARCHAR(200) NOT NULL,
                student_name VARCHAR(160) NOT NULL,
                subject VARCHAR(160) NOT NULL,
                needs_grade TINYINT(1) NOT NULL DEFAULT 1,
                audience VARCHAR(20) NOT NULL DEFAULT \'teacher\',
                detail VARCHAR(80) NULL,
                created_at DATETIME NOT NULL,
                seen TINYINT(1) NOT NULL DEFAULT 0,
                UNIQUE KEY uniq_work_notice (teacher_id, student_id, ref_id, audience),
                INDEX idx_work_notices_teacher (teacher_id, created_at)
            )'
        );
        if (!prism_table_has_column($db, 'work_notices', 'audience')) {
            $db->exec("ALTER TABLE work_notices ADD COLUMN audience VARCHAR(20) NOT NULL DEFAULT 'teacher'");
            prism_table_columns($db, 'work_notices', true);
        }
        if (!prism_table_has_column($db, 'work_notices', 'detail')) {
            $db->exec('ALTER TABLE work_notices ADD COLUMN detail VARCHAR(80) NULL');
            prism_table_columns($db, 'work_notices', true);
        }
        prism_work_notice_split_audience($db);
        $ready = true;
    } catch (Throwable $e) {
        error_log('PRISM work notices: ' . $e->getMessage());
        $ready = false;
    }
    return $ready;
}

function prism_work_notice_split_audience(PDO $db): void {
    static $done = false;
    if ($done || !prism_table_has_column($db, 'work_notices', 'audience')) return;
    try {
        $stmt = $db->query("SHOW INDEX FROM work_notices WHERE Key_name = 'uniq_work_notice'");
        $cols = [];
        foreach ($stmt->fetchAll() as $idx) {
            $cols[] = strtolower((string) ($idx['Column_name'] ?? $idx['column_name'] ?? ''));
        }
        if (!in_array('audience', $cols, true)) {
            if ($cols) $db->exec('ALTER TABLE work_notices DROP INDEX uniq_work_notice');
            $db->exec('ALTER TABLE work_notices ADD UNIQUE KEY uniq_work_notice (teacher_id, student_id, ref_id, audience)');
        }
        $done = true;
    } catch (Throwable $e) {
        error_log('PRISM work notice key: ' . $e->getMessage());
    }
}

function prism_work_notice(PDO $db, string $classId, string $studentId, string $kind, string $refId, string $title, int $needsGrade = 1, string $audience = 'teacher', string $detail = ''): void {
    if (!prism_ensure_work_notices($db)) {
        return;
    }
    $classId = trim($classId);
    $studentId = trim($studentId);
    $refId = trim($refId);
    $kind = trim($kind);
    if ($classId === '' || $studentId === '' || $refId === '' || $kind === '') {
        return;
    }
    try {
        $cls = $db->prepare('SELECT teacher_id, subject FROM classes WHERE id = ?');
        $cls->execute([$classId]);
        $class = $cls->fetch();
        if (!$class || empty($class['teacher_id'])) {
            return;
        }
        $stu = $db->prepare('SELECT name FROM users WHERE id = ?');
        $stu->execute([$studentId]);
        $name = trim((string) ($stu->fetchColumn() ?: 'Student'));
        if (strlen($name) > 160) {
            $name = substr($name, 0, 160);
        }
        $title = trim($title) !== '' ? trim($title) : 'Work';
        if (strlen($title) > 200) {
            $title = substr($title, 0, 200);
        }
        $subject = trim((string) ($class['subject'] ?? ''));
        if (strlen($subject) > 160) {
            $subject = substr($subject, 0, 160);
        }
        $detail = trim($detail);
        if (strlen($detail) > 80) {
            $detail = substr($detail, 0, 80);
        }
        $audience = $audience === 'student' ? 'student' : 'teacher';
        $db->prepare(
            'INSERT INTO work_notices (teacher_id, class_id, student_id, kind, ref_id, title, student_name, subject, needs_grade, audience, detail, created_at, seen)
             VALUES (?,?,?,?,?,?,?,?,?,?,?,?,0)
             ON DUPLICATE KEY UPDATE kind=VALUES(kind), title=VALUES(title), student_name=VALUES(student_name), subject=VALUES(subject), needs_grade=VALUES(needs_grade), audience=VALUES(audience), detail=VALUES(detail), class_id=VALUES(class_id), created_at=VALUES(created_at), seen=0'
        )->execute([
            $class['teacher_id'],
            $classId,
            $studentId,
            $kind,
            $refId,
            $title,
            $name,
            $subject,
            $needsGrade ? 1 : 0,
            $audience,
            $detail !== '' ? $detail : null,
            prism_now_manila(),
        ]);
    } catch (Throwable $e) {
        error_log('PRISM work notice: ' . $e->getMessage());
    }
}

function prism_clear_work_notice(PDO $db, string $teacherId, string $studentId, string $refId): void {
    if (!prism_ensure_work_notices($db)) {
        return;
    }
    try {
        $db->prepare('DELETE FROM work_notices WHERE teacher_id = ? AND student_id = ? AND ref_id = ?')
           ->execute([trim($teacherId), trim($studentId), trim($refId)]);
    } catch (Throwable $e) {
        error_log('PRISM clear work notice: ' . $e->getMessage());
    }
}

function prism_apply_work_gate(PDO $db, array $user, string $table): void {
    if (($user['role'] ?? '') !== 'teacher') {
        fail('Forbidden', 403);
    }
    if ($table !== 'assignments' && $table !== 'quizzes') {
        fail('Unsupported item', 400);
    }
    prism_ensure_work_gate($db, $table);
    $b = getBody();
    $id = trim((string) ($b['id'] ?? ''));
    $mode = trim((string) ($b['mode'] ?? ''));
    if ($id === '' || !in_array($mode, ['close', 'open', 'section', 'student'], true)) {
        fail('Choose what to open or close', 400);
    }
    $alias = $table === 'assignments' ? 'a' : 'q';
    $owner = $table === 'assignments' ? 'c.teacher_id = ?' : $alias . '.teacher_id = ?';
    $stmt = $db->prepare(
        'SELECT ' . $alias . '.class_id, ' . $alias . '.closed, ' . $alias . '.reopen_json
         FROM ' . $table . ' ' . $alias . '
         JOIN classes c ON c.id = ' . $alias . '.class_id
         WHERE ' . $alias . '.id = ? AND ' . $owner
    );
    $stmt->execute([$id, $user['id']]);
    $row = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$row) {
        fail('Not found or not yours', 404);
    }
    $reopen = prism_reopen_list($row['reopen_json'] ?? '');
    $closed = 1;
    if ($mode === 'close') {
        $reopen = ['sections' => [], 'students' => []];
    } elseif ($mode === 'open') {
        $closed = 0;
        $reopen = ['sections' => [], 'students' => []];
    } elseif ($mode === 'section') {
        $section = trim((string) ($b['section'] ?? ''));
        if ($section === '') {
            fail('Choose a section', 400);
        }
        $chk = $db->prepare(
            'SELECT 1 FROM enrollments e JOIN users u ON u.id = e.student_id
             WHERE e.class_id = ? AND TRIM(COALESCE(u.section, \'\')) = ? LIMIT 1'
        );
        $chk->execute([$row['class_id'], $section]);
        if (!$chk->fetch()) {
            fail('That section is not in this class', 400);
        }
        if (!in_array($section, $reopen['sections'], true)) {
            $reopen['sections'][] = $section;
        }
    } else {
        $studentId = trim((string) ($b['student_id'] ?? ''));
        if ($studentId === '') {
            fail('Choose a student', 400);
        }
        $chk = $db->prepare('SELECT 1 FROM enrollments WHERE class_id = ? AND student_id = ?');
        $chk->execute([$row['class_id'], $studentId]);
        if (!$chk->fetch()) {
            fail('That student is not in this class', 400);
        }
        if (!in_array($studentId, $reopen['students'], true)) {
            $reopen['students'][] = $studentId;
        }
    }
    $json = ($reopen['sections'] || $reopen['students']) ? json_encode($reopen) : null;
    $db->prepare('UPDATE ' . $table . ' SET closed = ?, reopen_json = ? WHERE id = ?')
        ->execute([$closed, $json, $id]);
    ok(['closed' => $closed, 'reopen' => $reopen]);
}

function prism_ensure_upload_blobs(PDO $db): bool {
    static $ready = null;
    if ($ready !== null) {
        return $ready;
    }
    try {
        $db->exec(
            'CREATE TABLE IF NOT EXISTS upload_blobs (
                path VARCHAR(500) PRIMARY KEY,
                mime VARCHAR(120) DEFAULT NULL,
                name VARCHAR(200) DEFAULT NULL,
                bytes LONGBLOB NOT NULL,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4'
        );
        $ready = true;
    } catch (PDOException $e) {
        error_log('PRISM upload blobs: ' . $e->getMessage());
        $ready = false;
    }
    return $ready;
}

function prism_normalize_upload_path(string $path): string {
    $path = rawurldecode(trim($path));
    $path = str_replace('\\', '/', $path);
    if (preg_match('#^https?://#i', $path)) {
        $parts = parse_url($path);
        $path = (string) ($parts['path'] ?? '');
    }
    $at = strpos($path, '/uploads/');
    if ($at === false && strpos($path, 'uploads/') === 0) {
        $path = '/' . $path;
        $at = 0;
    }
    if ($at === false) {
        return '';
    }
    $path = substr($path, $at);
    $cut = strpos($path, '?');
    if ($cut !== false) {
        $path = substr($path, 0, $cut);
    }
    if (!preg_match('#^/uploads/[A-Za-z0-9][A-Za-z0-9._-]{0,180}$#', $path)) {
        return '';
    }
    return $path;
}

function prism_blob_to_string($value): ?string {
    if (is_resource($value)) {
        $data = stream_get_contents($value);
        if ($data === false || $data === '') {
            return null;
        }
        return $data;
    }
    if (is_string($value) && $value !== '') {
        return $value;
    }
    return null;
}

function prism_save_upload_blob(string $urlPath, string $name, string $mime, string $bin): void {
    try {
        $db = getDB();
        if (!prism_ensure_upload_blobs($db)) {
            fail('Could not save the file on the server.', 500);
        }
        $stmt = $db->prepare(
            'INSERT INTO upload_blobs (path, mime, name, bytes) VALUES (?,?,?,?)
             ON DUPLICATE KEY UPDATE mime=VALUES(mime), name=VALUES(name), bytes=VALUES(bytes)'
        );
        $stmt->bindValue(1, $urlPath);
        $stmt->bindValue(2, $mime);
        $stmt->bindValue(3, $name);
        $stmt->bindValue(4, $bin, PDO::PARAM_LOB);
        $stmt->execute();
    } catch (PDOException $e) {
        error_log('PRISM save upload blob: ' . $e->getMessage());
        fail('Could not save the file on the server.', 500);
    }
}

function prism_delete_upload_blob(string $urlPath): void {
    try {
        $db = getDB();
        if (!prism_ensure_upload_blobs($db)) {
            return;
        }
        $db->prepare('DELETE FROM upload_blobs WHERE path = ?')->execute([$urlPath]);
    } catch (PDOException $e) {
        error_log('PRISM delete upload blob: ' . $e->getMessage());
    }
}

/** Column names for one table, loaded once per request. */
function prism_table_columns(PDO $db, string $table, bool $refresh = false): array {
    static $cache = [];
    if (!preg_match('/^[a-z][a-z0-9_]{0,62}$/i', $table)) {
        return [];
    }
    if ($refresh) {
        unset($cache[$table]);
    }
    if (isset($cache[$table])) {
        return $cache[$table];
    }
    try {
        $t = '`' . str_replace('`', '', $table) . '`';
        $stmt = $db->query('SHOW COLUMNS FROM ' . $t);
        $names = [];
        foreach (($stmt ? $stmt->fetchAll() : []) as $row) {
            $field = strtolower((string) ($row['Field'] ?? ''));
            if ($field !== '') {
                $names[$field] = true;
            }
        }
        $cache[$table] = $names;
    } catch (PDOException $e) {
        $cache[$table] = [];
    }
    return $cache[$table];
}

/** True if the column exists (cached per request). Safe for known table/column names only. */
function prism_table_has_column(PDO $db, string $table, string $column): bool {
    if (!preg_match('/^[a-z][a-z0-9_]{0,62}$/i', $column)) {
        return false;
    }
    $names = prism_table_columns($db, $table);
    return !empty($names[strtolower($column)]);
}
