-- SecureAudit - esquema MariaDB (1.9 Usuarios y roles, 1.10 Casos STRIDE del DFD)
-- Se ejecuta al crear el volumen de la base de datos (docker-entrypoint-initdb.d).
SET NAMES utf8mb4;
CREATE DATABASE IF NOT EXISTS secureaudit CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE secureaudit;

CREATE TABLE IF NOT EXISTS users (                     -- 1.9 Usuarios y roles
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  username      VARCHAR(40)  NOT NULL UNIQUE,
  full_name     VARCHAR(120) NOT NULL,
  password_hash VARCHAR(100) NOT NULL,
  role          ENUM('analyst','auditor') NOT NULL DEFAULT 'analyst',
  active        TINYINT(1)   NOT NULL DEFAULT 1,
  token_version INT UNSIGNED NOT NULL DEFAULT 0,       -- invalida los JWT al cambiar la contraseña
  failed_logins INT UNSIGNED NOT NULL DEFAULT 0,
  locked_until  DATETIME NULL,
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS cases (                     -- 1.10 Casos STRIDE
  id               INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  title            VARCHAR(160) NOT NULL,
  stride           ENUM('S','T','R','I','D','E') NOT NULL,
  description      TEXT NOT NULL,
  language         ENUM('bash','python') NOT NULL DEFAULT 'bash',
  init_script      MEDIUMTEXT NOT NULL,   -- escenario vulnerable
  validation_input TEXT NOT NULL,         -- entradas (stdin) del script del analista
  expected_output  TEXT NOT NULL,         -- salida esperada
  sanitize_script  MEDIUMTEXT NOT NULL,   -- verificación de sanitización
  final_script     MEDIUMTEXT NOT NULL,   -- verificación del estado final
  timeout_seconds  SMALLINT UNSIGNED NOT NULL DEFAULT 10,
  published        TINYINT(1) NOT NULL DEFAULT 1,
  created_by       INT UNSIGNED NOT NULL,
  created_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (created_by) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS audit_log (                 -- Repudiación: usuario, operación, fecha y resultado
  id         BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id    INT UNSIGNED NULL,
  username   VARCHAR(40) NULL,
  action     VARCHAR(60) NOT NULL,
  entity     VARCHAR(40) NULL,
  entity_id  INT UNSIGNED NULL,
  outcome    ENUM('ok','denied','error') NOT NULL DEFAULT 'ok',
  ip         VARCHAR(45) NULL,
  detail     VARCHAR(500) NULL,
  prev_hash  CHAR(64) NOT NULL,           -- cadena de hashes: detecta alteraciones
  row_hash   CHAR(64) NOT NULL,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX idx_audit_user (user_id), INDEX idx_audit_action (action)
) ENGINE=InnoDB;
