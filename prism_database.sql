-- ═══════════════════════════════════════════════════════
--  PRISM PORTAL — MySQL Database Schema
--  Import this file in phpMyAdmin or run:
--  mysql -u root -p prism_db < prism_database.sql
-- ═══════════════════════════════════════════════════════

CREATE DATABASE IF NOT EXISTS prism_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE prism_db;

-- ── USERS ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS users (
  id          VARCHAR(50)  PRIMARY KEY,
  password    VARCHAR(255) NOT NULL,         -- hashed with password_hash()
  role        ENUM('student','teacher','admin') NOT NULL,
  name        VARCHAR(120) NOT NULL,
  section     VARCHAR(80)  DEFAULT '',
  avatar      LONGTEXT     DEFAULT NULL,     -- base64 image
  email       VARCHAR(255) DEFAULT NULL,
  id_number   VARCHAR(20)  DEFAULT NULL,
  email_verified_at DATETIME DEFAULT NULL,
  bio         TEXT         DEFAULT NULL,
  member_since DATE        DEFAULT (CURRENT_DATE),
  created_at  DATETIME     DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_users_email (email),
  UNIQUE KEY uq_users_id_number (id_number)
);

-- ── CLASSES ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS classes (
  id          VARCHAR(50)  PRIMARY KEY,
  teacher_id  VARCHAR(50)  NOT NULL,
  subject     VARCHAR(120) NOT NULL,
  code        VARCHAR(10)  NOT NULL UNIQUE,  -- join code e.g. "AB12CD"
  color       VARCHAR(10)  DEFAULT '#7c3aed',
  cover       MEDIUMTEXT   NULL,
  created_at  DATETIME     DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (teacher_id) REFERENCES users(id) ON DELETE CASCADE
);

-- ── ENROLLMENTS (student joins class) ──────────────────
CREATE TABLE IF NOT EXISTS enrollments (
  id          INT          AUTO_INCREMENT PRIMARY KEY,
  student_id  VARCHAR(50)  NOT NULL,
  class_id    VARCHAR(50)  NOT NULL,
  joined_at   DATETIME     DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY unique_enrollment (student_id, class_id),
  FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (class_id)   REFERENCES classes(id) ON DELETE CASCADE
);

-- ── POSTS (stream) ─────────────────────────────────────
CREATE TABLE IF NOT EXISTS posts (
  id          VARCHAR(50)  PRIMARY KEY,
  class_id    VARCHAR(50)  NOT NULL,
  teacher_id  VARCHAR(50)  NOT NULL,
  target_section VARCHAR(80) DEFAULT NULL,
  type        ENUM('announcement','material','assignment','quiz') NOT NULL,
  body        TEXT         NOT NULL,
  attachment  VARCHAR(500) DEFAULT NULL,
  quiz_id     VARCHAR(50)  DEFAULT NULL,
  author      VARCHAR(120) DEFAULT 'Teacher',
  target_student VARCHAR(50) DEFAULT NULL,
  created_at  DATETIME     DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (class_id)   REFERENCES classes(id) ON DELETE CASCADE
);

-- ── MATERIALS ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS materials (
  id          VARCHAR(50)  PRIMARY KEY,
  class_id    VARCHAR(50)  NOT NULL,
  teacher_id  VARCHAR(50)  NOT NULL,
  target_section VARCHAR(80) DEFAULT NULL,
  title       VARCHAR(200) NOT NULL,
  type        ENUM('file','link','video') DEFAULT 'file',
  url         VARCHAR(500) DEFAULT '',
  file_name   VARCHAR(200) DEFAULT NULL,
  file_data   LONGTEXT     DEFAULT NULL,   -- base64 for small files
  file_path   VARCHAR(500) DEFAULT NULL,   -- server path for large files
  mime_type   VARCHAR(100) DEFAULT NULL,
  description TEXT         DEFAULT NULL,
  created_at  DATETIME     DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE
);

-- ── ASSIGNMENTS ────────────────────────────────────────
CREATE TABLE IF NOT EXISTS assignments (
  id           VARCHAR(50)  PRIMARY KEY,
  class_id     VARCHAR(50)  NOT NULL,
  teacher_id   VARCHAR(50)  NOT NULL,
  target_section VARCHAR(80) DEFAULT NULL,
  title        VARCHAR(200) NOT NULL,
  type         ENUM('written','project','lab','oral') DEFAULT 'written',
  instructions TEXT         DEFAULT NULL,
  attach_url   VARCHAR(500) DEFAULT NULL,
  attach_file_name VARCHAR(200) DEFAULT NULL,
  attach_file_path VARCHAR(500) DEFAULT NULL,
  attach_mime  VARCHAR(100) DEFAULT NULL,
  points       INT          DEFAULT 0,
  due_date     DATE         DEFAULT NULL,
  due_time     TIME         DEFAULT NULL,
  created_at   DATETIME     DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE
);

