'use strict';
// Pruebas unitarias de Fernando: JWT, roles, login con bloqueo, registro, perfil y cambio de contraseña.
// No necesitan MariaDB: se sustituye pool.execute / pool.getConnection por una base en memoria.
process.env.JWT_SECRET = 'x'.repeat(40);
process.env.DB_USER = 'test';
process.env.DB_PASSWORD = 'test';
process.env.REDIS_PASSWORD = 'test';
process.env.BCRYPT_COST = '4';          // barato para que corran rápido
process.env.AUTH_RATE_MAX = '100000';   // sin límite por IP en estas pruebas

const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { pool } = require('../src/lib/db');
const config = require('../src/lib/config');
const { sign, authenticate, requireRole } = require('../src/lib/auth');
const app = require('../src/app');

// ---------- base de datos falsa (misma interfaz que mysql2) ----------
const db = { users: [], audit: [] };

function dup(msg) { const e = new Error(msg); e.code = 'ER_DUP_ENTRY'; return e; }

pool.execute = async (sql, params = []) => {
  const s = sql.replace(/\s+/g, ' ').trim();
  if (/^SELECT .* FROM users WHERE id = \?$/.test(s)) return [db.users.filter((u) => u.id === params[0]).map((u) => ({ ...u }))];
  if (/^SELECT .* FROM users WHERE username = \?$/.test(s)) return [db.users.filter((u) => u.username === params[0]).map((u) => ({ ...u }))];
  if (s.startsWith('INSERT INTO users')) {
    const [username, full_name, password_hash] = params;
    if (db.users.some((u) => u.username === username)) throw dup('Duplicate entry');
    const u = { id: db.users.length + 1, username, full_name, password_hash, role: 'analyst', active: 1, token_version: 0, failed_logins: 0, locked_until: null };
    db.users.push(u);
    return [{ insertId: u.id }];
  }
  if (s.startsWith('UPDATE users SET failed_logins = ?, locked_until = ? WHERE id = ?')) {
    const u = db.users.find((x) => x.id === params[2]); u.failed_logins = params[0]; u.locked_until = params[1]; return [{}];
  }
  if (s.startsWith('UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = ?')) {
    const u = db.users.find((x) => x.id === params[0]); u.failed_logins = 0; u.locked_until = null; return [{}];
  }
  if (s.startsWith('SELECT password_hash FROM users WHERE id = ?')) return [db.users.filter((u) => u.id === params[0]).map((u) => ({ password_hash: u.password_hash }))];
  if (s.startsWith('UPDATE users SET password_hash = ?')) {
    const u = db.users.find((x) => x.id === params[1]); u.password_hash = params[0]; u.token_version += 1; u.failed_logins = 0; u.locked_until = null; return [{}];
  }
  throw new Error(`SQL no soportado por la base falsa (¿cambió la consulta?): ${s}`);
};
pool.getConnection = async () => ({
  beginTransaction: async () => {}, commit: async () => {}, rollback: async () => {}, release: () => {},
  execute: async (sql, params = []) => {
    if (/SELECT row_hash FROM audit_log/.test(sql)) return [[]];
    if (/INSERT INTO audit_log/.test(sql)) {
      db.audit.push({ user_id: params[0], username: params[1], action: params[2], entity: params[3], outcome: params[5], ip: params[6], detail: params[7] });
      return [{}];
    }
    throw new Error(`SQL de auditoría no soportado: ${sql}`);
  },
});

const PASS = 'Contrasena-Larga-1';
function seed() {
  db.users = [
    { id: 1, username: 'auditor', full_name: 'Auditor Demo', password_hash: bcrypt.hashSync(PASS, 4), role: 'auditor', active: 1, token_version: 0, failed_logins: 0, locked_until: null },
    { id: 2, username: 'analista', full_name: 'Analista Demo', password_hash: bcrypt.hashSync(PASS, 4), role: 'analyst', active: 1, token_version: 0, failed_logins: 0, locked_until: null },
  ];
  db.audit = [];
}

