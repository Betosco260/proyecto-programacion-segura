'use strict';
const express = require('express');
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const { z } = require('zod');
const db = require('../lib/db');
const audit = require('../lib/audit');
const { sign, authenticate } = require('../lib/auth');

const router = express.Router();

const COST = Number(process.env.BCRYPT_COST || 12);
const MAX_FAILED = Number(process.env.LOGIN_MAX_FAILED || 5);        // intentos fallidos antes de bloquear
const LOCK_MINUTES = Number(process.env.LOGIN_LOCK_MINUTES || 15);   // duración del bloqueo
// Hash falso: si el usuario no existe se compara igual contra un hash, para que la respuesta tarde
// lo mismo y no revele qué usuarios están registrados.
const DUMMY_HASH = bcrypt.hashSync('contraseña-que-nadie-usa', COST);

// Límite por IP (Laravel manda la IP real en X-Forwarded-For). Frena la fuerza bruta distribuida entre cuentas.
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.AUTH_RATE_MAX || 30),
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Demasiadas solicitudes. Intenta más tarde.' },
});

// Valida con zod y devuelve { value } o { error } con el primer mensaje (en español, sin detalles internos).
function parse(schema, body) {
  const result = schema.safeParse(body ?? {});
  return result.success ? { value: result.data } : { error: result.error.issues[0].message };
}

const loginSchema = z.object({
  username: z.string('Usuario y contraseña son obligatorios').trim().min(1, 'Usuario y contraseña son obligatorios').max(40, 'Credenciales inválidas'),
  password: z.string('Usuario y contraseña son obligatorios').min(1, 'Usuario y contraseña son obligatorios').max(128, 'Credenciales inválidas'),
});

const publicUser = (u) => ({ id: u.id, username: u.username, full_name: u.full_name, role: u.role });

// POST /auth/login  { username, password } -> { token, user }
router.post('/login', limiter, async (req, res) => {
  const { value, error } = parse(loginSchema, req.body);
  if (error) return res.status(400).json({ error });

  const rows = await db.query(
    'SELECT id, username, full_name, password_hash, role, active, failed_logins, locked_until FROM users WHERE username = ?',
    [value.username.toLowerCase()],
  );
  const user = rows[0];

  // Cuenta bloqueada: no se prueba la contraseña (y tampoco cuenta como intento nuevo).
  if (user && user.locked_until && new Date(user.locked_until) > new Date()) {
    await audit.record({ user, action: 'auth.login', outcome: 'denied', ip: req.ip, detail: 'cuenta bloqueada' });
    return res.status(429).json({ error: 'Demasiados intentos fallidos. Intenta de nuevo en unos minutos.' });
  }

  const passwordOk = await bcrypt.compare(value.password, user ? user.password_hash : DUMMY_HASH);

  if (!user || !passwordOk) {
    if (user) {
      // Contraseña incorrecta de un usuario real: se cuenta el intento y al llegar al máximo se bloquea.
      const failed = user.failed_logins + 1;
      const lock = failed >= MAX_FAILED;
      await db.query('UPDATE users SET failed_logins = ?, locked_until = ? WHERE id = ?', [
        lock ? 0 : failed,
        lock ? new Date(Date.now() + LOCK_MINUTES * 60 * 1000) : null,
        user.id,
      ]);
      await audit.record({ user, action: 'auth.login', outcome: 'denied', ip: req.ip, detail: lock ? 'bloqueada por intentos fallidos' : 'contraseña incorrecta' });
    } else {
      // Sin usuario: no se guarda lo que escribieron (podría ser una contraseña tecleada en el campo equivocado).
      await audit.record({ action: 'auth.login', outcome: 'denied', ip: req.ip, detail: 'usuario desconocido' });
    }
    // Mismo mensaje y mismo código para usuario inexistente y contraseña incorrecta.
    return res.status(401).json({ error: 'Credenciales inválidas' });
  }

  if (!user.active) {
    await audit.record({ user, action: 'auth.login', outcome: 'denied', ip: req.ip, detail: 'cuenta desactivada' });
    return res.status(401).json({ error: 'Credenciales inválidas' });
  }

  if (user.failed_logins > 0 || user.locked_until) {
    await db.query('UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = ?', [user.id]);
  }
  await audit.record({ user, action: 'auth.login', outcome: 'ok', ip: req.ip });
  return res.json({ token: sign(user), user: publicUser(user) });
});

