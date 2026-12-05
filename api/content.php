<?php
// api/content.php — Posts, Materials, Assignments, Records
require_once 'config.php';
setHeaders();

$method = $_SERVER['REQUEST_METHOD'];
$action = $_GET['action'] ?? '';
$user   = requireAuth();
$db     = getDB();

// ══════════════════════════════════════════════════════
//  POSTS (stream)
// ══════════════════════════════════════════════════════

function prism_ensure_post_target_student(PDO $db): bool {
    static $ready = null;
    if ($ready !== null) return $ready;
    try {
        if (!prism_table_has_column($db, 'posts', 'target_student')) {
            $db->exec('ALTER TABLE posts ADD COLUMN target_student VARCHAR(50) NULL DEFAULT NULL');
            prism_table_columns($db, 'posts', true);
        }
        $ready = prism_table_has_column($db, 'posts', 'target_student');
    } catch (Throwable $e) {
        error_log('PRISM post target student: ' . $e->getMessage());
        $ready = false;
    }
    return $ready;
}

if ($action === 'get_posts') {
    $class_id = $_GET['class_id'] ?? '';
    prism_assert_class_access($db, $user, $class_id);
    prism_ensure_post_target_student($db);
    $stuSec = prism_student_section_for_filter($db, $user);
    $hasSec = prism_table_has_column($db, 'posts', 'target_section');
    $hasStu = prism_table_has_column($db, 'posts', 'target_student');
    $sql = 'SELECT * FROM posts WHERE class_id = ?';
    $params = [$class_id];
    if ($stuSec !== null && $hasSec) {
        $sql .= ' AND (target_section IS NULL OR TRIM(target_section) = \'\' OR TRIM(target_section) = ?)';
        $params[] = $stuSec;
    }
    if ($stuSec !== null && $hasStu) {
        $sql .= ' AND (target_student IS NULL OR TRIM(target_student) = \'\' OR target_student = ?)';
        $params[] = $user['id'];
    }
    $sql .= ' ORDER BY created_at DESC';
    $stmt = $db->prepare($sql);
    $stmt->execute($params);
    ok(['posts' => $stmt->fetchAll()]);
}

if ($action === 'add_post') {
    if ($user['role'] !== 'teacher') fail('Forbidden', 403);
    $b = getBody();
    prism_assert_teacher_owns_class($db, $user['id'], (string) ($b['class_id'] ?? ''));
    $id = uniqid('post_');
    $ts = prism_target_section_from_body($b);
    $targetStudent = trim((string) ($b['target_student'] ?? ''));
    if ($targetStudent !== '') {
        $en = $db->prepare('SELECT 1 FROM enrollments WHERE class_id = ? AND student_id = ?');
        $en->execute([$b['class_id'], $targetStudent]);
        if (!$en->fetch()) fail('That student is not in this class');
        if (!prism_ensure_post_target_student($db)) fail('Could not save a student announcement', 500);
    } else {
        $targetStudent = '';
        prism_ensure_post_target_student($db);
    }
    $hasStu = prism_table_has_column($db, 'posts', 'target_student');
    if (prism_table_has_column($db, 'posts', 'target_section')) {
        if ($hasStu) {
            $db->prepare('INSERT INTO posts (id, class_id, teacher_id, target_section, target_student, type, body, attachment, quiz_id, author) VALUES (?,?,?,?,?,?,?,?,?,?)')
               ->execute([$id, $b['class_id'], $user['id'], $ts, $targetStudent !== '' ? $targetStudent : null, $b['type'], $b['body'], $b['attachment']??null, $b['quiz_id']??null, $b['author']??$user['name']]);
        } else {
            $db->prepare('INSERT INTO posts (id, class_id, teacher_id, target_section, type, body, attachment, quiz_id, author) VALUES (?,?,?,?,?,?,?,?,?)')
               ->execute([$id, $b['class_id'], $user['id'], $ts, $b['type'], $b['body'], $b['attachment']??null, $b['quiz_id']??null, $b['author']??$user['name']]);
        }
    } else {
        $db->prepare('INSERT INTO posts (id, class_id, teacher_id, type, body, attachment, quiz_id, author) VALUES (?,?,?,?,?,?,?,?)')
           ->execute([$id, $b['class_id'], $user['id'], $b['type'], $b['body'], $b['attachment']??null, $b['quiz_id']??null, $b['author']??$user['name']]);
    }
    ok(['id' => $id]);
}

if ($action === 'delete_post') {
    $b = getBody();
    $db->prepare('DELETE FROM posts WHERE id = ? AND teacher_id = ?')->execute([$b['id'], $user['id']]);
    ok();
}

function prism_normalize_http_url($raw) {
    $url = trim((string) $raw);
    if ($url === '') {
        return '';
    }
    if (preg_match('#^(javascript|data|file|vbscript):#i', $url)) {
        return '';
    }
    if (!preg_match('#^[a-z][a-z0-9+.-]*://#i', $url)) {
        $url = 'https://' . $url;
    }
    if (!preg_match('#^https?://#i', $url)) {
        return '';
    }
    if (filter_var($url, FILTER_VALIDATE_URL) === false) {
        return '';
    }
    return $url;
}

function prism_is_video_page_url($url) {
    return (bool) preg_match('/youtube\.com|youtu\.be|vimeo\.com/i', (string) $url);
}

function prism_upload_ext_ok($ext) {
    static $ok = [
        'pdf', 'ppt', 'pptx', 'doc', 'docx', 'xls', 'xlsx', 'txt',
        'png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp',
        'mp4', 'webm', 'mov', 'ogg', 'ogv', 'zip',
    ];
    return in_array(strtolower((string) $ext), $ok, true);
}

function prism_mime_from_filename($name, $fallback = 'application/octet-stream') {
    $ext = strtolower((string) pathinfo((string) $name, PATHINFO_EXTENSION));
    $map = [
        'pdf' => 'application/pdf',
        'png' => 'image/png',
        'jpg' => 'image/jpeg',
        'jpeg' => 'image/jpeg',
        'gif' => 'image/gif',
        'webp' => 'image/webp',
        'svg' => 'image/svg+xml',
        'bmp' => 'image/bmp',
        'txt' => 'text/plain',
        'mp4' => 'video/mp4',
        'webm' => 'video/webm',
        'ogg' => 'video/ogg',
        'ogv' => 'video/ogg',
        'mov' => 'video/quicktime',
        'ppt' => 'application/vnd.ms-powerpoint',
        'pptx' => 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        'doc' => 'application/msword',
        'docx' => 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'xls' => 'application/vnd.ms-excel',
        'xlsx' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'zip' => 'application/zip',
    ];
    return $map[$ext] ?? $fallback;
}

function prism_request_is_multipart() {
    $ct = $_SERVER['CONTENT_TYPE'] ?? $_SERVER['HTTP_CONTENT_TYPE'] ?? '';
    if (stripos($ct, 'multipart/form-data') !== false) {
        return true;
    }
    return !empty($_FILES);
}

function prism_store_binary_upload($id, $suffix, $fileName, $bin, $mime) {
    if ($bin === false || $bin === null || $bin === '') {
        fail('Could not read the uploaded file.', 400);
    }
    if (strlen($bin) > MAX_FILE_SIZE) {
        fail('File too large. Max 15 MB. For longer videos, paste a YouTube or website link instead.', 400);
    }
    $ext = strtolower((string) pathinfo((string) $fileName, PATHINFO_EXTENSION));
    if ($ext === '' || !prism_upload_ext_ok($ext)) {
        fail('That file type is not allowed. Use PDF, PPT, Word, Excel, image, video, text, or ZIP.', 400);
    }
    if (!$mime || $mime === 'application/octet-stream') {
        $mime = prism_mime_from_filename($fileName);
    }
    if (!is_dir(UPLOAD_DIR)) {
        @mkdir(UPLOAD_DIR, 0775, true);
    }
    $safe_name = $id . $suffix . '.' . $ext;
    $upload_path = UPLOAD_DIR . $safe_name;
    if (file_put_contents($upload_path, $bin) === false) {
        fail('Could not save the file on the server.', 500);
    }
    $urlPath = UPLOAD_URL . $safe_name;
    prism_save_upload_blob($urlPath, (string) $fileName, (string) $mime, $bin);
    return [$fileName, $urlPath, $mime];
}

