'use strict';
require('express-async-errors');
const express = require('express');
const helmet = require('helmet');
const { query } = require('./lib/db');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1); // solo Laravel/Nginx delante; permite rate-limit por IP real
app.use(helmet());
app.use(express.json({ limit: '256kb' }));

app.get('/health', async (_req, res) => {
  try { await query('SELECT 1'); res.json({ status: 'ok' }); } catch { res.status(503).json({ status: 'db-down' }); }
});

app.use('/cases', require('./routes/cases'));
app.use('/submissions', require('./routes/submissions'));
app.use('/console', require('./routes/console'));
app.use('/users', require('./routes/users'));
app.use('/audit', require('./routes/audit'));
app.use('/auth', require('./routes/auth'));

app.use((_req, res) => res.status(404).json({ error: 'No encontrado' }));
// Errores: nunca se filtran trazas ni detalles internos al cliente.
// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  if (err.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'Archivo demasiado grande' });
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Solicitud demasiado grande' });
  if (err.name === 'MulterError' || err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Solicitud inválida' });
  console.error(err);
  return res.status(500).json({ error: 'Error interno' });
});

module.exports = app;
