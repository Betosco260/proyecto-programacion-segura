'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createMemorySubmissions } = require('../src/repo/submissions');
const { processJob } = require('../src/worker');

const file = (n) => ({ originalName: n, storedName: '00000000-0000-0000-0000-000000000000', size: 1, sha256: 'a'.repeat(64) });
const newSub = async (subs) => subs.create({ userId: 1, caseId: 1, script: file('s.py'), document: null });

test('el worker marca el intento como fallido con mensaje claro mientras no exista ejecutor', async () => {
  const subs = createMemorySubmissions();
  const sub = await newSub(subs);
  const out = await processJob({ data: { submissionId: sub.id } }, { submissions: subs });
  assert.equal(out.status, 'failed');
  const after = await subs.get(sub.id);
  assert.equal(after.status, 'failed');
  assert.match(after.report.error, /Fase 4/);
});

test('el worker guarda estado, nota y reporte que devuelva el evaluador', async () => {
  const subs = createMemorySubmissions();
  const sub = await newSub(subs);
  let seenRunning = null;
  const evaluate = async (s) => { seenRunning = (await subs.get(s.id)).status; return { status: 'done', score: 87.5, report: { ok: true } }; };
  await processJob({ data: { submissionId: sub.id } }, { submissions: subs, evaluate });
  assert.equal(seenRunning, 'running');
  const after = await subs.get(sub.id);
  assert.deepEqual([after.status, after.score, after.report], ['done', 87.5, { ok: true }]);
});

test('un intento inexistente lanza error (BullMQ lo reintenta)', async () => {
  await assert.rejects(processJob({ data: { submissionId: 99 } }, { submissions: createMemorySubmissions() }), /no existe/);
});
