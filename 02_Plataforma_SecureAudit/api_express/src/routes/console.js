'use strict';
require('express-async-errors');
const express = require('express');
const { query } = require('../lib/db');
const { authenticate, requireRole } = require('../lib/auth');

// Consola de supervisión (1.8): estadísticas de intentos, solo para el Auditor.
// La lista y la verificación de la bitácora viven en /audit (routes/audit.js).
const router = express.Router();
router.use(authenticate, requireRole('auditor'));

router.get('/stats', async (_req, res) => {
  const [totals] = await query(`SELECT COUNT(*) AS total, SUM(status = 'approved') AS approved, SUM(status = 'failed') AS failed,
    SUM(status IN ('queued','running')) AS pending FROM submissions`);
  const perCase = await query(`SELECT c.id, c.title, c.stride, COUNT(s.id) AS attempts, SUM(s.status = 'approved') AS approved, SUM(s.status = 'failed') AS failed
    FROM cases c LEFT JOIN submissions s ON s.case_id = c.id GROUP BY c.id ORDER BY c.id`);
  const perUser = await query(`SELECT u.username, u.full_name, COUNT(s.id) AS attempts, SUM(s.status = 'approved') AS approved
    FROM users u LEFT JOIN submissions s ON s.user_id = u.id WHERE u.role = 'analyst' GROUP BY u.id ORDER BY attempts DESC`);
  res.json({ totals, perCase, perUser });
});

module.exports = router;
