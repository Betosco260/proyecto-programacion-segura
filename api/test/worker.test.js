'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { makeProcessor } = require('../src/worker');

const job = { data: { submissionId: 12, userId: 7 } };
function fixture(status, output, acquired = 1, snapshotAsObject = false) {
  const snap = { language: 'bash', timeout_seconds: 10, validation_input: 'hola' };
  const calls = { reads: 0, runs: 0, released: false, records: 0 };
  const conn = {
    async execute(sql, params) {
      if (sql.includes('GET_LOCK')) return [[{ acquired }]];
      if (sql.includes('RELEASE_LOCK')) return [[]];
      assert.doesNotMatch(sql, /static_findings/);
      assert.deepEqual(params.slice(-2), [12, 7]);
      if (sql.startsWith('SELECT')) return [status ? [{ status, stored_name: 'key', case_snapshot: snapshotAsObject ? snap : JSON.stringify(snap) }] : []];
      if (sql.includes('finished_at')) {
        calls.saved = params;
        status = params[0];
      } else status = 'running';
      return [{ affectedRows: 1 }];
    },
    release() { calls.released = true; },
  };
  calls.process = makeProcessor({
    pool: { getConnection: async () => conn },
    store: { async read(key) { calls.reads++; assert.equal(key, 'key'); return Buffer.from('echo hola'); } },
    async runAudit(files) {
      calls.runs++;
      calls.input = files['input.txt'];
      calls.config = JSON.parse(files['config.json']);
      calls.solution = files.solution.toString();
      return Array.isArray(output) ? output[Math.min(calls.runs, output.length) - 1] : output;
    },
    async record() { calls.records++; },
  });
  return calls;
}

for (const status of ['approved', 'failed']) {
  test('omite un envío ya cerrado como ' + status, async () => {
    const f = fixture(status);
    assert.equal(await f.process(job), status);
    assert.equal(f.reads + f.runs + f.records, 0);
    assert.ok(f.released);
  });
}
test('guarda el resultado una sola vez y conserva los ceros', async () => {
  const f = fixture('queued', { exitCode: 0, stdout: '@@RESULT@@{"status":"approved","stages":[],"exit_code":0,"duration_ms":0}' });
  await f.process(job);
  await f.process(job);
  assert.equal(f.solution, 'echo hola');
  assert.deepEqual(f.saved.slice(3), [0, 0, 12, 7]);
  assert.equal(f.saved[0], 'approved');
  assert.equal(f.records, 1);
  assert.equal(f.input, 'hola');
  assert.deepEqual(f.config, { language: 'bash', timeout: 10 });
  assert.equal(f.runs, 1);
});
test('un timeout deja un fallo terminal con motivo', async () => {
  const f = fixture('running', { timedOut: true, exitCode: 137 });
  assert.equal(await f.process(job), 'failed');
  assert.match(f.saved[1], /tiempo límite/);
  assert.equal(f.saved[3], 137);
});
test('no ejecuta un envío ajeno o inexistente', async () => {
  const f = fixture(null);
  await assert.rejects(f.process(job), /no disponible/);
  assert.equal(f.reads, 0);
});
test('evita dos ejecuciones simultáneas', async () => {
  const f = fixture('running', null, 0);
  await assert.rejects(f.process(job), /en proceso/);
  assert.equal(f.runs, 0);
  assert.ok(f.released);
});

const internal = { exitCode: 0, stdout: '@@RESULT@@{"status":"failed","stages":[],"internal":true,"failure_reason":"Error interno del ejecutor: ReadError"}' };
const approved = { exitCode: 0, stdout: '@@RESULT@@{"status":"approved","stages":[],"exit_code":0,"duration_ms":5}' };
test('reintenta un error interno del ejecutor y guarda el veredicto real', async () => {
  const f = fixture('queued', [internal, approved]);
  assert.equal(await f.process(job), 'approved');
  assert.equal(f.runs, 2);
  assert.equal(f.saved[0], 'approved');
});
test('tras tres errores internos termina como fallo sin reintentar más', async () => {
  const f = fixture('queued', [internal]);
  assert.equal(await f.process(job), 'failed');
  assert.equal(f.runs, 3);
  assert.match(f.saved[1], /Error interno del ejecutor/);
});
test('un veredicto normal de fallo no se reintenta', async () => {
  const f = fixture('queued', [{ exitCode: 1, stdout: '@@RESULT@@{"status":"failed","stages":[],"failure_reason":"Falla de sanitización"}' }]);
  assert.equal(await f.process(job), 'failed');
  assert.equal(f.runs, 1);
});
test('acepta el snapshot del caso ya convertido en objeto por el driver', async () => {
  const f = fixture('queued', { exitCode: 0, stdout: '@@RESULT@@{"status":"approved","stages":[],"exit_code":0,"duration_ms":0}' }, 1, true);
  assert.equal(await f.process(job), 'approved');
  assert.equal(f.input, 'hola');
  assert.deepEqual(f.config, { language: 'bash', timeout: 10 });
});