function prism_read_multipart_file($key) {
    if (empty($_FILES[$key]) || !is_array($_FILES[$key])) {
        return null;
    }
    $f = $_FILES[$key];
    $err = $f['error'] ?? UPLOAD_ERR_NO_FILE;
    if ($err === UPLOAD_ERR_NO_FILE) {
        return null;
    }
    if ($err === UPLOAD_ERR_INI_SIZE || $err === UPLOAD_ERR_FORM_SIZE) {
        fail('That file is too large for the server. Keep it under 15 MB, or paste a link instead.', 400);
    }
    if ($err !== UPLOAD_ERR_OK) {
        fail('File upload failed. Try a smaller file or a link instead.', 400);
    }
    if (($f['size'] ?? 0) > MAX_FILE_SIZE) {
        fail('File too large. Max 15 MB. For longer videos, paste a YouTube or website link instead.', 400);
    }
    if (empty($f['tmp_name']) || !is_uploaded_file($f['tmp_name'])) {
        return null;
    }
    $bin = file_get_contents($f['tmp_name']);
    if ($bin === false) {
        fail('Could not read the uploaded file.', 400);
    }
    return [
        'name' => $f['name'] ?? 'file',
        'mime' => $f['type'] ?? 'application/octet-stream',
        'bin'  => $bin,
    ];
}

function prism_read_base64_file($fd) {
    if (!is_array($fd) || empty($fd['base64'])) {
        return null;
    }
    $raw = $fd['base64'];
    if (strpos($raw, ',') !== false) {
        $raw = explode(',', $raw, 2)[1];
    }
    $raw = preg_replace('/\s+/', '', $raw);
    $bin = base64_decode($raw, true);
    if ($bin === false) {
        $bin = base64_decode($raw, false);
    }
    if ($bin === false) {
        fail('Could not read the uploaded file.', 400);
    }
    return [
        'name' => $fd['name'] ?? 'file',
        'mime' => $fd['mime'] ?? 'application/octet-stream',
        'bin'  => $bin,
    ];
}

function prism_material_type_from_ui($rawType, $url, $mime, $fileName) {
    $t = strtolower(trim((string) $rawType));
    if ($t === 'image' || $t === 'video-file') {
        $t = 'file';
    }
    if ($t !== 'file' && $t !== 'link' && $t !== 'video') {
        $t = 'file';
    }
    if ($t === 'link' && $url && prism_is_video_page_url($url)) {
        return 'video';
    }
    if ($t === 'file') {
        $kindMime = strtolower((string) $mime);
        $ext = strtolower((string) pathinfo((string) $fileName, PATHINFO_EXTENSION));
        if (strpos($kindMime, 'video/') === 0 || in_array($ext, ['mp4', 'webm', 'mov', 'ogg', 'ogv'], true)) {
            return 'file';
        }
    }
    return $t;
}

function prism_ensure_material_attachments(PDO $db): bool {
    static $ready = null;
    if ($ready !== null) {
        return $ready;
    }
    if (prism_table_has_column($db, 'materials', 'attachments_json')) {
        $ready = true;
        return true;
    }
    try {
        $db->exec('ALTER TABLE materials ADD COLUMN attachments_json MEDIUMTEXT NULL');
        prism_table_columns($db, 'materials', true);
        $ready = true;
    } catch (PDOException $e) {
        error_log('PRISM materials attachments: ' . $e->getMessage());
        $ready = false;
    }
    return $ready;
}

function prism_read_multipart_files($key) {
    if (empty($_FILES[$key]) || !is_array($_FILES[$key])) {
        return [];
    }
    $f = $_FILES[$key];
    if (!is_array($f['name'] ?? null)) {
        $one = prism_read_multipart_file($key);
        return $one ? [$one] : [];
    }
    $out = [];
    $count = count($f['name']);
    for ($i = 0; $i < $count; $i++) {
        $err = $f['error'][$i] ?? UPLOAD_ERR_NO_FILE;
        if ($err === UPLOAD_ERR_NO_FILE) {
            continue;
        }
        if ($err === UPLOAD_ERR_INI_SIZE || $err === UPLOAD_ERR_FORM_SIZE) {
            fail('That file is too large for the server. Keep it under 15 MB, or paste a link instead.', 400);
        }
        if ($err !== UPLOAD_ERR_OK) {
            fail('File upload failed. Try a smaller file or a link instead.', 400);
        }
        if (($f['size'][$i] ?? 0) > MAX_FILE_SIZE) {
            fail('File too large. Max 15 MB. For longer videos, paste a YouTube or website link instead.', 400);
        }
        if (empty($f['tmp_name'][$i]) || !is_uploaded_file($f['tmp_name'][$i])) {
            continue;
        }
        $bin = file_get_contents($f['tmp_name'][$i]);
        if ($bin === false) {
            fail('Could not read the uploaded file.', 400);
        }
        $out[] = [
            'name' => $f['name'][$i] ?? 'file',
            'mime' => $f['type'][$i] ?? 'application/octet-stream',
            'bin'  => $bin,
        ];
    }
    return $out;
}

function prism_collect_material_urls($b) {
    $candidates = [];
    if (isset($b['urls'])) {
        $raw = $b['urls'];
        if (is_string($raw)) {
            $decoded = json_decode($raw, true);
            $raw = is_array($decoded) ? $decoded : preg_split('/\r\n|\r|\n/', $raw);
        }
        if (is_array($raw)) {
            foreach ($raw as $item) {
                if (is_array($item)) {
                    $item = $item['url'] ?? '';
                }
                $candidates[] = trim((string) $item);
            }
        }
    }
    if (isset($b['url'])) {
        $candidates[] = trim((string) $b['url']);
    }
    $urls = [];
    foreach ($candidates as $cand) {
        if ($cand === '') {
            continue;
        }
        $norm = prism_normalize_http_url($cand);
        if ($norm === '') {
            fail('That link does not look valid. Use http:// or https://', 400);
        }
        if (!in_array($norm, $urls, true)) {
            $urls[] = $norm;
        }
    }
    if (count($urls) > 8) {
        fail('You can attach up to 8 links.', 400);
    }
    return $urls;
}

function prism_delete_material_files($row) {
    $paths = [];
    if (!empty($row['file_path'])) {
        $paths[] = $row['file_path'];
    }
    $raw = $row['attachments_json'] ?? '';
    if (is_string($raw) && $raw !== '') {
        $decoded = json_decode($raw, true);
        if (is_array($decoded)) {
            foreach ($decoded as $item) {
                if (is_array($item) && !empty($item['path'])) {
                    $paths[] = $item['path'];
                }
            }
        }
    }
    foreach (array_unique($paths) as $path) {
        $disk = str_replace(UPLOAD_URL, UPLOAD_DIR, $path);
        if ($disk && file_exists($disk)) {
            @unlink($disk);
        }
        prism_delete_upload_blob($path);
    }
}

// ══════════════════════════════════════════════════════
//  MATERIALS
// ══════════════════════════════════════════════════════

if ($action === 'get_materials') {
    $class_id = $_GET['class_id'] ?? '';
    prism_assert_class_access($db, $user, $class_id);
    $stuSec = prism_student_section_for_filter($db, $user);
    $hasSec = prism_table_has_column($db, 'materials', 'target_section');
    $hasAttach = prism_ensure_material_attachments($db);
    $sel = $hasSec
        ? 'id, class_id, teacher_id, target_section, title, type, url, file_name, file_path, mime_type, description, created_at'
        : 'id, class_id, teacher_id, title, type, url, file_name, file_path, mime_type, description, created_at';
    if ($hasAttach) {
        $sel .= ', attachments_json';
    }
    if ($stuSec !== null && $hasSec) {
        $stmt = $db->prepare(
            'SELECT ' . $sel . ' FROM materials WHERE class_id = ? AND (target_section IS NULL OR TRIM(target_section) = \'\' OR TRIM(target_section) = ?) ORDER BY created_at DESC'
        );
        $stmt->execute([$class_id, $stuSec]);
    } else {
        $stmt = $db->prepare('SELECT ' . $sel . ' FROM materials WHERE class_id = ? ORDER BY created_at DESC');
        $stmt->execute([$class_id]);
    }
    ok(['materials' => $stmt->fetchAll()]);
}

