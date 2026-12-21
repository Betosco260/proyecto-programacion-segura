'use strict';
const { Queue, Worker } = require('bullmq');

const QUEUE_NAME = 'evaluations';
const PENDING_STATES = ['waiting', 'active', 'delayed', 'prioritized'];
const DEFAULT_RATE = { max: 10, duration: 60 * 1000 };

function tooManyPending(max) {
  const err = new Error(`Ya tienes ${max} intentos pendientes. Espera a que termine alguno.`);
  err.code = 'TOO_MANY_PENDING';
  return err;
}

function createQueue(options = {}) {
  const cfg = require('./config');
  const connection = options.redis || cfg.redis;
  const maxPending = options.maxPendingPerUser || cfg.limits.maxPendingPerUser;

  const queue = new Queue(QUEUE_NAME, {
    connection,
    defaultJobOptions: {
      attempts: 3,
      backoff: { type: 'exponential', delay: 2000 },
      removeOnComplete: 100,
      removeOnFail: 500,
    },
  });

  return {

    async enqueue(submissionId, userId) {
      // Reutilizar el identificador evita duplicar el trabajo si se reintenta el envío.
      const jobId = `submission-${submissionId}`;
      const existing = await queue.getJob(jobId);
      if (existing) return existing;
      const pending = (await queue.getJobs(PENDING_STATES)).filter((j) => j && j.data.userId === userId).length;
      if (pending >= maxPending) throw tooManyPending(maxPending);
      return queue.add('evaluate', { submissionId, userId }, { jobId });
    },
    async pendingCount(userId) {
      return (await queue.getJobs(PENDING_STATES)).filter((j) => j && j.data.userId === userId).length;
    },
    close: () => queue.close(),
  };
}

function createWorker(processor, options = {}) {
  const cfg = require('./config');
  return new Worker(QUEUE_NAME, processor, {
    connection: options.redis || cfg.redis,
    concurrency: options.concurrency || cfg.executor.concurrency,
    limiter: options.limiter || DEFAULT_RATE,
  });
}

module.exports = { createQueue, createWorker, QUEUE_NAME, DEFAULT_RATE };
