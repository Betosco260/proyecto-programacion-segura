'use strict';
require('express-async-errors');
const path = require('node:path');
const express = require('express');
const multer = require('multer');
const rateLimit = require('express-rate-limit');
const { query } = require('../lib/db');
const config = require('../lib/config');
const { authenticate, requireRole } = require('../lib/auth');
const audit = require('../lib/audit');
const filesLib = require('../lib/files');
const queueLib = require('../lib/queue');
const { analyze, verdict } = require('../lib/static-analysis');
const { shellcheck } = require('../lib/shellcheck');

const router = express.Router();
router.use(authenticate);

const LANGUAGE_BY_EXT = { '.py': 'python', '.sh': 'bash' };
const MIME_BY_EXT = { '.pdf': 'application/pdf', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8' };

let store; let queue;
const getStore = () => (store ||= filesLib.createFileStore());
const getQueue = () => (queue ||= queueLib.createQueue());

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.limits.documentBytes, files: 2, fields: 5 },
});
const submitLimiter = rateLimit({
  windowMs: 60 * 1000, limit: Number(process.env.SUBMIT_RATE_MAX || 10), standardHeaders: true, legacyHeaders: false,
  keyGenerator: (req) => `u${req.user.id}`, message: { error: 'Demasiados envíos; espere un minuto' },
});

const COLUMNS = `s.id, s.case_id, JSON_VALUE(s.case_snapshot, '$.title') AS case_title,
  JSON_VALUE(s.case_snapshot, '$.stride') AS stride, s.user_id, u.username, s.status, s.failure_reason,
  s.exit_code, s.duration_ms, s.created_at, s.started_at, s.finished_at`;
const FROM = 'FROM submissions s JOIN users u ON u.id = s.user_id';

