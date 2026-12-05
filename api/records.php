<?php
// Learner record sheets (teacher) and certificates of registration (admin → student).
require_once 'config.php';
setHeaders();

$method = $_SERVER['REQUEST_METHOD'];
$action = $_GET['action'] ?? '';
$user   = requireAuth();
$db     = getDB();
if (($user['role'] ?? '') === 'admin') {
    prism_require_admin_perm($db, $user, 'cor');
}

function prism_records_schema_flag(): string {
    return sys_get_temp_dir() . DIRECTORY_SEPARATOR . 'prism-records-schema-v3-' . substr(hash('sha256', DB_HOST . '|' . DB_NAME), 0, 16) . '.ok';
}

function prism_sheet_tables($db, $force = false) {
    static $done = false;
    if ($done && !$force) {
        return;
    }
    $flag = prism_records_schema_flag();
    if (!$force && is_file($flag)) {
        $done = true;
        return;
    }
    $db->exec(
        'CREATE TABLE IF NOT EXISTS learner_sheets (
            class_id VARCHAR(50) NOT NULL,
            student_id VARCHAR(50) NOT NULL,
            kind VARCHAR(20) NOT NULL,
            payload MEDIUMTEXT NOT NULL,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            PRIMARY KEY (class_id, student_id, kind)
        )'
    );
    $db->exec(
        'CREATE TABLE IF NOT EXISTS student_cors (
            id INT AUTO_INCREMENT PRIMARY KEY,
            student_id VARCHAR(50) NOT NULL,
            school_year VARCHAR(20) NOT NULL,
            semester VARCHAR(40) NOT NULL,
            label VARCHAR(80) NOT NULL,
            payload MEDIUMTEXT NOT NULL,
            sent_by VARCHAR(50) NOT NULL,
            sent_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY uniq_student_term (student_id, school_year, semester)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
    );
    // An older table can use a different collation than users.id. The list joins those
    // columns, and MySQL then aborts the whole request.
    try {
        $db->exec('ALTER TABLE student_cors CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');
    } catch (PDOException $e) {
        error_log('student_cors charset: ' . $e->getMessage());
    }
    // Admin changes to who is enrolled in a section for one academic year. Only the
    // differences from each student's placement are stored (see prism_cor_roster_build).
    $db->exec(
        'CREATE TABLE IF NOT EXISTS cor_roster_overrides (
            school_year VARCHAR(20) NOT NULL,
            student_id VARCHAR(50) NOT NULL,
            program VARCHAR(40) NOT NULL,
            year_level TINYINT NOT NULL,
            section_letter CHAR(1) NOT NULL,
            enrolled TINYINT(1) NOT NULL DEFAULT 1,
            updated_by VARCHAR(50) NOT NULL,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            PRIMARY KEY (school_year, student_id, program, year_level, section_letter),
            KEY idx_cor_roster_section (school_year, program, year_level, section_letter)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
    );
    @file_put_contents(prism_records_schema_flag(), '1');
    $done = true;
}

function prism_decode_sheet($raw) {
    if ($raw === null || $raw === '') return null;
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : null;
}

function prism_passing_rate(): float {
    return 75.0;
}

function prism_grade_label($n): string {
    $n = round((float) $n, 1);
    if (abs($n - round($n)) < 0.05) return (string) (int) round($n);
    return rtrim(rtrim(number_format($n, 1, '.', ''), '0'), '.');
}

function prism_sheet_sum($scores): ?float {
    if (!is_array($scores)) return null;
    $n = 0.0;
    $any = false;
    foreach ($scores as $value) {
        if ($value === '' || $value === null || !is_numeric($value)) continue;
        $n += (float) $value;
        $any = true;
    }
    return $any ? $n : null;
}

function prism_sheet_paired($scores, $outs): ?array {
    if (!is_array($scores)) return null;
    $earned = 0.0;
    $possible = 0.0;
    $any = false;
    foreach ($scores as $i => $value) {
        if ($value === '' || $value === null || !is_numeric($value)) continue;
        $cap = is_array($outs) && array_key_exists($i, $outs) ? $outs[$i] : null;
        if (!is_numeric($cap) || (float) $cap <= 0) continue;
        $earned += (float) $value;
        $possible += (float) $cap;
        $any = true;
    }
    return $any ? ['earned' => $earned, 'possible' => $possible] : null;
}

function prism_sheet_part($scores, $hps, $outs): ?float {
    $paired = prism_sheet_paired($scores, $outs);
    if ($paired) return ($paired['earned'] / $paired['possible']) * 100;
    $total = prism_sheet_sum($scores);
    $h = is_numeric($hps) ? (float) $hps : 0;
    if ($total === null || $h <= 0) return null;
    return ($total / $h) * 100;
}

function prism_sheet_missing($value): bool {
    return strtoupper(trim((string) $value)) === 'M';
}

function prism_sheet_exam($q): ?float {
    if (!is_array($q) || !array_key_exists('exam', $q) || $q['exam'] === '' || $q['exam'] === null) return null;
    if (prism_sheet_missing($q['exam']) || !is_numeric($q['exam'])) return null;
    $hps = isset($q['examHps']) && is_numeric($q['examHps']) ? (float) $q['examHps'] : 0;
    if ($hps <= 0) return null;
    return ((float) $q['exam'] / $hps) * 100;
}

