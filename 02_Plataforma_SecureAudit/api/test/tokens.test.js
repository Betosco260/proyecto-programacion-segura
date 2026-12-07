'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { signToken, verifyToken } = require('../src/tokens');
const { config } = require('./helpers');

const user = { id: 7, role: 'analyst', token_version: 2 };
const cfg = config.jwt;

test('un token firmado se verifica y trae sub, rol y versión', () => {
  const p = verifyToken(signToken(user, cfg), cfg);
  assert.equal(p.sub, '7');
  assert.equal(p.role, 'analyst');
  assert.equal(p.tv, 2);
  assert.equal(p.iss, cfg.issuer);
  assert.equal(p.aud, cfg.audience);
});

test('un token vencido se rechaza', () => {
  const old = jwt.sign({ role: 'analyst', tv: 0 }, cfg.secret, { algorithm: 'HS256', subject: '7', expiresIn: -10, issuer: cfg.issuer, audience: cfg.audience });
  assert.throws(() => verifyToken(old, cfg), /expired/);
});

test('un token firmado con otro secreto se rechaza', () => {
  const forged = jwt.sign({ role: 'auditor' }, 'otro-secreto-'.repeat(4), { algorithm: 'HS256', subject: '7', issuer: cfg.issuer, audience: cfg.audience });
  assert.throws(() => verifyToken(forged, cfg), /signature/);
});

test('un token con alg "none" se rechaza', () => {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const none = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: '7', role: 'auditor', iss: cfg.issuer, aud: cfg.audience })}.`;
  assert.throws(() => verifyToken(none, cfg));
});

test('un token con otro algoritmo (HS512) se rechaza', () => {
  const t = jwt.sign({ role: 'analyst' }, cfg.secret, { algorithm: 'HS512', subject: '7', issuer: cfg.issuer, audience: cfg.audience });
  assert.throws(() => verifyToken(t, cfg), /invalid algorithm/);
});

test('un token con otra audiencia o emisor se rechaza', () => {
  const badAud = jwt.sign({ role: 'analyst' }, cfg.secret, { algorithm: 'HS256', subject: '7', issuer: cfg.issuer, audience: 'otra-app' });
  const badIss = jwt.sign({ role: 'analyst' }, cfg.secret, { algorithm: 'HS256', subject: '7', issuer: 'otro', audience: cfg.audience });
  assert.throws(() => verifyToken(badAud, cfg), /audience/);
  assert.throws(() => verifyToken(badIss, cfg), /issuer/);
});

test('un token alterado (payload cambiado) se rechaza', () => {
  const [h, , s] = signToken(user, cfg).split('.');
  const payload = Buffer.from(JSON.stringify({ sub: '7', role: 'auditor', iss: cfg.issuer, aud: cfg.audience })).toString('base64url');
  assert.throws(() => verifyToken(`${h}.${payload}.${s}`, cfg), /signature/);
});
