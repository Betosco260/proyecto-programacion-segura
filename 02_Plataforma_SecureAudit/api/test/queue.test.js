'use strict';
// Prueba de integración con un Redis real. Si no hay redis-server instalado, se omite.
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn, spawnSync } = require('node:child_process');
const { Worker } = require('bullmq');
const { createQueue, QUEUE_NAME } = require('../src/queue');

const hasRedis = spawnSync('redis-server', ['--version']).status === 0;

test('BullMQ: la API encola un intento y el worker lo recibe; encolar dos veces no lo duplica', { skip: !hasRedis && 'redis-server no instalado' }, async () => {
  const port = 20000 + Math.floor(Math.random() * 20000);
  const redis = spawn('redis-server', ['--port', String(port), '--save', '', '--appendonly', 'no'], { stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 600));
  const connection = { host: '127.0.0.1', port };
  const queue = createQueue(connection);
  const got = [];
  const worker = new Worker(QUEUE_NAME, async (job) => { got.push(job.data.submissionId); }, { connection });
  try {
    await queue.enqueue(41);
    await queue.enqueue(41);
    await queue.enqueue(42);
    await new Promise((resolve) => {
      const t = setInterval(() => { if (got.length >= 2) { clearInterval(t); resolve(); } }, 50);
    });
    await new Promise((r) => setTimeout(r, 300));
    assert.deepEqual(got.sort(), [41, 42]);
  } finally {
    await worker.close();
    await queue.close();
    redis.kill();
  }
});
