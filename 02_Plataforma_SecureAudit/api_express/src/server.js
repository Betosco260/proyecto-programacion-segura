'use strict';
const app = require('./app');
const config = require('./lib/config');

// Express 4 no captura rechazos asíncronos: se convierten en 500 genéricos.
process.on('unhandledRejection', (err) => console.error('unhandledRejection', err));

app.listen(config.port, () => console.log(`API SecureAudit escuchando en :${config.port}`));
