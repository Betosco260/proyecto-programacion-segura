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


module.exports = router;
