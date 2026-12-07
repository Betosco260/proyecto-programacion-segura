'use strict';
const mysql = require('mysql2/promise');
const config = require('./config');

// Todas las consultas usan marcadores "?" (parametrizadas): mitigación de inyección SQL.
const pool = mysql.createPool({
  ...config.db,
  waitForConnections: true,
  connectionLimit: 10,
  charset: 'utf8mb4',
  multipleStatements: false,
});

async function query(sql, params = []) {
  const [rows] = await pool.execute(sql, params);
  return rows;
}

module.exports = { pool, query };
