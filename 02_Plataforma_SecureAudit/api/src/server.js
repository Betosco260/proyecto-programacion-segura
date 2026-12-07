'use strict';
const { loadConfig } = require('./config');
const { createMysqlRepo } = require('./repo/mysql');
const { createMysqlSubmissions } = require('./repo/submissions');
const { createStorage } = require('./storage');
const { createApp } = require('./app');

const config = loadConfig();
const repo = createMysqlRepo(config.db);
const submissions = createMysqlSubmissions(repo.pool);
const storage = createStorage(config.uploadDir);
let enqueue = async () => {};

const server = createApp({ repo, config, submissions, storage, enqueue }).listen(config.port, () => {
  console.log(`[api] escuchando en :${config.port}`);
});

const closers = [() => repo.close()];
for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => server.close(() => Promise.allSettled(closers.map((c) => c())).finally(() => process.exit(0))));
}