if ($action === 'material_file') {
    $id = trim((string) ($_GET['id'] ?? ''));
    if ($id === '') fail('Missing material', 400);
    $stmt = $db->prepare('SELECT class_id, file_name, file_data, file_path, mime_type FROM materials WHERE id = ?');
    $stmt->execute([$id]);
    $row = $stmt->fetch();
    if (!$row) fail('Material not found', 404);
    prism_assert_class_access($db, $user, (string) $row['class_id']);
    ok([
        'file_name' => $row['file_name'] ?? '',
        'file_path' => $row['file_path'] ?? '',
        'mime_type' => $row['mime_type'] ?? '',
        'file_data' => ($row['file_path'] ?? '') !== '' ? '' : ($row['file_data'] ?? ''),
    ]);
}

if ($action === 'add_material') {
    if ($user['role'] !== 'teacher') fail('Forbidden', 403);
    if (prism_request_is_multipart()) {
        $b = [
            'class_id' => $_POST['class_id'] ?? '',
            'title' => $_POST['title'] ?? '',
            'type' => $_POST['type'] ?? 'file',
            'url' => $_POST['url'] ?? '',
            'urls' => $_POST['urls'] ?? '',
            'desc' => $_POST['desc'] ?? '',
            'target_section' => $_POST['target_section'] ?? '',
        ];
    } else {
        $b = getBody();
    }
    prism_assert_teacher_owns_class($db, $user['id'], (string) ($b['class_id'] ?? ''));
    $title = trim((string) ($b['title'] ?? ''));
    if ($title === '') {
        fail('Title is required', 400);
    }
    $id = uniqid('mat_');

    $file_data = null; $file_name = null; $file_path = null; $mime = null;
    $desc = trim((string) ($b['desc'] ?? $b['description'] ?? ''));
    $urls = prism_collect_material_urls($b);
    if (!$urls && $desc !== '') {
        if (preg_match('#https?://[^\s<>"\']+|www\.[^\s<>"\']+#i', $desc, $mUrl)) {
            $found = prism_normalize_http_url($mUrl[0]);
            if ($found !== '') {
                $urls[] = $found;
            }
        }
    }
    $uploads = prism_read_multipart_files('files');
    if (!$uploads) {
        $single = prism_read_multipart_file('file');
        if ($single) {
            $uploads = [$single];
        }
    }
    if (!$uploads) {
        $single = prism_read_base64_file($b['fileData'] ?? $b['file_data'] ?? null);
        if ($single) {
            $uploads = [$single];
        }
    }
    if (count($uploads) > 8) {
        fail('You can attach up to 8 files.', 400);
    }
    if (!$uploads && !$urls && $desc === '') {
        fail('Add a file, a link, or a short note.', 400);
    }
    $hasAttach = prism_ensure_material_attachments($db);
    if (!$hasAttach && (count($uploads) > 1 || count($urls) > 1)) {
        fail('Could not save more than one file or link.', 500);
    }
    $attachments = [];
    foreach ($uploads as $i => $up) {
        $suffix = count($uploads) > 1 || $i > 0 ? ('_' . $i) : '';
        list($storedName, $storedPath, $storedMime) = prism_store_binary_upload($id, $suffix, $up['name'], $up['bin'], $up['mime']);
        if ($file_path === null) {
            $file_name = $storedName;
            $file_path = $storedPath;
            $mime = $storedMime;
        }
        $attachments[] = [
            'kind' => 'file',
            'name' => $storedName,
            'path' => $storedPath,
            'mime' => $storedMime,
        ];
    }
    foreach ($urls as $oneUrl) {
        $attachments[] = ['kind' => 'link', 'url' => $oneUrl];
    }
    $url = $urls[0] ?? '';
    $uiType = strtolower(trim((string) ($b['type'] ?? '')));
    if ($uploads) {
        $uiType = 'file';
    } elseif ($url !== '') {
        $uiType = prism_is_video_page_url($url) ? 'video' : 'link';
    } else {
        $uiType = 'link';
    }
    $type = prism_material_type_from_ui($uiType, $url, $mime, $file_name);
    $attachJson = $hasAttach ? json_encode($attachments) : null;

    $ts = prism_target_section_from_body($b);
    $cols = ['id', 'class_id', 'teacher_id', 'title', 'type', 'url', 'file_name', 'file_data', 'file_path', 'mime_type', 'description'];
    $vals = [$id, $b['class_id'], $user['id'], $title, $type, $url, $file_name, $file_data, $file_path, $mime, $b['desc'] ?? ''];
    if (prism_table_has_column($db, 'materials', 'target_section')) {
        array_splice($cols, 3, 0, ['target_section']);
        array_splice($vals, 3, 0, [$ts]);
    }
    if ($hasAttach) {
        $cols[] = 'attachments_json';
        $vals[] = $attachJson;
    }
    $ph = implode(',', array_fill(0, count($vals), '?'));
    $db->prepare('INSERT INTO materials (' . implode(',', $cols) . ') VALUES (' . $ph . ')')->execute($vals);
    ok(['id' => $id, 'file_path' => $file_path, 'type' => $type, 'attachments' => $attachments]);
}

if ($action === 'update_material') {
    if ($user['role'] !== 'teacher') fail('Forbidden', 403);
    if (prism_request_is_multipart()) {
        $b = [
            'id' => $_POST['id'] ?? '',
            'title' => $_POST['title'] ?? '',
            'type' => $_POST['type'] ?? '',
            'url' => $_POST['url'] ?? '',
            'urls' => $_POST['urls'] ?? '',
            'desc' => $_POST['desc'] ?? '',
            'target_section' => $_POST['target_section'] ?? '',
            'keep_files' => $_POST['keep_files'] ?? '[]',
        ];
    } else {
        $b = getBody();
    }
    $id = trim((string) ($b['id'] ?? ''));
    if ($id === '') fail('Missing material', 400);
    $stmt = $db->prepare('SELECT * FROM materials WHERE id = ? AND teacher_id = ?');
    $stmt->execute([$id, $user['id']]);
    $row = $stmt->fetch();
    if (!$row) fail('Material not found', 404);
    $title = trim((string) ($b['title'] ?? ''));
    if ($title === '') fail('Title is required', 400);
    $desc = trim((string) ($b['desc'] ?? $b['description'] ?? ''));
    $hasAttach = prism_ensure_material_attachments($db);
    $existing = [];
    if (!empty($row['attachments_json'])) {
        $decoded = json_decode((string) $row['attachments_json'], true);
        if (is_array($decoded)) $existing = $decoded;
    }
    if (!$existing) {
        if (!empty($row['file_path']) || !empty($row['file_name'])) {
            $existing[] = [
                'kind' => 'file',
                'name' => $row['file_name'] ?? 'Attachment',
                'path' => $row['file_path'] ?? '',
                'mime' => $row['mime_type'] ?? '',
            ];
        }
        if (!empty($row['url'])) $existing[] = ['kind' => 'link', 'url' => $row['url']];
    }
    $keepRaw = $b['keep_files'] ?? [];
    if (is_string($keepRaw)) {
        $decodedKeep = json_decode($keepRaw, true);
        $keepRaw = is_array($decodedKeep) ? $decodedKeep : [];
    }
    $keepPaths = [];
    foreach ((array) $keepRaw as $kept) {
        $path = is_array($kept) ? (string) ($kept['path'] ?? '') : (string) $kept;
        $path = trim($path);
        if ($path !== '') $keepPaths[] = $path;
    }
    $keptFiles = [];
    $dropped = [];
    foreach ($existing as $item) {
        if (!is_array($item) || empty($item['path'])) continue;
        if (in_array((string) $item['path'], $keepPaths, true)) $keptFiles[] = $item;
        else $dropped[] = (string) $item['path'];
    }
    $urls = prism_collect_material_urls($b);
    $uploads = prism_read_multipart_files('files');
    if (!$uploads) {
        $single = prism_read_multipart_file('file');
        if ($single) $uploads = [$single];
    }
    if (count($keptFiles) + count($uploads) > 8) fail('You can attach up to 8 files.', 400);
    if (!$keptFiles && !$uploads && !$urls && $desc === '') {
        fail('Add a file, a link, or a short note.', 400);
    }
    foreach ($dropped as $path) {
        if ($path !== '') prism_delete_material_files(['file_path' => $path]);
    }
    $attachments = $keptFiles;
    $file_name = null;
    $file_path = null;
    $mime = null;
    foreach ($uploads as $i => $up) {
        list($storedName, $storedPath, $storedMime) = prism_store_binary_upload($id, '_e' . $i . '_' . substr(uniqid(), -4), $up['name'], $up['bin'], $up['mime']);
        $attachments[] = ['kind' => 'file', 'name' => $storedName, 'path' => $storedPath, 'mime' => $storedMime];
    }
    foreach ($attachments as $item) {
        if ($file_path === null && !empty($item['path'])) {
            $file_name = $item['name'] ?? null;
            $file_path = $item['path'];
            $mime = $item['mime'] ?? null;
        }
    }
    foreach ($urls as $oneUrl) {
        $attachments[] = ['kind' => 'link', 'url' => $oneUrl];
    }
    $url = $urls[0] ?? '';
    if ($uploads || $keptFiles) $uiType = 'file';
    elseif ($url !== '') $uiType = prism_is_video_page_url($url) ? 'video' : 'link';
    else $uiType = 'link';
    $type = prism_material_type_from_ui($uiType, $url, $mime, $file_name);
    $sets = ['title = ?', 'type = ?', 'url = ?', 'file_name = ?', 'file_data = ?', 'file_path = ?', 'mime_type = ?', 'description = ?'];
    $vals = [$title, $type, $url, $file_name, null, $file_path, $mime, $desc];
    if (prism_table_has_column($db, 'materials', 'target_section')) {
        $sets[] = 'target_section = ?';
        $vals[] = prism_target_section_from_body($b);
    }
    if ($hasAttach) {
        $sets[] = 'attachments_json = ?';
        $vals[] = json_encode($attachments);
    }
    $vals[] = $id;
    $vals[] = $user['id'];
    $db->prepare('UPDATE materials SET ' . implode(', ', $sets) . ' WHERE id = ? AND teacher_id = ?')->execute($vals);
    ok(['id' => $id, 'file_path' => $file_path, 'type' => $type, 'attachments' => $attachments]);
}