-- ── SUBMISSIONS (student submits assignment) ────────────
CREATE TABLE IF NOT EXISTS submissions (
  id           INT          AUTO_INCREMENT PRIMARY KEY,
  assignment_id VARCHAR(50) NOT NULL,
  student_id   VARCHAR(50)  NOT NULL,
  class_id     VARCHAR(50)  NOT NULL,
  note         TEXT         DEFAULT NULL,
  link_url     VARCHAR(500) DEFAULT NULL,
  file_name    VARCHAR(200) DEFAULT NULL,
  file_data    LONGTEXT     DEFAULT NULL,
  file_path    VARCHAR(500) DEFAULT NULL,
  mime_type    VARCHAR(100) DEFAULT NULL,
  attachments_json LONGTEXT DEFAULT NULL,
  score        INT          DEFAULT NULL,
  submitted_at DATETIME     DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY unique_submission (assignment_id, student_id),
  FOREIGN KEY (assignment_id) REFERENCES assignments(id) ON DELETE CASCADE,
  FOREIGN KEY (student_id)    REFERENCES users(id) ON DELETE CASCADE
);

-- ── QUIZZES ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS quizzes (
  id           VARCHAR(50)  PRIMARY KEY,
  class_id     VARCHAR(50)  NOT NULL,
  teacher_id   VARCHAR(50)  NOT NULL,
  target_section VARCHAR(80) DEFAULT NULL,
  title        VARCHAR(200) NOT NULL,
  type         ENUM('quiz','exam','activity') DEFAULT 'quiz',
  instructions TEXT         DEFAULT NULL,
  time_limit   INT          DEFAULT 0,
  due_date     DATE         DEFAULT NULL,
  due_time     TIME         DEFAULT NULL,
  attempts     INT          DEFAULT 1,
  shuffle      TINYINT(1)   DEFAULT 0,
  reveal       ENUM('submit','due','never') DEFAULT 'submit',
  questions    LONGTEXT     NOT NULL,  -- JSON array
  total_points INT          DEFAULT 0,
  published    TINYINT(1)   DEFAULT 0,
  published_at DATETIME     DEFAULT NULL,
  created_at   DATETIME     DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE
);

-- ── QUIZ SCORES ────────────────────────────────────────
CREATE TABLE IF NOT EXISTS quiz_scores (
  id         INT          AUTO_INCREMENT PRIMARY KEY,
  quiz_id    VARCHAR(50)  NOT NULL,
  student_id VARCHAR(50)  NOT NULL,
  score      INT          NOT NULL DEFAULT 0,
  answers    LONGTEXT     DEFAULT NULL,  -- JSON
  taken_at   DATETIME     DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY unique_score (quiz_id, student_id),
  FOREIGN KEY (quiz_id)    REFERENCES quizzes(id) ON DELETE CASCADE,
  FOREIGN KEY (student_id) REFERENCES users(id)   ON DELETE CASCADE
);

-- ── QUIZ ACTIVITY LOG ──────────────────────────────────
CREATE TABLE IF NOT EXISTS quiz_logs (
  id          INT          AUTO_INCREMENT PRIMARY KEY,
  quiz_id     VARCHAR(50)  NOT NULL,
  student_id  VARCHAR(50)  NOT NULL,
  type        VARCHAR(30)  NOT NULL,   -- start, submit, tab-switch, abandon
  detail      TEXT         DEFAULT NULL,
  logged_at   DATETIME     DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (quiz_id) REFERENCES quizzes(id) ON DELETE CASCADE
);

-- ── RECORDS (daily attendance + grades) ────────────────
CREATE TABLE IF NOT EXISTS records (
  id           INT          AUTO_INCREMENT PRIMARY KEY,
  class_id     VARCHAR(50)  NOT NULL,
  student_id   VARCHAR(50)  NOT NULL,
  session_date DATE         NOT NULL,
  attendance   ENUM('Present','Absent','Late') DEFAULT 'Present',
  quiz_grade   DECIMAL(5,2) DEFAULT NULL,
  activity_grade DECIMAL(5,2) DEFAULT NULL,
  midterm_grade  DECIMAL(5,2) DEFAULT NULL,
  final_grade    DECIMAL(5,2) DEFAULT NULL,
  remarks      VARCHAR(300) DEFAULT NULL,
  updated_at   DATETIME     DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY unique_record (class_id, student_id, session_date),
  FOREIGN KEY (class_id)   REFERENCES classes(id) ON DELETE CASCADE,
  FOREIGN KEY (student_id) REFERENCES users(id)   ON DELETE CASCADE
);

