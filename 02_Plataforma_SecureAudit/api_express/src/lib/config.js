'use strict';

function required(name) {
  const v = process.env[name];
  if (!v) throw new Error(`Variable de entorno obligatoria ausente: ${name}`);
  return v;
}

const config = {
  port: Number(process.env.PORT || 3000),
  jwt: {
    secret: required('JWT_SECRET'),
    issuer: 'secureaudit-api',
    audience: 'secureaudit-web',
    expiresIn: process.env.JWT_EXPIRES_IN || '30m',
  },
  db: {
    host: process.env.DB_HOST || 'mariadb',
    user: required('DB_USER'),
    password: required('DB_PASSWORD'),
    database: process.env.DB_NAME || 'secureaudit',
  },
  redis: { host: process.env.REDIS_HOST || 'redis', password: required('REDIS_PASSWORD') },
  filesDir: process.env.FILES_DIR || '/data/files',
  limits: {
    scriptBytes: 100 * 1024,
    documentBytes: 2 * 1024 * 1024,
    maxPendingPerUser: Number(process.env.MAX_PENDING_PER_USER || 3),
  },
  executor: {
    image: process.env.EXECUTOR_IMAGE || 'secureaudit/executor:1',
    memoryBytes: Number(process.env.EXECUTOR_MEMORY_MB || 128) * 1024 * 1024,
    pids: Number(process.env.EXECUTOR_PIDS || 64),
    nanoCpus: Number(process.env.EXECUTOR_CPUS || 0.5) * 1e9,
    concurrency: Number(process.env.WORKER_CONCURRENCY || 2),
    dockerHost: process.env.DOCKER_HOST_PROXY || 'docker-proxy',
    dockerPort: Number(process.env.DOCKER_PORT_PROXY || 2375),
  },
};

module.exports = config;
