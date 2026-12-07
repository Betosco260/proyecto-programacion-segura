'use strict';
const { Queue } = require('bullmq');

const QUEUE_NAME = 'evaluations';

// Cola de evaluaciones sobre Redis (BullMQ). La API solo encola el id del intento; el worker hace el resto.
function createQueue(redisCfg) {
  const queue = new Queue(QUEUE_NAME, {
    connection: redisCfg,
    defaultJobOptions: {
      attempts: 3,
      backoff: { type: 'exponential', delay: 2000 },
      removeOnComplete: 100,
      removeOnFail: 500,
    },
  });
  return {
    // jobId fijo por intento: encolar dos veces el mismo intento no lo duplica.
    enqueue: (submissionId) => queue.add('evaluate', { submissionId }, { jobId: `submission-${submissionId}` }),
    close: () => queue.close(),
  };
}

module.exports = { createQueue, QUEUE_NAME };
