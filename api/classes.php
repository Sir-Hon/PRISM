<?php
// api/classes.php — Create, list, join, leave classes
require_once 'config.php';
setHeaders();

$method = $_SERVER['REQUEST_METHOD'];
$action = $_GET['action'] ?? '';
$user   = requireAuth();
$db     = getDB();
prism_ensure_class_cover($db);

function prism_ensure_class_cover(PDO $db): bool {
    static $done = null;
    if ($done !== null) return $done;
    try {
        if (!prism_table_has_column($db, 'classes', 'cover')) {
            $db->exec('ALTER TABLE classes ADD COLUMN cover MEDIUMTEXT NULL');
            prism_table_columns($db, 'classes', true);
        }
        $done = true;
    } catch (Throwable $e) {
        error_log('PRISM class cover: ' . $e->getMessage());
        $done = false;
    }
    return $done;
}

function prism_ensure_class_details(PDO $db): bool {
    static $done = null;
    if ($done !== null) return $done;
    try {
        if (!prism_table_has_column($db, 'classes', 'course_code')) {
            $db->exec('ALTER TABLE classes ADD COLUMN course_code VARCHAR(40) NULL');
            prism_table_columns($db, 'classes', true);
        }
        $done = prism_table_has_column($db, 'classes', 'course_code');
    } catch (Throwable $e) {
        error_log('PRISM class details: ' . $e->getMessage());
        $done = false;
    }
    return $done;
}

function prism_class_course_code(string $raw): string {
    $raw = trim(preg_replace('/\s+/', ' ', $raw));
    if (function_exists('mb_substr')) return mb_substr($raw, 0, 40);
    return substr($raw, 0, 40);
}

function prism_class_hex(string $raw): string {
    $raw = trim($raw);
    if (preg_match('/^#[0-9a-fA-F]{6}$/', $raw)) return strtolower($raw);
    if (preg_match('/^#([0-9a-fA-F])([0-9a-fA-F])([0-9a-fA-F])$/', $raw, $m)) {
        return strtolower('#' . $m[1] . $m[1] . $m[2] . $m[2] . $m[3] . $m[3]);
    }
    return '';
}

// ── LIST MY CLASSES ────────────────────────────────────
if ($method === 'GET' && $action === 'mine') {
    if ($user['role'] === 'teacher') {
        $coverSql = prism_ensure_class_cover($db)
            ? ", (c.cover IS NOT NULL) AS has_cover"
            : ', 0 AS has_cover';
        $courseSql = prism_ensure_class_details($db) ? ', c.course_code' : ", '' AS course_code";
        $stmt = $db->prepare(
            'SELECT c.id, c.teacher_id, c.subject, c.code, c.color' . $courseSql . $coverSql . ', c.created_at,
                    (SELECT COUNT(*) FROM enrollments e WHERE e.class_id = c.id) AS student_count
             FROM classes c WHERE c.teacher_id = ? ORDER BY c.created_at DESC'
        );
        $stmt->execute([$user['id']]);
        ok(['classes' => $stmt->fetchAll()]);
    } else {
        // Student — get joined classes with teacher info
        $coverSql = prism_ensure_class_cover($db)
            ? ", (c.cover IS NOT NULL) AS has_cover"
            : ', 0 AS has_cover';
        $courseSql = prism_ensure_class_details($db) ? ', c.course_code' : ", '' AS course_code";
        $stmt = $db->prepare(
            'SELECT c.id, c.teacher_id, c.subject, c.code, c.color' . $courseSql . $coverSql . ', c.created_at,
                    u.name AS teacher_name, e.joined_at
             FROM enrollments e
             JOIN classes c ON e.class_id = c.id
             JOIN users u ON c.teacher_id = u.id
             WHERE e.student_id = ?
             ORDER BY e.joined_at DESC'
        );
        $stmt->execute([$user['id']]);
        ok(['classes' => $stmt->fetchAll()]);
    }
}

