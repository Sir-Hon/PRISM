<?php
// api/quizzes.php — Quiz CRUD, taking quizzes, scores
require_once 'config.php';
setHeaders();

$method = $_SERVER['REQUEST_METHOD'];
$action = $_GET['action'] ?? '';
$user   = requireAuth();
$db     = getDB();

function prism_quiz_item_scores_ready(PDO $db): bool {
    static $ready = null;
    if ($ready !== null) return $ready;
    if (!prism_table_has_column($db, 'quiz_scores', 'item_scores')) {
        try {
            $db->exec('ALTER TABLE quiz_scores ADD COLUMN item_scores TEXT NULL');
            prism_table_columns($db, 'quiz_scores', true);
        } catch (Throwable $e) {
            error_log('PRISM item_scores: ' . $e->getMessage());
        }
    }
    $ready = prism_table_has_column($db, 'quiz_scores', 'item_scores');
    return $ready;
}

function prism_quiz_logs_ready(PDO $db): bool {
    static $ready = null;
    if ($ready !== null) return $ready;
    try {
        $db->exec(
            'CREATE TABLE IF NOT EXISTS quiz_logs (
                id INT AUTO_INCREMENT PRIMARY KEY,
                quiz_id VARCHAR(50) NOT NULL,
                student_id VARCHAR(50) NOT NULL,
                type VARCHAR(30) NOT NULL,
                detail TEXT NULL,
                logged_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                INDEX idx_quiz_logs_quiz (quiz_id)
            )'
        );
        $ready = true;
    } catch (Throwable $e) {
        error_log('PRISM quiz_logs: ' . $e->getMessage());
        $ready = false;
    }
    return $ready;
}

function prism_quiz_allow_skip_ready(PDO $db): bool {
    static $ready = null;
    if ($ready !== null) {
        return $ready;
    }
    if (!prism_table_has_column($db, 'quizzes', 'allow_skip')) {
        try {
            $db->exec('ALTER TABLE quizzes ADD COLUMN allow_skip TINYINT(1) NOT NULL DEFAULT 0');
            prism_table_columns($db, 'quizzes', true);
        } catch (Throwable $e) {
            error_log('PRISM allow_skip: ' . $e->getMessage());
        }
    }
    $ready = prism_table_has_column($db, 'quizzes', 'allow_skip');
    return $ready;
}

// ── GET QUIZZES FOR A CLASS ────────────────────────────
if ($action === 'get') {
    $oneId = trim((string) ($_GET['id'] ?? ''));
    if ($oneId !== '' && ($user['role'] ?? '') === 'teacher') {
        prism_ensure_work_gate($db, 'quizzes');
        $stmt = $db->prepare('SELECT * FROM quizzes WHERE id = ? AND teacher_id = ?');
        $stmt->execute([$oneId, $user['id']]);
        $row = $stmt->fetch();
        if (!$row) fail('Quiz not found', 404);
        ok(['quiz' => $row]);
    }
    $class_id = $_GET['class_id'] ?? '';
    prism_assert_class_access($db, $user, $class_id);
    prism_ensure_work_gate($db, 'quizzes');
    $brief = (string) ($_GET['brief'] ?? '') === '1';
    if ($user['role'] === 'teacher' && $brief) {
        $cols = 'id, class_id, teacher_id, title, type, published, time_limit, due_date, attempts, total_points, created_at';
        foreach (['due_time', 'allow_skip', 'target_section', 'instructions', 'shuffle', 'reveal', 'updated_at'] as $col) {
            if (prism_table_has_column($db, 'quizzes', $col)) $cols .= ', ' . $col;
        }
        if (prism_table_has_column($db, 'quizzes', 'closed')) $cols .= ', closed, reopen_json';
        $stmt = $db->prepare('SELECT ' . $cols . ' FROM quizzes WHERE class_id = ? AND teacher_id = ? ORDER BY created_at DESC');
        $stmt->execute([$class_id, $user['id']]);
    } elseif ($user['role'] === 'teacher') {
        $stmt = $db->prepare('SELECT * FROM quizzes WHERE class_id = ? AND teacher_id = ? ORDER BY created_at DESC');
        $stmt->execute([$class_id, $user['id']]);
    } else {
        $stuSec = prism_student_section_for_filter($db, $user);
        $studentCols = 'id, class_id, teacher_id, title, type, published, time_limit, due_date, attempts, total_points, created_at';
        if (prism_table_has_column($db, 'quizzes', 'due_time')) $studentCols .= ', due_time';
        if (prism_table_has_column($db, 'quizzes', 'allow_skip')) $studentCols .= ', allow_skip';
        if (prism_table_has_column($db, 'quizzes', 'target_section')) $studentCols .= ', target_section';
        if (prism_table_has_column($db, 'quizzes', 'closed')) $studentCols .= ', closed, reopen_json';
        if ($stuSec !== null && prism_table_has_column($db, 'quizzes', 'target_section')) {
            $stmt = $db->prepare(
                'SELECT ' . $studentCols . ' FROM quizzes WHERE class_id = ? AND published = 1 AND (target_section IS NULL OR TRIM(target_section) = \'\' OR TRIM(target_section) = ?) ORDER BY created_at DESC'
            );
            $stmt->execute([$class_id, $stuSec]);
        } else {
            $stmt = $db->prepare('SELECT ' . $studentCols . ' FROM quizzes WHERE class_id = ? AND published = 1 ORDER BY created_at DESC');
            $stmt->execute([$class_id]);
        }
    }
    ok(['quizzes' => $stmt->fetchAll()]);
}