router.post('/cases/:id(\\d+)', requireRole('analyst'), submitLimiter,
  upload.fields([{ name: 'script', maxCount: 1 }, { name: 'document', maxCount: 1 }]),
  async (req, res) => {
    const caseId = Number(req.params.id);
    const cases = await query(`SELECT title, stride, language, timeout_seconds, init_script,
      validation_input, expected_output, sanitize_script, final_script FROM cases WHERE id = ? AND published = 1`, [caseId]);
    if (!cases.length) return res.status(404).json({ error: 'Caso no encontrado' });

    const scriptFile = req.files?.script?.[0];
    const docFile = req.files?.document?.[0];
    if (!scriptFile) return res.status(400).json({ error: 'El script es obligatorio' });

    const language = LANGUAGE_BY_EXT[path.extname(String(scriptFile.originalname || '')).toLowerCase()];
    const problem = filesLib.checkFile('script', scriptFile)
      || (language !== cases[0].language ? `Este caso requiere un script ${cases[0].language}` : null)
      || (docFile ? filesLib.checkFile('document', docFile) : null);
    if (problem) {
      await audit.record({ user: req.user, action: 'submission.reject', entity: 'case', entityId: caseId, outcome: 'denied', ip: req.ip, detail: problem });
      const status = /máximo/.test(problem) ? 413 : 400;
      return res.status(status).json({ error: problem });
    }

    const [{ pending }] = await query("SELECT COUNT(*) AS pending FROM submissions WHERE user_id = ? AND status IN ('queued','running')", [req.user.id]);
    if (Number(pending) >= config.limits.maxPendingPerUser) {
      return res.status(429).json({ error: `Tiene ${pending} auditorías pendientes; espere a que terminen` });
    }

    const source = scriptFile.buffer.toString('utf8');
    const findings = [...analyze(source), ...(language === 'bash' ? await shellcheck(source) : [])];
    const staticVerdict = verdict(findings);

    const saved = [];
    const saveFile = async (file, kind) => {
      const stored = await getStore().save(file.buffer);
      saved.push(stored.storedName);
      const r = await query(
        'INSERT INTO files (owner_id, kind, original_name, stored_name, size_bytes, sha256) VALUES (?,?,?,?,?,?)',
        [req.user.id, kind, filesLib.cleanName(file.originalname), stored.storedName, stored.sizeBytes, stored.sha256]);
      return r.insertId;
    };
    let scriptId; let docId = null;
    try {
      scriptId = await saveFile(scriptFile, 'script');
      if (docFile) docId = await saveFile(docFile, 'document');
    } catch (err) {
      await Promise.all(saved.map((name) => getStore().remove(name).catch(() => {})));
      throw err;
    }

    // Los rechazos se conservan como evidencia sin enviar el script al ejecutor.
    if (!staticVerdict.approved) {

      const stages = { stages: [{ key: 'static', name: 'Evaluación estática', ok: false, message: `Rechazada: ${staticVerdict.reason}` }], stdout: '', stderr: '' };
      const rej = await query(
        `INSERT INTO submissions (case_id, user_id, script_file_id, doc_file_id, case_snapshot, static_findings, stages, status, failure_reason, finished_at)
         VALUES (?,?,?,?,?,?,?, 'failed', ?, NOW())`,
        [caseId, req.user.id, scriptId, docId, JSON.stringify(cases[0]), JSON.stringify(findings), JSON.stringify(stages),
          `Rechazada por evaluación estática: ${staticVerdict.reason}`.slice(0, 255)]);
      await audit.record({ user: req.user, action: 'submission.static_reject', entity: 'submission', entityId: rej.insertId, outcome: 'denied', ip: req.ip, detail: staticVerdict.reason });
      return res.status(201).json({ id: rej.insertId, status: 'failed', static: 'rejected' });
    }

    const r = await query(
      "INSERT INTO submissions (case_id, user_id, script_file_id, doc_file_id, case_snapshot, static_findings, status) VALUES (?,?,?,?,?,?, 'queued')",
      [caseId, req.user.id, scriptId, docId, JSON.stringify(cases[0]), JSON.stringify(findings)]);
    try {
      await getQueue().enqueue(r.insertId, req.user.id);
    } catch (err) {

      const tooMany = err.code === 'TOO_MANY_PENDING';
      // Si falla el encolado, el intento ya existe y quedaría pendiente indefinidamente.
      await query("UPDATE submissions SET status = 'failed', failure_reason = ?, finished_at = NOW() WHERE id = ?",
        [(tooMany ? 'Demasiados intentos pendientes' : 'No se pudo encolar la auditoría').slice(0, 255), r.insertId]);
      await audit.record({ user: req.user, action: 'submission.enqueue', entity: 'submission', entityId: r.insertId, outcome: 'error', ip: req.ip, detail: tooMany ? 'límite de pendientes' : 'cola no disponible' });
      if (tooMany) return res.status(429).json({ error: err.message });
      console.error(err);
      return res.status(503).json({ error: 'No se pudo encolar la auditoría; intente de nuevo' });
    }
    await audit.record({ user: req.user, action: 'submission.create', entity: 'submission', entityId: r.insertId, ip: req.ip, detail: `caso ${caseId}` });
    return res.status(202).json({ id: r.insertId, status: 'queued' });
  });

async function loadAuthorized(req, res) {
  const rows = await query(`SELECT ${COLUMNS}, JSON_VALUE(s.case_snapshot, '$.timeout_seconds') AS timeout_seconds,
    s.script_file_id, s.doc_file_id, s.static_findings, s.stages ${FROM} WHERE s.id = ?`, [Number(req.params.id)]);
  const sub = rows[0];

  if (!sub || (req.user.role !== 'auditor' && sub.user_id !== req.user.id)) {
    await audit.record({ user: req.user, action: 'submission.access', entity: 'submission', entityId: Number(req.params.id), outcome: 'denied', ip: req.ip });
    // El mismo 404 evita revelar si existe un intento de otro analista.
    res.status(404).json({ error: 'Intento no encontrado' });
    return null;
  }
  for (const key of ['static_findings', 'stages']) {
    if (typeof sub[key] === 'string') { try { sub[key] = JSON.parse(sub[key]); } catch { sub[key] = null; } }
  }
  return sub;
}

router.get('/', async (req, res) => {
  const where = []; const params = [];
  if (req.user.role !== 'auditor') { where.push('s.user_id = ?'); params.push(req.user.id); }
  if (['queued', 'running', 'approved', 'failed'].includes(req.query.status)) { where.push('s.status = ?'); params.push(req.query.status); }
  if (req.user.role === 'auditor' && /^\d+$/.test(String(req.query.case_id || ''))) { where.push('s.case_id = ?'); params.push(Number(req.query.case_id)); }
  const rows = await query(`SELECT ${COLUMNS} ${FROM} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY s.id DESC LIMIT 200`, params);
  return res.json(rows);
});