// ── CREATE CLASS (teacher) ─────────────────────────────
if ($method === 'POST' && $action === 'create') {
    if ($user['role'] !== 'teacher') fail('Forbidden', 403);
    $b = getBody();
    $subject = trim($b['subject'] ?? '');
    $color   = prism_class_hex((string) ($b['color'] ?? '')) ?: '#7c3aed';
    $course  = prism_class_course_code((string) ($b['course_code'] ?? ''));
    if (!$subject) fail('Subject name required');
    if (strlen($subject) > 120) fail('That subject name is too long.');

    // Generate unique join code
    do {
        $code = strtoupper(substr(md5(uniqid()), 0, 6));
        $check = $db->prepare('SELECT id FROM classes WHERE code = ?');
        $check->execute([$code]);
    } while ($check->fetch());

    $id = uniqid('cls_');
    if (prism_ensure_class_details($db)) {
        $db->prepare('INSERT INTO classes (id, teacher_id, subject, code, color, course_code) VALUES (?, ?, ?, ?, ?, ?)')
           ->execute([$id, $user['id'], $subject, $code, $color, $course === '' ? null : $course]);
    } else {
        $db->prepare('INSERT INTO classes (id, teacher_id, subject, code, color) VALUES (?, ?, ?, ?, ?)')
           ->execute([$id, $user['id'], $subject, $code, $color]);
    }

    ok(['id' => $id, 'code' => $code, 'subject' => $subject, 'color' => $color, 'course_code' => $course]);
}

if ($method === 'POST' && $action === 'update') {
    if ($user['role'] !== 'teacher') fail('Forbidden', 403);
    $b = getBody();
    $class_id = trim((string) ($b['class_id'] ?? ''));
    $subject = trim((string) ($b['subject'] ?? ''));
    $course = prism_class_course_code((string) ($b['course_code'] ?? ''));
    $color = prism_class_hex((string) ($b['color'] ?? ''));
    $join = strtoupper(preg_replace('/[^A-Z0-9]/', '', (string) ($b['code'] ?? '')));
    if ($class_id === '' || $subject === '') fail('Subject name is required.');
    if (strlen($subject) > 120) fail('That subject name is too long.');
    if (!preg_match('/^[A-Z0-9]{4,12}$/', $join)) fail('Use 4 to 12 letters or numbers for the join code.');
    if ($color === '') fail('Choose a color for this subject.');
    $chk = $db->prepare('SELECT id FROM classes WHERE id = ? AND teacher_id = ?');
    $chk->execute([$class_id, $user['id']]);
    if (!$chk->fetch()) fail('Not found or not yours', 404);
    $dup = $db->prepare('SELECT id FROM classes WHERE code = ? AND id != ?');
    $dup->execute([$join, $class_id]);
    if ($dup->fetch()) fail('That join code is already in use.');
    if (prism_ensure_class_details($db)) {
        $db->prepare('UPDATE classes SET subject = ?, course_code = ?, color = ?, code = ? WHERE id = ? AND teacher_id = ?')
           ->execute([$subject, $course === '' ? null : $course, $color, $join, $class_id, $user['id']]);
    } else {
        $db->prepare('UPDATE classes SET subject = ?, color = ?, code = ? WHERE id = ? AND teacher_id = ?')
           ->execute([$subject, $color, $join, $class_id, $user['id']]);
    }
    ok(['id' => $class_id, 'subject' => $subject, 'course_code' => $course, 'color' => $color, 'code' => $join]);
}

