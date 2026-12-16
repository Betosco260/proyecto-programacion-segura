'use strict';
// Pruebas de /audit (lista y verificación de la bitácora). Sin MariaDB: base falsa en memoria.
process.env.JWT_SECRET = 'x'.repeat(40);
process.env.DB_USER = 'test';
process.env.DB_PASSWORD = 'test';
process.env.REDIS_PASSWORD = 'test';

const test = require('node:test');
const assert = require('node:assert/strict');
const { pool } = require('../src/lib/db');
const { sign } = require('../src/lib/auth');
const app = require('../src/app');

const users = [
  { id: 1, username: 'auditor', role: 'auditor', active: 1 },
  { id: 2, username: 'analista', role: 'analyst', active: 1 },
];
let rows = []; let lastSql = null; let lastParams = null;

pool.execute = async (sql, params = []) => {
  const s = sql.replace(/\s+/g, ' ').trim();
  if (/^SELECT id, username, role, active FROM users WHERE id = \?$/.test(s)) return [users.filter((u) => u.id === params[0])];
  if (/FROM audit_log/.test(s) && /^SELECT id, created_at/.test(s)) {
    lastSql = s; lastParams = params;
    let out = [...rows].sort((a, b) => b.id - a.id);
    let i = 0;
    if (/id < \?/.test(s)) { const v = params[i++]; out = out.filter((r) => r.id < v); }
    if (/outcome = \?/.test(s)) { const v = params[i++]; out = out.filter((r) => r.outcome === v); }
    const lim = Number(/LIMIT (\d+)$/.exec(s)[1]);
    return [out.slice(0, lim).map((r) => ({ id: r.id, created_at: r.created_at, username: r.username, action: r.action, entity: r.entity, entity_id: r.entity_id, outcome: r.outcome, ip: r.ip, detail: r.detail, hash_corto: r.row_hash.slice(0, 12) }))];
  }
  throw new Error(`SQL no soportado: ${s}`);
};
// Bitácora real encadenada (usa audit.js de verdad: record escribe, verifyChain lee).
pool.getConnection = async () => ({
  beginTransaction: async () => {}, commit: async () => {}, rollback: async () => {}, release: () => {},
  execute: async (sql, p = []) => {
    if (/SELECT row_hash FROM audit_log/.test(sql)) return [rows.length ? [{ row_hash: rows[rows.length - 1].row_hash }] : []];
    if (/INSERT INTO audit_log/.test(sql)) {
      rows.push({ id: rows.length + 1, user_id: p[0], username: p[1], action: p[2], entity: p[3], entity_id: p[4], outcome: p[5], ip: p[6], detail: p[7], prev_hash: p[8], row_hash: p[9], created_at: p[10] });
      return [{}];
    }
    throw new Error(`SQL no soportado: ${sql}`);
  },
});
pool.query = async (sql) => {
  if (/FROM audit_log ORDER BY id/.test(sql)) return [rows.map((r) => ({ ...r }))];
  throw new Error(`consulta no soportada: ${sql}`);
};

const audit = require('../src/lib/audit');
let server; let base;
test.before(() => { server = app.listen(0); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => server.close());
test.beforeEach(async () => {
  rows = []; lastSql = null; lastParams = null;
  for (let i = 1; i <= 5; i++) await audit.record({ user: users[1], action: `prueba.${i}`, outcome: i % 2 ? 'ok' : 'denied', detail: `d${i}` });
});

const tokAud = () => sign(users[0]); const tokAna = () => sign(users[1]);
async function call(method, path, token) {
  const r = await fetch(base + path, { method, headers: token ? { authorization: `Bearer ${token}` } : {} });
  return { status: r.status, body: await r.json() };
}

test('Bitácora API: sin token 401 y el analista 403 (con registro access.denied)', async () => {
  assert.equal((await call('GET', '/audit')).status, 401);
  assert.equal((await call('POST', '/audit/verify')).status, 401);
  const antes = rows.length;
  assert.equal((await call('GET', '/audit', tokAna())).status, 403);
  assert.equal((await call('POST', '/audit/verify', tokAna())).status, 403);
  assert.equal(rows.length, antes + 2);
  assert.equal(rows.at(-1).action, 'access.denied');
});

test('Bitácora API: el auditor lista de la más nueva a la más vieja, sin hashes completos', async () => {
  const r = await call('GET', '/audit', tokAud());
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.rows.map((x) => x.id), [5, 4, 3, 2, 1]);
  assert.equal(r.body.next_before, null);
  assert.equal(r.body.rows[0].hash_corto.length, 12);
  assert.ok(!('row_hash' in r.body.rows[0]) && !('prev_hash' in r.body.rows[0]));
});

test('Bitácora API: paginación con limit y before', async () => {
  const p1 = await call('GET', '/audit?limit=2', tokAud());
  assert.deepEqual(p1.body.rows.map((x) => x.id), [5, 4]);
  assert.equal(p1.body.next_before, 4);
  const p2 = await call('GET', `/audit?limit=2&before=${p1.body.next_before}`, tokAud());
  assert.deepEqual(p2.body.rows.map((x) => x.id), [3, 2]);
});

test('Bitácora API: filtro por resultado', async () => {
  const r = await call('GET', '/audit?outcome=denied', tokAud());
  assert.deepEqual(r.body.rows.map((x) => x.outcome), ['denied', 'denied']);
});

test('Bitácora API: parámetros raros o inyección -> 400 y nunca llegan al SQL', async () => {
  for (const q of ['limit=0', 'limit=201', 'limit=abc', 'before=0', 'before=1%20OR%201%3D1', 'outcome=ok%27%3B%20DROP', 'limit=5;DROP', 'otro=1']) {
    lastSql = null;
    assert.equal((await call('GET', `/audit?${q}`, tokAud())).status, 400, q);
    assert.equal(lastSql, null, `${q} no debe consultar la BD`);
  }
});

test('Bitácora API: la consulta solo parametriza before/outcome y el límite es un entero', async () => {
  await call('GET', '/audit?limit=7&before=4&outcome=ok', tokAud());
  assert.match(lastSql, /id < \? AND outcome = \? ORDER BY id DESC LIMIT 7$/);
  assert.deepEqual(lastParams, [4, 'ok']);
});

test('Bitácora API: verify da ok, y la propia verificación queda registrada', async () => {
  const r = await call('POST', '/audit/verify', tokAud());
  assert.deepEqual(r.body, { ok: true, total: 5, brokenAt: null });
  assert.equal(rows.at(-1).action, 'audit.verify');
  assert.match(rows.at(-1).detail, /íntegra \(5 registros\)/);
});

test('Bitácora API: verify detecta un registro alterado y dice cuál', async () => {
  rows[2].detail = 'alterado a mano';
  const r = await call('POST', '/audit/verify', tokAud());
  assert.deepEqual(r.body, { ok: false, total: 5, brokenAt: 3 });
  assert.match(rows.at(-1).detail, /rota en el registro 3/);
});
