'use strict';

// Lee la configuración del entorno y falla al arrancar si falta algo crítico.
// Así la API nunca corre con un secreto JWT débil o vacío.
function loadConfig(env = process.env) {
  const secret = env.JWT_SECRET || '';
  if (secret.length < 32) {
    throw new Error('JWT_SECRET debe tener al menos 32 caracteres (corre ./setup.sh para generarlo)');
  }
  return {
    port: Number(env.PORT || 3000),
    bcryptCost: Number(env.BCRYPT_COST || 12),
    jwt: {
      secret,
      expiresIn: env.JWT_EXPIRES_IN || '1h',
      issuer: 'secureaudit-api',
      audience: 'secureaudit-portal',
    },
    uploadDir: env.UPLOAD_DIR || '/data/uploads',
    redis: {
      host: env.REDIS_HOST || 'redis',
      port: Number(env.REDIS_PORT || 6379),
      password: env.REDIS_PASSWORD || undefined,
    },
    db: {
      host: env.DB_HOST || 'db',
      port: Number(env.DB_PORT || 3306),
      user: env.DB_USER || 'sa_app',
      password: env.DB_PASSWORD || '',
      database: env.DB_NAME || 'secureaudit',
    },
  };
}

module.exports = { loadConfig };
