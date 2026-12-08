'use strict';
const crypto = require('node:crypto');
const { pool } = require('./db');

/**
 * Bitácora con cadena de hashes (Repudiación): cada fila incluye el hash de la anterior,
 * por lo que cualquier borrado o alteración rompe la cadena. El usuario de BD solo tiene INSERT/SELECT.
 */
function hashRow(prev, row) {
  const payload = JSON.stringify([prev, row.user_id ?? null, row.action, row.entity, row.entity_id, row.outcome, row.detail, new Date(row.created_at).toISOString()]);
  return crypto.createHash('sha256').update(payload).digest('hex');
}

/** Recorre toda la bitácora y recalcula la cadena; devuelve el primer registro alterado (si existe). */
async function verifyChain() {
  const [rows] = await pool.query('SELECT * FROM audit_log ORDER BY id');
  let prev = '0'.repeat(64);
  for (const row of rows) {
    if (row.prev_hash !== prev || hashRow(prev, row) !== row.row_hash) return { ok: false, total: rows.length, brokenAt: row.id };
    prev = row.row_hash;
  }
  return { ok: true, total: rows.length, brokenAt: null };
}

async function record({ user = null, action, entity = null, entityId = null, outcome = 'ok', ip = null, detail = null }) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [last] = await conn.execute('SELECT row_hash FROM audit_log ORDER BY id DESC LIMIT 1 FOR UPDATE');
    const prev = last.length ? last[0].row_hash : '0'.repeat(64);
    const safeDetail = detail ? String(detail).slice(0, 500) : null;
    const createdAt = new Date();
    const rowHash = hashRow(prev, { user_id: user?.id, action, entity, entity_id: entityId, outcome, detail: safeDetail, created_at: createdAt });
    await conn.execute(
      `INSERT INTO audit_log (user_id, username, action, entity, entity_id, outcome, ip, detail, prev_hash, row_hash, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      [user?.id ?? null, user?.username ?? null, action, entity, entityId, outcome, ip, safeDetail, prev, rowHash, createdAt],
    );
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    console.error('audit-log error:', err.message);
  } finally {
    conn.release();
  }
}

module.exports = { record, verifyChain };
