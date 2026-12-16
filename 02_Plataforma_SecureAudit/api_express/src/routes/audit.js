'use strict';
require('express-async-errors');
const express = require('express');
const { z } = require('zod');
const { query } = require('../lib/db');
const { authenticate, requireRole } = require('../lib/auth');
const audit = require('../lib/audit');

// Bitácora de auditoría: solo lectura y verificación, y solo para el Auditor.
// Nada aquí modifica ni borra registros (el usuario de BD ni siquiera tiene UPDATE/DELETE).
const router = express.Router();
router.use(authenticate, requireRole('auditor'));

const listSchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  before: z.coerce.number().int().min(1).optional(),
  outcome: z.enum(['ok', 'denied', 'error']).optional(),
}).strict();

router.get('/', async (req, res) => {
  const parsed = listSchema.safeParse(req.query);
  if (!parsed.success) return res.status(400).json({ error: 'Parámetros inválidos' });
  const { limit, before, outcome } = parsed.data;

  const where = []; const params = [];
  if (before !== undefined) { where.push('id < ?'); params.push(before); }
  if (outcome !== undefined) { where.push('outcome = ?'); params.push(outcome); }
  // LIMIT va interpolado porque ya es un entero validado por zod (1..200); el resto va parametrizado.
  const rows = await query(
    `SELECT id, created_at, username, action, entity, entity_id, outcome, ip, detail, LEFT(row_hash, 12) AS hash_corto
       FROM audit_log ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY id DESC LIMIT ${limit}`,
    params,
  );
  res.json({ rows, next_before: rows.length === limit ? rows[rows.length - 1].id : null });
});

// Recalcula toda la cadena de hashes. La verificación también queda registrada.
router.post('/verify', async (req, res) => {
  const result = await audit.verifyChain();
  await audit.record({
    user: req.user, action: 'audit.verify', entity: 'audit_log', ip: req.ip,
    detail: result.ok ? `cadena íntegra (${result.total} registros)` : `cadena rota en el registro ${result.brokenAt}`,
  });
  res.json(result);
});

module.exports = router;
