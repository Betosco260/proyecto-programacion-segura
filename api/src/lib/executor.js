'use strict';
const Docker = require('dockerode');
const tar = require('tar-stream');
const { PassThrough } = require('node:stream');
const config = require('./config');

const docker = new Docker({ protocol: 'http', host: config.executor.dockerHost, port: config.executor.dockerPort });

function buildTar(files) {
  return new Promise((resolve, reject) => {
    const pack = tar.pack();
    const chunks = [];
    pack.on('data', (c) => chunks.push(c)).on('end', () => resolve(Buffer.concat(chunks))).on('error', reject);
    for (const [name, content] of Object.entries(files)) pack.entry({ name, mode: 0o600 }, content);
    pack.finalize();
  });
}

// El trabajo se transmite por stdin para evitar montar archivos del host en el contenedor.
async function runAudit(files, timeoutSeconds) {
  const container = await docker.createContainer({
    Image: config.executor.image,
    Labels: { 'secureaudit.role': 'executor' },
    OpenStdin: true, StdinOnce: true, AttachStdin: true, AttachStdout: true, AttachStderr: true, Tty: false,
    NetworkDisabled: true,
    HostConfig: {
      NetworkMode: 'none',
      ReadonlyRootfs: true,
      // El init de Docker recoge los hijos huérfanos y evita que los zombis agoten el límite de PID.
      Init: true,
      Privileged: false,
      CapDrop: ['ALL'],
      CapAdd: ['SETUID', 'SETGID', 'SETPCAP', 'KILL', 'CHOWN', 'FOWNER', 'DAC_OVERRIDE'],
      SecurityOpt: ['no-new-privileges'],
      Memory: config.executor.memoryBytes,
      MemorySwap: config.executor.memoryBytes,
      NanoCpus: config.executor.nanoCpus,
      PidsLimit: config.executor.pids,
      Ulimits: [{ Name: 'nofile', Soft: 256, Hard: 256 }, { Name: 'core', Soft: 0, Hard: 0 }],
      Tmpfs: {
        '/work': 'rw,nosuid,noexec,size=16m,mode=0755',
        '/srv/target': 'rw,nosuid,noexec,size=8m,mode=0755',
        '/tmp': 'rw,nosuid,noexec,size=8m,mode=1777',
      },
      AutoRemove: false,
    },
  });

  let stdout = '';
  let stderr = '';
  let timedOut = false;
  try {
    const stream = await container.attach({ stream: true, stdin: true, stdout: true, stderr: true, hijack: true });
    const out = new PassThrough(); const err = new PassThrough();
    docker.modem.demuxStream(stream, out, err);
    out.on('data', (d) => { if (stdout.length < 200000) stdout += d.toString('utf8'); });
    err.on('data', (d) => { if (stderr.length < 20000) stderr += d.toString('utf8'); });

    await container.start();
    // Se espera a que el trabajo se escriba completo en el socket antes de cerrar stdin; si se cierra antes,
    // el ejecutor puede recibir un tar incompleto y fallar con ReadError.
    const payload = await buildTar(files);
    await new Promise((resolve, reject) => stream.write(payload, err => (err ? reject(err) : resolve())));
    stream.end();

    // Este plazo cubre todas las etapas, incluidas las ejecuciones adicionales de sanitización.
    const hardLimitMs = (timeoutSeconds * 6 + 20) * 1000;
    const timer = setTimeout(async () => { timedOut = true; try { await container.kill(); } catch {   } }, hardLimitMs);
    const { StatusCode: exitCode } = await container.wait();
    clearTimeout(timer);
    const info = await container.inspect();
    return { stdout, stderr, exitCode, timedOut, oomKilled: Boolean(info.State?.OOMKilled) };
  } finally {
    try { await container.remove({ force: true, v: true }); } catch (e) { console.error('no se pudo eliminar el contenedor', e.message); }
  }
}

async function imageAvailable() {
  try { await docker.getImage(config.executor.image).inspect(); return true; } catch { return false; }
}

// La etiqueta identifica a todos los ejecutores del host, incluidos los activos.
// La limpieza requiere que ningún worker esté procesando auditorías.
async function cleanupOrphans() {
  const list = await docker.listContainers({ all: true, filters: { label: ['secureaudit.role=executor'] } });
  for (const info of list) {
    try { await docker.getContainer(info.Id).remove({ force: true, v: true }); } catch (e) { console.error('huérfano no eliminado', info.Id, e.message); }
  }
  return list.length;
}

module.exports = { runAudit, imageAvailable, cleanupOrphans };
