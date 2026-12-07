'use strict';
const express = require('express');
const { requireAuth, requireRole } = require('../middleware/auth');
const { receiveUploads, cleanName } = require('../upload');

const ID_RE = /^[1-9]\d{0,9}$/;
const toView = (s, withOwner) => ({
  id: s.id, case_id: s.case_id, status: s.status, score: s.score,
  has_document: s.document_file_id !== null && s.document_file_id !== undefined,
  created_at: s.created_at, updated_at: s.updated_at,
  ...(withOwner ? { username: s.username } : {}),
});

// Rutas de intentos y archivos. El Analista solo ve lo suyo; el Auditor ve todo.
// Si un Analista pide un intento ajeno responde 404 (igual que si no existiera): no revela ids.
function submissionsRouter({ repo, config, submissions, storage, enqueue }) {
  const router = express.Router();
  const auth = requireAuth({ repo, config });

  // POST /submissions/cases/:caseId  (multipart: script [.py], document [.pdf/.txt/.md] opcional)
  router.post('/cases/:caseId', auth, requireRole('analyst'), (req, res, next) => {
    if (!ID_RE.test(req.params.caseId)) return res.status(400).json({ error: 'Caso inválido' });
    return next();
  }, receiveUploads, async (req, res, next) => {
    const saved = [];
    try {
      const persist = async (file) => {
        const { storedName, sha256 } = await storage.save(file.buffer);
        saved.push(storedName);
        return { originalName: cleanName(file.originalname), storedName, size: file.size, sha256 };
      };
      const script = await persist(req.uploads.script);
      const document = req.uploads.document ? await persist(req.uploads.document) : null;
      const created = await submissions.create({ userId: req.user.id, caseId: Number(req.params.caseId), script, document });
      await enqueue(created.id);
      return res.status(202).json({ submission: toView(created, false) });
    } catch (err) {
      // Si algo falla no se dejan archivos huérfanos en disco.
      await Promise.allSettled(saved.map((n) => storage.remove(n)));
      return next(err);
    }
  });

  const visible = async (req) => {
    if (!ID_RE.test(req.params.id)) return null;
    const s = await submissions.get(Number(req.params.id));
    if (!s) return null;
    return req.user.role === 'auditor' || s.user_id === req.user.id ? s : null;
  };

  router.get('/', auth, async (req, res, next) => {
    try {
      const auditor = req.user.role === 'auditor';
      const rows = await submissions.list({ userId: auditor ? null : req.user.id });
      return res.json({ submissions: rows.map((s) => toView(s, auditor)) });
    } catch (err) { return next(err); }
  });

  router.get('/:id', auth, async (req, res, next) => {
    try {
      const s = await visible(req);
      return s ? res.json({ submission: toView(s, req.user.role === 'auditor') }) : res.status(404).json({ error: 'Intento no encontrado' });
    } catch (err) { return next(err); }
  });

  router.get('/:id/report', auth, async (req, res, next) => {
    try {
      const s = await visible(req);
      if (!s) return res.status(404).json({ error: 'Intento no encontrado' });
      return res.json({ id: s.id, status: s.status, score: s.score, report: s.report });
    } catch (err) { return next(err); }
  });

  const download = (field) => async (req, res, next) => {
    try {
      const s = await visible(req);
      const fileId = s && s[field];
      if (!fileId) return res.status(404).json({ error: 'Archivo no encontrado' });
      const file = await submissions.getFile(fileId);
      if (!file) return res.status(404).json({ error: 'Archivo no encontrado' });
      const body = await storage.read(file.stored_name);
      // Siempre como descarga y sin que el navegador adivine el tipo: un archivo subido nunca se ejecuta ni se renderiza.
      res.set({
        'Content-Type': 'application/octet-stream',
        'Content-Disposition': `attachment; filename="${cleanName(file.original_name)}"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store',
      });
      return res.send(body);
    } catch (err) { return next(err); }
  };
  router.get('/:id/source', auth, download('script_file_id'));
  router.get('/:id/document', auth, download('document_file_id'));

  return router;
}

module.exports = { submissionsRouter };
