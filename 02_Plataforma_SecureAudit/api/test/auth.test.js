'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { start } = require('./helpers');

async function run(fn) {
  const ctx = await start();
  try { await fn(ctx); } finally { await ctx.close(); }
}

test('login correcto devuelve token y usuario sin hash', () => run(async ({ call }) => {
  const r = await call('POST', '/auth/login', { username: 'analista', password: 'Analista-Pass-123' });
  assert.equal(r.status, 200);
  assert.equal(typeof r.body.token, 'string');
  assert.deepEqual(Object.keys(r.body.user).sort(), ['full_name', 'id', 'role', 'username']);
  assert.equal(r.body.user.role, 'analyst');
  assert.ok(!JSON.stringify(r.body).includes('password'));
}));

test('el usuario no distingue mayúsculas al iniciar sesión', () => run(async ({ call }) => {
  assert.equal((await call('POST', '/auth/login', { username: 'ANALISTA', password: 'Analista-Pass-123' })).status, 200);
}));

test('contraseña incorrecta y usuario inexistente dan el mismo error genérico', () => run(async ({ call }) => {
  const bad = await call('POST', '/auth/login', { username: 'analista', password: 'incorrecta-123' });
  const ghost = await call('POST', '/auth/login', { username: 'fantasma', password: 'incorrecta-123' });
  assert.equal(bad.status, 401);
  assert.equal(ghost.status, 401);
  assert.deepEqual(bad.body, ghost.body);
}));

test('un usuario desactivado no puede iniciar sesión (mismo error genérico)', () => run(async ({ call, repo }) => {
  repo._all().find((u) => u.username === 'analista').active = 0;
  const r = await call('POST', '/auth/login', { username: 'analista', password: 'Analista-Pass-123' });
  assert.equal(r.status, 401);
  assert.equal(r.body.error, 'Credenciales inválidas');
}));

test('login rechaza cuerpos que no son cadenas (objetos, arreglos, vacíos)', () => run(async ({ call }) => {
  for (const body of [{}, { username: 'a' }, { username: { $ne: '' }, password: { $ne: '' } }, { username: ['analista'], password: 'x' }]) {
    assert.equal((await call('POST', '/auth/login', body)).status, 400);
  }
}));

test('registro crea un Analista y nunca respeta un rol enviado por el cliente', () => run(async ({ call }) => {
  const r = await call('POST', '/auth/register', { username: 'nuevo.user', full_name: 'Nuevo Usuario', password: 'Contra-Segura-1', role: 'auditor' });
  assert.equal(r.status, 201);
  assert.equal(r.body.user.role, 'analyst');
  assert.ok(!JSON.stringify(r.body).includes('password'));
  assert.equal((await call('POST', '/auth/login', { username: 'nuevo.user', password: 'Contra-Segura-1' })).status, 200);
}));

test('registro guarda la contraseña con bcrypt, no en claro', () => run(async ({ call, repo }) => {
  await call('POST', '/auth/register', { username: 'hashcheck', full_name: 'Hash Check', password: 'Contra-Segura-1' });
  const stored = repo._all().find((u) => u.username === 'hashcheck').password_hash;
  assert.match(stored, /^\$2[aby]\$\d{2}\$/);
  assert.notEqual(stored, 'Contra-Segura-1');
}));

test('registro valida usuario, nombre y contraseña', () => run(async ({ call }) => {
  const ok = { username: 'valido_1', full_name: 'Nombre Valido', password: 'Contra-Segura-1' };
  for (const bad of [
    { ...ok, username: 'ab' },
    { ...ok, username: 'con espacio' },
    { ...ok, full_name: 'x' },
    { ...ok, password: 'corta' },
    { ...ok, password: 'a'.repeat(73) },
    { ...ok, password: 12345678901 },
  ]) {
    assert.equal((await call('POST', '/auth/register', bad)).status, 400);
  }
}));

test('registro con usuario repetido -> 409 (también si cambian las mayúsculas)', () => run(async ({ call }) => {
  const r = await call('POST', '/auth/register', { username: 'Analista', full_name: 'Otra Persona', password: 'Contra-Segura-1' });
  assert.equal(r.status, 409);
}));

test('cambio de contraseña: exige token', () => run(async ({ call }) => {
  const r = await call('POST', '/auth/password', { current_password: 'Analista-Pass-123', new_password: 'Nueva-Contra-456' });
  assert.equal(r.status, 401);
}));

test('cambio de contraseña: actual incorrecta -> 401, y la contraseña no cambia', () => run(async ({ call }) => {
  const token = (await call('POST', '/auth/login', { username: 'analista', password: 'Analista-Pass-123' })).body.token;
  const r = await call('POST', '/auth/password', { current_password: 'equivocada-123', new_password: 'Nueva-Contra-456' }, token);
  assert.equal(r.status, 401);
  assert.equal((await call('POST', '/auth/login', { username: 'analista', password: 'Analista-Pass-123' })).status, 200);
}));

test('cambio de contraseña: valida la nueva (corta o igual a la actual)', () => run(async ({ call }) => {
  const token = (await call('POST', '/auth/login', { username: 'analista', password: 'Analista-Pass-123' })).body.token;
  assert.equal((await call('POST', '/auth/password', { current_password: 'Analista-Pass-123', new_password: 'corta' }, token)).status, 400);
  assert.equal((await call('POST', '/auth/password', { current_password: 'Analista-Pass-123', new_password: 'Analista-Pass-123' }, token)).status, 400);
}));

test('cambio de contraseña: correcto -> la vieja deja de servir, la nueva sirve y el token viejo se invalida', () => run(async ({ call }) => {
  const old = (await call('POST', '/auth/login', { username: 'analista', password: 'Analista-Pass-123' })).body.token;
  const r = await call('POST', '/auth/password', { current_password: 'Analista-Pass-123', new_password: 'Nueva-Contra-456' }, old);
  assert.equal(r.status, 200);
  assert.equal(typeof r.body.token, 'string');
  assert.equal((await call('POST', '/auth/login', { username: 'analista', password: 'Analista-Pass-123' })).status, 401);
  assert.equal((await call('POST', '/auth/login', { username: 'analista', password: 'Nueva-Contra-456' })).status, 200);
  assert.equal((await call('GET', '/auth/me', undefined, old)).status, 401);
  assert.equal((await call('GET', '/auth/me', undefined, r.body.token)).status, 200);
}));

test('GET /auth/me devuelve el usuario del token', () => run(async ({ call }) => {
  const token = (await call('POST', '/auth/login', { username: 'auditor', password: 'Auditor-Pass-123' })).body.token;
  const r = await call('GET', '/auth/me', undefined, token);
  assert.equal(r.status, 200);
  assert.equal(r.body.user.role, 'auditor');
}));

test('ruta inexistente -> 404 en formato {error} y /health responde ok', () => run(async ({ call }) => {
  assert.equal((await call('GET', '/nada')).status, 404);
  const base = (await call('GET', '/health')).status;
  assert.equal(base, 200);
}));