function prism_sheet_parts($saved): array {
    $tables = [];
    if (is_array($saved) && isset($saved['tables']) && is_array($saved['tables']) && $saved['tables']) {
        foreach ($saved['tables'] as $i => $table) {
            if (!is_array($table)) continue;
            $part = preg_replace('/[^a-z0-9_]/i', '', (string) ($table['part'] ?? ('t' . $i))) ?? '';
            $part = substr($part, 0, 24);
            if ($part === '') $part = 't' . $i;
            $title = (string) ($table['title'] ?? 'Table');
            $weight = isset($table['weight']) ? preg_replace('/[^0-9.]/', '', (string) $table['weight']) : '';
            $name = strtolower($title);
            if (($part === 'qz' || $part === 'rec' || $name === 'quizzes' || strpos($name, 'recitation') === 0) && $weight === '25') {
                $weight = '';
            }
            $tables[] = ['part' => $part, 'title' => $title, 'weight' => $weight];
        }
    }
    if ($tables) return $tables;
    return [
        ['part' => 'ww', 'title' => 'Written Works', 'weight' => ''],
        ['part' => 'pt', 'title' => 'Performance Task', 'weight' => ''],
        ['part' => 'qz', 'title' => 'Quizzes', 'weight' => ''],
        ['part' => 'rec', 'title' => 'Recitation', 'weight' => ''],
    ];
}

function prism_sheet_quarter($q, array $tables, $examWeight): ?float {
    if (!is_array($q)) return null;
    $scored = [];
    $anyWeight = false;
    foreach ($tables as $table) {
        $weight = is_numeric($table['weight'] ?? null) ? (float) $table['weight'] : 0;
        if ($weight > 0) $anyWeight = true;
        $part = $table['part'];
        $pct = prism_sheet_part($q[$part] ?? null, $q[$part . 'Hps'] ?? null, $q[$part . 'Out'] ?? null);
        if ($pct === null || !is_finite($pct) || $weight <= 0) continue;
        $scored[] = ['pct' => $pct, 'weight' => $weight];
    }
    $examShare = is_numeric($examWeight) ? (float) $examWeight : 0;
    if ($examShare > 0) $anyWeight = true;
    $examPercent = prism_sheet_exam($q);
    if ($examPercent !== null && $examShare > 0) $scored[] = ['pct' => $examPercent, 'weight' => $examShare];
    if (!$anyWeight) {
        $plain = [];
        foreach ($tables as $table) {
            $part = $table['part'];
            $pct = prism_sheet_part($q[$part] ?? null, $q[$part . 'Hps'] ?? null, $q[$part . 'Out'] ?? null);
            if ($pct !== null && is_finite($pct)) $plain[] = $pct;
        }
        if ($examPercent !== null) $plain[] = $examPercent;
        if (!$plain) return null;
        return array_sum($plain) / count($plain);
    }
    if (!$scored) return null;
    $weightSum = 0.0;
    $weighted = 0.0;
    foreach ($scored as $row) {
        $weightSum += $row['weight'];
        $weighted += $row['pct'] * $row['weight'];
    }
    return $weightSum > 0 ? $weighted / $weightSum : null;
}

function prism_quarter_name(int $i): string {
    $names = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];
    return $names[$i] ?? (($i + 1) . 'th');
}

function prism_push_grade_alert(array &$alerts, string $id, string $subject, string $text, string $pill = 'Below 75%', string $classId = ''): void {
    if (count($alerts) >= 12) return;
    $classId = trim($classId);
    $href = 'index.html';
    if (strpos($id, 'quiz:') === 0) {
        $href = 'quizzes.html?quiz=' . rawurlencode(substr($id, 5));
    } elseif ($id === 'gwa') {
        $href = 'status.html';
    } elseif ((strpos($id, 'score:') === 0 || strpos($id, 'exam:') === 0) && $classId !== '') {
        $href = 'status.html?class=' . rawurlencode($classId) . '&tab=assessment';
    } elseif ($classId !== '') {
        $href = 'index.html?class=' . rawurlencode($classId) . '&tab=work';
    }
    $alerts[] = [
        'id' => $id,
        'subject' => $subject,
        'text' => $text,
        'pill' => $pill,
        'class_id' => $classId,
        'href' => $href,
    ];
}

function prism_percent_to_point(float $pct): float {
    // CTU scale: 100% is 1.00, 75% is 3.00, and 50% or lower is 5.00.
    if ($pct >= 100) return 1.0;
    if ($pct <= 50) return 5.0;
    return round(1 + (100 - $pct) * 0.08, 2);
}

function prism_student_took_exam(PDO $db, string $classId, string $studentId): bool {
    if ($classId === '' || $studentId === '') return false;
    try {
        $stmt = $db->prepare(
            'SELECT 1
             FROM quiz_scores qs
             JOIN quizzes q ON q.id = qs.quiz_id
             WHERE qs.student_id = ? AND q.class_id = ? AND q.type = ?
             LIMIT 1'
        );
        $stmt->execute([$studentId, $classId, 'exam']);
        return (bool) $stmt->fetchColumn();
    } catch (PDOException $e) {
        error_log('grade alert exam check: ' . $e->getMessage());
        return false;
    }
}

