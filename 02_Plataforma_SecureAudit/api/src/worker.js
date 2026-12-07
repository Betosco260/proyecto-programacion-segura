'use strict';
const { Worker } = require('bullmq');
const { loadConfig } = require('./config');
const { createMysqlRepo } = require('./repo/mysql');
const { createMysqlSubmissions } = require('./repo/submissions');
const { QUEUE_NAME } = require('./queue');

// Evaluador provisional. La ejecución aislada del script del Analista (contenedor sin red, usuario sin
// privilegios, límites de CPU/memoria/tiempo) llega en la Fase 4. Mientras tanto NO se ejecuta nada:
// el intento queda marcado como fallido con un mensaje claro.
async function evaluate() {
  return { status: 'failed', score: null, report: { error: 'Ejecutor aún no disponible (Fase 4)' } };
}

// Procesa un trabajo: marca "running", evalúa y guarda el resultado. Si evaluate lanza un error,
// BullMQ reintenta; al agotar los intentos el intento queda "failed".
async function processJob(job, { submissions, evaluate: run = evaluate }) {
  const { submissionId } = job.data;
  const sub = await submissions.get(submissionId);
  if (!sub) throw new Error(`Intento ${submissionId} no existe`);
  await submissions.setStatus(submissionId, 'running');
  const result = await run(sub);
  await submissions.setResult(submissionId, result);
  return { status: result.status };
}

function startWorker() {
  const config = loadConfig();
  const repo = createMysqlRepo(config.db);
  const submissions = createMysqlSubmissions(repo.pool);
  const worker = new Worker(QUEUE_NAME, (job) => processJob(job, { submissions }), { connection: config.redis, concurrency: 1 });

  worker.on('failed', async (job, err) => {
    console.error(`[worker] trabajo ${job && job.id} falló: ${err.message}`);
    // Al agotar los reintentos el intento no se queda "running" para siempre.
    if (job && job.attemptsMade >= (job.opts.attempts || 1)) {
      await submissions.setResult(job.data.submissionId, { status: 'failed', report: { error: 'La evaluación falló' } }).catch(() => {});
    }
  });
  worker.on('completed', (job) => console.log(`[worker] intento ${job.data.submissionId} procesado`));
  console.log('[worker] esperando trabajos');

  for (const sig of ['SIGTERM', 'SIGINT']) {
    process.on(sig, () => worker.close().then(() => repo.close()).finally(() => process.exit(0)));
  }
}

if (require.main === module) startWorker();

module.exports = { processJob, evaluate };