if ($action === 'delete_material') {
    $b = getBody();
    // Remove file from disk if exists
    $cols = 'file_path';
    if (prism_ensure_material_attachments($db)) {
        $cols .= ', attachments_json';
    }
    $stmt = $db->prepare('SELECT ' . $cols . ' FROM materials WHERE id = ?');
    $stmt->execute([$b['id']]);
    $mat = $stmt->fetch();
    if ($mat) {
        prism_delete_material_files($mat);
    }
    $db->prepare('DELETE FROM materials WHERE id = ? AND teacher_id = ?')->execute([$b['id'], $user['id']]);
    ok();
}

// ══════════════════════════════════════════════════════
//  ASSIGNMENTS
// ══════════════════════════════════════════════════════

if ($action === 'get_assignments') {
    $class_id = $_GET['class_id'] ?? '';
    prism_assert_class_access($db, $user, $class_id);
    prism_ensure_work_gate($db, 'assignments');
    $cols = ['id', 'class_id', 'teacher_id', 'title', 'type', 'instructions', 'points', 'due_date', 'created_at'];
    foreach (['target_section', 'attach_url', 'attach_file_name', 'attach_file_path', 'attach_mime', 'due_time', 'closed', 'reopen_json', 'updated_at'] as $col) {
        if (prism_table_has_column($db, 'assignments', $col)) $cols[] = $col;
    }
    $stuSec = prism_student_section_for_filter($db, $user);
    if ($stuSec !== null && prism_table_has_column($db, 'assignments', 'target_section')) {
        $stmt = $db->prepare(
            'SELECT ' . implode(', ', $cols) . ' FROM assignments WHERE class_id = ? AND (target_section IS NULL OR TRIM(target_section) = \'\' OR TRIM(target_section) = ?) ORDER BY created_at DESC'
        );
        $stmt->execute([$class_id, $stuSec]);
    } else {
        $stmt = $db->prepare('SELECT ' . implode(', ', $cols) . ' FROM assignments WHERE class_id = ? ORDER BY created_at DESC');
        $stmt->execute([$class_id]);
    }
    ok(['assignments' => $stmt->fetchAll()]);
}

if ($action === 'add_assignment') {
    if ($user['role'] !== 'teacher') fail('Forbidden', 403);
    if (prism_request_is_multipart()) {
        $b = [
            'class_id' => $_POST['class_id'] ?? '',
            'title' => $_POST['title'] ?? '',
            'type' => $_POST['type'] ?? 'written',
            'instructions' => $_POST['instructions'] ?? '',
            'pts' => $_POST['pts'] ?? 0,
            'due' => $_POST['due'] ?? null,
            'due_time' => $_POST['due_time'] ?? null,
            'attach_url' => $_POST['attach_url'] ?? '',
            'target_section' => $_POST['target_section'] ?? '',
        ];
    } else {
        $b = getBody();
    }
    prism_assert_teacher_owns_class($db, $user['id'], (string) ($b['class_id'] ?? ''));
    $id = uniqid('asgn_');
    $dueA     = $b['due'] ?? null;
    $dueA     = ($dueA !== null && $dueA !== '') ? $dueA : null;
    $dueTimeA = $b['due_time'] ?? null;
    $dueTimeA = ($dueTimeA !== null && trim((string) $dueTimeA) !== '') ? trim((string) $dueTimeA) : null;
    if ($dueTimeA !== null && !preg_match('/^\d{2}:\d{2}(:\d{2})?$/', $dueTimeA)) {
        $dueTimeA = null;
    }
    if ($dueA === null) {
        $dueTimeA = null;
    }

    $attach_url = prism_normalize_http_url($b['attach_url'] ?? '');
    $attach_url = $attach_url !== '' ? $attach_url : null;
    $afn = null;
    $afp = null;
    $amm = null;
    $hasAssignAttach = prism_table_has_column($db, 'assignments', 'attach_url')
        || prism_table_has_column($db, 'assignments', 'attach_file_path');
    if ($hasAssignAttach) {
        $up = prism_read_multipart_file('file');
        if (!$up) {
            $up = prism_read_base64_file($b['fileData'] ?? $b['file_data'] ?? null);
        }
        if ($up) {
            list($afn, $afp, $amm) = prism_store_binary_upload($id, '_ref', $up['name'], $up['bin'], $up['mime']);
        }
    }

    $tsAsgn = prism_target_section_from_body($b);
    $cols = ['id', 'class_id', 'teacher_id', 'title', 'type', 'instructions'];
    $vals = [$id, $b['class_id'], $user['id'], $b['title'], $b['type'] ?? 'written', $b['instructions'] ?? ''];
    if (prism_table_has_column($db, 'assignments', 'target_section')) {
        array_splice($cols, 3, 0, ['target_section']);
        array_splice($vals, 3, 0, [$tsAsgn]);
    }
    if ($hasAssignAttach) {
        array_push($cols, 'attach_url', 'attach_file_name', 'attach_file_path', 'attach_mime');
        array_push($vals, $attach_url, $afn, $afp, $amm);
    }
    $cols[] = 'points';
    $cols[] = 'due_date';
    array_push($vals, intval($b['pts'] ?? 0), $dueA);
    if (prism_table_has_column($db, 'assignments', 'due_time')) {
        $cols[] = 'due_time';
        $vals[] = $dueTimeA;
    }
    $ph = implode(',', array_fill(0, count($vals), '?'));
    $db->prepare('INSERT INTO assignments (' . implode(',', $cols) . ') VALUES (' . $ph . ')')->execute($vals);
    ok(['id' => $id, 'attach_file_path' => $afp]);
}

