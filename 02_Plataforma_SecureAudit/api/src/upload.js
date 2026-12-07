'use strict';
const path = require('node:path');
const multer = require('multer');

const LIMITS = {
  script: { maxBytes: 100 * 1024, exts: ['.py'] },
  document: { maxBytes: 5 * 1024 * 1024, exts: ['.pdf', '.txt', '.md'] },
};

// Multer solo recibe en memoria y con límites duros; el contenido se valida abajo antes de guardarlo.
const parser = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: LIMITS.document.maxBytes, files: 2, fields: 5, parts: 10 },
}).fields([{ name: 'script', maxCount: 1 }, { name: 'document', maxCount: 1 }]);

// Nombre mostrado: solo el nombre base, sin rutas ni caracteres de control, recortado a 120.
const cleanName = (name) => path.basename(String(name || 'archivo')).replace(/[^\w .()-]/g, '_').slice(0, 120) || 'archivo';

// Valida un archivo según su tipo. Devuelve un mensaje de error o null.
function checkFile(kind, file) {
  const rule = LIMITS[kind];
  const ext = path.extname(file.originalname || '').toLowerCase();
  if (!rule.exts.includes(ext)) return `El archivo "${kind}" debe ser ${rule.exts.join(', ')}`;
  if (file.size === 0) return `El archivo "${kind}" está vacío`;
  if (file.size > rule.maxBytes) return `El archivo "${kind}" pasa del máximo de ${Math.round(rule.maxBytes / 1024)} KB`;
  const buf = file.buffer;
  if (kind === 'script') {
    if (buf.includes(0)) return 'El script no es texto';
    try { new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return 'El script debe estar en UTF-8'; }
  } else if (ext === '.pdf' && buf.subarray(0, 5).toString('latin1') !== '%PDF-') {
    return 'El documento no es un PDF válido';
  } else if (ext !== '.pdf' && buf.includes(0)) {
    return 'El documento no es texto';
  }
  return null;
}

// Middleware: parsea el multipart, exige "script" y valida cada archivo. Deja req.uploads.
function receiveUploads(req, res, next) {
  parser(req, res, (err) => {
    if (err) {
      const tooBig = err.code === 'LIMIT_FILE_SIZE';
      return res.status(tooBig ? 413 : 400).json({ error: tooBig ? 'Archivo demasiado grande' : 'Envío de archivos inválido' });
    }
    const script = req.files?.script?.[0];
    const document = req.files?.document?.[0];
    if (!script) return res.status(400).json({ error: 'Falta el archivo "script"' });
    for (const [kind, file] of [['script', script], ['document', document]]) {
      if (!file) continue;
      const problem = checkFile(kind, file);
      if (problem) return res.status(400).json({ error: problem });
    }
    req.uploads = { script, document: document || null };
    return next();
  });
}

module.exports = { receiveUploads, checkFile, cleanName, LIMITS };
