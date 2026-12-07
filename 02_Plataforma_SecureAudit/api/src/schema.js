'use strict';

// Tablas de la base de datos. Son idempotentes: se pueden ejecutar varias veces sin romper nada.
const USERS_TABLE = `
CREATE TABLE IF NOT EXISTS users (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  username      VARCHAR(40)  NOT NULL UNIQUE,
  full_name     VARCHAR(120) NOT NULL,
  password_hash VARCHAR(100) NOT NULL,
  role          ENUM('analyst','auditor') NOT NULL DEFAULT 'analyst',
  active        TINYINT(1)   NOT NULL DEFAULT 1,
  token_version INT UNSIGNED NOT NULL DEFAULT 0,
  created_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`;

// Metadatos de cada archivo subido. El contenido vive en disco (volumen privado) con un nombre
// aleatorio (stored_name); el nombre original solo se guarda para mostrarlo y nunca se usa como ruta.
const FILES_TABLE = `
CREATE TABLE IF NOT EXISTS files (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  owner_id      INT UNSIGNED NOT NULL,
  kind          ENUM('script','document') NOT NULL,
  original_name VARCHAR(255) NOT NULL,
  stored_name   CHAR(36)     NOT NULL UNIQUE,
  size_bytes    INT UNSIGNED NOT NULL,
  sha256        CHAR(64)     NOT NULL,
  created_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_files_owner FOREIGN KEY (owner_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`;

// Un intento de solución de un Analista para un caso. case_id aún no tiene llave foránea porque la
// tabla de casos no existe en esta fase (se agrega cuando llegue).
const SUBMISSIONS_TABLE = `
CREATE TABLE IF NOT EXISTS submissions (
  id               INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  case_id          INT UNSIGNED NOT NULL,
  user_id          INT UNSIGNED NOT NULL,
  script_file_id   INT UNSIGNED NOT NULL,
  document_file_id INT UNSIGNED NULL,
  status           ENUM('queued','running','done','failed') NOT NULL DEFAULT 'queued',
  score            DECIMAL(5,2) NULL,
  report           TEXT NULL,
  created_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_submissions_user (user_id),
  INDEX idx_submissions_case (case_id),
  CONSTRAINT fk_sub_user   FOREIGN KEY (user_id) REFERENCES users(id),
  CONSTRAINT fk_sub_script FOREIGN KEY (script_file_id) REFERENCES files(id),
  CONSTRAINT fk_sub_doc    FOREIGN KEY (document_file_id) REFERENCES files(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`;

const TABLES = [USERS_TABLE, FILES_TABLE, SUBMISSIONS_TABLE];

module.exports = { USERS_TABLE, FILES_TABLE, SUBMISSIONS_TABLE, TABLES };
