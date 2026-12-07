'use strict';
const { createApp } = require('../src/app');
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const { createMemoryRepo } = require('../src/repo/memory');
const { createMemorySubmissions } = require('../src/repo/submissions');
const { createStorage } = require('../src/storage');
const { hashPassword } = require('../src/passwords');

const config = {
  port: 0,
  bcryptCost: 4, // barato para que las pruebas corran rápido
  jwt: { secret: 'x'.repeat(40), expiresIn: '1h', issuer: 'secureaudit-api', audience: 'secureaudit-portal' },
};

async function start(extraUsers = [], { files = false } = {}) {
  const repo = createMemoryRepo([
    { username: 'auditor', full_name: 'Auditor Demo', password_hash: await hashPassword('Auditor-Pass-123', 4), role: 'auditor' },
    { username: 'analista', full_name: 'Analista Demo', password_hash: await hashPassword('Analista-Pass-123', 4), role: 'analyst' },
    ...extraUsers,
  ]);
  const extra = {};
  const enqueued = [];
  let dir;
  if (files) {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sa-uploads-'));
    extra.storage = createStorage(dir);
    extra.submissions = createMemorySubmissions(() => repo._all());
    extra.enqueue = async (id) => { enqueued.push(id); };
  }
  const server = createApp({ repo, config, ...extra }).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, body, token) => {
    const res = await fetch(base + path, {
      method,
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
  };
  const upload = async (path_, token, parts) => {
    const form = new FormData();
    for (const [name, content, filename] of parts) form.append(name, new Blob([content]), filename);
    const res = await fetch(base + path_, { method: 'POST', headers: token ? { authorization: `Bearer ${token}` } : {}, body: form });
    return { status: res.status, body: await res.json() };
  };
  const raw = (path_, token) => fetch(base + path_, { headers: token ? { authorization: `Bearer ${token}` } : {} });
  return {
    repo, call, upload, raw, enqueued, dir, ...extra,
    close: async () => { await new Promise((r) => server.close(r)); if (dir) fs.rmSync(dir, { recursive: true, force: true }); },
  };
}

module.exports = { config, start };
