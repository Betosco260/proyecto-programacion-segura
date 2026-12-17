'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

// Archivos privados de los analistas (scripts y documentos).
// - Viven en una carpeta fuera de la raíz web (nginx no la ve), dentro del volumen "files".
// - Se guardan con nombre aleatorio (UUID): el nombre que manda el usuario NUNCA se usa como ruta.
// - Permisos 0600 (solo el usuario del proceso) y carpeta 0700.
// - Antes de guardar se valida extensión, firma del contenido y tamaño.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const RULES = {
  script: { exts: ['.py', '.sh'], limit: 'scriptBytes' },   // Python o Bash, según el lenguaje del caso
  document: { exts: ['.pdf', '.docx', '.txt', '.md'], limit: 'documentBytes' },
};

function defaultLimits() {
  return require('./config').limits;
}

// Nombre para mostrar: solo el nombre base, sin rutas ni caracteres raros, máximo 120 caracteres.
function cleanName(name) {
  const base = path.basename(String(name || '').replace(/\\/g, '/'));
  return base.replace(/[^\w .()-]/g, '_').slice(0, 120) || 'archivo';
}

// Valida un archivo según su tipo. Devuelve un mensaje de error o null si está bien.
// file = { originalname, buffer }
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
    // Firma de un PDF: empieza con %PDF-
    if (buf.subarray(0, 5).toString('latin1') !== '%PDF-') return 'El documento no es un PDF válido';
    return null;
  }
  if (ext === '.docx') {
    // Un .docx es un zip: empieza con PK\x03\x04
    if (!(buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04)) return 'El documento no es un DOCX válido';
    return null;
  }
  // Scripts y documentos de texto: sin bytes nulos (binario) y UTF-8 válido.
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
    if (!ready) ready = fs.mkdir(root, { recursive: true, mode: 0o700 });
    return ready;
  };

  const pathFor = (storedName) => {
    // storedName sale de la base de datos, pero se valida igual (defensa en profundidad).
    if (!UUID.test(String(storedName))) throw new Error('nombre de archivo inválido');
    return path.join(root, storedName);
  };

  return {
    root,
    async save(buffer) {
      await init();
      const storedName = crypto.randomUUID();
      // flag "wx": falla si ya existe, nunca pisa otro archivo. mode 0600: solo lectura/escritura del dueño.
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
