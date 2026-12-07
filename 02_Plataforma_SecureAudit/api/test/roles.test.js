'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { requireAuth, requireRole } = require('../src/middleware/auth');
const { start, config } = require('./helpers');

// Mini-app con una ruta solo de auditor y otra solo de analista, para probar la autorización.
async function withRoutes(fn) {
  const ctx = await start();
  const app = express();
  const auth = requireAuth({ repo: ctx.repo, config });
  app.get('/solo-auditor', auth, requireRole('auditor'), (req, res) => res.json({ ok: true, role: req.user.role }));
  app.get('/solo-analista', auth, requireRole('analyst'), (req, res) => res.json({ ok: true }));
  app.get('/ambos', auth, requireRole('analyst', 'auditor'), (req, res) => res.json({ ok: true }));
  const server = app.listen(0);
  const get = async (path, token) => {
    const r = await fetch(`http://127.0.0.1:${server.address().port}${path}`, { headers: token ? { authorization: `Bearer ${token}` } : {} });
    return { status: r.status, body: await r.json() };
  };
  try { await fn({ ...ctx, get }); } finally { server.close(); await ctx.close(); }
}

const login = async (call, username, password) => (await call('POST', '/auth/login', { username, password })).body.token;

test('sin token -> 401', () => withRoutes(async ({ get }) => {
  assert.equal((await get('/solo-auditor')).status, 401);
}));

test('token basura -> 401', () => withRoutes(async ({ get }) => {
  assert.equal((await get('/solo-auditor', 'abc.def.ghi')).status, 401);
}));

test('el auditor entra a su ruta y el analista recibe 403', () => withRoutes(async ({ get, call }) => {
  const aud = await login(call, 'auditor', 'Auditor-Pass-123');
  const ana = await login(call, 'analista', 'Analista-Pass-123');
  assert.equal((await get('/solo-auditor', aud)).status, 200);
  assert.equal((await get('/solo-auditor', ana)).status, 403);
  assert.equal((await get('/solo-analista', aud)).status, 403);
  assert.equal((await get('/solo-analista', ana)).status, 200);
  assert.equal((await get('/ambos', ana)).status, 200);
}));

test('el rol sale de la base de datos, no del token: si bajan al usuario de rol, el cambio aplica', () => withRoutes(async ({ get, call, repo }) => {
  const aud = await login(call, 'auditor', 'Auditor-Pass-123');
  repo._all().find((u) => u.username === 'auditor').role = 'analyst';
  assert.equal((await get('/solo-auditor', aud)).status, 403);
}));

test('un usuario desactivado pierde acceso aunque su token no haya vencido', () => withRoutes(async ({ get, call, repo }) => {
  const ana = await login(call, 'analista', 'Analista-Pass-123');
  repo._all().find((u) => u.username === 'analista').active = 0;
  assert.equal((await get('/ambos', ana)).status, 401);
}));
