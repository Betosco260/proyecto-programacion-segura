'use strict';
const jwt = require('jsonwebtoken');
const config = require('./config');
const { query } = require('./db');

function sign(user) {
  return jwt.sign({ role: user.role, username: user.username }, config.jwt.secret, {
    algorithm: 'HS256',
    subject: String(user.id),
    issuer: config.jwt.issuer,
    audience: config.jwt.audience,
    expiresIn: config.jwt.expiresIn,
  });
}

/** Valida el JWT en CADA solicitud protegida (firma, algoritmo, emisor, audiencia, vencimiento y usuario vigente). */
async function authenticate(req, res, next) {
  const header = req.get('authorization') || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) return res.status(401).json({ error: 'Token requerido' });
  try {
    const claims = jwt.verify(token, config.jwt.secret, {
      algorithms: ['HS256'], issuer: config.jwt.issuer, audience: config.jwt.audience,
    });
    const rows = await query('SELECT id, username, role, active FROM users WHERE id = ?', [Number(claims.sub)]);
    // El rol se toma de la BD, no del token: una degradación de rol surte efecto de inmediato.
    if (!rows.length || !rows[0].active) return res.status(401).json({ error: 'Usuario no vigente' });
    req.user = { id: rows[0].id, username: rows[0].username, role: rows[0].role };
    return next();
  } catch {
    return res.status(401).json({ error: 'Token inválido o vencido' });
  }
}

function requireRole(...roles) {
  return async (req, res, next) => {
    if (roles.includes(req.user.role)) return next();
    const audit = require('./audit');
    await audit.record({ user: req.user, action: 'access.denied', outcome: 'denied', ip: req.ip, detail: `${req.method} ${req.originalUrl}` });
    return res.status(403).json({ error: 'Permisos insuficientes' });
  };
}

module.exports = { sign, authenticate, requireRole };
