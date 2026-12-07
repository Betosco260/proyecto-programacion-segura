'use strict';
const { verifyToken } = require('../tokens');

// Autenticación: exige "Authorization: Bearer <jwt>" válido y revisa en la base que el
// usuario siga activo y que el token no sea anterior a un cambio de contraseña.
function requireAuth({ repo, config }) {
  return async (req, res, next) => {
    const header = req.get('authorization') || '';
    const match = /^Bearer (.+)$/.exec(header);
    if (!match) return res.status(401).json({ error: 'No autenticado' });

    let payload;
    try {
      payload = verifyToken(match[1], config.jwt);
    } catch {
      return res.status(401).json({ error: 'Token inválido o vencido' });
    }

    try {
      const user = await repo.findById(payload.sub);
      if (!user || !user.active || user.token_version !== payload.tv) {
        return res.status(401).json({ error: 'Token inválido o vencido' });
      }
      req.user = { id: user.id, username: user.username, full_name: user.full_name, role: user.role };
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

// Autorización: el rol sale de la base de datos (req.user), nunca del cuerpo ni de la URL.
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'No autenticado' });
    if (!roles.includes(req.user.role)) return res.status(403).json({ error: 'No tiene permisos para esta acción' });
    return next();
  };
}

module.exports = { requireAuth, requireRole };