// ---------- servidor HTTP real sobre la app de Rodrigo ----------
let server; let base;
test.before(async () => { server = app.listen(0); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => server.close());
test.beforeEach(seed);

async function call(method, path, body, token) {
  const res = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}
const login = (username, password) => call('POST', '/auth/login', { username, password });

// ---------- middleware: simulación de req/res ----------
function mockRes() {
  return { code: 200, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
}
const mockReq = (token) => ({ get: (h) => (h.toLowerCase() === 'authorization' ? token : undefined) });
async function runAuth(token) {
  const res = mockRes(); const req = mockReq(token); let nexted = false;
  await authenticate(req, res, () => { nexted = true; });
  return { res, req, nexted };
}
const claimsBase = { subject: '2', issuer: config.jwt.issuer, audience: config.jwt.audience };

// =============================== JWT ===============================
test('JWT: sign emite HS256 con sub, rol, emisor, audiencia y vencimiento', () => {
  const token = sign({ id: 2, username: 'analista', role: 'analyst' });
  const { header, payload } = jwt.decode(token, { complete: true });
  assert.equal(header.alg, 'HS256');
  assert.equal(payload.sub, '2');
  assert.equal(payload.role, 'analyst');
  assert.equal(payload.iss, config.jwt.issuer);
  assert.equal(payload.aud, config.jwt.audience);
  assert.ok(payload.exp > payload.iat);
});

test('JWT: un token válido pasa y deja req.user', async () => {
  const { nexted, req } = await runAuth(`Bearer ${sign(db.users[1])}`);
  assert.equal(nexted, true);
  assert.deepEqual(req.user, { id: 2, username: 'analista', role: 'analyst' });
});

test('JWT: sin cabecera, esquema distinto o token vacío -> 401', async () => {
  for (const h of [undefined, '', 'Bearer', 'Basic abc', `Token ${sign(db.users[1])}`]) {
    const { res, nexted } = await runAuth(h);
    assert.equal(res.code, 401, String(h)); assert.equal(nexted, false);
  }
});

test('JWT: token vencido, otro secreto, alg none, otro algoritmo, otra audiencia u otro emisor -> 401', async () => {
  const expired = jwt.sign({ role: 'analyst' }, config.jwt.secret, { algorithm: 'HS256', ...claimsBase, expiresIn: -10 });
  const otherSecret = jwt.sign({ role: 'analyst' }, 'otro-secreto-'.repeat(4), { algorithm: 'HS256', ...claimsBase });
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const none = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: '2', role: 'auditor', iss: config.jwt.issuer, aud: config.jwt.audience })}.`;
  const hs512 = jwt.sign({ role: 'analyst' }, config.jwt.secret, { algorithm: 'HS512', ...claimsBase });
  const badAud = jwt.sign({ role: 'analyst' }, config.jwt.secret, { algorithm: 'HS256', ...claimsBase, audience: 'otra-app' });
  const badIss = jwt.sign({ role: 'analyst' }, config.jwt.secret, { algorithm: 'HS256', ...claimsBase, issuer: 'otro' });
  for (const t of [expired, otherSecret, none, hs512, badAud, badIss, 'abc.def.ghi']) {
    const { res, nexted } = await runAuth(`Bearer ${t}`);
    assert.equal(res.code, 401); assert.equal(nexted, false);
  }
});

test('JWT: un payload alterado (rol cambiado) se rechaza por firma', async () => {
  const [h, , s] = sign(db.users[1]).split('.');
  const forged = Buffer.from(JSON.stringify({ sub: '1', role: 'auditor', iss: config.jwt.issuer, aud: config.jwt.audience })).toString('base64url');
  assert.equal((await runAuth(`Bearer ${h}.${forged}.${s}`)).res.code, 401);
});

test('JWT: usuario desactivado o inexistente -> 401 aunque el token sea válido', async () => {
  const token = sign(db.users[1]);
  db.users[1].active = 0;
  assert.equal((await runAuth(`Bearer ${token}`)).res.code, 401);
  assert.equal((await runAuth(`Bearer ${sign({ id: 99, username: 'x', role: 'auditor' })}`)).res.code, 401);
});

// ============================== Roles ==============================
test('Roles: el rol sale de la BD, no del token (token dice auditor, BD dice analista)', async () => {
  const token = sign({ id: 2, username: 'analista', role: 'auditor' }); // token mentiroso
  const { req } = await runAuth(`Bearer ${token}`);
  assert.equal(req.user.role, 'analyst');
});

test('Roles: requireRole deja pasar al rol permitido', async () => {
  let nexted = false;
  await requireRole('auditor')({ user: { id: 1, role: 'auditor' } }, mockRes(), () => { nexted = true; });
  assert.equal(nexted, true);
  nexted = false;
  await requireRole('analyst', 'auditor')({ user: { id: 2, role: 'analyst' } }, mockRes(), () => { nexted = true; });
  assert.equal(nexted, true);
});

test('Roles: requireRole niega con 403 y deja registro access.denied en la bitácora', async () => {
  const res = mockRes(); let nexted = false;
  const req = { user: { id: 2, username: 'analista', role: 'analyst' }, method: 'GET', originalUrl: '/console', ip: '1.2.3.4' };
  await requireRole('auditor')(req, res, () => { nexted = true; });
  assert.equal(res.code, 403); assert.equal(nexted, false);
  assert.equal(db.audit.length, 1);
  assert.deepEqual([db.audit[0].action, db.audit[0].outcome, db.audit[0].username], ['access.denied', 'denied', 'analista']);
});

// ============================== Login ==============================
test('Login: correcto -> token y usuario sin hash ni datos internos', async () => {
  const r = await login('analista', PASS);
  assert.equal(r.status, 200);
  assert.equal(typeof r.body.token, 'string');
  assert.deepEqual(Object.keys(r.body.user).sort(), ['full_name', 'id', 'role', 'username']);
  assert.ok(!JSON.stringify(r.body).includes('hash'));
  assert.equal(jwt.verify(r.body.token, config.jwt.secret, { algorithms: ['HS256'] }).sub, '2');
});

test('Login: no distingue mayúsculas en el usuario', async () => {
  assert.equal((await login('ANALISTA', PASS)).status, 200);
});

test('Login: contraseña incorrecta y usuario inexistente dan la misma respuesta', async () => {
  const bad = await login('analista', 'incorrecta-123');
  const ghost = await login('fantasma', 'incorrecta-123');
  assert.equal(bad.status, 401); assert.equal(ghost.status, 401);
  assert.deepEqual(bad.body, ghost.body);
});

test('Login: valida el cuerpo (vacío, sin campos, tipos raros) -> 400 sin tocar la BD', async () => {
  for (const body of [{}, { username: 'a' }, { password: 'x' }, { username: { $ne: '' }, password: { $ne: '' } }, { username: ['analista'], password: 'x' }, { username: 'a'.repeat(41), password: 'x' }]) {
    assert.equal((await call('POST', '/auth/login', body)).status, 400, JSON.stringify(body));
  }
});

test('Login: tras 5 fallos la cuenta se bloquea (429) y ni la contraseña buena entra', async () => {
  for (let i = 0; i < 4; i++) assert.equal((await login('analista', 'mala-contrasena')).status, 401);
  assert.equal(db.users[1].failed_logins, 4);
  assert.equal((await login('analista', 'mala-contrasena')).status, 401);   // 5.º fallo: se bloquea
  assert.ok(new Date(db.users[1].locked_until) > new Date());
  const locked = await login('analista', PASS);
  assert.equal(locked.status, 429);
  assert.equal(locked.body.token, undefined);
});

test('Login: pasado el bloqueo se puede entrar y los contadores se reinician', async () => {
  for (let i = 0; i < 5; i++) await login('analista', 'mala-contrasena');
  db.users[1].locked_until = new Date(Date.now() - 1000);   // el bloqueo ya venció
  const r = await login('analista', PASS);
  assert.equal(r.status, 200);
  assert.deepEqual([db.users[1].failed_logins, db.users[1].locked_until], [0, null]);
});

test('Login: un acierto reinicia el contador de fallos', async () => {
  await login('analista', 'mala'); await login('analista', 'mala');
  assert.equal(db.users[1].failed_logins, 2);
  assert.equal((await login('analista', PASS)).status, 200);
  assert.equal(db.users[1].failed_logins, 0);
});

test('Login: el bloqueo es por cuenta (otra cuenta sigue entrando)', async () => {
  for (let i = 0; i < 5; i++) await login('analista', 'mala-contrasena');
  assert.equal((await login('auditor', PASS)).status, 200);
});

test('Login: cuenta desactivada -> mismo 401 genérico', async () => {
  db.users[1].active = 0;
  const r = await login('analista', PASS);
  assert.equal(r.status, 401); assert.equal(r.body.error, 'Credenciales inválidas');
});

test('Login: deja bitácora (ok y denied) sin guardar contraseñas ni nombres tecleados', async () => {
  await login('analista', PASS);
  await login('analista', 'mala');
  await login('fantasma', 'secreto-que-no-debe-guardarse');
  assert.deepEqual(db.audit.map((a) => [a.action, a.outcome]), [['auth.login', 'ok'], ['auth.login', 'denied'], ['auth.login', 'denied']]);
  const dump = JSON.stringify(db.audit);
  assert.ok(!dump.includes('secreto-que-no-debe-guardarse')); assert.ok(!dump.includes('fantasma'));
});

// ============================= Registro =============================
const nuevo = { username: 'nuevo.user', full_name: 'Nuevo Usuario', password: 'Contra-Segura-1' };

test('Registro: crea un Analista y nunca respeta un rol enviado por el cliente', async () => {
  const r = await call('POST', '/auth/register', { ...nuevo, role: 'auditor', active: 0 });
  assert.equal(r.status, 201);
  assert.equal(r.body.user.role, 'analyst');
  assert.equal(db.users.at(-1).role, 'analyst');
  assert.equal((await login('nuevo.user', 'Contra-Segura-1')).status, 200);
});

test('Registro: guarda la contraseña con bcrypt y no la devuelve', async () => {
  const r = await call('POST', '/auth/register', nuevo);
  assert.match(db.users.at(-1).password_hash, /^\$2[aby]\$\d{2}\$/);
  assert.ok(!JSON.stringify(r.body).includes('Contra-Segura-1'));
});

test('Registro: valida usuario, nombre y contraseña', async () => {
  for (const bad of [
    { ...nuevo, username: 'ab' }, { ...nuevo, username: 'con espacio' }, { ...nuevo, username: 'a'.repeat(41) },
    { ...nuevo, full_name: 'x' }, { ...nuevo, password: 'corta' }, { ...nuevo, password: 'a'.repeat(73) },
    { ...nuevo, password: 12345678901 }, { username: 'solo' },
  ]) assert.equal((await call('POST', '/auth/register', bad)).status, 400, JSON.stringify(bad));
  assert.equal(db.users.length, 2);
});

test('Registro: usuario repetido -> 409 (incluso cambiando mayúsculas)', async () => {
  assert.equal((await call('POST', '/auth/register', { ...nuevo, username: 'Analista' })).status, 409);
});

test('Registro: deja bitácora', async () => {
  await call('POST', '/auth/register', nuevo);
  assert.equal(db.audit.at(-1).action, 'auth.register');
});

// ============================== Perfil ==============================
test('Perfil: GET /auth/me devuelve el usuario del token y exige token', async () => {
  const token = (await login('auditor', PASS)).body.token;
  const r = await call('GET', '/auth/me', undefined, token);
  assert.equal(r.status, 200); assert.equal(r.body.user.role, 'auditor');
  assert.equal((await call('GET', '/auth/me')).status, 401);
});

// ======================= Cambio de contraseña =======================
const cambio = { current_password: PASS, new_password: 'Nueva-Contra-456' };

test('Contraseña: exige token', async () => {
  assert.equal((await call('POST', '/auth/password', cambio)).status, 401);
});

test('Contraseña: la actual incorrecta -> 401 y no cambia nada', async () => {
  const token = (await login('analista', PASS)).body.token;
  const before = db.users[1].password_hash;
  assert.equal((await call('POST', '/auth/password', { ...cambio, current_password: 'equivocada-123' }, token)).status, 401);
  assert.equal(db.users[1].password_hash, before);
});

test('Contraseña: valida la nueva (corta, igual a la actual, demasiado larga)', async () => {
  const token = (await login('analista', PASS)).body.token;
  for (const bad of [{ ...cambio, new_password: 'corta' }, { ...cambio, new_password: PASS }, { ...cambio, new_password: 'a'.repeat(73) }, { current_password: PASS }]) {
    assert.equal((await call('POST', '/auth/password', bad, token)).status, 400, JSON.stringify(bad));
  }
});

test('Contraseña: correcto -> la vieja deja de servir, la nueva sirve y sube token_version', async () => {
  const token = (await login('analista', PASS)).body.token;
  const r = await call('POST', '/auth/password', { ...cambio, new_password_confirmation: 'Nueva-Contra-456' }, token);
  assert.equal(r.status, 200);
  assert.equal(db.users[1].token_version, 1);
  assert.equal((await login('analista', PASS)).status, 401);
  assert.equal((await login('analista', 'Nueva-Contra-456')).status, 200);
  assert.ok(db.audit.some((a) => a.action === 'auth.password' && a.outcome === 'ok'));
});

test('Rutas desconocidas dentro de /auth -> 404 en formato {error}', async () => {
  const r = await call('GET', '/auth/nada');
  assert.equal(r.status, 404); assert.ok(r.body.error);
});

// =====================================================================================
// Fase 4: pruebas de bitácora (cadena de hashes), roles, archivos privados y cola.
// =====================================================================================
const nodeFs = require('node:fs');
const nodeOs = require('node:os');
const nodePath = require('node:path');
const nodeCrypto = require('node:crypto');
const { spawn: spawnProc, spawnSync } = require('node:child_process');
const express = require('express');
const audit = require('../src/lib/audit');
const { createFileStore, checkFile, cleanName } = require('../src/lib/files');
const { createQueue, createWorker } = require('../src/lib/queue');

// ---------- bitácora: almacén en memoria con la misma interfaz que usa audit.js ----------
const GENESIS = '0'.repeat(64);
const chain = { rows: [], rollbacks: 0, sqls: [], failInsert: false };
const pruebaGetConnection = pool.getConnection;   // la base falsa de arriba
const pruebaQuery = pool.query;

function usarAlmacenDeBitacora() {
  chain.rows = []; chain.rollbacks = 0; chain.sqls = []; chain.failInsert = false;
  pool.getConnection = async () => ({
    beginTransaction: async () => {}, commit: async () => {}, release: () => {},
    rollback: async () => { chain.rollbacks += 1; },
    execute: async (sql, p = []) => {
      if (/SELECT row_hash FROM audit_log/.test(sql)) {
        const last = chain.rows[chain.rows.length - 1];
        return [last ? [{ row_hash: last.row_hash }] : []];
      }
      if (/INSERT INTO audit_log/.test(sql)) {
        if (chain.failInsert) throw new Error('base caída');
        chain.sqls.push({ sql, params: p });
        chain.rows.push({ id: chain.rows.length + 1, user_id: p[0], username: p[1], action: p[2], entity: p[3], entity_id: p[4], outcome: p[5], ip: p[6], detail: p[7], prev_hash: p[8], row_hash: p[9], created_at: p[10] });
        return [{}];
      }
      throw new Error(`SQL de bitácora no soportado: ${sql}`);
    },
  });
  pool.query = async (sql) => {
    if (/FROM audit_log ORDER BY id/.test(sql)) return [chain.rows.map((r) => ({ ...r }))];
    throw new Error(`consulta no soportada: ${sql}`);
  };
}
function restaurarBase() { pool.getConnection = pruebaGetConnection; pool.query = pruebaQuery; }

// Misma fórmula que audit.js, escrita aparte para comprobar la cadena sin usar su código.
const hashEsperado = (prev, r) => nodeCrypto.createHash('sha256').update(JSON.stringify(
  [prev, r.user_id ?? null, r.action, r.entity, r.entity_id, r.outcome, r.detail, new Date(r.created_at).toISOString()])).digest('hex');

async function conBitacora(fn) {
  usarAlmacenDeBitacora();
  try { await fn(); } finally { restaurarBase(); }
}
const evento = (n) => ({ user: { id: 2, username: 'analista' }, action: `prueba.${n}`, entity: 'case', entityId: n, outcome: 'ok', ip: '1.2.3.4', detail: `detalle ${n}` });

test('Bitácora: cada registro guarda el hash del anterior y el primero parte de ceros', () => conBitacora(async () => {
  await audit.record(evento(1)); await audit.record(evento(2)); await audit.record(evento(3));
  assert.equal(chain.rows.length, 3);
  assert.equal(chain.rows[0].prev_hash, GENESIS);
  assert.equal(chain.rows[1].prev_hash, chain.rows[0].row_hash);
  assert.equal(chain.rows[2].prev_hash, chain.rows[1].row_hash);
  for (const r of chain.rows) assert.equal(r.row_hash, hashEsperado(r.prev_hash, r));
}));

test('Bitácora: verifyChain da ok con la cadena intacta, también vacía', () => conBitacora(async () => {
  assert.deepEqual(await audit.verifyChain(), { ok: true, total: 0, brokenAt: null });
  for (let i = 1; i <= 4; i++) await audit.record(evento(i));
  assert.deepEqual(await audit.verifyChain(), { ok: true, total: 4, brokenAt: null });
}));

test('Bitácora: alterar cualquier campo de un registro rompe la cadena justo ahí', () => conBitacora(async () => {
  for (let i = 1; i <= 4; i++) await audit.record(evento(i));
  const cambios = [['outcome', 'denied'], ['detail', 'otra cosa'], ['action', 'otra.accion'], ['user_id', 99], ['entity_id', 77]];
  for (const [campo, valor] of cambios) {
    const copia = chain.rows[1][campo];
    chain.rows[1][campo] = valor;
    assert.deepEqual(await audit.verifyChain(), { ok: false, total: 4, brokenAt: 2 }, campo);
    chain.rows[1][campo] = copia;
  }
  assert.equal((await audit.verifyChain()).ok, true);
}));

test('Bitácora: borrar un registro intermedio o cambiar su hash rompe la cadena', () => conBitacora(async () => {
  for (let i = 1; i <= 4; i++) await audit.record(evento(i));
  const [quitado] = chain.rows.splice(1, 1);
  assert.equal(quitado.action, 'prueba.2');
  assert.deepEqual(await audit.verifyChain(), { ok: false, total: 3, brokenAt: 3 });
  chain.rows.splice(1, 0, quitado);
  chain.rows[2].row_hash = 'f'.repeat(64);
  assert.equal((await audit.verifyChain()).ok, false);
}));

test('Bitácora: el detalle se recorta a 500 caracteres y los datos viajan como parámetros', () => conBitacora(async () => {
  const ataque = "'; DROP TABLE audit_log; --";
  await audit.record({ ...evento(1), detail: ataque + 'x'.repeat(900) });
  assert.equal(chain.rows[0].detail.length, 500);
  assert.ok(!chain.sqls[0].sql.includes('DROP TABLE'), 'el SQL no debe contener datos del usuario');
  assert.ok(chain.sqls[0].params.includes(chain.rows[0].detail));
  assert.equal((await audit.verifyChain()).ok, true);
}));

test('Bitácora: si la base falla hace rollback y no tumba la solicitud', () => conBitacora(async () => {
  chain.failInsert = true;
  const antes = console.error; console.error = () => {};
  try { await audit.record(evento(1)); } finally { console.error = antes; }
  assert.equal(chain.rollbacks, 1);
  assert.equal(chain.rows.length, 0);
}));

// ---------- roles: middleware real de Rodrigo + mi servidor de prueba ----------
const rolesApp = express();
rolesApp.get('/solo-auditor', authenticate, requireRole('auditor'), (req, res) => res.json({ ok: true, role: req.user.role }));
rolesApp.get('/cualquier-rol', authenticate, requireRole('analyst', 'auditor'), (req, res) => res.json({ ok: true }));
let rolesServer; let rolesBase;
test.before(async () => { rolesServer = rolesApp.listen(0); rolesBase = `http://127.0.0.1:${rolesServer.address().port}`; });
test.after(() => rolesServer.close());
const pedir = async (ruta, token) => {
  const r = await fetch(rolesBase + ruta, { headers: token ? { authorization: `Bearer ${token}` } : {} });
  return { status: r.status, body: await r.json() };
};

test('Roles: ruta solo para auditor — auditor 200, analista 403 con registro, sin token 401', async () => {
  assert.equal((await pedir('/solo-auditor')).status, 401);
  assert.equal((await pedir('/solo-auditor', sign(db.users[0]))).status, 200);
  const r = await pedir('/solo-auditor', sign(db.users[1]));
  assert.equal(r.status, 403);
  assert.deepEqual(r.body, { error: 'Permisos insuficientes' });
  assert.deepEqual([db.audit.at(-1).action, db.audit.at(-1).outcome, db.audit.at(-1).username], ['access.denied', 'denied', 'analista']);
  assert.equal((await pedir('/cualquier-rol', sign(db.users[1]))).status, 200);
});

test('Roles: un analista que firma un token diciendo ser auditor sigue recibiendo 403', async () => {
  const mentiroso = sign({ id: 2, username: 'analista', role: 'auditor' });
  assert.equal(jwt.decode(mentiroso).role, 'auditor');
  assert.equal((await pedir('/solo-auditor', mentiroso)).status, 403);
});

test('Roles: bajar de rol surte efecto en la siguiente petición, con el mismo token', async () => {
  const token = sign(db.users[0]);
  assert.equal((await pedir('/solo-auditor', token)).status, 200);
  db.users[0].role = 'analyst';
  assert.equal((await pedir('/solo-auditor', token)).status, 403);
  db.users[0].active = 0;
  assert.equal((await pedir('/solo-auditor', token)).status, 401);
});

test('Roles: un rol desconocido, vacío o con otra capitalización nunca pasa', async () => {
  for (const role of ['admin', 'AUDITOR', 'Auditor', '', undefined, null]) {
    const res = mockRes(); let paso = false;
    await requireRole('auditor')({ user: { id: 9, username: 'x', role }, method: 'GET', originalUrl: '/x', ip: '1.1.1.1' }, res, () => { paso = true; });
    assert.equal(paso, false, String(role));
    assert.equal(res.code, 403);
  }
});

test('Roles: cambiar la contraseña invalida los tokens anteriores', { todo: 'Rodrigo: sign() debe incluir token_version y authenticate() compararlo con la BD' }, async () => {
  const viejo = (await login('analista', PASS)).body.token;
  assert.equal((await call('POST', '/auth/password', { current_password: PASS, new_password: 'Nueva-Contra-456', new_password_confirmation: 'Nueva-Contra-456' }, viejo)).status, 200);
  assert.equal((await call('GET', '/auth/me', undefined, viejo)).status, 401);
});

// ---------- archivos privados ----------
const LIM_ARCHIVOS = { scriptBytes: 100 * 1024, documentBytes: 2 * 1024 * 1024 };
const carpetaTemporal = () => nodeFs.mkdtempSync(nodePath.join(nodeOs.tmpdir(), 'sa-files-'));

test('Archivos: se guardan con UUID, permisos 0600, carpeta 0700 y sha256', async () => {
  const dir = nodePath.join(carpetaTemporal(), 'files');
  const store = createFileStore(dir);
  const { storedName, sha256, sizeBytes } = await store.save(Buffer.from('print(1)'));
  assert.match(storedName, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  assert.equal(sizeBytes, 8);
  assert.equal(sha256, nodeCrypto.createHash('sha256').update('print(1)').digest('hex'));
  assert.equal(nodeFs.statSync(nodePath.join(dir, storedName)).mode & 0o777, 0o600);
  assert.equal(nodeFs.statSync(dir).mode & 0o777, 0o700);
  assert.equal((await store.read(storedName)).toString(), 'print(1)');
  await store.remove(storedName);
  assert.equal(nodeFs.existsSync(nodePath.join(dir, storedName)), false);
});

test('Archivos: un nombre que no es UUID (path traversal) se rechaza y dos guardados nunca coinciden', async () => {
  const store = createFileStore(carpetaTemporal());
  for (const malo of ['../etc/passwd', '/etc/passwd', 'a', '', 'x'.repeat(36)]) await assert.rejects(() => store.read(malo), /inválido/);
  const a = await store.save(Buffer.from('a')); const b = await store.save(Buffer.from('a'));
  assert.notEqual(a.storedName, b.storedName);
});

test('Archivos: validación de scripts (extensión, vacío, tamaño, binario, UTF-8)', () => {
  const ok = { originalname: 'sol.py', buffer: Buffer.from('print(1)\n') };
  assert.equal(checkFile('script', ok, LIM_ARCHIVOS), null);
  assert.equal(checkFile('script', { ...ok, originalname: 'sol.sh', buffer: Buffer.from('echo hola\n') }, LIM_ARCHIVOS), null); // Bash también se acepta
  assert.match(checkFile('script', { ...ok, originalname: 'sol.exe' }, LIM_ARCHIVOS), /debe ser \.py, \.sh/);
  assert.match(checkFile('script', { ...ok, originalname: 'sol.py.exe' }, LIM_ARCHIVOS), /debe ser/);
  assert.match(checkFile('script', { ...ok, buffer: Buffer.alloc(0) }, LIM_ARCHIVOS), /vacío/);
  assert.match(checkFile('script', { ...ok, buffer: Buffer.alloc(100 * 1024 + 1, 97) }, LIM_ARCHIVOS), /máximo/);
  assert.match(checkFile('script', { ...ok, buffer: Buffer.from([0x7f, 0x45, 0x4c, 0x46, 0, 1]) }, LIM_ARCHIVOS), /no es texto/);
  assert.match(checkFile('script', { ...ok, buffer: Buffer.from([0xff, 0xfe, 0x41]) }, LIM_ARCHIVOS), /UTF-8/);
  assert.match(checkFile('script', { originalname: 'a.py' }, LIM_ARCHIVOS), /no es válido/);
});

test('Archivos: validación de documentos (firma PDF, texto, tamaño) y limpieza de nombres', () => {
  assert.equal(checkFile('document', { originalname: 'a.pdf', buffer: Buffer.from('%PDF-1.7\n...') }, LIM_ARCHIVOS), null);
  assert.match(checkFile('document', { originalname: 'a.pdf', buffer: Buffer.from('MZ....') }, LIM_ARCHIVOS), /PDF válido/);
  assert.equal(checkFile('document', { originalname: 'a.txt', buffer: Buffer.from('hola') }, LIM_ARCHIVOS), null);
  assert.equal(checkFile('document', { originalname: 'a.docx', buffer: Buffer.from([0x50, 0x4b, 0x03, 0x04, 0]) }, LIM_ARCHIVOS), null); // DOCX con firma de zip
  assert.match(checkFile('document', { originalname: 'a.docx', buffer: Buffer.from('no soy zip') }, LIM_ARCHIVOS), /DOCX válido/);
  assert.match(checkFile('document', { originalname: 'a.exe', buffer: Buffer.from('hola') }, LIM_ARCHIVOS), /debe ser/);
  assert.match(checkFile('document', { originalname: 'a.txt', buffer: Buffer.alloc(2 * 1024 * 1024 + 1, 97) }, LIM_ARCHIVOS), /máximo/);
  assert.match(checkFile('nada', { originalname: 'a.txt', buffer: Buffer.from('x') }, LIM_ARCHIVOS), /desconocido/);
  assert.equal(cleanName('../../etc/passwd'), 'passwd');
  assert.equal(cleanName('C:\\x\\sol.py'), 'sol.py');
  assert.equal(cleanName('a<b>.py'), 'a_b_.py');
  assert.equal(cleanName(''), 'archivo');
  assert.equal(cleanName('x'.repeat(300)).length, 120);
});

// ---------- cola BullMQ (necesita redis-server o valkey-server; si no hay, se omite) ----------
const servidorRedis = ['redis-server', 'valkey-server'].find((b) => spawnSync(b, ['--version']).status === 0);

test('Cola: no duplica intentos, limita por usuario y el worker respeta la concurrencia', { skip: !servidorRedis && 'no hay redis-server ni valkey-server instalado' }, async () => {
  const puerto = 20000 + Math.floor(Math.random() * 20000);
  const proceso = spawnProc(servidorRedis, ['--port', String(puerto), '--save', '', '--appendonly', 'no'], { stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 800));
  const conexion = { host: '127.0.0.1', port: puerto };
  const cola = createQueue({ redis: conexion, maxPendingPerUser: 3 });
  try {
    await cola.enqueue(1, 7); await cola.enqueue(1, 7);             // el duplicado no cuenta
    await cola.enqueue(2, 7); await cola.enqueue(3, 7);
    assert.equal(await cola.pendingCount(7), 3);
    await assert.rejects(() => cola.enqueue(4, 7), (e) => e.code === 'TOO_MANY_PENDING');
    await cola.enqueue(5, 8);                                       // otro usuario sigue pudiendo
    assert.equal(await cola.pendingCount(8), 1);

    let activos = 0; let maximo = 0; const hechos = [];
    const worker = createWorker(async (job) => {
      activos += 1; maximo = Math.max(maximo, activos);
      await new Promise((r) => setTimeout(r, 150));
      activos -= 1; hechos.push(job.data.submissionId);
    }, { redis: conexion, concurrency: 2, limiter: { max: 100, duration: 1000 } });
    await new Promise((resolve) => { const t = setInterval(() => { if (hechos.length >= 4) { clearInterval(t); resolve(); } }, 50); });
    await worker.close();
    assert.deepEqual(hechos.sort(), [1, 2, 3, 5]);
    assert.ok(maximo <= 2, `concurrencia ${maximo}`);
    assert.equal(await cola.pendingCount(7), 0);
    await cola.enqueue(6, 7);                                       // ya hay cupo otra vez
  } finally { await cola.close(); proceso.kill(); }
});