// ── CARD LOOK (teacher) ────────────────────────────────
if ($method === 'POST' && $action === 'style') {
    if ($user['role'] !== 'teacher') fail('Forbidden', 403);
    if (!prism_ensure_class_cover($db)) fail('Could not save the card look.', 500);
    $b = getBody();
    $class_id = trim((string) ($b['class_id'] ?? ''));
    $color = prism_class_hex((string) ($b['color'] ?? ''));
    $cover = $b['cover'] ?? '';
    if ($class_id === '' || $color === '') fail('Choose a color for this subject.');
    if (!is_string($cover)) fail('Use a JPG, PNG, or WebP photo.');
    if ($cover !== '' && !preg_match('#^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=\r\n]+$#', $cover)) {
        fail('Use a JPG, PNG, or WebP photo.');
    }
    if (strlen($cover) > 1200000) fail('That photo is too large to save.');
    $chk = $db->prepare('SELECT id FROM classes WHERE id = ? AND teacher_id = ?');
    $chk->execute([$class_id, $user['id']]);
    if (!$chk->fetch()) fail('Not found or not yours', 404);
    $db->prepare('UPDATE classes SET color = ?, cover = ? WHERE id = ?')->execute([$color, $cover === '' ? null : $cover, $class_id]);
    ok(['color' => $color, 'has_cover' => $cover !== '']);
}

// ── JOIN CLASS (student) ───────────────────────────────
if ($method === 'POST' && $action === 'join') {
    if ($user['role'] !== 'student') fail('Forbidden', 403);
    $b    = getBody();
    $code = strtoupper(trim($b['code'] ?? ''));
    if (!$code) fail('Code required');

    prism_ensure_class_cover($db);
    $coverBit = prism_table_has_column($db, 'classes', 'cover')
        ? ', (cover IS NOT NULL) AS has_cover'
        : ', 0 AS has_cover';
    $stmt = $db->prepare('SELECT id, teacher_id, subject, code, color, created_at' . $coverBit . ' FROM classes WHERE code = ?');
    $stmt->execute([$code]);
    $class = $stmt->fetch();
    if (!$class) fail('Invalid join code');

    // Check already enrolled
    $chk = $db->prepare('SELECT id FROM enrollments WHERE student_id = ? AND class_id = ?');
    $chk->execute([$user['id'], $class['id']]);
    if ($chk->fetch()) fail('Already joined this class');

    // Get student section
    $su = $db->prepare('SELECT section FROM users WHERE id = ?');
    $su->execute([$user['id']]);
    $section = $su->fetch()['section'] ?? '';

    $db->prepare('INSERT INTO enrollments (student_id, class_id) VALUES (?, ?)')->execute([$user['id'], $class['id']]);

    // Fetch teacher info
    $tu = $db->prepare('SELECT name, avatar FROM users WHERE id = ?');
    $tu->execute([$class['teacher_id']]);
    $teacher = $tu->fetch();

    ok([
        'class'        => $class,
        'teacher_name' => $teacher['name'] ?? $class['teacher_id'],
        'teacher_avatar' => $teacher['avatar'] ?? null,
    ]);
}

// ── LEAVE CLASS (student) ──────────────────────────────
if ($method === 'POST' && $action === 'leave') {
    if ($user['role'] !== 'student') fail('Forbidden', 403);
    $b = getBody();
    $class_id = $b['class_id'] ?? '';
    $db->prepare('DELETE FROM enrollments WHERE student_id = ? AND class_id = ?')->execute([$user['id'], $class_id]);
    ok();
}