if ($action === 'update_assignment') {
    if ($user['role'] !== 'teacher') fail('Forbidden', 403);
    if (prism_request_is_multipart()) {
        $b = [
            'id' => $_POST['id'] ?? '',
            'title' => $_POST['title'] ?? '',
            'type' => $_POST['type'] ?? 'written',
            'instructions' => $_POST['instructions'] ?? '',
            'pts' => $_POST['pts'] ?? 0,
            'due' => $_POST['due'] ?? null,
            'due_time' => $_POST['due_time'] ?? null,
            'attach_url' => $_POST['attach_url'] ?? '',
            'target_section' => $_POST['target_section'] ?? '',
            'clear_file' => $_POST['clear_file'] ?? '',
        ];
    } else {
        $b = getBody();
    }
    $id = trim((string) ($b['id'] ?? ''));
    if ($id === '') fail('Missing assignment', 400);
    $title = trim((string) ($b['title'] ?? ''));
    if ($title === '') fail('Title is required', 400);
    $stmt = $db->prepare('SELECT * FROM assignments WHERE id = ? AND teacher_id = ?');
    $stmt->execute([$id, $user['id']]);
    $row = $stmt->fetch();
    if (!$row) fail('Assignment not found', 404);
    $dueA = $b['due'] ?? null;
    $dueA = ($dueA !== null && $dueA !== '') ? $dueA : null;
    $dueTimeA = $b['due_time'] ?? null;
    $dueTimeA = ($dueTimeA !== null && trim((string) $dueTimeA) !== '') ? trim((string) $dueTimeA) : null;
    if ($dueTimeA !== null && !preg_match('/^\d{2}:\d{2}(:\d{2})?$/', $dueTimeA)) $dueTimeA = null;
    if ($dueA === null) $dueTimeA = null;
    $attach_url = prism_normalize_http_url($b['attach_url'] ?? '');
    $attach_url = $attach_url !== '' ? $attach_url : null;
    $afn = $row['attach_file_name'] ?? null;
    $afp = $row['attach_file_path'] ?? null;
    $amm = $row['attach_mime'] ?? null;
    $hasAssignAttach = prism_table_has_column($db, 'assignments', 'attach_url')
        || prism_table_has_column($db, 'assignments', 'attach_file_path');
    $clearFile = (string) ($b['clear_file'] ?? '') === '1';
    if ($hasAssignAttach) {
        $up = prism_read_multipart_file('file');
        if (!$up) $up = prism_read_base64_file($b['fileData'] ?? $b['file_data'] ?? null);
        if ($up) {
            if (!empty($afp)) prism_delete_material_files(['file_path' => $afp]);
            list($afn, $afp, $amm) = prism_store_binary_upload($id, '_ref', $up['name'], $up['bin'], $up['mime']);
        } elseif ($clearFile && !empty($afp)) {
            prism_delete_material_files(['file_path' => $afp]);
            $afn = null;
            $afp = null;
            $amm = null;
        }
    }
    $sets = ['title = ?', 'type = ?', 'instructions = ?', 'points = ?', 'due_date = ?'];
    $vals = [$title, $b['type'] ?? 'written', $b['instructions'] ?? '', intval($b['pts'] ?? 0), $dueA];
    if (prism_table_has_column($db, 'assignments', 'target_section')) {
        $sets[] = 'target_section = ?';
        $vals[] = prism_target_section_from_body($b);
    }
    if (prism_table_has_column($db, 'assignments', 'due_time')) {
        $sets[] = 'due_time = ?';
        $vals[] = $dueTimeA;
    }
    if ($hasAssignAttach) {
        array_push($sets, 'attach_url = ?', 'attach_file_name = ?', 'attach_file_path = ?', 'attach_mime = ?');
        array_push($vals, $attach_url, $afn, $afp, $amm);
    }
    if (prism_table_has_column($db, 'assignments', 'updated_at')) {
        $sets[] = 'updated_at = NOW()';
    }
    $vals[] = $id;
    $vals[] = $user['id'];
    $db->prepare('UPDATE assignments SET ' . implode(', ', $sets) . ' WHERE id = ? AND teacher_id = ?')->execute($vals);
    ok(['id' => $id, 'attach_file_path' => $afp]);
}

if ($action === 'delete_assignment') {
    $b = getBody();
    $aid = $b['id'] ?? '';
    if (prism_table_has_column($db, 'assignments', 'attach_file_path')) {
        $st = $db->prepare('SELECT attach_file_path FROM assignments WHERE id = ? AND teacher_id = ?');
        $st->execute([$aid, $user['id']]);
        $row = $st->fetch();
        if ($row && !empty($row['attach_file_path'])) {
            $disk = str_replace(UPLOAD_URL, UPLOAD_DIR, $row['attach_file_path']);
            if ($disk && file_exists($disk)) {
                @unlink($disk);
            }
        }
    }
    $db->prepare('DELETE FROM assignments WHERE id = ? AND teacher_id = ?')->execute([$aid, $user['id']]);
    ok();
}

// ══════════════════════════════════════════════════════
//  SUBMISSIONS
// ══════════════════════════════════════════════════════

function prism_submission_list_sql(PDO $db, string $alias = ''): string {
    $p = $alias !== '' ? $alias . '.' : '';
    $cols = [
        $p . 'id',
        $p . 'assignment_id',
        $p . 'student_id',
        $p . 'class_id',
        $p . 'note',
        $p . 'file_name',
        $p . 'file_path',
        $p . 'mime_type',
        $p . 'submitted_at',
    ];
    foreach (['link_url', 'attachments_json', 'score'] as $col) {
        if (prism_table_has_column($db, 'submissions', $col)) {
            $cols[] = $p . $col;
        }
    }
    return implode(', ', $cols);
}

function prism_submission_score_ready(PDO $db): bool {
    static $ready = null;
    if ($ready !== null) return $ready;
    if (!prism_table_has_column($db, 'submissions', 'score')) {
        try {
            $db->exec('ALTER TABLE submissions ADD COLUMN score INT NULL DEFAULT NULL');
            prism_table_columns($db, 'submissions', true);
        } catch (Throwable $e) {
            error_log('PRISM submission score: ' . $e->getMessage());
        }
    }
    $ready = prism_table_has_column($db, 'submissions', 'score');
    return $ready;
}

if ($action === 'get_submissions') {
    // Teacher: get all submissions for an assignment
    requireAuth(['teacher']);
    prism_submission_score_ready($db);
    $asgn_id = $_GET['assignment_id'] ?? '';
    $chk = $db->prepare(
        'SELECT a.id FROM assignments a JOIN classes c ON a.class_id = c.id WHERE a.id = ? AND c.teacher_id = ?'
    );
    $chk->execute([$asgn_id, $user['id']]);
    if (!$chk->fetch()) {
        fail('Assignment not found', 404);
    }
    $stmt = $db->prepare(
        'SELECT ' . prism_submission_list_sql($db, 's') . ', u.name AS student_name, u.section
         FROM submissions s JOIN users u ON s.student_id = u.id
         WHERE s.assignment_id = ? ORDER BY s.submitted_at DESC'
    );
    $stmt->execute([$asgn_id]);
    ok(['submissions' => $stmt->fetchAll()]);
}

if ($method === 'POST' && $action === 'grade_submission') {
    requireAuth(['teacher']);
    if (!prism_submission_score_ready($db)) fail('Could not store the score', 500);
    $b = getBody();
    $asgnId = trim((string) ($b['assignment_id'] ?? ''));
    $studentId = trim((string) ($b['student_id'] ?? ''));
    if ($asgnId === '' || $studentId === '') fail('Choose a submission');
    if (!is_numeric($b['score'] ?? null)) fail('Enter the points');
    $chk = $db->prepare(
        'SELECT a.points, a.title, a.class_id FROM assignments a JOIN classes c ON a.class_id = c.id WHERE a.id = ? AND c.teacher_id = ?'
    );
    $chk->execute([$asgnId, $user['id']]);
    $assignment = $chk->fetch();
    if (!$assignment) fail('Assignment not found', 404);
    $score = (int) $b['score'];
    if ($score < 0) $score = 0;
    $max = (int) ($assignment['points'] ?? 0);
    if ($max > 0 && $score > $max) $score = $max;
    if ($score > 100000) $score = 100000;
    $upd = $db->prepare('UPDATE submissions SET score = ? WHERE assignment_id = ? AND student_id = ?');
    $upd->execute([$score, $asgnId, $studentId]);
    if ($upd->rowCount() < 1) {
        $exists = $db->prepare('SELECT 1 FROM submissions WHERE assignment_id = ? AND student_id = ?');
        $exists->execute([$asgnId, $studentId]);
        if (!$exists->fetch()) fail('That student has not submitted this assignment', 404);
    }
    $scoreLabel = (string) $score . ($max > 0 ? ('/' . $max) : '');
    prism_work_notice($db, (string) ($assignment['class_id'] ?? ''), $studentId, 'graded', $asgnId, (string) ($assignment['title'] ?? 'Assignment'), 0, 'student', $scoreLabel);
    ok(['score' => $score]);
}

if ($action === 'get_my_submission') {
    // Student: get own submission
    if ($user['role'] !== 'student') fail('Forbidden', 403);
    $asgn_id  = $_GET['assignment_id'] ?? '';
    $class_id = $_GET['class_id']      ?? '';
    prism_assert_student_enrolled($db, $user['id'], $class_id);
    $chk = $db->prepare('SELECT class_id FROM assignments WHERE id = ?');
    $chk->execute([$asgn_id]);
    $ar = $chk->fetch();
    if (!$ar || $ar['class_id'] !== $class_id) {
        fail('Invalid assignment', 400);
    }
    $stmt = $db->prepare('SELECT ' . prism_submission_list_sql($db) . ' FROM submissions WHERE assignment_id = ? AND student_id = ?');
    $stmt->execute([$asgn_id, $user['id']]);
    ok(['submission' => $stmt->fetch() ?: null]);
}

