'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const RULES = {
  script: { exts: ['.py', '.sh'], limit: 'scriptBytes' },
  document: { exts: ['.pdf', '.docx', '.txt', '.md'], limit: 'documentBytes' },
};

function defaultLimits() {
  return require('./config').limits;
}

function cleanName(name) {
  const base = path.basename(String(name || '').replace(/\\/g, '/'));
  return base.replace(/[^\w .()-]/g, '_').slice(0, 120) || 'archivo';
}

function checkFile(kind, file, limits = defaultLimits()) {
  const rule = RULES[kind];
  if (!rule) return 'Tipo de archivo desconocido';
  const buf = file && file.buffer;
  if (!Buffer.isBuffer(buf)) return `El archivo "${kind}" no es válido`;
  const ext = path.extname(String(file.originalname || '')).toLowerCase();
  if (!rule.exts.includes(ext)) return `El archivo "${kind}" debe ser ${rule.exts.join(', ')}`;
  if (buf.length === 0) return `El archivo "${kind}" está vacío`;
  const max = limits[rule.limit];
  if (buf.length > max) return `El archivo "${kind}" pasa del máximo de ${Math.round(max / 1024)} KB`;

  if (ext === '.pdf') {

    if (buf.subarray(0, 5).toString('latin1') !== '%PDF-') return 'El documento no es un PDF válido';
    return null;
  }
  if (ext === '.docx') {

    if (!(buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04)) return 'El documento no es un DOCX válido';
    return null;
  }

  if (buf.includes(0)) return kind === 'script' ? 'El script no es texto' : 'El documento no es texto';
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch {
    return kind === 'script' ? 'El script debe estar en UTF-8' : 'El documento debe estar en UTF-8';
  }
  return null;
}

function createFileStore(dir) {
  const root = path.resolve(dir || require('./config').filesDir);
  let ready = null;
  const init = () => {
    // mkdir no cambia los permisos de una carpeta que ya existe (imagen o volumen anteriores): se fuerzan a 0700.
    if (!ready) ready = fs.mkdir(root, { recursive: true, mode: 0o700 }).then(() => fs.chmod(root, 0o700));
    return ready;
  };

  const pathFor = (storedName) => {

    // Validar también los nombres recuperados de la base evita resolver rutas fuera del almacén.
    if (!UUID.test(String(storedName))) throw new Error('nombre de archivo inválido');
    return path.join(root, storedName);
  };

  return {
    root,
    async save(buffer) {
      await init();
      const storedName = crypto.randomUUID();

      // La creación exclusiva impide sobrescribir un archivo existente si se repite el UUID.
      await fs.writeFile(pathFor(storedName), buffer, { flag: 'wx', mode: 0o600 });
      const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
      return { storedName, sha256, sizeBytes: buffer.length };
    },
    async read(storedName) {
      return fs.readFile(pathFor(storedName));
    },
    async remove(storedName) {
      await fs.rm(pathFor(storedName), { force: true });
    },
  };
}

module.exports = { createFileStore, checkFile, cleanName, RULES };