// ── GET CLASS MEMBERS (teacher of the class, or an enrolled student) ─
if ($method === 'GET' && $action === 'students') {
    $class_id = trim((string) ($_GET['class_id'] ?? ''));
    if ($class_id === '') fail('Class required');
    $wantAvatars = (string) ($_GET['avatars'] ?? '') === '1';
    $teacherAvatarSql = $wantAvatars ? ', u.avatar AS teacher_avatar' : '';
    $cls = $db->prepare(
        'SELECT c.teacher_id, u.name AS teacher_name' . $teacherAvatarSql . '
         FROM classes c
         LEFT JOIN users u ON u.id = c.teacher_id
         WHERE c.id = ?'
    );
    $cls->execute([$class_id]);
    $class = $cls->fetch();
    if (!$class) fail('Not found', 404);
    $allowed = ($user['role'] === 'teacher' && (string) $class['teacher_id'] === (string) $user['id']);
    if (!$allowed && $user['role'] === 'student') {
        $en = $db->prepare('SELECT 1 FROM enrollments WHERE student_id = ? AND class_id = ?');
        $en->execute([$user['id'], $class_id]);
        $allowed = (bool) $en->fetch();
    }
    if (!$allowed) fail('Forbidden', 403);
    $cols = $wantAvatars
        ? 'u.id, u.name, u.section, u.avatar, e.joined_at'
        : 'u.id, u.name, u.section, e.joined_at';
    $stmt = $db->prepare(
        'SELECT ' . $cols . '
         FROM enrollments e JOIN users u ON e.student_id = u.id
         WHERE e.class_id = ? ORDER BY u.name'
    );
    $stmt->execute([$class_id]);
    ok([
        'students' => $stmt->fetchAll(),
        'teacher' => [
            'id' => $class['teacher_id'],
            'name' => $class['teacher_name'] ?: $class['teacher_id'],
            'avatar' => $wantAvatars ? ($class['teacher_avatar'] ?? null) : null,
        ],
    ]);
}

// ── ONE CLASS PHOTO ────────────────────────────────────
if ($method === 'GET' && $action === 'cover') {
    $class_id = trim((string) ($_GET['class_id'] ?? ''));
    if ($class_id === '') fail('Class required');
    if (!prism_ensure_class_cover($db)) ok(['cover' => '']);
    $stmt = $db->prepare('SELECT teacher_id, cover FROM classes WHERE id = ?');
    $stmt->execute([$class_id]);
    $class = $stmt->fetch();
    if (!$class) fail('Not found', 404);
    $allowed = ($user['role'] === 'teacher' && (string) $class['teacher_id'] === (string) $user['id']);
    if (!$allowed && $user['role'] === 'student') {
        $en = $db->prepare('SELECT 1 FROM enrollments WHERE student_id = ? AND class_id = ?');
        $en->execute([$user['id'], $class_id]);
        $allowed = (bool) $en->fetch();
    }
    if (!$allowed) fail('Forbidden', 403);
    $cover = is_string($class['cover'] ?? null) ? $class['cover'] : '';
    if (!preg_match('#^data:image/(jpeg|png|webp);base64,#', $cover)) $cover = '';
    ok(['cover' => $cover]);
}

// ── REGENERATE JOIN CODE (teacher) ─────────────────────
if ($method === 'POST' && $action === 'regen_code') {
    if ($user['role'] !== 'teacher') fail('Forbidden', 403);
    $b         = getBody();
    $class_id  = $b['class_id'] ?? '';
    $new_code  = strtoupper(preg_replace('/\s+/', '', $b['code'] ?? ''));
    if (!$class_id || strlen($new_code) < 4) fail('Invalid class or code');

    $chk = $db->prepare('SELECT id FROM classes WHERE id = ? AND teacher_id = ?');
    $chk->execute([$class_id, $user['id']]);
    if (!$chk->fetch()) fail('Not found or not yours', 404);

    $dup = $db->prepare('SELECT id FROM classes WHERE code = ? AND id != ?');
    $dup->execute([$new_code, $class_id]);
    if ($dup->fetch()) fail('That code is already in use');

    $db->prepare('UPDATE classes SET code = ? WHERE id = ?')->execute([$new_code, $class_id]);
    ok(['code' => $new_code]);
}

// ── DELETE CLASS (teacher) ─────────────────────────────
if ($method === 'DELETE' && $action === 'delete') {
    if ($user['role'] !== 'teacher') fail('Forbidden', 403);
    $b = getBody();
    $class_id = $b['class_id'] ?? '';
    // Verify ownership
    $chk = $db->prepare('SELECT id FROM classes WHERE id = ? AND teacher_id = ?');
    $chk->execute([$class_id, $user['id']]);
    if (!$chk->fetch()) fail('Not found or not yours', 404);
    $db->prepare('DELETE FROM classes WHERE id = ?')->execute([$class_id]);
    ok();
}

fail('Unknown action');

