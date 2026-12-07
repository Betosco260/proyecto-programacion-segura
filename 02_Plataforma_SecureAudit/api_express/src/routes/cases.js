'use strict';
require('express-async-errors');
const express = require('express');
const { z } = require('zod');
const { query } = require('../lib/db');
const { authenticate, requireRole } = require('../lib/auth');
const audit = require('../lib/audit');

const router = express.Router();
router.use(authenticate);

const caseSchema = z.object({
  title: z.string().trim().min(3).max(160),
  stride: z.enum(['S', 'T', 'R', 'I', 'D', 'E']),
  description: z.string().trim().min(10).max(5000),
  language: z.enum(['bash', 'python']).default('bash'),
  init_script: z.string().min(1).max(50000),
  validation_input: z.string().max(5000).default(''),
  expected_output: z.string().max(5000),
  sanitize_script: z.string().min(1).max(50000),
  final_script: z.string().min(1).max(50000),
  timeout_seconds: z.coerce.number().int().min(1).max(30).default(10),
  published: z.coerce.boolean().default(true),
});

const PUBLIC_COLUMNS = 'id, title, stride, description, language, timeout_seconds';

// Analista: solo ve casos publicados y NUNCA los verificadores ni la salida esperada (Divulgación).
router.get('/', async (req, res) => {
  if (req.user.role === 'auditor') {
    return res.json(await query('SELECT id, title, stride, language, timeout_seconds, published, created_at FROM cases ORDER BY id DESC'));
  }
  return res.json(await query(`SELECT ${PUBLIC_COLUMNS} FROM cases WHERE published = 1 ORDER BY id DESC`));
});

router.get('/:id(\\d+)', async (req, res) => {
  const columns = req.user.role === 'auditor' ? '*' : PUBLIC_COLUMNS;
  const rows = await query(`SELECT ${columns} FROM cases WHERE id = ?${req.user.role === 'auditor' ? '' : ' AND published = 1'}`, [Number(req.params.id)]);
  if (!rows.length) return res.status(404).json({ error: 'Caso no encontrado' });
  return res.json(rows[0]);
});

router.post('/', requireRole('auditor'), async (req, res) => {
  const parsed = caseSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') });
  const c = parsed.data;
  const r = await query(
    `INSERT INTO cases (title, stride, description, language, init_script, validation_input, expected_output,
       sanitize_script, final_script, timeout_seconds, published, created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
    [c.title, c.stride, c.description, c.language, c.init_script, c.validation_input, c.expected_output,
      c.sanitize_script, c.final_script, c.timeout_seconds, c.published ? 1 : 0, req.user.id]);
  await audit.record({ user: req.user, action: 'case.create', entity: 'case', entityId: r.insertId, ip: req.ip, detail: c.title });
  return res.status(201).json({ id: r.insertId });
});

router.put('/:id(\\d+)', requireRole('auditor'), async (req, res) => {
  const parsed = caseSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') });
  const c = parsed.data;
  const r = await query(
    `UPDATE cases SET title=?, stride=?, description=?, language=?, init_script=?, validation_input=?, expected_output=?,
       sanitize_script=?, final_script=?, timeout_seconds=?, published=? WHERE id=?`,
    [c.title, c.stride, c.description, c.language, c.init_script, c.validation_input, c.expected_output,
      c.sanitize_script, c.final_script, c.timeout_seconds, c.published ? 1 : 0, Number(req.params.id)]);
  if (!r.affectedRows) return res.status(404).json({ error: 'Caso no encontrado' });
  await audit.record({ user: req.user, action: 'case.update', entity: 'case', entityId: Number(req.params.id), ip: req.ip });
  return res.json({ ok: true });
});

router.post('/:id(\\d+)/publish', requireRole('auditor'), async (req, res) => {
  const published = req.body && req.body.published ? 1 : 0;
  const r = await query('UPDATE cases SET published = ? WHERE id = ?', [published, Number(req.params.id)]);
  if (!r.affectedRows) return res.status(404).json({ error: 'Caso no encontrado' });
  await audit.record({ user: req.user, action: published ? 'case.publish' : 'case.unpublish', entity: 'case', entityId: Number(req.params.id), ip: req.ip });
  return res.json({ ok: true });
});

module.exports = router;
