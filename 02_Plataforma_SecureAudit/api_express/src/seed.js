'use strict';
// Siembra idempotente: usuarios iniciales y los dos escenarios STRIDE. Contraseñas desde variables de entorno.
const bcrypt = require('bcryptjs');
const { query, pool } = require('./lib/db');
const cases = require('../seed/cases');

async function ensureUser(username, fullName, role, password) {
  if (!password) throw new Error(`Falta contraseña para ${username}`);
  const rows = await query('SELECT id FROM users WHERE username = ?', [username]);
  if (rows.length) return rows[0].id;
  const r = await query('INSERT INTO users (username, full_name, password_hash, role) VALUES (?,?,?,?)',
    [username, fullName, await bcrypt.hash(password, 12), role]);
  console.log(`usuario creado: ${username} (${role})`);
  return r.insertId;
}

async function main() {
  const auditorId = await ensureUser('auditor', 'Auditor Líder', 'auditor', process.env.SEED_AUDITOR_PASSWORD);
  await ensureUser('analista1', 'Analista Uno', 'analyst', process.env.SEED_ANALYST_PASSWORD);
  await ensureUser('analista2', 'Analista Dos', 'analyst', process.env.SEED_ANALYST_PASSWORD);
  for (const c of cases) {
    if ((await query('SELECT id FROM cases WHERE title = ?', [c.title])).length) continue;
    await query(
      `INSERT INTO cases (title, stride, description, language, init_script, validation_input, expected_output,
         sanitize_script, final_script, timeout_seconds, published, created_by) VALUES (?,?,?,?,?,?,?,?,?,?,1,?)`,
      [c.title, c.stride, c.description, c.language, c.init_script, c.validation_input, c.expected_output,
        c.sanitize_script, c.final_script, c.timeout_seconds, auditorId]);
    console.log(`caso creado: ${c.title}`);
  }
  await pool.end();
}

main().catch((e) => { console.error(e); process.exit(1); });
