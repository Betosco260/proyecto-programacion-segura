'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { hashPassword } = require('../src/passwords');
const { start } = require('./helpers');

async function run(fn) {
  const otro = { username: 'otro', full_name: 'Otro Analista', password_hash: await hashPassword('Otro-Pass-12345', 4), role: 'analyst' };
  const ctx = await start([otro], { files: true });
  const login = async (u, p) => (await ctx.call('POST', '/auth/login', { username: u, password: p })).body.token;
  try {
    await fn({ ...ctx, ana: await login('analista', 'Analista-Pass-123'), aud: await login('auditor', 'Auditor-Pass-123'), otro: await login('otro', 'Otro-Pass-12345') });
  } finally { await ctx.close(); }
}

const SCRIPT = ['script', 'print("hola")\n', 'solucion.py'];
const PDF = ['document', '%PDF-1.4 contenido', 'informe.pdf'];

test('el analista envía script + documento: 202, queda en cola y los archivos se guardan con nombre aleatorio', () => run(async (c) => {
  const r = await c.upload('/submissions/cases/3', c.ana, [SCRIPT, PDF]);
  assert.equal(r.status, 202);
  assert.equal(r.body.submission.status, 'queued');
  assert.equal(r.body.submission.case_id, 3);
  assert.equal(r.body.submission.has_document, true);
  assert.deepEqual(c.enqueued, [r.body.submission.id]);
  const files = fs.readdirSync(c.dir);
  assert.equal(files.length, 2);
  for (const f of files) {
    assert.match(f, /^[0-9a-f-]{36}$/);                       // nunca el nombre original
    assert.equal(fs.statSync(path.join(c.dir, f)).mode & 0o777, 0o600);
  }
  assert.equal(c.submissions._files[0].sha256.length, 64);
}));

test('el documento es opcional', () => run(async (c) => {
  const r = await c.upload('/submissions/cases/1', c.ana, [SCRIPT]);
  assert.equal(r.status, 202);
  assert.equal(r.body.submission.has_document, false);
}));

test('sin token -> 401; el auditor no puede enviar -> 403', () => run(async (c) => {
  assert.equal((await c.upload('/submissions/cases/1', null, [SCRIPT])).status, 401);
  assert.equal((await c.upload('/submissions/cases/1', c.aud, [SCRIPT])).status, 403);
  assert.equal(c.enqueued.length, 0);
}));

test('caso inválido, falta el script, extensión mala, vacío, binario y PDF falso se rechazan sin guardar nada', () => run(async (c) => {
  const bad = async (caseId, parts) => (await c.upload(`/submissions/cases/${caseId}`, c.ana, parts)).status;
  assert.equal(await bad('abc', [SCRIPT]), 400);
  assert.equal(await bad('0', [SCRIPT]), 400);
  assert.equal(await bad('1', [PDF]), 400);
  assert.equal(await bad('1', [['script', 'print(1)', 'malo.sh']]), 400);
  assert.equal(await bad('1', [['script', 'print(1)', '../../etc/passwd']]), 400);
  assert.equal(await bad('1', [['script', '', 'vacio.py']]), 400);
  assert.equal(await bad('1', [['script', new Uint8Array([112, 0, 1, 2]), 'bin.py']]), 400);
  assert.equal(await bad('1', [['script', new Uint8Array([0xff, 0xfe, 0xfa]), 'latin.py']]), 400);
  assert.equal(await bad('1', [SCRIPT, ['document', 'esto no es pdf', 'falso.pdf']]), 400);
  assert.equal(await bad('1', [SCRIPT, ['document', 'x', 'macro.exe']]), 400);
  assert.equal(fs.readdirSync(c.dir).length, 0);
  assert.equal(c.enqueued.length, 0);
}));

test('script grande (>100 KB) -> 400', () => run(async (c) => {
  const r = await c.upload('/submissions/cases/1', c.ana, [['script', 'a'.repeat(101 * 1024), 'grande.py']]);
  assert.equal(r.status, 400);
}));

test('documento enorme (>5 MB) -> 413', () => run(async (c) => {
  const r = await c.upload('/submissions/cases/1', c.ana, [SCRIPT, ['document', new Uint8Array(5 * 1024 * 1024 + 10), 'enorme.txt']]);
  assert.equal(r.status, 413);
}));

test('un nombre de archivo con ruta se limpia y nunca sale del directorio de subida', () => run(async (c) => {
  const r = await c.upload('/submissions/cases/1', c.ana, [['script', 'print(1)', '..\\..\\x/y.py']]);
  assert.equal(r.status, 202);
  assert.ok(!c.submissions._files[0].original_name.includes('/'));
  assert.ok(!c.submissions._files[0].original_name.includes('\\'));
  assert.equal(fs.readdirSync(c.dir).length, 1);
}));

test('el analista solo ve sus intentos; el auditor ve todos', () => run(async (c) => {
  await c.upload('/submissions/cases/1', c.ana, [SCRIPT]);
  await c.upload('/submissions/cases/2', c.otro, [SCRIPT]);
  const mine = await c.call('GET', '/submissions', undefined, c.ana);
  assert.equal(mine.body.submissions.length, 1);
  assert.ok(!('username' in mine.body.submissions[0]));
  const all = await c.call('GET', '/submissions', undefined, c.aud);
  assert.equal(all.body.submissions.length, 2);
  assert.ok(all.body.submissions.every((s) => typeof s.username === 'string'));
}));

test('un analista no puede ver ni descargar el intento de otro (404), el auditor sí', () => run(async (c) => {
  const id = (await c.upload('/submissions/cases/1', c.ana, [SCRIPT, PDF])).body.submission.id;
  for (const p of [`/submissions/${id}`, `/submissions/${id}/report`, `/submissions/${id}/source`, `/submissions/${id}/document`]) {
    assert.equal((await c.raw(p, c.otro)).status, 404, p);
    assert.equal((await c.raw(p, c.ana)).status, 200, p);
    assert.equal((await c.raw(p, c.aud)).status, 200, p);
    assert.equal((await c.raw(p)).status, 401, p);
  }
}));

test('ids malos o inexistentes -> 404 en formato {error}', () => run(async (c) => {
  for (const p of ['/submissions/999', '/submissions/abc', '/submissions/0', '/submissions/1%2F..%2F2/source']) {
    assert.equal((await c.raw(p, c.aud)).status, 404, p);
  }
}));

test('la descarga es adjunto binario, sin sniffing y devuelve el contenido exacto', () => run(async (c) => {
  const id = (await c.upload('/submissions/cases/1', c.ana, [SCRIPT])).body.submission.id;
  const res = await c.raw(`/submissions/${id}/source`, c.ana);
  assert.equal(res.headers.get('content-type'), 'application/octet-stream');
  assert.match(res.headers.get('content-disposition'), /^attachment; filename="solucion.py"$/);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(await res.text(), 'print("hola")\n');
  // Sin documento -> 404
  assert.equal((await c.raw(`/submissions/${id}/document`, c.ana)).status, 404);
}));

test('si falla el guardado en la base no quedan archivos huérfanos', () => run(async (c) => {
  c.submissions.create = async () => { throw new Error('boom'); };
  const r = await c.upload('/submissions/cases/1', c.ana, [SCRIPT, PDF]);
  assert.equal(r.status, 500);
  assert.equal(fs.readdirSync(c.dir).length, 0);
  assert.equal(c.enqueued.length, 0);
}));