// ── GET ALL QUIZZES FOR ENROLLED CLASSES (student) ─────
if ($action === 'get_mine') {
    if ($user['role'] !== 'student') fail('Forbidden', 403);
    prism_ensure_work_gate($db, 'quizzes');
    $brief = (string) ($_GET['brief'] ?? '') === '1';
    $quizCols = $brief
        ? 'q.id, q.class_id, q.teacher_id, q.title, q.type, q.time_limit, q.due_date, q.attempts, q.total_points, q.published, q.created_at'
        : 'q.*';
    if ($brief && prism_table_has_column($db, 'quizzes', 'due_time')) {
        $quizCols .= ', q.due_time';
    }
    if ($brief && prism_table_has_column($db, 'quizzes', 'allow_skip')) {
        $quizCols .= ', q.allow_skip';
    }
    if ($brief && prism_table_has_column($db, 'quizzes', 'target_section')) {
        $quizCols .= ', q.target_section';
    }
    if ($brief && prism_table_has_column($db, 'quizzes', 'closed')) {
        $quizCols .= ', q.closed, q.reopen_json';
    }
    if (prism_table_has_column($db, 'quizzes', 'target_section')) {
        $stmt = $db->prepare(
            'SELECT ' . $quizCols . ' FROM quizzes q
             JOIN enrollments e ON q.class_id = e.class_id
             JOIN users u ON u.id = e.student_id
             WHERE e.student_id = ? AND q.published = 1
             AND (q.target_section IS NULL OR TRIM(q.target_section) = \'\' OR TRIM(q.target_section) = TRIM(COALESCE(u.section, \'\')))
             ORDER BY q.created_at DESC'
        );
    } else {
        $stmt = $db->prepare(
            'SELECT ' . $quizCols . ' FROM quizzes q
             JOIN enrollments e ON q.class_id = e.class_id
             WHERE e.student_id = ? AND q.published = 1
             ORDER BY q.created_at DESC'
        );
    }
    $stmt->execute([$user['id']]);
    ok(['quizzes' => $stmt->fetchAll()]);
}

// ── SAVE/UPDATE QUIZ ───────────────────────────────────
if ($method === 'POST' && $action === 'save') {
    if ($user['role'] !== 'teacher') fail('Forbidden', 403);
    $b = getBody();
    prism_assert_teacher_owns_class($db, $user['id'], (string) ($b['class_id'] ?? ''));
    $id = $b['id'] ?? uniqid('qz_');
    $ts = prism_target_section_from_body($b);

    $due     = $b['due'] ?? null;
    $due     = ($due !== null && $due !== '') ? $due : null;
    $dueTime = $b['due_time'] ?? null;
    $dueTime = ($dueTime !== null && $dueTime !== '') ? trim((string) $dueTime) : null;

    $hasTs = prism_table_has_column($db, 'quizzes', 'target_section');
    $hasDueTime = prism_table_has_column($db, 'quizzes', 'due_time');
    $hasSkip = prism_quiz_allow_skip_ready($db);

    $cols = ['id', 'class_id', 'teacher_id'];
    $vals = [$id, $b['class_id'], $user['id']];
    if ($hasTs) {
        $cols[] = 'target_section';
        $vals[] = $ts;
    }
    $cols = array_merge($cols, ['title', 'type', 'instructions', 'time_limit', 'due_date']);
    $vals = array_merge($vals, [
        $b['title'], $b['type'] ?? 'quiz', $b['instructions'] ?? '',
        intval($b['time'] ?? 0), $due,
    ]);
    if ($hasDueTime) {
        $cols[] = 'due_time';
        $vals[] = $dueTime;
    }
    $cols = array_merge($cols, ['attempts', 'shuffle', 'reveal']);
    $vals = array_merge($vals, [
        intval($b['attempts'] ?? 1), $b['shuffle'] === 'yes' ? 1 : 0,
        $b['reveal'] ?? 'submit',
    ]);
    if ($hasSkip) {
        $cols[] = 'allow_skip';
        $vals[] = !empty($b['allow_skip']) ? 1 : 0;
    }
    $cols = array_merge($cols, ['questions', 'total_points', 'published', 'published_at']);
    $vals = array_merge($vals, [
        json_encode($b['questions'] ?? []),
        intval($b['totalPoints'] ?? 0),
        $b['published'] ? 1 : 0,
        $b['published'] ? date('Y-m-d H:i:s') : null,
    ]);

    $keepPublished = 'published_at=IF(VALUES(published)=0, NULL, IFNULL(published_at, VALUES(published_at)))';
    $upd = 'title=VALUES(title), type=VALUES(type), instructions=VALUES(instructions), time_limit=VALUES(time_limit), due_date=VALUES(due_date), attempts=VALUES(attempts), shuffle=VALUES(shuffle), reveal=VALUES(reveal), questions=VALUES(questions), total_points=VALUES(total_points), published=VALUES(published), ' . $keepPublished;
    if ($hasDueTime) {
        $upd = 'title=VALUES(title), type=VALUES(type), instructions=VALUES(instructions), time_limit=VALUES(time_limit), due_date=VALUES(due_date), due_time=VALUES(due_time), attempts=VALUES(attempts), shuffle=VALUES(shuffle), reveal=VALUES(reveal), questions=VALUES(questions), total_points=VALUES(total_points), published=VALUES(published), ' . $keepPublished;
    }
    if ($hasSkip) {
        $upd = 'allow_skip=VALUES(allow_skip), ' . $upd;
    }
    if ($hasTs) {
        $upd = 'target_section=VALUES(target_section), ' . $upd;
    }
    if (prism_table_has_column($db, 'quizzes', 'updated_at')) {
        $upd .= ', updated_at=NOW()';
    }
    $ph = implode(',', array_fill(0, count($vals), '?'));
    $db->prepare(
        'INSERT INTO quizzes (' . implode(',', $cols) . ') VALUES (' . $ph . ')
         ON DUPLICATE KEY UPDATE ' . $upd
    )->execute($vals);
    ok(['id' => $id]);
}

// ── DELETE QUIZ ────────────────────────────────────────
if ($method === 'DELETE' && $action === 'delete') {
    if ($user['role'] !== 'teacher') fail('Forbidden', 403);
    $b = getBody();
    $db->prepare('DELETE FROM quizzes WHERE id = ? AND teacher_id = ?')->execute([$b['id'], $user['id']]);
    ok();
}

// ── GET SCORES ─────────────────────────────────────────
if ($action === 'get_scores') {
    $quiz_id = $_GET['quiz_id'] ?? '';
    if ($user['role'] === 'teacher') {
        $stmt = $db->prepare(
            'SELECT qs.*, u.name AS student_name FROM quiz_scores qs
             JOIN users u ON qs.student_id = u.id
             JOIN quizzes q ON qs.quiz_id = q.id
             WHERE qs.quiz_id = ? AND q.teacher_id = ?'
        );
        $stmt->execute([$quiz_id, $user['id']]);
        ok(['scores' => $stmt->fetchAll()]);
    } else {
        $qz = $db->prepare('SELECT * FROM quizzes WHERE id = ?');
        $qz->execute([$quiz_id]);
        $qrow = $qz->fetch();
        if (!$qrow) {
            fail('Quiz not found', 404);
        }
        prism_assert_student_enrolled($db, $user['id'], $qrow['class_id']);
        $stmt = $db->prepare('SELECT score, taken_at FROM quiz_scores WHERE quiz_id = ? AND student_id = ?');
        $stmt->execute([$quiz_id, $user['id']]);
        ok(['score' => $stmt->fetch() ?: null]);
    }
}

// ── GET ALL SCORES FOR STUDENT ─────────────────────────
if ($action === 'get_my_scores') {
    if ($user['role'] !== 'student') fail('Forbidden', 403);
    $hasItems = prism_quiz_item_scores_ready($db);
    $stmt = $db->prepare($hasItems
        ? 'SELECT quiz_id, score, item_scores FROM quiz_scores WHERE student_id = ?'
        : 'SELECT quiz_id, score FROM quiz_scores WHERE student_id = ?');
    $stmt->execute([$user['id']]);
    $rows = $stmt->fetchAll();
    $map = [];
    $detail = [];
    foreach ($rows as $r) {
        $map[$r['quiz_id']] = intval($r['score']);
        $items = [];
        if (!empty($r['item_scores'])) {
            $decoded = json_decode((string) $r['item_scores'], true);
            if (is_array($decoded)) {
                $items = $decoded;
            }
        }
        $detail[$r['quiz_id']] = ['score' => intval($r['score']), 'item_scores' => $items];
    }
    ok(['scores' => $map, 'detail' => $detail]);
}

// ── SUBMIT QUIZ SCORE ──────────────────────────────────
if ($method === 'POST' && $action === 'submit_score') {
    if ($user['role'] !== 'student') fail('Forbidden', 403);
    $b = getBody();
    $qid = $b['quiz_id'] ?? '';
    $qz = $db->prepare('SELECT * FROM quizzes WHERE id = ?');
    $qz->execute([$qid]);
    $qrow = $qz->fetch();
    if (!$qrow) {
        fail('Quiz not found', 404);
    }
    prism_assert_student_enrolled($db, $user['id'], $qrow['class_id']);
    prism_assert_student_matches_quiz_section($db, $user, $qrow);
    prism_ensure_work_gate($db, 'quizzes');
    if (prism_work_locked_for_student($db, $qrow, $user)) {
        $manual = isset($qrow['closed']) && (string) $qrow['closed'] !== '' && (string) $qrow['closed'] !== '0';
        fail($manual
            ? 'Your teacher closed this quiz. It stays closed unless they open it for you.'
            : 'The deadline for this quiz has passed. Please contact your teacher if you need an extension.', 403);
    }
    $scoreSql = 'INSERT INTO quiz_scores (quiz_id, student_id, score, answers)
         VALUES (?,?,?,?)
         ON DUPLICATE KEY UPDATE score=VALUES(score), answers=VALUES(answers), taken_at=NOW()';
    if (prism_quiz_item_scores_ready($db)) {
        $scoreSql = 'INSERT INTO quiz_scores (quiz_id, student_id, score, answers)
         VALUES (?,?,?,?)
         ON DUPLICATE KEY UPDATE score=VALUES(score), answers=VALUES(answers), item_scores=NULL, taken_at=NOW()';
    }
    $db->prepare($scoreSql)->execute([$b['quiz_id'], $user['id'], intval($b['score']), json_encode($b['answers']??[])]);
    $needsGrade = 0;
    $questions = json_decode((string) ($qrow['questions'] ?? '[]'), true);
    if (is_array($questions)) {
        foreach ($questions as $question) {
            $qType = strtolower((string) ($question['type'] ?? ''));
            if ($qType === 'sa' || $qType === 'essay') {
                $needsGrade = 1;
                break;
            }
        }
    }
    prism_work_notice(
        $db,
        (string) ($qrow['class_id'] ?? ''),
        (string) $user['id'],
        'quiz',
        (string) ($qrow['id'] ?? $qid),
        (string) ($qrow['title'] ?? 'Quiz'),
        $needsGrade
    );
    ok();
}

// ── TEACHER ITEM REVIEW ────────────────────────────────
if ($method === 'POST' && $action === 'review_score') {
    if ($user['role'] !== 'teacher') fail('Forbidden', 403);
    if (!prism_quiz_item_scores_ready($db)) fail('Could not store item scores', 500);
    $b = getBody();
    $qid = (string) ($b['quiz_id'] ?? '');
    $studentId = (string) ($b['student_id'] ?? '');
    $chk = $db->prepare('SELECT questions, title, class_id, total_points FROM quizzes WHERE id = ? AND teacher_id = ?');
    $chk->execute([$qid, $user['id']]);
    $quizRow = $chk->fetch();
    if (!$quizRow) fail('Quiz not found', 404);
    $questions = json_decode($quizRow['questions'] ?? '[]', true);
    if (!is_array($questions)) $questions = [];
    $items = $b['item_scores'] ?? [];
    if (!is_array($items)) fail('Item scores are required', 400);
    $clean = [];
    $total = 0;
    foreach ($items as $i => $n) {
        $pts = max(0, (int) $n);
        $max = isset($questions[$i]['points']) ? max(0, (int) $questions[$i]['points']) : 0;
        if ($max > 0 && $pts > $max) $pts = $max;
        $clean[] = $pts;
        $total += $pts;
    }
    $exists = $db->prepare('SELECT 1 FROM quiz_scores WHERE quiz_id = ? AND student_id = ?');
    $exists->execute([$qid, $studentId]);
    if (!$exists->fetch()) fail('That student has not submitted this quiz', 404);
    $db->prepare('UPDATE quiz_scores SET score = ?, item_scores = ? WHERE quiz_id = ? AND student_id = ?')
       ->execute([$total, json_encode($clean), $qid, $studentId]);
    $quizMax = (int) ($quizRow['total_points'] ?? 0);
    $scoreLabel = (string) $total . ($quizMax > 0 ? ('/' . $quizMax) : '');
    prism_work_notice($db, (string) ($quizRow['class_id'] ?? ''), $studentId, 'graded', $qid, (string) ($quizRow['title'] ?? 'Quiz'), 0, 'student', $scoreLabel);
    ok(['score' => $total, 'item_scores' => $clean]);
}

// ── LOG QUIZ ACTIVITY ──────────────────────────────────
if ($method === 'POST' && $action === 'log') {
    if (($user['role'] ?? '') !== 'student') fail('Forbidden', 403);
    if (!prism_quiz_logs_ready($db)) fail('Could not store the activity log', 500);
    $b = getBody();
    $qid = $b['quiz_id'] ?? '';
    $qc = $db->prepare('SELECT * FROM quizzes WHERE id = ?');
    $qc->execute([$qid]);
    $qr = $qc->fetch();
    if (!$qr) fail('Quiz not found', 404);
    prism_assert_student_enrolled($db, $user['id'], $qr['class_id']);
    prism_assert_student_matches_quiz_section($db, $user, $qr);
    $db->prepare('INSERT INTO quiz_logs (quiz_id, student_id, type, detail) VALUES (?,?,?,?)')
       ->execute([$qid, $user['id'], $b['type'], $b['detail']??'']);
    ok();
}

// ── GET QUIZ LOG (teacher) ─────────────────────────────
if ($action === 'get_log') {
    requireAuth(['teacher']);
    if (!prism_quiz_logs_ready($db)) fail('Could not read the activity log', 500);
    $quiz_id = $_GET['quiz_id'] ?? '';
    $chk = $db->prepare('SELECT id FROM quizzes WHERE id = ? AND teacher_id = ?');
    $chk->execute([$quiz_id, $user['id']]);
    if (!$chk->fetch()) fail('Quiz not found', 404);
    $stmt = $db->prepare(
        'SELECT ql.*, u.name AS student_name FROM quiz_logs ql
         LEFT JOIN users u ON ql.student_id = u.id
         WHERE ql.quiz_id = ? ORDER BY ql.logged_at DESC'
    );
    $stmt->execute([$quiz_id]);
    ok(['log' => $stmt->fetchAll()]);
}

if ($method === 'POST' && $action === 'upload_image') {
    if ($user['role'] !== 'teacher') fail('Forbidden', 403);
    $f = $_FILES['image'] ?? null;
    if (!$f || !is_array($f)) fail('Choose an image.', 400);
    if (($f['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) fail('Image upload failed.', 400);
    if (($f['size'] ?? 0) > MAX_FILE_SIZE) fail('Image is too large. Max 15 MB.', 400);
    if (empty($f['tmp_name']) || !is_uploaded_file($f['tmp_name'])) fail('Could not read the image.', 400);
    $ext = strtolower((string) pathinfo((string) ($f['name'] ?? ''), PATHINFO_EXTENSION));
    $okExt = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'];
    if (!in_array($ext, $okExt, true)) fail('Use a PNG, JPG, GIF, or WebP image.', 400);
    $bin = file_get_contents($f['tmp_name']);
    if ($bin === false || $bin === '') fail('Could not read the image.', 400);
    if (!is_dir(UPLOAD_DIR)) @mkdir(UPLOAD_DIR, 0775, true);
    $safe = 'qimg_' . bin2hex(random_bytes(8)) . '.' . $ext;
    if (file_put_contents(UPLOAD_DIR . $safe, $bin) === false) fail('Could not save the image.', 500);
    $mimeMap = ['png' => 'image/png', 'jpg' => 'image/jpeg', 'jpeg' => 'image/jpeg', 'gif' => 'image/gif', 'webp' => 'image/webp', 'bmp' => 'image/bmp'];
    $path = UPLOAD_URL . $safe;
    prism_save_upload_blob($path, (string) $f['name'], $mimeMap[$ext], $bin);
    ok(['path' => $path]);
}

if ($method === 'POST' && $action === 'work_gate') {
    prism_apply_work_gate($db, $user, 'quizzes');
}

fail('Unknown action');

