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

// 1.4 Recepción y validación de soluciones. Un Analista envía un script (y un documento opcional) para un caso;
// la API valida, hace la evaluación estática (1.5), guarda los archivos en el volumen privado (1.11),
// registra el intento (1.13) y lo encola para el worker (1.6). Aquí nunca se ejecuta código del usuario.
const router = express.Router();
router.use(authenticate);

const LANGUAGE_BY_EXT = { '.py': 'python', '.sh': 'bash' };
const MIME_BY_EXT = { '.pdf': 'application/pdf', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8' };

// Carga perezosa: así las pruebas pueden sustituir la cola y el almacén sin abrir Redis ni escribir en disco.
let store; let queue;
const getStore = () => (store ||= filesLib.createFileStore());
const getQueue = () => (queue ||= queueLib.createQueue());

const upload = multer({
  storage: multer.memoryStorage(), // nunca se escribe con el nombre del cliente
  limits: { fileSize: config.limits.documentBytes, files: 2, fields: 5 },
});
const submitLimiter = rateLimit({
  windowMs: 60 * 1000, limit: Number(process.env.SUBMIT_RATE_MAX || 10), standardHeaders: true, legacyHeaders: false,
  keyGenerator: (req) => `u${req.user.id}`, message: { error: 'Demasiados envíos; espere un minuto' },
});

const COLUMNS = `s.id, s.case_id, c.title AS case_title, c.stride, s.user_id, u.username, s.status, s.failure_reason,
  s.exit_code, s.duration_ms, s.created_at, s.started_at, s.finished_at`;
const FROM = 'FROM submissions s JOIN cases c ON c.id = s.case_id JOIN users u ON u.id = s.user_id';

router.post('/cases/:id(\\d+)', requireRole('analyst'), submitLimiter,
  upload.fields([{ name: 'script', maxCount: 1 }, { name: 'document', maxCount: 1 }]),
  async (req, res) => {
    const caseId = Number(req.params.id);
    const cases = await query('SELECT id, language FROM cases WHERE id = ? AND published = 1', [caseId]);
    if (!cases.length) return res.status(404).json({ error: 'Caso no encontrado' });

    const scriptFile = req.files?.script?.[0];
    const docFile = req.files?.document?.[0];
    if (!scriptFile) return res.status(400).json({ error: 'El script es obligatorio' });

    // Validación de extensión, firma, UTF-8 y tamaño; el lenguaje debe ser el que pide el caso.
    const language = LANGUAGE_BY_EXT[path.extname(String(scriptFile.originalname || '')).toLowerCase()];
    const problem = filesLib.checkFile('script', scriptFile)
      || (language !== cases[0].language ? `Este caso requiere un script ${cases[0].language}` : null)
      || (docFile ? filesLib.checkFile('document', docFile) : null);
    if (problem) {
      await audit.record({ user: req.user, action: 'submission.reject', entity: 'case', entityId: caseId, outcome: 'denied', ip: req.ip, detail: problem });
      const status = /máximo/.test(problem) ? 413 : 400;
      return res.status(status).json({ error: problem });
    }

    // Control de saturación (DoS): máximo de intentos pendientes por analista.
    const [{ pending }] = await query("SELECT COUNT(*) AS pending FROM submissions WHERE user_id = ? AND status IN ('queued','running')", [req.user.id]);
    if (Number(pending) >= config.limits.maxPendingPerUser) {
      return res.status(429).json({ error: `Tiene ${pending} auditorías pendientes; espere a que terminen` });
    }

    // 1.5 Evaluación estática: patrones peligrosos y ShellCheck (solo Bash). El código no se ejecuta.
    const source = scriptFile.buffer.toString('utf8');
    const findings = [...analyze(source), ...(language === 'bash' ? await shellcheck(source) : [])];
    const staticVerdict = verdict(findings);

    // 1.11 Archivos privados: nombre UUID, permisos 0600; en la base solo se guardan los metadatos.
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

    if (!staticVerdict.approved) {
      // Rechazado por 1.5: se registra el intento (con su motivo) pero NO se encola ni se ejecuta.
      const stages = { stages: [{ key: 'static', name: 'Evaluación estática', ok: false, message: `Rechazada: ${staticVerdict.reason}` }], stdout: '', stderr: '' };
      const rej = await query(
        `INSERT INTO submissions (case_id, user_id, script_file_id, doc_file_id, static_findings, stages, status, failure_reason, finished_at)
         VALUES (?,?,?,?,?,?, 'failed', ?, NOW())`,
        [caseId, req.user.id, scriptId, docId, JSON.stringify(findings), JSON.stringify(stages),
          `Rechazada por evaluación estática: ${staticVerdict.reason}`.slice(0, 255)]);
      await audit.record({ user: req.user, action: 'submission.static_reject', entity: 'submission', entityId: rej.insertId, outcome: 'denied', ip: req.ip, detail: staticVerdict.reason });
      return res.status(201).json({ id: rej.insertId, status: 'failed', static: 'rejected' });
    }

    const r = await query(
      "INSERT INTO submissions (case_id, user_id, script_file_id, doc_file_id, static_findings, status) VALUES (?,?,?,?,?, 'queued')",
      [caseId, req.user.id, scriptId, docId, JSON.stringify(findings)]);
    try {
      await getQueue().enqueue(r.insertId, req.user.id);
    } catch (err) {
      // Si la cola no acepta el trabajo, el intento no se queda en "queued" para siempre.
      const tooMany = err.code === 'TOO_MANY_PENDING';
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
  const rows = await query(`SELECT ${COLUMNS}, s.script_file_id, s.doc_file_id, s.static_findings, s.stages ${FROM} WHERE s.id = ?`, [Number(req.params.id)]);
  const sub = rows[0];
  // Un analista solo accede a lo propio; se responde 404 para no confirmar la existencia de intentos ajenos.
  if (!sub || (req.user.role !== 'auditor' && sub.user_id !== req.user.id)) {
    await audit.record({ user: req.user, action: 'submission.access', entity: 'submission', entityId: Number(req.params.id), outcome: 'denied', ip: req.ip });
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

// Código fuente enviado: solo el dueño y el Auditor (Divulgación de información).
router.get('/:id(\\d+)/source', async (req, res) => {
  const sub = await loadAuthorized(req, res);
  if (!sub) return null;
  const [file] = await query('SELECT stored_name, original_name, sha256 FROM files WHERE id = ?', [sub.script_file_id]);
  const content = (await getStore().read(file.stored_name)).toString('utf8');
  await audit.record({ user: req.user, action: 'submission.view_source', entity: 'submission', entityId: sub.id, ip: req.ip });
  return res.json({ name: file.original_name, sha256: file.sha256, content });
});

function buildReport(sub, file, caseRow) {
  const stages = sub.stages?.stages || [];
  const lines = [
    'SECUREAUDIT - REPORTE DE AUDITORIA', '='.repeat(60),
    `Intento:       #${sub.id}`, `Incidente:     ${sub.case_title} (STRIDE ${sub.stride})`,
    `Analista:      ${sub.username}`, `Estado:        ${sub.status === 'approved' ? 'APROBADA' : sub.status === 'failed' ? 'AUDITORIA FALLIDA' : sub.status}`,
    `Motivo:        ${sub.failure_reason || '-'}`, `Recibido:      ${new Date(sub.created_at).toISOString()}`,
    `Finalizado:    ${sub.finished_at ? new Date(sub.finished_at).toISOString() : '-'}`, `Duracion:      ${sub.duration_ms ?? '-'} ms`,
    `Script:        ${file.original_name}  sha256=${file.sha256}`, `Limite tiempo: ${caseRow.timeout_seconds} s`, '',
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
  const [caseRow] = await query('SELECT timeout_seconds FROM cases WHERE id = ?', [sub.case_id]);
  await audit.record({ user: req.user, action: 'submission.report', entity: 'submission', entityId: sub.id, ip: req.ip });
  res.set({ 'Content-Type': 'text/plain; charset=utf-8', 'Content-Disposition': `attachment; filename="reporte_intento_${sub.id}.txt"`, 'X-Content-Type-Options': 'nosniff' });
  return res.send(buildReport(sub, file, caseRow));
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
