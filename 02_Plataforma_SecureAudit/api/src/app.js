'use strict';
const express = require('express');
const { makeDummyHash } = require('./passwords');
const { loginRouter } = require('./routes/login');
const { registerRouter } = require('./routes/register'); // fase2-registro
const { passwordRouter } = require('./routes/password'); // fase2-registro
const { submissionsRouter } = require('./routes/submissions');

// submissions y storage son opcionales para que las rutas de auth se puedan probar solas.
function createApp({ repo, config, submissions, storage, enqueue = async () => {} }) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '10kb' }));

  const deps = { repo, config, dummyHash: makeDummyHash(config.bcryptCost) };
  app.get('/health', (req, res) => res.json({ status: 'ok' }));
  app.use('/auth', loginRouter(deps));
  app.use('/auth', registerRouter(deps)); // fase2-registro
  app.use('/auth', passwordRouter(deps)); // fase2-registro

  if (submissions && storage) app.use('/submissions', submissionsRouter({ ...deps, submissions, storage, enqueue }));

  app.use((req, res) => res.status(404).json({ error: 'Ruta no encontrada' }));

  // Errores: JSON mal formado -> 400; cualquier otro -> 500 sin detalles hacia el cliente.
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON inválido' });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Solicitud demasiado grande' });
    console.error('[api] error interno:', err.message);
    return res.status(500).json({ error: 'Error interno del servidor' });
  });

  return app;
}

module.exports = { createApp };