if ($action === 'get_my_submissions') {
    if ($user['role'] !== 'student') fail('Forbidden', 403);
    $class_id = $_GET['class_id'] ?? '';
    prism_assert_student_enrolled($db, $user['id'], $class_id);
    $stmt = $db->prepare('SELECT ' . prism_submission_list_sql($db) . ' FROM submissions WHERE student_id = ? AND class_id = ?');
    $stmt->execute([$user['id'], $class_id]);
    ok(['submissions' => $stmt->fetchAll()]);
}

if ($method === 'POST' && $action === 'unsubmit') {
    if ($user['role'] !== 'student') fail('Forbidden', 403);
    $b = getBody();
    $asgn_id = trim((string) ($b['assignment_id'] ?? ''));
    $class_id = trim((string) ($b['class_id'] ?? ''));
    if ($asgn_id === '' || $class_id === '') fail('Choose an assignment', 400);
    prism_assert_student_enrolled($db, $user['id'], $class_id);
    prism_ensure_work_gate($db, 'assignments');
    $dueCols = ['class_id', 'due_date'];
    if (prism_table_has_column($db, 'assignments', 'due_time')) $dueCols[] = 'due_time';
    if (prism_table_has_column($db, 'assignments', 'closed')) {
        $dueCols[] = 'closed';
        $dueCols[] = 'reopen_json';
    }
    $asgnClassChk = $db->prepare('SELECT ' . implode(', ', $dueCols) . ' FROM assignments WHERE id = ?');
    $asgnClassChk->execute([$asgn_id]);
    $asgnClassRow = $asgnClassChk->fetch();
    if (!$asgnClassRow || $asgnClassRow['class_id'] !== $class_id) {
        fail('Assignment does not belong to this class', 400);
    }
    if (prism_work_locked_for_student($db, $asgnClassRow, $user)) {
        fail('The deadline has passed, so this work can no longer be unsubmitted.', 403);
    }
    $title = '';
    try {
        $titleStmt = $db->prepare('SELECT title FROM assignments WHERE id = ?');
        $titleStmt->execute([$asgn_id]);
        $title = (string) ($titleStmt->fetchColumn() ?: '');
    } catch (Throwable $e) {
        $title = '';
    }
    $del = $db->prepare('DELETE FROM submissions WHERE assignment_id = ? AND student_id = ? AND class_id = ?');
    $del->execute([$asgn_id, $user['id'], $class_id]);
    if ($del->rowCount() < 1) fail('Nothing to unsubmit', 404);
    prism_work_notice($db, $class_id, (string) $user['id'], 'unsubmit', $asgn_id, $title, 0);
    ok(['ok' => true]);
}

