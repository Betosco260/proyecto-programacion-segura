'use strict';
const jwt = require('jsonwebtoken');
const config = require('./config');
const { query } = require('./db');
const audit = require('./audit');

function sign(user) {
  return jwt.sign({ role: user.role, username: user.username, token_version: user.token_version }, config.jwt.secret, {
    algorithm: 'HS256',
    subject: String(user.id),
    issuer: config.jwt.issuer,
    audience: config.jwt.audience,
    expiresIn: config.jwt.expiresIn,
  });
}

async function authenticate(req, res, next) {
  const header = req.get('authorization') || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) return res.status(401).json({ error: 'Token requerido' });
  try {
    const claims = jwt.verify(token, config.jwt.secret, {
      algorithms: ['HS256'], issuer: config.jwt.issuer, audience: config.jwt.audience,
    });
    // Consultar el rol vigente permite aplicar cambios de permisos aunque el JWT siga válido.
    const rows = await query('SELECT id, username, role, active, token_version FROM users WHERE id = ?', [Number(claims.sub)]);

    if (!rows.length || !rows[0].active) return res.status(401).json({ error: 'Usuario no vigente' });
    if (!Number.isInteger(claims.token_version) || claims.token_version !== rows[0].token_version) {
      return res.status(401).json({ error: 'Sesión vencida. Vuelve a iniciar sesión.' });
    }
    req.user = { id: rows[0].id, username: rows[0].username, role: rows[0].role };
    return next();
  } catch {
    return res.status(401).json({ error: 'Token inválido o vencido' });
  }
}

function requireRole(...roles) {
  return async (req, res, next) => {
    if (roles.includes(req.user.role)) return next();
    await audit.record({ user: req.user, action: 'access.denied', outcome: 'denied', ip: req.ip, detail: `${req.method} ${req.originalUrl}` });
    return res.status(403).json({ error: 'Permisos insuficientes' });
  };
}

module.exports = { sign, authenticate, requireRole };