-- ── CALENDAR EVENTS ────────────────────────────────────
CREATE TABLE IF NOT EXISTS events (
  id         VARCHAR(50)  PRIMARY KEY,
  user_id    VARCHAR(50)  NOT NULL,
  title      VARCHAR(200) NOT NULL,
  event_date DATE         NOT NULL,
  event_time TIME         DEFAULT NULL,
  notes      TEXT         DEFAULT NULL,
  alarm      INT          DEFAULT NULL,  -- minutes before
  color      VARCHAR(10)  DEFAULT '#7c3aed',
  created_at DATETIME     DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- ── NOTEBOOKS (student notes) ──────────────────────────
CREATE TABLE IF NOT EXISTS notebooks (
  id         INT          AUTO_INCREMENT PRIMARY KEY,
  student_id VARCHAR(50)  NOT NULL,
  title      VARCHAR(200) NOT NULL,
  content    LONGTEXT     DEFAULT NULL,
  color      VARCHAR(10)  DEFAULT '#7c3aed',
  updated_at DATETIME     DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_at DATETIME     DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE
);

-- ── ADMIN ANNOUNCEMENTS ────────────────────────────────
CREATE TABLE IF NOT EXISTS announcements (
  id             INT          AUTO_INCREMENT PRIMARY KEY,
  author         VARCHAR(120) NOT NULL,
  text           TEXT         NOT NULL,
  type           ENUM('portal','alert','info') DEFAULT 'portal',
  audience       VARCHAR(20)  NOT NULL DEFAULT 'everyone',
  college        VARCHAR(40)  NOT NULL DEFAULT '',
  program        VARCHAR(80)  NOT NULL DEFAULT '',
  year_level     VARCHAR(8)   NOT NULL DEFAULT '',
  section_letter VARCHAR(8)   NOT NULL DEFAULT '',
  created_at     DATETIME     DEFAULT CURRENT_TIMESTAMP
);

-- ── ORG MEMBERSHIPS ────────────────────────────────────
CREATE TABLE IF NOT EXISTS org_memberships (
  id         INT          AUTO_INCREMENT PRIMARY KEY,
  user_id    VARCHAR(50)  NOT NULL,
  org_id     VARCHAR(50)  NOT NULL,
  joined_at  DATETIME     DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY unique_membership (user_id, org_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- ── LEARNER SHEETS (attendance + assessment forms) ─────
CREATE TABLE IF NOT EXISTS learner_sheets (
  class_id   VARCHAR(50)  NOT NULL,
  student_id VARCHAR(50)  NOT NULL,
  kind       VARCHAR(20)  NOT NULL,
  payload    MEDIUMTEXT   NOT NULL,
  updated_at DATETIME     DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (class_id, student_id, kind)
);

-- ── LESSON PLANS (teacher instruction materials) ──────
CREATE TABLE IF NOT EXISTS lesson_plans (
  id          VARCHAR(50)  PRIMARY KEY,
  class_id    VARCHAR(50)  NOT NULL,
  teacher_id  VARCHAR(50)  NOT NULL,
  title       VARCHAR(160) NOT NULL,
  lesson_date DATE         DEFAULT NULL,
  plan        MEDIUMTEXT,
  created_at  DATETIME     DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS lesson_files (
  id         VARCHAR(50)  PRIMARY KEY,
  lesson_id  VARCHAR(50)  NOT NULL,
  file_name  VARCHAR(255) NOT NULL,
  file_path  VARCHAR(255) NOT NULL,
  mime_type  VARCHAR(120) DEFAULT '',
  created_at DATETIME     DEFAULT CURRENT_TIMESTAMP
);

-- ── CERTIFICATES OF REGISTRATION ───────────────────────
CREATE TABLE IF NOT EXISTS student_cors (
  id          INT          AUTO_INCREMENT PRIMARY KEY,
  student_id  VARCHAR(50)  NOT NULL,
  school_year VARCHAR(20)  NOT NULL,
  semester    VARCHAR(40)  NOT NULL,
  label       VARCHAR(80)  NOT NULL,
  payload     MEDIUMTEXT   NOT NULL,
  sent_by     VARCHAR(50)  NOT NULL,
  sent_at     DATETIME     DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_student_term (student_id, school_year, semester)
);

-- Admin changes to who is enrolled in a section for one academic year (dropped, shifted, newly enrolled).
-- Only differences from each student's profile placement are stored.
CREATE TABLE IF NOT EXISTS cor_roster_overrides (
  school_year    VARCHAR(20) NOT NULL,
  student_id     VARCHAR(50) NOT NULL,
  program        VARCHAR(40) NOT NULL,
  year_level     TINYINT     NOT NULL,
  section_letter CHAR(1)     NOT NULL,
  enrolled       TINYINT(1)  NOT NULL DEFAULT 1,
  updated_by     VARCHAR(50) NOT NULL,
  updated_at     DATETIME    DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (school_year, student_id, program, year_level, section_letter),
  KEY idx_cor_roster_section (school_year, program, year_level, section_letter)
);

-- ── DEFAULT ADMIN ACCOUNT ──────────────────────────────
INSERT IGNORE INTO users (id, password, role, name, section)
VALUES ('admin001', '$2y$10$YourHashedPasswordHere', 'admin', 'Portal Admin', 'Admin Office');
-- Note: Replace the password hash. Generate with: password_hash('CTUDBFOREVER', PASSWORD_DEFAULT)

-- ── STUDENT ROSTER ─────────────────────────────────────
-- Existing databases that already have users: prism_student_roster_migration.sql
CREATE TABLE IF NOT EXISTS student_roster (
  id_number VARCHAR(20) PRIMARY KEY,
  email VARCHAR(255) NOT NULL,
  first_name VARCHAR(80) NOT NULL,
  last_name VARCHAR(80) NOT NULL,
  course VARCHAR(80) NOT NULL,
  year_level VARCHAR(20) NOT NULL,
  college VARCHAR(40) NOT NULL DEFAULT '',
  section_letter VARCHAR(8) NOT NULL DEFAULT '',
  reg_code_hash VARCHAR(255) NOT NULL,
  expires_at DATETIME NOT NULL,
  claimed_at DATETIME DEFAULT NULL,
  claimed_by_user_id VARCHAR(50) DEFAULT NULL,
  created_by_admin_id VARCHAR(50) DEFAULT NULL,
  revoked_at DATETIME DEFAULT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_roster_email (email),
  KEY idx_roster_claimed (claimed_at),
  KEY idx_roster_expires (expires_at),
  CONSTRAINT fk_roster_claimed_by FOREIGN KEY (claimed_by_user_id) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_roster_created_by FOREIGN KEY (created_by_admin_id) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS teacher_roster (
  id VARCHAR(50) PRIMARY KEY,
  email VARCHAR(255) NOT NULL,
  first_name VARCHAR(80) NOT NULL,
  last_name VARCHAR(80) NOT NULL,
  college VARCHAR(40) NOT NULL,
  department VARCHAR(80) NOT NULL,
  subjects VARCHAR(500) NOT NULL,
  created_by_admin_id VARCHAR(50) DEFAULT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_teacher_roster_email (email),
  KEY idx_teacher_college (college, department),
  CONSTRAINT fk_teacher_roster_user FOREIGN KEY (id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_teacher_roster_created_by FOREIGN KEY (created_by_admin_id) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS registration_audit_log (
  id INT AUTO_INCREMENT PRIMARY KEY,
  admin_id VARCHAR(50) DEFAULT NULL,
  roster_id_number VARCHAR(20) NOT NULL,
  event_type VARCHAR(40) NOT NULL,
  ip_address VARCHAR(45) DEFAULT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  KEY idx_audit_roster (roster_id_number),
  KEY idx_audit_event (event_type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS email_verifications (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id VARCHAR(50) NOT NULL,
  token_hash CHAR(64) NOT NULL,
  expires_at DATETIME NOT NULL,
  used_at DATETIME DEFAULT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  KEY idx_verify_user (user_id),
  KEY idx_verify_hash (token_hash)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE users
  ADD CONSTRAINT fk_users_roster_id FOREIGN KEY (id_number) REFERENCES student_roster (id_number);

CREATE TABLE IF NOT EXISTS user_banners (
  user_id VARCHAR(50) NOT NULL,
  scope VARCHAR(80) NOT NULL,
  color VARCHAR(10) NOT NULL DEFAULT '',
  image MEDIUMTEXT NULL,
  PRIMARY KEY (user_id, scope)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_notebooks (
  user_id VARCHAR(50) NOT NULL PRIMARY KEY,
  payload MEDIUMTEXT NOT NULL,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE utf8mb4_unicode_ci;
