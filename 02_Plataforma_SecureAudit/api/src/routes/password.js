'use strict';
const express = require('express');
const { validatePasswordChange } = require('../validation');
const { hashPassword, verifyPassword } = require('../passwords');
const { signToken } = require('../tokens');
const { requireAuth } = require('../middleware/auth');

// POST /auth/password  (Bearer) { current_password, new_password } -> { message, token }
// Devuelve un token nuevo: los emitidos antes del cambio dejan de servir.
function passwordRouter({ repo, config }) {
  const router = express.Router();

  router.post('/password', requireAuth({ repo, config }), async (req, res, next) => {
    try {
      const { error, value } = validatePasswordChange(req.body);
      if (error) return res.status(400).json({ error });

      const user = await repo.findById(req.user.id);
      if (!(await verifyPassword(value.current_password, user.password_hash))) {
        return res.status(401).json({ error: 'La contraseña actual es incorrecta' });
      }
      const updated = await repo.updatePassword(user.id, await hashPassword(value.new_password, config.bcryptCost));
      return res.json({ message: 'Contraseña actualizada', token: signToken(updated, config.jwt) });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}

module.exports = { passwordRouter };
