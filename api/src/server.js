'use strict';
const app = require('./app');
const config = require('./lib/config');

process.on('unhandledRejection', (err) => console.error('unhandledRejection', err));

app.listen(config.port, () => console.log(`API SecureAudit escuchando en :${config.port}`));
