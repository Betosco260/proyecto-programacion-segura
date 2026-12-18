'use strict';

// El bloqueo pertenece a la conexión. Si el proceso cae, MariaDB lo libera
// y otra entrega del mismo job puede recuperar el intento interrumpido.
function makeProcessor({ pool, store, runAudit, record }) {
  return async function processSubmission({ data: { submissionId, userId } }) {
    const conn = await pool.getConnection();
    const lock = 'secureaudit:submission:' + submissionId;
    let locked = false;
    let outcome;
    try {
      const [[row]] = await conn.execute('SELECT GET_LOCK(?, 0) AS acquired', [lock]);
      if (!row.acquired) throw new Error('Envío en proceso');
      locked = true;
      const ids = [submissionId, userId];
      const [[sub]] = await conn.execute(
        `SELECT s.status, f.stored_name, c.language, c.timeout_seconds, c.init_script,
                c.validation_input, c.expected_output, c.sanitize_script, c.final_script
         FROM submissions s JOIN cases c ON c.id=s.case_id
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
        const solution = await store.read(sub.stored_name);
        const run = await runAudit({
          'config.json': JSON.stringify({ timeout: sub.timeout_seconds, language: sub.language }),
          'init.sh': sub.init_script, 'input.txt': sub.validation_input,
          'expected.txt': sub.expected_output, 'sanitize.sh': sub.sanitize_script,
          'final.sh': sub.final_script, solution,
        }, sub.timeout_seconds);
        result = parseResult(run);
      } catch {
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
    // La bitácora usa otra conexión. Devolver primero la del intento evita agotar el pool.
    await record({ user: null, action: 'audit.finish', entity: 'submission', entityId: submissionId,
      outcome: outcome === 'approved' ? 'ok' : 'error', detail: outcome });
    return outcome;
  };
}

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
  } catch { /* Respuesta incompleta del ejecutor. */ }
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