function prism_subject_grade_alerts(PDO $db, string $studentId): array {
    $alerts = [];
    $pass = prism_passing_rate();
    try {
        $stmt = $db->prepare(
            'SELECT s.class_id, s.payload, c.subject
             FROM learner_sheets s
             JOIN classes c ON c.id = s.class_id
             WHERE s.student_id = ? AND s.kind = ?'
        );
        $stmt->execute([$studentId, 'assessment']);
        $rows = $stmt->fetchAll();
    } catch (PDOException $e) {
        error_log('grade alert sheets: ' . $e->getMessage());
        $rows = [];
    }
    $graded = [];
    $scoreAlerts = [];
    foreach ($rows as $row) {
        $saved = prism_decode_sheet($row['payload'] ?? null);
        if (!$saved) continue;
        $subject = trim((string) ($row['subject'] ?? ''));
        if ($subject === '') $subject = trim((string) ($saved['subject'] ?? 'Subject'));
        if ($subject === '') $subject = 'Subject';
        $tables = prism_sheet_parts($saved);
        $examWeight = $saved['examWeight'] ?? '';
        $quarters = isset($saved['quarters']) && is_array($saved['quarters']) ? array_slice($saved['quarters'], 0, 8) : [];
        $finals = [];
        foreach ($quarters as $quarter) {
            $pct = prism_sheet_quarter($quarter, $tables, $examWeight);
            if ($pct === null || !is_finite($pct)) continue;
            $finals[] = $pct;
        }
        if (!$finals) continue;
        $units = isset($saved['units']) && is_numeric($saved['units']) ? (float) $saved['units'] : 0.0;
        $graded[] = [
            'final' => array_sum($finals) / count($finals),
            'units' => $units > 0 ? $units : 0.0,
        ];
        $classId = (string) ($row['class_id'] ?? '');
        $tookExam = prism_student_took_exam($db, $classId, $studentId);
        foreach ($quarters as $qi => $quarter) {
            if (!is_array($quarter)) continue;
            foreach ($tables as $table) {
                $part = (string) ($table['part'] ?? '');
                if ($part === '') continue;
                $lineScores = $quarter[$part] ?? null;
                $outs = $quarter[$part . 'Out'] ?? null;
                if (!is_array($lineScores)) continue;
                foreach ($lineScores as $i => $value) {
                    if ($value === '' || $value === null || prism_sheet_missing($value) || !is_numeric($value)) continue;
                    $cap = is_array($outs) && array_key_exists($i, $outs) ? $outs[$i] : null;
                    if (!is_numeric($cap) || (float) $cap <= 0) continue;
                    $pct = ((float) $value / (float) $cap) * 100;
                    if ($pct >= $pass) continue;
                    $title = trim((string) ($table['title'] ?? 'Score')) ?: 'Score';
                    prism_push_grade_alert(
                        $scoreAlerts,
                        'score:' . $classId . ':' . $qi . ':' . $part . ':' . $i,
                        $subject,
                        'You received ' . prism_grade_label($value) . ' out of ' . prism_grade_label($cap) . ' (' . prism_grade_label($pct) . '%) on ' . $title . ' in ' . $subject . '. That is below 75%.',
                        'Below 75%',
                        $classId
                    );
                }
            }
            $examPct = prism_sheet_exam($quarter);
            if ($tookExam && $examPct !== null && $examPct < $pass) {
                prism_push_grade_alert(
                    $scoreAlerts,
                    'exam:' . $classId . ':' . $qi,
                    $subject,
                    'You received ' . prism_grade_label($quarter['exam']) . ' out of ' . prism_grade_label($quarter['examHps']) . ' (' . prism_grade_label($examPct) . '%) on the ' . prism_quarter_name((int) $qi) . ' exam in ' . $subject . '. That is below 75%.',
                    'Below 75%',
                    $classId
                );
            }
        }
    }
    if ($graded) {
        $knownUnits = 0;
        foreach ($graded as $row) {
            if ($row['units'] > 0) $knownUnits++;
        }
        $useUnits = $knownUnits === count($graded);
        $weightSum = 0.0;
        $weighted = 0.0;
        foreach ($graded as $row) {
            $weight = $useUnits ? $row['units'] : 1.0;
            $weightSum += $weight;
            $weighted += prism_percent_to_point($row['final']) * $weight;
        }
        if ($weightSum > 0) {
            $gwa = round($weighted / $weightSum, 2);
            if ($gwa > 3) {
                prism_push_grade_alert(
                    $alerts,
                    'gwa',
                    'Overall GWA',
                    'Your overall GWA is ' . number_format($gwa, 2) . '. That is above 3.00.',
                    'Above 3.00'
                );
            }
        }
    }
    return ['gwa' => $alerts, 'scores' => $scoreAlerts];
}

function prism_scored_work_alerts(PDO $db, string $studentId, array $alerts): array {
    $pass = prism_passing_rate();
    try {
        $stmt = $db->prepare(
            'SELECT q.id, q.class_id, q.title, q.total_points, qs.score, c.subject
             FROM quiz_scores qs
             JOIN quizzes q ON q.id = qs.quiz_id
             JOIN classes c ON c.id = q.class_id
             WHERE qs.student_id = ?'
        );
        $stmt->execute([$studentId]);
        foreach ($stmt->fetchAll() as $row) {
            $max = (int) ($row['total_points'] ?? 0);
            $score = (int) ($row['score'] ?? 0);
            if ($max <= 0) continue;
            $pct = ($score / $max) * 100;
            if ($pct >= $pass) continue;
            $subject = trim((string) ($row['subject'] ?? 'Subject')) ?: 'Subject';
            $title = trim((string) ($row['title'] ?? 'Quiz')) ?: 'Quiz';
            prism_push_grade_alert(
                $alerts,
                'quiz:' . (string) $row['id'],
                $subject,
                'You received ' . $score . ' out of ' . $max . ' (' . prism_grade_label($pct) . '%) on ' . $title . ' in ' . $subject . '. That is below 75%.',
                'Below 75%',
                (string) ($row['class_id'] ?? '')
            );
        }
    } catch (PDOException $e) {
        error_log('grade alert quizzes: ' . $e->getMessage());
    }
    try {
        if (!prism_table_has_column($db, 'submissions', 'score')) return $alerts;
        $stmt = $db->prepare(
            'SELECT a.id, a.class_id, a.title, a.points, s.score, c.subject
             FROM submissions s
             JOIN assignments a ON a.id = s.assignment_id
             JOIN classes c ON c.id = a.class_id
             WHERE s.student_id = ? AND s.score IS NOT NULL'
        );
        $stmt->execute([$studentId]);
        foreach ($stmt->fetchAll() as $row) {
            $max = (int) ($row['points'] ?? 0);
            if ($max <= 0 || !is_numeric($row['score'])) continue;
            $score = (int) $row['score'];
            $pct = ($score / $max) * 100;
            if ($pct >= $pass) continue;
            $subject = trim((string) ($row['subject'] ?? 'Subject')) ?: 'Subject';
            $title = trim((string) ($row['title'] ?? 'Assignment')) ?: 'Assignment';
            prism_push_grade_alert(
                $alerts,
                'work:' . (string) $row['id'],
                $subject,
                'You received ' . $score . ' out of ' . $max . ' (' . prism_grade_label($pct) . '%) on ' . $title . ' in ' . $subject . '. That is below 75%.',
                'Below 75%',
                (string) ($row['class_id'] ?? '')
            );
        }
    } catch (PDOException $e) {
        error_log('grade alert work: ' . $e->getMessage());
    }
    return $alerts;
}

