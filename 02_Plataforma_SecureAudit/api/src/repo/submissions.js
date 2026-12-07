'use strict';

// Repositorio de archivos e intentos. Dos implementaciones con la misma interfaz:
// MariaDB (producción) y memoria (pruebas).
const parseReport = (row) => {
  if (!row) return null;
  let report = null;
  if (row.report) { try { report = JSON.parse(row.report); } catch { report = null; } }
  return { ...row, report, score: row.score === null || row.score === undefined ? null : Number(row.score) };
};

function createMysqlSubmissions(pool) {
  const SELECT = `SELECT s.id, s.case_id, s.user_id, u.username, s.script_file_id, s.document_file_id,
                         s.status, s.score, s.report, s.created_at, s.updated_at
                    FROM submissions s JOIN users u ON u.id = s.user_id`;
  return {
    // Guarda archivos e intento en una sola transacción: o queda todo o no queda nada.
    async create({ userId, caseId, script, document }) {
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        const addFile = async (kind, f) => {
          const [r] = await conn.execute(
            'INSERT INTO files (owner_id, kind, original_name, stored_name, size_bytes, sha256) VALUES (?, ?, ?, ?, ?, ?)',
            [userId, kind, f.originalName, f.storedName, f.size, f.sha256]);
          return r.insertId;
        };
        const scriptId = await addFile('script', script);
        const docId = document ? await addFile('document', document) : null;
        const [r] = await conn.execute(
          'INSERT INTO submissions (case_id, user_id, script_file_id, document_file_id) VALUES (?, ?, ?, ?)',
          [caseId, userId, scriptId, docId]);
        await conn.commit();
        return this.get(r.insertId);
      } catch (err) {
        await conn.rollback();
        throw err;
      } finally {
        conn.release();
      }
    },
    async get(id) {
      const [rows] = await pool.execute(`${SELECT} WHERE s.id = ? LIMIT 1`, [id]);
      return parseReport(rows[0]);
    },
    async list({ userId = null } = {}) {
      const [rows] = userId === null
        ? await pool.execute(`${SELECT} ORDER BY s.id DESC LIMIT 200`)
        : await pool.execute(`${SELECT} WHERE s.user_id = ? ORDER BY s.id DESC LIMIT 200`, [userId]);
      return rows.map(parseReport);
    },
    async getFile(id) {
      const [rows] = await pool.execute(
        'SELECT id, owner_id, kind, original_name, stored_name, size_bytes, sha256 FROM files WHERE id = ? LIMIT 1', [id]);
      return rows[0] || null;
    },
    async setResult(id, { status, score = null, report = null }) {
      await pool.execute('UPDATE submissions SET status = ?, score = ?, report = ? WHERE id = ?',
        [status, score, report === null ? null : JSON.stringify(report), id]);
      return this.get(id);
    },
    async setStatus(id, status) {
      await pool.execute('UPDATE submissions SET status = ? WHERE id = ?', [status, id]);
    },
  };
}

function createMemorySubmissions(users = () => []) {
  const files = [];
  const subs = [];
  const view = (s) => {
    const u = users().find((x) => x.id === s.user_id);
    return { ...s, username: u ? u.username : null, report: s.report ? JSON.parse(s.report) : null };
  };
  return {
    async create({ userId, caseId, script, document }) {
      const addFile = (kind, f) => {
        const row = { id: files.length + 1, owner_id: userId, kind, original_name: f.originalName, stored_name: f.storedName, size_bytes: f.size, sha256: f.sha256 };
        files.push(row);
        return row.id;
      };
      const scriptId = addFile('script', script);
      const docId = document ? addFile('document', document) : null;
      const row = { id: subs.length + 1, case_id: caseId, user_id: userId, script_file_id: scriptId, document_file_id: docId, status: 'queued', score: null, report: null, created_at: new Date(), updated_at: new Date() };
      subs.push(row);
      return view(row);
    },
    async get(id) { const s = subs.find((x) => x.id === Number(id)); return s ? view(s) : null; },
    async list({ userId = null } = {}) { return subs.filter((s) => userId === null || s.user_id === userId).map(view).reverse(); },
    async getFile(id) { return files.find((f) => f.id === Number(id)) || null; },
    async setResult(id, { status, score = null, report = null }) {
      const s = subs.find((x) => x.id === Number(id));
      Object.assign(s, { status, score, report: report === null ? null : JSON.stringify(report) });
      return view(s);
    },
    async setStatus(id, status) { subs.find((x) => x.id === Number(id)).status = status; },
    _files: files,
    _subs: subs,
  };
}

module.exports = { createMysqlSubmissions, createMemorySubmissions };
