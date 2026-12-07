'use strict';
require('express-async-errors');
const express = require('express');
const bcrypt = require('bcryptjs');
const { z } = require('zod');
const { query } = require('../lib/db');
const { authenticate, requireRole } = require('../lib/auth');
const audit = require('../lib/audit');

const router = express.Router();
router.use(authenticate, requireRole('auditor'));

const createSchema = z.object({
  username: z.string().regex(/^[a-zA-Z0-9_.-]{3,40}$/),
  full_name: z.string().trim().min(3).max(120),
  role: z.enum(['analyst', 'auditor']),
  password: z.string().min(10).max(128).regex(/[a-z]/).regex(/[A-Z]/).regex(/\d/),
});

router.get('/', async (_req, res) => {
  res.json(await query('SELECT id, username, full_name, role, active, created_at FROM users ORDER BY id'));
});

// Solo un Auditor puede crear cuentas de Auditor (el registro público solo crea Analistas).
router.post('/', async (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Datos inválidos (contraseña: 10+ caracteres con mayúscula, minúscula y número)' });
  const { username, full_name: fullName, role, password } = parsed.data;
  if ((await query('SELECT id FROM users WHERE username = ?', [username])).length) return res.status(409).json({ error: 'El usuario ya existe' });
  const r = await query('INSERT INTO users (username, full_name, password_hash, role) VALUES (?,?,?,?)', [username, fullName, await bcrypt.hash(password, 12), role]);
  await audit.record({ user: req.user, action: 'user.create', entity: 'user', entityId: r.insertId, ip: req.ip, detail: `${username} (${role})` });
  res.status(201).json({ id: r.insertId });
});

router.post('/:id(\\d+)/active', async (req, res) => {
  const id = Number(req.params.id);
  if (id === req.user.id) return res.status(400).json({ error: 'No puede desactivar su propia cuenta' });
  const active = req.body && req.body.active ? 1 : 0;
  const r = await query('UPDATE users SET active = ? WHERE id = ?', [active, id]);
  if (!r.affectedRows) return res.status(404).json({ error: 'Usuario no encontrado' });
  await audit.record({ user: req.user, action: active ? 'user.activate' : 'user.deactivate', entity: 'user', entityId: id, ip: req.ip });
  res.json({ ok: true });
});

module.exports = router;