function prism_clean_text($value, $max) {
    $text = trim(preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F]/', '', (string) $value));
    if (function_exists('mb_substr')) {
        return mb_substr($text, 0, $max);
    }
    return substr($text, 0, $max);
}

try {
    prism_sheet_tables($db);
} catch (Throwable $e) {
    error_log('records tables: ' . $e->getMessage());
    // Students can still open the subject list and certificates if sheet storage is not ready yet.
    if (!($method === 'GET' && in_array($action, ['my_status', 'grade_alerts', 'cors', 'cor'], true))) {
        fail('Could not prepare records storage', 500);
    }
}

$feeKeys = ['tuition', 'athletics', 'computer', 'cultural', 'development', 'guidance', 'laboratory', 'library', 'medical', 'registration'];
$semesters = ['1st Semester', '2nd Semester', 'Summer'];

if ($method === 'GET' && $action === 'sheet') {
    if ($user['role'] !== 'teacher') fail('Forbidden', 403);
    $classId = trim($_GET['class_id'] ?? '');
    $studentId = trim($_GET['student_id'] ?? '');
    $kind = trim($_GET['kind'] ?? '');
    if ($classId === '' || $studentId === '' || !in_array($kind, ['attendance', 'assessment'], true)) {
        fail('Missing sheet');
    }
    $own = $db->prepare('SELECT id FROM classes WHERE id = ? AND teacher_id = ?');
    $own->execute([$classId, $user['id']]);
    if (!$own->fetch()) fail('Class not found', 404);
    $en = $db->prepare('SELECT 1 FROM enrollments WHERE class_id = ? AND student_id = ?');
    $en->execute([$classId, $studentId]);
    if (!$en->fetch()) fail('That student is not in this class', 404);
    $stmt = $db->prepare('SELECT payload FROM learner_sheets WHERE class_id = ? AND student_id = ? AND kind = ?');
    $stmt->execute([$classId, $studentId, $kind]);
    $row = $stmt->fetch();
    $sheet = null;
    if ($row) {
        $decoded = json_decode($row['payload'], true);
        if (is_array($decoded)) $sheet = $decoded;
    }
    ok(['sheet' => $sheet]);
}

if ($method === 'POST' && $action === 'save_sheet') {
    if ($user['role'] !== 'teacher') fail('Forbidden', 403);
    $b = getBody();
    $classId = trim($b['class_id'] ?? '');
    $studentId = trim($b['student_id'] ?? '');
    $kind = trim($b['kind'] ?? '');
    $payload = $b['payload'] ?? null;
    if ($classId === '' || $studentId === '' || !in_array($kind, ['attendance', 'assessment'], true)) {
        fail('Missing sheet');
    }
    if (!is_array($payload)) fail('Invalid sheet');
    $json = json_encode($payload, JSON_UNESCAPED_UNICODE);
    if ($json === false || strlen($json) > 400000) fail('Sheet is too large');
    $own = $db->prepare('SELECT id FROM classes WHERE id = ? AND teacher_id = ?');
    $own->execute([$classId, $user['id']]);
    if (!$own->fetch()) fail('Class not found', 404);
    $en = $db->prepare('SELECT 1 FROM enrollments WHERE class_id = ? AND student_id = ?');
    $en->execute([$classId, $studentId]);
    if (!$en->fetch()) fail('That student is not in this class', 404);
    $stmt = $db->prepare(
        'INSERT INTO learner_sheets (class_id, student_id, kind, payload)
         VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE payload = VALUES(payload), updated_at = CURRENT_TIMESTAMP'
    );
    $stmt->execute([$classId, $studentId, $kind, $json]);
    ok(['saved' => true]);
}

if ($method === 'GET' && $action === 'my_status') {
    if ($user['role'] !== 'student') fail('Forbidden', 403);
    // Same class list the student home already loads. Sheets are attached afterwards
    // so a records-table problem does not hide every subject.
    $stmt = $db->prepare(
        'SELECT c.id, c.subject, c.code, c.color, u.name AS teacher_name
         FROM enrollments e
         JOIN classes c ON e.class_id = c.id
         JOIN users u ON c.teacher_id = u.id
         WHERE e.student_id = ?
         ORDER BY c.subject ASC, c.code ASC'
    );
    $stmt->execute([$user['id']]);
    $records = [];
    foreach ($stmt->fetchAll() as $row) {
        $cover = isset($row['cover']) ? (string) $row['cover'] : '';
        if (!preg_match('#^data:image/(jpeg|png|webp);base64,#', $cover)) $cover = '';
        $records[$row['id']] = [
            'class_id' => $row['id'],
            'subject' => $row['subject'],
            'code' => $row['code'],
            'color' => $row['color'],
            'cover' => $cover,
            'teacher_name' => $row['teacher_name'],
            'attendance' => null,
            'assessment' => null,
            'attendance_updated' => null,
            'assessment_updated' => null,
        ];
    }
    try {
        $sheets = $db->prepare(
            'SELECT class_id, kind, payload, updated_at
             FROM learner_sheets
             WHERE student_id = ?'
        );
        $sheets->execute([$user['id']]);
        foreach ($sheets->fetchAll() as $sheet) {
            $classId = $sheet['class_id'];
            if (!isset($records[$classId])) continue;
            $decoded = prism_decode_sheet($sheet['payload'] ?? null);
            if ($sheet['kind'] === 'attendance') {
                $records[$classId]['attendance'] = $decoded;
                $records[$classId]['attendance_updated'] = $sheet['updated_at'] ?? null;
            } elseif ($sheet['kind'] === 'assessment') {
                $records[$classId]['assessment'] = $decoded;
                $records[$classId]['assessment_updated'] = $sheet['updated_at'] ?? null;
            }
        }
    } catch (PDOException $e) {
        error_log('my_status sheets: ' . $e->getMessage());
    }
    ok(['records' => array_values($records)]);
}