// ---- registro-perfil-contrasena:inicio
const passwordRule = z
  .string('La contraseña es obligatoria')
  .min(10, 'La contraseña debe tener al menos 10 caracteres')
  // bcrypt solo usa los primeros 72 bytes: se rechaza más largo para no truncar en silencio.
  .refine((p) => Buffer.byteLength(p, 'utf8') <= 72, 'La contraseña no puede pasar de 72 bytes');

const registerSchema = z.object({
  username: z.string('Usuario inválido').regex(/^[a-zA-Z0-9_.-]{3,40}$/, 'Usuario inválido (3 a 40 caracteres: letras, números, _ . -)'),
  full_name: z.string('El nombre completo es obligatorio').trim().min(3, 'El nombre completo debe tener entre 3 y 120 caracteres').max(120, 'El nombre completo debe tener entre 3 y 120 caracteres'),
  password: passwordRule,
});

const passwordChangeSchema = z.object({
  current_password: z.string('La contraseña actual es obligatoria').min(1, 'La contraseña actual es obligatoria').max(128, 'La contraseña actual es incorrecta'),
  new_password: passwordRule,
}).refine((d) => d.new_password !== d.current_password, { message: 'La contraseña nueva debe ser distinta a la actual', path: ['new_password'] });

// POST /auth/register  { username, full_name, password } -> 201 { user }
// El rol NUNCA viene del cliente (zod descarta campos extra): todo registro público es Analista.
router.post('/register', limiter, async (req, res) => {
  const { value, error } = parse(registerSchema, req.body);
  if (error) return res.status(400).json({ error });

  const username = value.username.toLowerCase();
  const hash = await bcrypt.hash(value.password, COST);
  try {
    const result = await db.query(
      "INSERT INTO users (username, full_name, password_hash, role) VALUES (?, ?, ?, 'analyst')",
      [username, value.full_name, hash],
    );
    const user = { id: result.insertId, username, full_name: value.full_name, role: 'analyst' };
    await audit.record({ user, action: 'auth.register', entity: 'user', entityId: user.id, ip: req.ip });
    return res.status(201).json({ user });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      await audit.record({ action: 'auth.register', outcome: 'denied', ip: req.ip, detail: 'usuario repetido' });
      return res.status(409).json({ error: 'Ese nombre de usuario ya existe' });
    }
    throw err;
  }
});

// GET /auth/me  (Bearer) -> { user }
router.get('/me', authenticate, async (req, res) => {
  const rows = await db.query('SELECT id, username, full_name, role FROM users WHERE id = ?', [req.user.id]);
  return res.json({ user: publicUser(rows[0]) });
});

// POST /auth/password  (Bearer) { current_password, new_password } -> { message }
// Sube token_version: los tokens anteriores quedan invalidados en cuanto auth.js compare esa versión.
router.post('/password', authenticate, async (req, res) => {
  const { value, error } = parse(passwordChangeSchema, req.body);
  if (error) return res.status(400).json({ error });

  const rows = await db.query('SELECT password_hash FROM users WHERE id = ?', [req.user.id]);
  if (!(await bcrypt.compare(value.current_password, rows[0].password_hash))) {
    await audit.record({ user: req.user, action: 'auth.password', outcome: 'denied', ip: req.ip, detail: 'contraseña actual incorrecta' });
    return res.status(401).json({ error: 'La contraseña actual es incorrecta' });
  }
  const hash = await bcrypt.hash(value.new_password, COST);
  await db.query(
    'UPDATE users SET password_hash = ?, token_version = token_version + 1, failed_logins = 0, locked_until = NULL WHERE id = ?',
    [hash, req.user.id],
  );
  await audit.record({ user: req.user, action: 'auth.password', ip: req.ip });
  return res.json({ message: 'Contraseña actualizada' });
});
// ---- registro-perfil-contrasena:fin

module.exports = router;
