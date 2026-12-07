'use strict';
const { loadConfig } = require('./config');
const { createMysqlRepo } = require('./repo/mysql');
const { createApp } = require('./app');

const config = loadConfig();
const repo = createMysqlRepo(config.db);
const server = createApp({ repo, config }).listen(config.port, () => {
  console.log(`[api] escuchando en :${config.port}`);
});

for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => server.close(() => repo.close().finally(() => process.exit(0))));
}