if ($method === 'GET' && $action === 'grade_alerts') {
    if (($user['role'] ?? '') !== 'student') ok(['alerts' => []]);
    $pack = prism_subject_grade_alerts($db, (string) $user['id']);
    $alerts = prism_scored_work_alerts($db, (string) $user['id'], $pack['gwa']);
    foreach (($pack['scores'] ?? []) as $score) {
        if (count($alerts) >= 12) break;
        if (!is_array($score) || empty($score['id'])) continue;
        $alerts[] = $score;
    }
    ok(['alerts' => $alerts]);
}

if ($method === 'GET' && $action === 'cors') {
    if ($user['role'] !== 'student' && $user['role'] !== 'admin') fail('Forbidden', 403);
    $schoolYear = trim((string) ($_GET['school_year'] ?? ''));
    $semester = trim((string) ($_GET['semester'] ?? ''));
    $q = trim((string) ($_GET['q'] ?? ''));
    if ($schoolYear !== '' && !preg_match('/^\d{4}-\d{4}$/', $schoolYear)) fail('Enter a school year like 2026-2027');
    if ($semester !== '' && !in_array($semester, $semesters, true)) fail('Choose a semester');
    if (strlen($q) > 80) $q = substr($q, 0, 80);

    $where = ' WHERE 1=1';
    $params = [];
    if ($user['role'] === 'student') {
        $where .= ' AND c.student_id = ?';
        $params[] = $user['id'];
    }
    if ($schoolYear !== '') {
        $where .= ' AND c.school_year = ?';
        $params[] = $schoolYear;
    }
    if ($semester !== '') {
        $where .= ' AND c.semester = ?';
        $params[] = $semester;
    }
    if ($user['role'] === 'admin' && $q !== '') {
        $where .= " AND (u.name LIKE ? ESCAPE '\\\\' OR c.student_id LIKE ? ESCAPE '\\\\' OR IFNULL(u.email, '') LIKE ? ESCAPE '\\\\')";
        $like = '%' . str_replace(['%', '_'], ['\\%', '\\_'], $q) . '%';
        $params[] = $like;
        $params[] = $like;
        $params[] = $like;
    }

    $yearSql = 'SELECT DISTINCT school_year FROM student_cors';
    $yearParams = [];
    if ($user['role'] === 'student') {
        $yearSql .= ' WHERE student_id = ?';
        $yearParams[] = $user['id'];
    }
    $yearSql .= ' ORDER BY school_year DESC';

    $order = ' ORDER BY c.school_year DESC, c.sent_at DESC LIMIT 1000';
    $joined = 'SELECT c.id, c.student_id, c.school_year, c.semester, c.label, c.sent_at,
                      IFNULL(u.name, c.student_id) AS student_name
               FROM student_cors c
               LEFT JOIN users u ON u.id = c.student_id'
        . $where . $order;
    $plainWhere = $where;
    $plainParams = $params;
    if ($user['role'] === 'admin' && $q !== '') {
        $plainWhere = ' WHERE 1=1';
        $plainParams = [];
        if ($schoolYear !== '') {
            $plainWhere .= ' AND c.school_year = ?';
            $plainParams[] = $schoolYear;
        }
        if ($semester !== '') {
            $plainWhere .= ' AND c.semester = ?';
            $plainParams[] = $semester;
        }
    }
    $plain = 'SELECT c.id, c.student_id, c.school_year, c.semester, c.label, c.sent_at,
                     c.student_id AS student_name
              FROM student_cors c'
        . $plainWhere . $order;
    try {
        try {
            $yearStmt = $db->prepare($yearSql);
            $yearStmt->execute($yearParams);
        } catch (PDOException $e) {
            if (stripos($e->getMessage(), 'student_cors') === false) throw $e;
            prism_sheet_tables($db, true);
            $yearStmt = $db->prepare($yearSql);
            $yearStmt->execute($yearParams);
        }
        $years = [];
        foreach ($yearStmt->fetchAll() as $yearRow) {
            $years[] = $yearRow['school_year'];
        }
        try {
            $stmt = $db->prepare($joined);
            $stmt->execute($params);
            $cors = $stmt->fetchAll();
        } catch (PDOException $joinErr) {
            error_log('PRISM cors join: ' . $joinErr->getMessage());
            $stmt = $db->prepare($plain);
            $stmt->execute($plainParams);
            $cors = $stmt->fetchAll();
            if ($user['role'] === 'admin' && $q !== '') {
                $needle = strtolower($q);
                $cors = array_values(array_filter($cors, function ($row) use ($needle) {
                    $hay = strtolower((string) ($row['student_name'] ?? '') . ' ' . (string) ($row['student_id'] ?? '') . ' ' . (string) ($row['label'] ?? ''));
                    return strpos($hay, $needle) !== false;
                }));
            }
        }
        foreach ($cors as &$corRow) {
            $corRow['program'] = '';
            $corRow['block'] = '';
        }
        unset($corRow);
    } catch (PDOException $e) {
        error_log('PRISM cors: ' . $e->getMessage());
        fail('Certificates could not be loaded. Please try again.', 500);
    }
    ok(['cors' => $cors, 'years' => $years, 'capped' => count($cors) >= 1000]);
}

if ($method === 'GET' && $action === 'cor') {
    $id = (int) ($_GET['id'] ?? 0);
    if ($id <= 0) fail('Missing certificate');
    $stmt = $db->prepare(
        'SELECT id, student_id, school_year, semester, label, payload, sent_at
         FROM student_cors WHERE id = ?'
    );
    $stmt->execute([$id]);
    $row = $stmt->fetch();
    if (!$row) fail('Certificate not found', 404);
    if ($user['role'] === 'student' && $row['student_id'] !== $user['id']) fail('Forbidden', 403);
    if ($user['role'] !== 'student' && $user['role'] !== 'admin') fail('Forbidden', 403);
    $decoded = json_decode($row['payload'], true);
    if (!is_array($decoded)) fail('Certificate could not be read', 500);
    ok([
        'cor' => [
            'id' => (int) $row['id'],
            'student_id' => $row['student_id'],
            'school_year' => $row['school_year'],
            'semester' => $row['semester'],
            'label' => $row['label'],
            'sent_at' => $row['sent_at'],
            'payload' => $decoded,
        ],
    ]);
}