if ($action === 'submit') {
    if ($user['role'] !== 'student') fail('Forbidden', 403);
    try {
    $ct = $_SERVER['CONTENT_TYPE'] ?? '';
    $multipartFiles = [];
    if (stripos($ct, 'multipart/form-data') !== false || !empty($_FILES)) {
        $b = [
            'assignment_id' => $_POST['assignment_id'] ?? '',
            'class_id'      => $_POST['class_id'] ?? '',
            'note'          => $_POST['note'] ?? '',
            'link_url'      => $_POST['link_url'] ?? '',
        ];
        foreach (['files', 'file'] as $fk) {
            if (empty($_FILES[$fk])) {
                continue;
            }
            $f = $_FILES[$fk];
            if (is_array($f['name'])) {
                $n = count($f['name']);
                for ($i = 0; $i < $n; $i++) {
                    if (($f['error'][$i] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
                        continue;
                    }
                    $multipartFiles[] = [
                        'tmp_name' => $f['tmp_name'][$i],
                        'name'     => $f['name'][$i],
                        'type'     => $f['type'][$i] ?? 'application/octet-stream',
                        'size'     => (int) ($f['size'][$i] ?? 0),
                    ];
                }
            } elseif (($f['error'] ?? UPLOAD_ERR_NO_FILE) === UPLOAD_ERR_OK) {
                $multipartFiles[] = [
                    'tmp_name' => $f['tmp_name'],
                    'name'     => $f['name'],
                    'type'     => $f['type'] ?? 'application/octet-stream',
                    'size'     => (int) ($f['size'] ?? 0),
                ];
            }
        }
    } else {
        $b = getBody();
    }
    $asgn_id  = $b['assignment_id'] ?? '';
    $class_id = $b['class_id']      ?? '';
    $note     = trim((string) ($b['note'] ?? ''));

    prism_assert_student_enrolled($db, $user['id'], $class_id);
    prism_ensure_work_gate($db, 'assignments');
    $dueCols = ['class_id', 'due_date'];
    if (prism_table_has_column($db, 'assignments', 'due_time')) $dueCols[] = 'due_time';
    if (prism_table_has_column($db, 'assignments', 'closed')) {
        $dueCols[] = 'closed';
        $dueCols[] = 'reopen_json';
    }
    $asgnClassChk = $db->prepare('SELECT ' . implode(', ', $dueCols) . ' FROM assignments WHERE id = ?');
    $asgnClassChk->execute([$asgn_id]);
    $asgnClassRow = $asgnClassChk->fetch();
    if (!$asgnClassRow || $asgnClassRow['class_id'] !== $class_id) {
        fail('Assignment does not belong to this class', 400);
    }

    $existingSub = null;
    if ($asgn_id !== '' && !empty($user['id'])) {
        try {
            $stPrev = $db->prepare('SELECT * FROM submissions WHERE assignment_id = ? AND student_id = ? LIMIT 1');
            $stPrev->execute([$asgn_id, $user['id']]);
            $existingSub = $stPrev->fetch(PDO::FETCH_ASSOC) ?: null;
        } catch (Throwable $e) {
            $existingSub = null;
        }
    }

    $link_url = trim((string) ($b['link_url'] ?? ''));
    if ($link_url !== '') {
        $link_url = prism_normalize_http_url($link_url);
        if ($link_url !== '' && strlen($link_url) > 500) {
            $link_url = substr($link_url, 0, 500);
        }
    }
    $link_url = $link_url !== '' ? $link_url : null;

    $asgnRow = $asgnClassRow;
    if ($asgnRow && prism_work_locked_for_student($db, $asgnRow, $user)) {
        $manual = isset($asgnRow['closed']) && (string) $asgnRow['closed'] !== '' && (string) $asgnRow['closed'] !== '0';
        fail($manual
            ? 'Your teacher closed this assignment. It stays closed unless they open it for you.'
            : 'The deadline for this assignment has passed. Please contact your teacher if you need more time.', 403);
    }

    $hasJson = prism_table_has_column($db, 'submissions', 'attachments_json');
    $hasLink = prism_table_has_column($db, 'submissions', 'link_url');
    $maxFiles = 5;

    $attachments = [];
    $uidSafe = preg_replace('/[^a-zA-Z0-9_]/', '_', $user['id']);
    $asgnSafe = preg_replace('/[^a-zA-Z0-9_]/', '_', $asgn_id);

    if (!empty($multipartFiles)) {
        if (!is_dir(UPLOAD_DIR)) {
            @mkdir(UPLOAD_DIR, 0775, true);
        }
        foreach ($multipartFiles as $up) {
            if (count($attachments) >= $maxFiles) {
                break;
            }
            if (($up['size'] ?? 0) > MAX_FILE_SIZE || empty($up['tmp_name']) || !is_uploaded_file($up['tmp_name'])) {
                fail('File too large. Max 15 MB. For longer videos, paste a YouTube or website link instead.', 400);
            }
            $fn = $up['name'] ?? 'file';
            $ext = strtolower((string) pathinfo($fn, PATHINFO_EXTENSION));
            if ($ext === '' || !prism_upload_ext_ok($ext)) {
                fail('That file type is not allowed. Use PDF, PPT, Word, Excel, image, video, text, or ZIP.', 400);
            }
            $bin = file_get_contents($up['tmp_name']);
            if ($bin === false || strlen($bin) > MAX_FILE_SIZE) {
                fail('Could not read the uploaded file.', 400);
            }
            $mime = prism_mime_from_filename($fn, $up['type'] ?? 'application/octet-stream');
            $safe_name = 'sub_' . $uidSafe . '_' . $asgnSafe . '_' . bin2hex(random_bytes(4)) . '.' . $ext;
            $upload_path = UPLOAD_DIR . $safe_name;
            $urlPath = UPLOAD_URL . $safe_name;
            @file_put_contents($upload_path, $bin);
            prism_save_upload_blob($urlPath, (string) $fn, (string) $mime, $bin);
            $attachments[] = ['name' => $fn, 'path' => $urlPath, 'mime' => $mime];
        }
    }

    if (!empty($b['files']) && is_array($b['files'])) {
        foreach ($b['files'] as $fd) {
            if (count($attachments) >= $maxFiles) {
                break;
            }
            if (empty($fd['base64'])) {
                continue;
            }
            $fn = $fd['name'] ?? 'file';
            $mime = $fd['mime'] ?? 'application/octet-stream';
            $raw = $fd['base64'];
            if (strpos($raw, ',') !== false) {
                $raw = explode(',', $raw, 2)[1];
            }
            $raw = preg_replace('/\s+/', '', $raw);
            $bin = base64_decode($raw, true);
            if ($bin === false) {
                $bin = base64_decode($raw, false);
            }
            if ($bin === false || strlen($bin) > MAX_FILE_SIZE) {
                continue;
            }
            $ext = pathinfo($fn, PATHINFO_EXTENSION);
            $safe_name = 'sub_' . $uidSafe . '_' . $asgnSafe . '_' . bin2hex(random_bytes(4)) . ($ext ? '.' . $ext : '');
            $upload_path = UPLOAD_DIR . $safe_name;
            $urlPath = UPLOAD_URL . $safe_name;
            @file_put_contents($upload_path, $bin);
            prism_save_upload_blob($urlPath, (string) $fn, (string) $mime, $bin);
            $attachments[] = ['name' => $fn, 'path' => $urlPath, 'mime' => $mime];
        }
    }

    if (empty($attachments) && !empty($b['fileData']['base64'])) {
        $fn = $b['fileData']['name'] ?? 'submission';
        $mime = $b['fileData']['mime'] ?? 'application/octet-stream';
        $ext = pathinfo($fn, PATHINFO_EXTENSION);
        $safe_name = 'sub_' . $uidSafe . '_' . $asgnSafe . '_' . bin2hex(random_bytes(4)) . ($ext ? '.' . $ext : '');
        $upload_path = UPLOAD_DIR . $safe_name;
        $raw = $b['fileData']['base64'];
        if (strpos($raw, ',') !== false) {
            $raw = explode(',', $raw, 2)[1];
        }
        $raw = preg_replace('/\s+/', '', $raw);
        $bin = base64_decode($raw, true);
        if ($bin === false) {
            $bin = base64_decode($raw, false);
        }
        if ($bin !== false && strlen($bin) <= MAX_FILE_SIZE) {
            @file_put_contents($upload_path, $bin);
            prism_save_upload_blob(UPLOAD_URL . $safe_name, (string) $fn, (string) $mime, $bin);
            $attachments[] = ['name' => $fn, 'path' => UPLOAD_URL . $safe_name, 'mime' => $mime];
        } elseif (!empty($b['fileData']['base64'])) {
            $attachments[] = [
                'name' => $fn,
                'path' => null,
                'mime' => $mime,
                'data' => $b['fileData']['base64'],
            ];
        }
    }

    if ($note === '' && !$link_url && empty($attachments)) {
        $jsonPrev = trim((string) ($existingSub['attachments_json'] ?? ''));
        $hadFiles = $existingSub && (
            !empty($existingSub['file_path'])
            || !empty($existingSub['file_data'])
            || ($jsonPrev !== '' && $jsonPrev !== '[]' && $jsonPrev !== 'null')
        );
        if (!$hadFiles) {
            fail('Add a written response, a link, or at least one file.', 400);
        }
    }

    if (!$hasLink && $link_url) {
        $note = trim(($note !== '' ? $note . "\n\n" : '') . 'Link: ' . $link_url);
        $link_url = null;
    }

    $file_data = null;
    $file_name = null;
    $file_path = null;
    $mime = null;
    $attachments_json = null;
    if (!empty($attachments)) {
        $clean = [];
        foreach ($attachments as $a) {
            if (!empty($a['data'])) {
                $clean[] = ['name' => $a['name'], 'mime' => $a['mime'] ?? 'application/octet-stream', 'inline' => true];
            } else {
                $clean[] = ['name' => $a['name'], 'path' => $a['path'], 'mime' => $a['mime'] ?? 'application/octet-stream'];
            }
        }
        $attachments_json = $hasJson ? json_encode($clean) : null;
        $first = $attachments[0];
        if (empty($first['data'])) {
            $file_name = $first['name'];
            $file_path = $first['path'];
            $mime = $first['mime'] ?? 'application/octet-stream';
        } else {
            $file_name = $first['name'];
            $file_data = $first['data'];
            $mime = $first['mime'] ?? 'application/octet-stream';
        }
    }

    if (empty($attachments) && $existingSub) {
        $jsonPrev = trim((string) ($existingSub['attachments_json'] ?? ''));
        $hadFiles = !empty($existingSub['file_path'])
            || !empty($existingSub['file_data'])
            || ($jsonPrev !== '' && $jsonPrev !== '[]' && $jsonPrev !== 'null');
        if ($hadFiles) {
            $file_name = $existingSub['file_name'];
            $file_data = $existingSub['file_data'];
            $file_path = $existingSub['file_path'];
            $mime = $existingSub['mime_type'];
            if ($hasJson) {
                $attachments_json = $existingSub['attachments_json'];
            }
        }
    }

    $scoreReset = prism_submission_score_ready($db) ? ', score=NULL' : '';
    if ($hasJson && $hasLink) {
        $db->prepare(
            'INSERT INTO submissions (assignment_id, student_id, class_id, note, link_url, file_name, file_data, file_path, mime_type, attachments_json)
             VALUES (?,?,?,?,?,?,?,?,?,?)
             ON DUPLICATE KEY UPDATE note=VALUES(note), link_url=VALUES(link_url), file_name=VALUES(file_name), file_data=VALUES(file_data), file_path=VALUES(file_path), mime_type=VALUES(mime_type), attachments_json=VALUES(attachments_json), submitted_at=NOW()' . $scoreReset
        )->execute([$asgn_id, $user['id'], $class_id, $note, $link_url, $file_name, $file_data, $file_path, $mime, $attachments_json]);
    } else {
        $db->prepare(
            'INSERT INTO submissions (assignment_id, student_id, class_id, note, file_name, file_data, file_path, mime_type)
             VALUES (?,?,?,?,?,?,?,?)
             ON DUPLICATE KEY UPDATE note=VALUES(note), file_name=VALUES(file_name), file_data=VALUES(file_data), file_path=VALUES(file_path), mime_type=VALUES(mime_type), submitted_at=NOW()' . $scoreReset
        )->execute([$asgn_id, $user['id'], $class_id, $note, $file_name, $file_data, $file_path, $mime]);
    }
    $turnedInTitle = '';
    try {
        $titleStmt = $db->prepare('SELECT title FROM assignments WHERE id = ?');
        $titleStmt->execute([$asgn_id]);
        $turnedInTitle = (string) ($titleStmt->fetchColumn() ?: '');
    } catch (Throwable $e) {
        $turnedInTitle = '';
    }
    prism_work_notice($db, (string) $class_id, (string) $user['id'], 'assignment', (string) $asgn_id, $turnedInTitle, 1);
    ok(['file_path' => $file_path, 'attachments' => $attachments]);
    } catch (Throwable $e) {
        error_log('content.php submit: ' . $e->getMessage() . "\n" . $e->getTraceAsString());
        fail('Could not save submission. Check file size limits and try again.', 500);
    }
}

// ══════════════════════════════════════════════════════
//  RECORDS (daily grades + attendance)
// ══════════════════════════════════════════════════════

if ($action === 'get_records') {
    requireAuth(['teacher']);
    $class_id = $_GET['class_id']     ?? '';
    prism_assert_teacher_owns_class($db, $user['id'], (string) $class_id);
    $date     = $_GET['session_date'] ?? '';
    if ($date) {
        $stmt = $db->prepare('SELECT * FROM records WHERE class_id = ? AND session_date = ?');
        $stmt->execute([$class_id, $date]);
    } else {
        $stmt = $db->prepare('SELECT * FROM records WHERE class_id = ? ORDER BY session_date DESC');
        $stmt->execute([$class_id]);
    }
    ok(['records' => $stmt->fetchAll()]);
}

if ($action === 'get_session_dates') {
    requireAuth(['teacher']);
    $class_id = $_GET['class_id'] ?? '';
    prism_assert_teacher_owns_class($db, $user['id'], (string) $class_id);
    $stmt = $db->prepare('SELECT DISTINCT session_date FROM records WHERE class_id = ? ORDER BY session_date DESC');
    $stmt->execute([$class_id]);
    ok(['dates' => array_column($stmt->fetchAll(), 'session_date')]);
}

if ($action === 'save_record') {
    requireAuth(['teacher']);
    $b = getBody();
    prism_assert_teacher_owns_class($db, $user['id'], (string) ($b['class_id'] ?? ''));
    $stu = trim((string) ($b['student_id'] ?? ''));
    if ($stu === '') {
        fail('student_id required', 400);
    }
    prism_assert_student_enrolled($db, $stu, (string) $b['class_id']);
    $db->prepare(
        'INSERT INTO records (class_id, student_id, session_date, attendance, quiz_grade, activity_grade, midterm_grade, final_grade, remarks)
         VALUES (?,?,?,?,?,?,?,?,?)
         ON DUPLICATE KEY UPDATE attendance=VALUES(attendance), quiz_grade=VALUES(quiz_grade), activity_grade=VALUES(activity_grade), midterm_grade=VALUES(midterm_grade), final_grade=VALUES(final_grade), remarks=VALUES(remarks), updated_at=NOW()'
    )->execute([
        $b['class_id'], $b['student_id'], $b['session_date'],
        $b['attendance'] ?? 'Present',
        $b['quiz']       !== '' ? $b['quiz']       : null,
        $b['activity']   !== '' ? $b['activity']   : null,
        $b['midterm']    !== '' ? $b['midterm']    : null,
        $b['final']      !== '' ? $b['final']      : null,
        $b['remarks']    ?? '',
    ]);
    ok();
}

if ($method === 'POST' && $action === 'work_gate') {
    prism_apply_work_gate($db, $user, 'assignments');
}

if ($action === 'teacher_notices') {
    $role = (string) ($user['role'] ?? '');
    if ($role !== 'teacher' && $role !== 'student') fail('Forbidden', 403);
    if (!prism_ensure_work_notices($db)) ok(['notices' => []]);
    if ($role === 'student') {
        if (!prism_table_has_column($db, 'work_notices', 'audience')) ok(['notices' => []]);
        $week = (string) ($_GET['week'] ?? '') === '1';
        $since = $week ? ' AND n.created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)' : '';
        $limit = $week ? 200 : 40;
        $mine = $db->prepare(
            'SELECT n.id, n.class_id, n.kind, n.ref_id, n.title, n.subject, n.detail, n.created_at, n.seen,
                    CASE WHEN q.id IS NOT NULL THEN \'quiz\' WHEN a.id IS NOT NULL THEN \'assignment\' ELSE \'\' END AS work_kind
             FROM work_notices n
             LEFT JOIN quizzes q ON n.kind = \'graded\' AND q.id = n.ref_id
             LEFT JOIN assignments a ON n.kind = \'graded\' AND a.id = n.ref_id
             WHERE n.student_id = ? AND n.audience = \'student\'' . $since . '
             ORDER BY n.created_at DESC LIMIT ' . $limit
        );
        $mine->execute([$user['id']]);
        $notices = [];
        foreach ($mine->fetchAll() as $row) {
            $notices[] = [
                'id' => (int) $row['id'],
                'class_id' => (string) $row['class_id'],
                'kind' => (string) $row['kind'],
                'ref_id' => (string) $row['ref_id'],
                'title' => (string) $row['title'],
                'subject' => (string) $row['subject'],
                'detail' => (string) ($row['detail'] ?? ''),
                'work_kind' => (string) ($row['work_kind'] ?? ''),
                'created_at' => (string) $row['created_at'],
                'seen' => (string) ($row['seen'] ?? '0') === '1' ? 1 : 0,
            ];
        }
        ok(['notices' => $notices]);
    }
    $scoreCol = prism_table_has_column($db, 'submissions', 'score');
    $itemCol = prism_table_has_column($db, 'quiz_scores', 'item_scores');
    $hasAudience = prism_table_has_column($db, 'work_notices', 'audience');
    $week = (string) ($_GET['week'] ?? '') === '1';
    $since = $week ? ' AND n.created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)' : '';
    $sqlLimit = $week ? 200 : 80;
    $sql = 'SELECT n.id, n.class_id, n.student_id, n.kind, n.ref_id, n.title, n.student_name, n.subject, n.needs_grade, n.created_at, n.seen'
        . ($hasAudience ? ', n.audience' : '')
        . ($scoreCol ? ', s.score AS asgn_score, s.student_id AS asgn_student' : ', NULL AS asgn_score, s.student_id AS asgn_student')
        . ($itemCol ? ', q.item_scores, q.student_id AS quiz_student' : ', NULL AS item_scores, q.student_id AS quiz_student')
        . ' FROM work_notices n'
        . ' LEFT JOIN submissions s ON n.kind = \'assignment\' AND s.assignment_id = n.ref_id AND s.student_id = n.student_id'
        . ' LEFT JOIN quiz_scores q ON n.kind = \'quiz\' AND q.quiz_id = n.ref_id AND q.student_id = n.student_id'
        . ' WHERE n.teacher_id = ?' . $since . ' ORDER BY n.created_at DESC LIMIT ' . $sqlLimit;
    try {
        $stmt = $db->prepare($sql);
        $stmt->execute([$user['id']]);
        $rows = $stmt->fetchAll();
    } catch (Throwable $e) {
        error_log('PRISM teacher notices: ' . $e->getMessage());
        ok(['notices' => []]);
    }
    $notices = [];
    foreach ($rows as $row) {
        $kind = (string) ($row['kind'] ?? '');
        if ($kind !== 'assignment' && $kind !== 'quiz' && $kind !== 'unsubmit' && $kind !== 'graded') continue;
        if (isset($row['audience']) && (string) $row['audience'] === 'student') continue;
        $seen = (string) ($row['seen'] ?? '0') === '1';
        $read = $seen || $kind === 'graded';
        if ($kind === 'assignment') {
            $graded = $scoreCol && $row['asgn_score'] !== null && $row['asgn_score'] !== '';
            if ($graded || empty($row['asgn_student'])) $read = true;
        } elseif ($kind === 'quiz') {
            $reviewed = $itemCol && $row['item_scores'] !== null && trim((string) $row['item_scores']) !== '';
            $needs = (string) ($row['needs_grade'] ?? '1') === '1';
            if ($reviewed || empty($row['quiz_student']) || (!$needs && $seen)) $read = true;
        }
        $notices[] = [
            'id' => (int) $row['id'],
            'class_id' => (string) $row['class_id'],
            'kind' => $kind,
            'ref_id' => (string) $row['ref_id'],
            'title' => (string) $row['title'],
            'student_id' => (string) ($row['student_id'] ?? ''),
            'student_name' => (string) $row['student_name'],
            'subject' => (string) $row['subject'],
            'created_at' => (string) $row['created_at'],
            'seen' => $read ? 1 : 0,
        ];
        if (count($notices) >= ($week ? 200 : 40)) break;
    }
    ok(['notices' => $notices]);
}

if ($method === 'POST' && $action === 'seen_teacher_notices') {
    $role = (string) ($user['role'] ?? '');
    if ($role !== 'teacher' && $role !== 'student') fail('Forbidden', 403);
    $b = getBody();
    $id = (int) ($b['id'] ?? 0);
    if ($id > 0 && prism_ensure_work_notices($db)) {
        if ($role === 'student') {
            $db->prepare('UPDATE work_notices SET seen = 1 WHERE id = ? AND student_id = ? AND audience = \'student\'')->execute([$id, $user['id']]);
        } else {
            $seenSql = prism_table_has_column($db, 'work_notices', 'audience')
                ? 'UPDATE work_notices SET seen = 1 WHERE id = ? AND teacher_id = ? AND audience <> \'student\''
                : 'UPDATE work_notices SET seen = 1 WHERE id = ? AND teacher_id = ?';
            $db->prepare($seenSql)->execute([$id, $user['id']]);
        }
    }
    ok(['ok' => true]);
}

fail('Unknown action');

