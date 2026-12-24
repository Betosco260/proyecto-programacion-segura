'use strict';

function makeProcessor({ pool, store, runAudit, record }) {
  return async function processSubmission({ data: { submissionId, userId } }) {
    const conn = await pool.getConnection();
    const lock = 'secureaudit:submission:' + submissionId;
    let locked = false;
    let outcome;
    try {
      // GET_LOCK pertenece a la conexión. Debe liberarse en esa misma conexión
      // antes de devolverla al pool. MariaDB lo libera si se pierde la sesión.
      const [[row]] = await conn.execute('SELECT GET_LOCK(?, 0) AS acquired', [lock]);
      if (!row.acquired) throw new Error('Envío en proceso');
      locked = true;
      const ids = [submissionId, userId];
      const [[sub]] = await conn.execute(
        `SELECT s.status, f.stored_name, s.case_snapshot
         FROM submissions s
         JOIN files f ON f.id=s.script_file_id AND f.owner_id=s.user_id AND f.kind='script'
         WHERE s.id=? AND s.user_id=?`, ids);
      if (!sub) throw new Error('Envío o archivo no disponible para este usuario');
      if (['approved', 'failed'].includes(sub.status)) return sub.status;
      const [claim] = await conn.execute(
        `UPDATE submissions SET status='running', started_at=NOW()
         WHERE id=? AND user_id=? AND status IN ('queued','running')`, ids);
      if (!claim.affectedRows) return 'skipped';
      const start = Date.now();
      let result;
      try {
        // La columna es JSON: según el driver llega como texto o ya convertida en objeto.
        const snapshot = typeof sub.case_snapshot === 'string' ? JSON.parse(sub.case_snapshot) : sub.case_snapshot;
        const solution = await store.read(sub.stored_name);
        const job = {
          'config.json': JSON.stringify({ timeout: snapshot.timeout_seconds, language: snapshot.language }),
          'init.sh': snapshot.init_script, 'input.txt': snapshot.validation_input,
          'expected.txt': snapshot.expected_output, 'sanitize.sh': snapshot.sanitize_script,
          'final.sh': snapshot.final_script, solution,
        };
        // Un error interno del ejecutor no es un veredicto sobre la solución: se repite en un contenedor nuevo.
        let attempt = 0;
        do {
          attempt += 1;
          result = parseResult(await runAudit(job, snapshot.timeout_seconds));
        } while (result.internal && attempt < MAX_INTERNAL_ATTEMPTS);
      } catch (err) {
        console.error('Auditoría fallida por excepción (envío ' + submissionId + '):', err && err.stack ? err.stack : err);
        result = { status: 'failed', failure_reason: 'Auditoría Fallida: error de lectura o ejecución' };
      }
      const status = result.status;
      const reason = status === 'approved' ? null : String(result.failure_reason || 'Auditoría Fallida').slice(0, 255);
      const stages = JSON.stringify({ stages: result.stages || [], stdout: result.stdout || '', stderr: result.stderr || '' });
      const [saved] = await conn.execute(
        `UPDATE submissions SET status=?, failure_reason=?, stages=?, exit_code=?,
         duration_ms=?, finished_at=NOW() WHERE id=? AND user_id=? AND status='running'`,
        [status, reason, stages, result.exit_code ?? null, result.duration_ms ?? Date.now() - start, ...ids]);
      if (!saved.affectedRows) return 'skipped';
      outcome = status;
    } finally {
      try {
        if (locked) await conn.execute('SELECT RELEASE_LOCK(?)', [lock]);
        conn.release();
      } catch (err) {
        conn.destroy();
        throw err;
      }
    }

    // La bitácora solicita otra conexión. Retener la anterior aquí puede agotar el pool.
    await record({ user: null, action: 'audit.finish', entity: 'submission', entityId: submissionId,
      outcome: outcome === 'approved' ? 'ok' : 'error', detail: outcome });
    return outcome;
  };
}

const MAX_INTERNAL_ATTEMPTS = 3;

function parseResult(run) {
  const marker = '@@RESULT@@';
  const fail = reason => ({ status: 'failed', exit_code: run.exitCode, failure_reason: 'Auditoría Fallida: ' + reason });
  if (run.timedOut) return fail('tiempo límite excedido');
  if (run.oomKilled) return fail('límite de memoria excedido');
  const line = run.stdout.split('\n').find(s => s.startsWith(marker));
  if (!line) return fail('sin resultado del ejecutor');
  try {
    const value = JSON.parse(line.slice(marker.length));
    if (['approved', 'failed'].includes(value.status) && Array.isArray(value.stages)
        && (value.status === 'failed' || run.exitCode === 0)) return value;
  } catch {   }
  return fail('resultado inválido');
}

async function main() {
  const { createWorker } = require('./lib/queue');
  const { pool } = require('./lib/db');
  const { createFileStore } = require('./lib/files');
  const { runAudit, imageAvailable } = require('./lib/executor');
  const { record } = require('./lib/audit');
  if (!await imageAvailable()) throw new Error('Imagen del ejecutor no disponible');
  const worker = createWorker(makeProcessor({ pool, store: createFileStore(), runAudit, record }));
  worker.on('failed', (job, err) => console.error('Job fallido', job?.id, err.message));
  worker.on('error', err => console.error('Worker:', err.message));
}

module.exports = { makeProcessor };
if (require.main === module) main().catch(err => { console.error(err.message); process.exit(1); });