function prism_cor_official_name(string $name): string {
    $raw = trim((string) (preg_replace('/\s+/', ' ', $name) ?? ''));
    if ($raw === '') return '';
    if (strpos($raw, ',') !== false) return strtoupper($raw);
    $parts = explode(' ', $raw);
    if (count($parts) < 2) return strtoupper($raw);
    $last = array_pop($parts);
    return strtoupper($last . ', ' . implode(' ', $parts));
}

function prism_cor_can_change(PDO $db, array $user): void {
    if (($user['role'] ?? '') !== 'admin') fail('Forbidden', 403);
    if (prism_is_superadmin_id((string) ($user['id'] ?? ''))) return;
    $perms = prism_admin_permissions($db, (string) $user['id']);
    foreach (['cor.send', 'cor.view', 'cor.edit', 'cor.delete', 'cor'] as $key) {
        if (!empty($perms[$key])) return;
    }
    fail('You do not have access to that feature', 403);
}

if ($method === 'POST' && $action === 'send_cor') {
    if ($user['role'] !== 'admin') fail('Forbidden', 403);
    require_once __DIR__ . '/security_lib.php';
    $b = getBody();
    $editId = (int) ($b['id'] ?? 0);
    if ($editId > 0) prism_cor_can_change($db, $user);
    else prism_require_fine($db, $user, 'cor.send');
    $ids = [];
    if (is_array($b['student_ids'] ?? null)) {
        foreach ($b['student_ids'] as $rawId) {
            $rawId = trim((string) $rawId);
            if ($rawId !== '' && !in_array($rawId, $ids, true)) $ids[] = $rawId;
        }
    }
    if (!$ids) {
        $single = trim((string) ($b['student_id'] ?? ''));
        if ($single !== '') $ids[] = $single;
    }
    if (!$ids) fail('Choose who should receive this certificate');
    if (count($ids) > 80) fail('Send to 80 students at a time. Narrow the section and send again.');
    $schoolYear = trim($b['school_year'] ?? '');
    $semester = trim($b['semester'] ?? '');
    if (!preg_match('/^\d{4}-\d{4}$/', $schoolYear)) fail('Enter a school year like 2026-2027');
    if (!in_array($semester, $semesters, true)) fail('Choose a semester');
    $stu = $db->prepare('SELECT id, name, role FROM users WHERE id = ?');
    $students = [];
    foreach ($ids as $studentId) {
        $stu->execute([$studentId]);
        $student = $stu->fetch();
        if (!$student || $student['role'] !== 'student') fail('One of those students is not on the roster');
        $students[] = $student;
    }
    $customName = count($students) === 1 ? prism_clean_text($b['student_name'] ?? '', 120) : '';

    $subjects = [];
    foreach (($b['subjects'] ?? []) as $row) {
        if (!is_array($row)) continue;
        $item = [
            'section' => prism_clean_text($row['section'] ?? '', 40),
            'code' => prism_clean_text($row['code'] ?? '', 40),
            'description' => prism_clean_text($row['description'] ?? '', 140),
            'units' => prism_clean_text($row['units'] ?? '', 10),
            'time' => prism_clean_text($row['time'] ?? '', 40),
            'day' => prism_clean_text($row['day'] ?? '', 20),
            'room' => prism_clean_text($row['room'] ?? '', 40),
        ];
        if ($item['description'] === '' && $item['code'] === '') continue;
        $subjects[] = $item;
        if (count($subjects) >= 24) break;
    }
    if (!$subjects) fail('Add at least one subject');

    $rawFees = is_array($b['fees'] ?? null) ? $b['fees'] : [];
    $fees = [];
    foreach ($feeKeys as $key) {
        $n = isset($rawFees[$key]) ? (float) $rawFees[$key] : 0;
        if ($n < 0) $n = 0;
        if ($n > 1000000) $n = 1000000;
        $fees[$key] = round($n, 2);
    }

    $label = 'AY ' . $schoolYear . ' (' . $semester . ')';
    $shared = [
        'program' => prism_clean_text($b['program'] ?? '', 80),
        'block' => prism_clean_text($b['block'] ?? '', 80),
        'registrar' => prism_clean_text($b['registrar'] ?? '', 120),
        'issuedOn' => prism_clean_text($b['issued_on'] ?? '', 40),
        'schoolYear' => $schoolYear,
        'semester' => $semester,
        'subjects' => $subjects,
        'fees' => $fees,
    ];
    if ($editId > 0) {
        if (count($students) !== 1) fail('Edit one certificate at a time');
        $student = $students[0];
        $payload = $shared;
        $payload['studentId'] = $student['id'];
        $payload['studentName'] = $customName !== '' ? $customName : prism_cor_official_name((string) $student['name']);
        if ($payload['studentName'] === '') $payload['studentName'] = $student['name'];
        $json = json_encode($payload, JSON_UNESCAPED_UNICODE);
        if ($json === false) fail('Could not save the certificate');
        $exists = $db->prepare('SELECT id FROM student_cors WHERE id = ?');
        $exists->execute([$editId]);
        if (!$exists->fetch()) fail('Certificate not found', 404);
        $upd = $db->prepare(
            'UPDATE student_cors
             SET student_id = ?, school_year = ?, semester = ?, label = ?, payload = ?, sent_by = ?, sent_at = CURRENT_TIMESTAMP
             WHERE id = ?'
        );
        try {
            $upd->execute([$student['id'], $schoolYear, $semester, $label, $json, $user['id'], $editId]);
        } catch (PDOException $e) {
            if (stripos($e->getMessage(), 'Duplicate') !== false) {
                fail('That student already has a certificate for this term');
            }
            error_log('PRISM update cor: ' . $e->getMessage());
            fail('Could not save the certificate');
        }
        ok(['count' => 1, 'label' => $label, 'id' => $editId]);
    }
    $stmt = $db->prepare(
        'INSERT INTO student_cors (student_id, school_year, semester, label, payload, sent_by)
         VALUES (?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE label = VALUES(label), payload = VALUES(payload), sent_by = VALUES(sent_by), sent_at = CURRENT_TIMESTAMP'
    );
    $db->beginTransaction();
    try {
        foreach ($students as $student) {
            $payload = $shared;
            $payload['studentId'] = $student['id'];
            $payload['studentName'] = $customName !== '' ? $customName : prism_cor_official_name((string) $student['name']);
            if ($payload['studentName'] === '') $payload['studentName'] = $student['name'];
            $json = json_encode($payload, JSON_UNESCAPED_UNICODE);
            if ($json === false) throw new RuntimeException('encode');
            $stmt->execute([$student['id'], $schoolYear, $semester, $label, $json, $user['id']]);
        }
        $db->commit();
    } catch (Throwable $e) {
        if ($db->inTransaction()) $db->rollBack();
        error_log('PRISM send cor: ' . $e->getMessage());
        fail('Could not save the certificate');
    }
    ok(['count' => count($students), 'label' => $label]);
}

if ($method === 'POST' && $action === 'delete_cor') {
    if ($user['role'] !== 'admin') fail('Forbidden', 403);
    require_once __DIR__ . '/security_lib.php';
    prism_cor_can_change($db, $user);
    $b = getBody();
    $id = (int) ($b['id'] ?? 0);
    if ($id <= 0) fail('Missing certificate');
    $stmt = $db->prepare('DELETE FROM student_cors WHERE id = ?');
    $stmt->execute([$id]);
    if ($stmt->rowCount() < 1) fail('Certificate not found', 404);
    ok(['deleted' => $id]);
}

// ── Section rosters for one academic year ───────────────────────────────
// A student's profile keeps one placement, such as "BSIT 2-A", that is true for the current
// academic year. For another year the year level shifts by the difference: next year a
// current 1st year is a 2nd year, last year a current 2nd year was a 1st year. Anyone who would
// fall outside years 1-4 is not part of that year. Admin changes (dropped, shifted, newly
// enrolled) are kept per academic year in cor_roster_overrides.

/** [start year, 'YYYY-YYYY'] for today. The academic year turns over in June. */
function prism_current_school_year(): array {
    $year = (int) date('Y');
    $start = ((int) date('n') >= 6) ? $year : $year - 1;
    return [$start, $start . '-' . ($start + 1)];
}

function prism_cor_parse_year(string $raw): ?int {
    if (!preg_match('/^(\d{4})-(\d{4})$/', $raw, $m)) return null;
    $start = (int) $m[1];
    if ((int) $m[2] !== $start + 1 || $start < 2000 || $start > 2100) return null;
    return $start;
}

/** The section a student sits in during the year that is $offset years from now, or null. */
function prism_cor_derived(string $section, int $offset): ?array {
    $section = trim($section);
    if (!preg_match('/^(.*) ([1-4])-([A-F])$/', $section, $m) && !preg_match('/^(.*) ([1-4])([A-F])$/', $section, $m)) return null;
    $program = trim($m[1]);
    $year = (int) $m[2] + $offset;
    if ($program === '' || $year < 1 || $year > 4) return null;
    return [$program, $year, $m[3]];
}

function prism_cor_key(array $place): string {
    return $place[0] . '|' . (int) $place[1] . '|' . $place[2];
}

function prism_cor_label(array $place): string {
    return $place[0] . ' ' . (int) $place[1] . '-' . $place[2];
}

function prism_cor_roster_build(PDO $db, string $schoolYear, int $offset): array {
    $students = [];
    $rows = $db->query("SELECT id, name, section, (avatar IS NOT NULL AND avatar <> '') AS has_avatar FROM users WHERE role = 'student'")->fetchAll();
    foreach ($rows as $row) $students[(string) $row['id']] = $row;

    $sections = [];
    $touch = function (array $place) use (&$sections): string {
        $key = prism_cor_key($place);
        if (!isset($sections[$key])) {
            $sections[$key] = [
                'program' => $place[0], 'year' => (int) $place[1], 'letter' => $place[2],
                'label' => prism_cor_label($place), 'members' => [],
            ];
        }
        return $key;
    };

    $derived = [];
    foreach ($students as $id => $student) {
        $place = prism_cor_derived((string) $student['section'], $offset);
        if (!$place) continue;
        $key = $touch($place);
        $derived[$id] = $key;
        $sections[$key]['members'][$id] = [
            'id' => (string) $id, 'name' => (string) $student['name'], 'enrolled' => true, 'added' => false,
            'has_avatar' => (int) $student['has_avatar'],
        ];
    }

    $stmt = $db->prepare('SELECT student_id, program, year_level, section_letter, enrolled FROM cor_roster_overrides WHERE school_year = ?');
    $stmt->execute([$schoolYear]);
    foreach ($stmt->fetchAll() as $o) {
        $id = (string) $o['student_id'];
        if (!isset($students[$id])) continue;
        $place = [(string) $o['program'], (int) $o['year_level'], (string) $o['section_letter']];
        $key = $touch($place);
        $enrolled = (int) $o['enrolled'] === 1;
        if (isset($derived[$id]) && $derived[$id] === $key) {
            $sections[$key]['members'][$id]['enrolled'] = $enrolled;
        } elseif ($enrolled) {
            $sections[$key]['members'][$id] = [
                'id' => (string) $id, 'name' => (string) $students[$id]['name'], 'enrolled' => true, 'added' => true,
                'has_avatar' => (int) $students[$id]['has_avatar'],
            ];
        }
    }

    $out = [];
    foreach ($sections as $section) {
        if (!$section['members']) continue;
        $section['members'] = array_values($section['members']);
        $out[] = $section;
    }
    usort($out, function ($a, $b) {
        return [$a['program'], $a['year'], $a['letter']] <=> [$b['program'], $b['year'], $b['letter']];
    });
    return $out;
}

// Every student, for the one-student picker and for adding someone to a section. This lives
// here so an admin who may only handle certificates does not also need the Users permission.
if ($method === 'GET' && $action === 'cor_students') {
    if ($user['role'] !== 'admin') fail('Forbidden', 403);
    $rows = $db->query("SELECT id, name, section, (avatar IS NOT NULL AND avatar <> '') AS has_avatar FROM users WHERE role = 'student' ORDER BY name")->fetchAll();
    $students = [];
    foreach ($rows as $row) {
        $students[] = [
            'id' => (string) $row['id'],
            'name' => (string) $row['name'],
            'section' => (string) ($row['section'] ?? ''),
            'has_avatar' => (int) $row['has_avatar'],
        ];
    }
    ok(['students' => $students]);
}

if ($method === 'GET' && $action === 'cor_roster') {
    if ($user['role'] !== 'admin') fail('Forbidden', 403);
    list($currentStart, $currentYear) = prism_current_school_year();
    $schoolYear = trim((string) ($_GET['school_year'] ?? ''));
    if ($schoolYear === '') $schoolYear = $currentYear;
    $start = prism_cor_parse_year($schoolYear);
    if ($start === null) fail('Enter a school year like 2026-2027');
    $offset = $start - $currentStart;
    ok([
        'school_year' => $schoolYear,
        'current_school_year' => $currentYear,
        'offset' => $offset,
        'sections' => prism_cor_roster_build($db, $schoolYear, $offset),
    ]);
}

if ($method === 'POST' && $action === 'cor_roster_set') {
    if ($user['role'] !== 'admin') fail('Forbidden', 403);
    require_once __DIR__ . '/security_lib.php';
    prism_require_fine($db, $user, 'cor.send');
    $b = getBody();
    $schoolYear = trim((string) ($b['school_year'] ?? ''));
    $start = prism_cor_parse_year($schoolYear);
    if ($start === null) fail('Enter a school year like 2026-2027');
    $program = trim((string) ($b['program'] ?? ''));
    if (!preg_match('/^[A-Za-z][A-Za-z0-9-]{0,39}$/', $program)) fail('Choose a program');
    $year = (int) ($b['year'] ?? 0);
    if ($year < 1 || $year > 4) fail('Choose a year level');
    $letter = strtoupper(trim((string) ($b['section'] ?? '')));
    if (!preg_match('/^[A-F]$/', $letter)) fail('Choose a block');
    $studentId = trim((string) ($b['student_id'] ?? ''));
    $enroll = !empty($b['enrolled']);

    $stu = $db->prepare("SELECT id, name, section FROM users WHERE id = ? AND role = 'student'");
    $stu->execute([$studentId]);
    $student = $stu->fetch();
    if (!$student) fail('That student is not on the roster', 404);

    list($currentStart) = prism_current_school_year();
    $derived = prism_cor_derived((string) $student['section'], $start - $currentStart);
    $derivedKey = $derived ? prism_cor_key($derived) : null;
    $target = [$program, $year, $letter];
    $targetKey = prism_cor_key($target);

    $db->beginTransaction();
    try {
        $existing = $db->prepare('SELECT program, year_level, section_letter, enrolled FROM cor_roster_overrides WHERE school_year = ? AND student_id = ? FOR UPDATE');
        $existing->execute([$schoolYear, $student['id']]);
        $grayDerived = false;
        $movedElsewhere = false;
        $addedHere = false;
        foreach ($existing->fetchAll() as $o) {
            $key = prism_cor_key([(string) $o['program'], (int) $o['year_level'], (string) $o['section_letter']]);
            $on = (int) $o['enrolled'] === 1;
            if (!$on && $key === $derivedKey) $grayDerived = true;
            if ($on && $key !== $derivedKey) $movedElsewhere = true;
            if ($on && $key === $targetKey) $addedHere = true;
        }
        $enrolledHere = $addedHere || ($derivedKey === $targetKey && !$grayDerived && !$movedElsewhere);
        $wasInDerived = $derived && !$grayDerived && !$movedElsewhere;

        if (!$enroll && !$enrolledHere) {
            $db->rollBack();
            fail('That student is not enrolled in this section.');
        }

        $db->prepare('DELETE FROM cor_roster_overrides WHERE school_year = ? AND student_id = ?')->execute([$schoolYear, $student['id']]);
        $ins = $db->prepare(
            'INSERT INTO cor_roster_overrides (school_year, student_id, program, year_level, section_letter, enrolled, updated_by)
             VALUES (?, ?, ?, ?, ?, ?, ?)'
        );
        $movedFrom = '';
        if ($enroll) {
            if ($derivedKey !== $targetKey) {
                $ins->execute([$schoolYear, $student['id'], $program, $year, $letter, 1, $user['id']]);
                if ($derived) {
                    $ins->execute([$schoolYear, $student['id'], $derived[0], $derived[1], $derived[2], 0, $user['id']]);
                    if ($wasInDerived) $movedFrom = prism_cor_label($derived);
                }
            }
        } elseif ($derived) {
            $ins->execute([$schoolYear, $student['id'], $derived[0], $derived[1], $derived[2], 0, $user['id']]);
        }
        $db->commit();
    } catch (Throwable $e) {
        if ($db->inTransaction()) $db->rollBack();
        if ($e instanceof PDOException) {
            error_log('PRISM cor roster: ' . $e->getMessage());
            fail('Could not update the section', 500);
        }
        throw $e;
    }
    ok(['enrolled' => $enroll, 'moved_from' => $movedFrom, 'label' => prism_cor_label($target)]);
}

fail('Unknown action', 404);