router.get('/:id(\\d+)', async (req, res) => {
  const sub = await loadAuthorized(req, res);
  if (!sub) return null;
  delete sub.script_file_id; delete sub.doc_file_id;
  return res.json(sub);
});

router.get('/:id(\\d+)/source', async (req, res) => {
  const sub = await loadAuthorized(req, res);
  if (!sub) return null;
  const [file] = await query('SELECT stored_name, original_name, sha256 FROM files WHERE id = ?', [sub.script_file_id]);
  const content = (await getStore().read(file.stored_name)).toString('utf8');
  await audit.record({ user: req.user, action: 'submission.view_source', entity: 'submission', entityId: sub.id, ip: req.ip });
  return res.json({ name: file.original_name, sha256: file.sha256, content });
});

function buildReport(sub, file) {
  const stages = sub.stages?.stages || [];
  const lines = [
    'SECUREAUDIT - REPORTE DE AUDITORIA', '='.repeat(60),
    `Intento:       #${sub.id}`, `Incidente:     ${sub.case_title} (STRIDE ${sub.stride})`,
    `Analista:      ${sub.username}`, `Estado:        ${sub.status === 'approved' ? 'APROBADA' : sub.status === 'failed' ? 'AUDITORIA FALLIDA' : sub.status}`,
    `Motivo:        ${sub.failure_reason || '-'}`, `Recibido:      ${new Date(sub.created_at).toISOString()}`,
    `Finalizado:    ${sub.finished_at ? new Date(sub.finished_at).toISOString() : '-'}`, `Duracion:      ${sub.duration_ms ?? '-'} ms`,
    `Script:        ${file.original_name}  sha256=${file.sha256}`, `Limite tiempo: ${sub.timeout_seconds} s`, '',
    'SECUENCIA DE EVALUACION', '-'.repeat(60),
    ...stages.map((st) => `[${st.ok ? ' OK ' : 'FALLA'}] ${st.name}: ${st.message}`), '',
    'EVALUACION ESTATICA', '-'.repeat(60),
    ...((sub.static_findings || []).length ? sub.static_findings.map((f) => `${f.rule} [${f.severity}] linea ${f.line}: ${f.message}`) : ['Sin hallazgos']), '',
    'SALIDA DEL SCRIPT', '-'.repeat(60), sub.stages?.stdout || '(vacia)', '',
  ];
  return lines.join('\n');
}

router.get('/:id(\\d+)/report', async (req, res) => {
  const sub = await loadAuthorized(req, res);
  if (!sub) return null;
  const [file] = await query('SELECT original_name, sha256 FROM files WHERE id = ?', [sub.script_file_id]);
  await audit.record({ user: req.user, action: 'submission.report', entity: 'submission', entityId: sub.id, ip: req.ip });
  res.set({ 'Content-Type': 'text/plain; charset=utf-8', 'Content-Disposition': `attachment; filename="reporte_intento_${sub.id}.txt"`, 'X-Content-Type-Options': 'nosniff' });
  return res.send(buildReport(sub, file));
});

router.get('/:id(\\d+)/document', async (req, res) => {
  const sub = await loadAuthorized(req, res);
  if (!sub) return null;
  if (!sub.doc_file_id) return res.status(404).json({ error: 'Sin documento adjunto' });
  const [file] = await query('SELECT stored_name, original_name FROM files WHERE id = ?', [sub.doc_file_id]);
  const buffer = await getStore().read(file.stored_name);
  const mime = MIME_BY_EXT[path.extname(file.original_name).toLowerCase()] || 'application/octet-stream';
  await audit.record({ user: req.user, action: 'submission.download_document', entity: 'submission', entityId: sub.id, ip: req.ip });
  res.set({ 'Content-Type': mime, 'Content-Disposition': `attachment; filename="${file.original_name.replace(/"/g, '')}"`, 'X-Content-Type-Options': 'nosniff' });
  return res.send(buffer);
});

module.exports = router;
