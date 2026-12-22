SET NAMES utf8mb4;
CREATE DATABASE IF NOT EXISTS secureaudit CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE secureaudit;

CREATE TABLE IF NOT EXISTS users (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  username      VARCHAR(40)  NOT NULL UNIQUE,
  full_name     VARCHAR(120) NOT NULL,
  password_hash VARCHAR(100) NOT NULL,
  role          ENUM('analyst','auditor') NOT NULL DEFAULT 'analyst',
  active        TINYINT(1)   NOT NULL DEFAULT 1,
  token_version INT UNSIGNED NOT NULL DEFAULT 0,
  failed_logins INT UNSIGNED NOT NULL DEFAULT 0,
  locked_until  DATETIME NULL,
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS cases (
  id               INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  title            VARCHAR(160) NOT NULL,
  stride           ENUM('S','T','R','I','D','E') NOT NULL,
  description      TEXT NOT NULL,
  language         ENUM('bash','python') NOT NULL DEFAULT 'bash',
  init_script      MEDIUMTEXT NOT NULL,
  validation_input TEXT NOT NULL,
  expected_output  TEXT NOT NULL,
  sanitize_script  MEDIUMTEXT NOT NULL,
  final_script     MEDIUMTEXT NOT NULL,
  timeout_seconds  SMALLINT UNSIGNED NOT NULL DEFAULT 10,
  published        TINYINT(1) NOT NULL DEFAULT 1,
  created_by       INT UNSIGNED NOT NULL,
  created_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (created_by) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS audit_log (
  id         BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id    INT UNSIGNED NULL,
  username   VARCHAR(40) NULL,
  action     VARCHAR(60) NOT NULL,
  entity     VARCHAR(40) NULL,
  entity_id  INT UNSIGNED NULL,
  outcome    ENUM('ok','denied','error') NOT NULL DEFAULT 'ok',
  ip         VARCHAR(45) NULL,
  detail     VARCHAR(500) NULL,
  prev_hash  CHAR(64) NOT NULL,
  row_hash   CHAR(64) NOT NULL,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX idx_audit_user (user_id), INDEX idx_audit_action (action)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS files (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  owner_id      INT UNSIGNED NOT NULL,
  kind          ENUM('script','document') NOT NULL,
  original_name VARCHAR(255) NOT NULL,
  stored_name   CHAR(36)     NOT NULL UNIQUE,
  size_bytes    INT UNSIGNED NOT NULL,
  sha256        CHAR(64)     NOT NULL,
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (owner_id) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS submissions (
  id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  case_id         INT UNSIGNED NOT NULL,
  user_id         INT UNSIGNED NOT NULL,
  script_file_id  INT UNSIGNED NOT NULL,
  doc_file_id     INT UNSIGNED NULL,
  status          ENUM('queued','running','approved','failed') NOT NULL DEFAULT 'queued',
  failure_reason  VARCHAR(255) NULL,
  case_snapshot   JSON NOT NULL,
  static_findings JSON NULL,
  stages          JSON NULL,
  exit_code       INT NULL,
  duration_ms     INT UNSIGNED NULL,
  created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  started_at      DATETIME NULL,
  finished_at     DATETIME NULL,
  INDEX idx_submissions_user (user_id, created_at), INDEX idx_submissions_case (case_id), INDEX idx_submissions_status (status),
  FOREIGN KEY (case_id)        REFERENCES cases(id),
  FOREIGN KEY (user_id)        REFERENCES users(id),
  FOREIGN KEY (script_file_id) REFERENCES files(id),
  FOREIGN KEY (doc_file_id)    REFERENCES files(id)
) ENGINE=InnoDB;
