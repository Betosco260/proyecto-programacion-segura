'use strict';
const mysql = require('mysql2/promise');

class DuplicateUserError extends Error {}

// Repositorio de usuarios sobre MariaDB. Todas las consultas son parametrizadas (execute + ?).
function createMysqlRepo(dbCfg) {
  const pool = mysql.createPool({ ...dbCfg, waitForConnections: true, connectionLimit: 10, namedPlaceholders: false });
  const COLS = 'id, username, full_name, password_hash, role, active, token_version';

  return {
    async findByUsername(username) {
      const [rows] = await pool.execute(`SELECT ${COLS} FROM users WHERE username = ? LIMIT 1`, [username]);
      return rows[0] || null;
    },
    async findById(id) {
      const [rows] = await pool.execute(`SELECT ${COLS} FROM users WHERE id = ? LIMIT 1`, [id]);
      return rows[0] || null;
    },
    async create({ username, full_name: fullName, password_hash: hash, role }) {
      try {
        const [res] = await pool.execute(
          'INSERT INTO users (username, full_name, password_hash, role) VALUES (?, ?, ?, ?)',
          [username, fullName, hash, role]
        );
        return this.findById(res.insertId);
      } catch (err) {
        if (err.code === 'ER_DUP_ENTRY') throw new DuplicateUserError('usuario duplicado');
        throw err;
      }
    },
    // Subir token_version invalida los JWT emitidos antes del cambio de contraseña.
    async updatePassword(id, hash) {
      await pool.execute('UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?', [hash, id]);
      return this.findById(id);
    },
    pool,
    close: () => pool.end(),
  };
}

module.exports = { createMysqlRepo, DuplicateUserError };
