'use strict';
const { createApp } = require('../src/app');
const { createMemoryRepo } = require('../src/repo/memory');
const { hashPassword } = require('../src/passwords');

const config = {
  port: 0,
  bcryptCost: 4, // barato para que las pruebas corran rápido
  jwt: { secret: 'x'.repeat(40), expiresIn: '1h', issuer: 'secureaudit-api', audience: 'secureaudit-portal' },
};

async function start(extraUsers = []) {
  const repo = createMemoryRepo([
    { username: 'auditor', full_name: 'Auditor Demo', password_hash: await hashPassword('Auditor-Pass-123', 4), role: 'auditor' },
    { username: 'analista', full_name: 'Analista Demo', password_hash: await hashPassword('Analista-Pass-123', 4), role: 'analyst' },
    ...extraUsers,
  ]);
  const server = createApp({ repo, config }).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, body, token) => {
    const res = await fetch(base + path, {
      method,
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
  };
  return { repo, call, close: () => new Promise((r) => server.close(r)) };
}

module.exports = { config, start };
