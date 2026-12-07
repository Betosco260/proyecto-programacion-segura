'use strict';
const express = require('express');
const { validateLogin } = require('../validation');
const { verifyPassword } = require('../passwords');
const { signToken } = require('../tokens');
const { requireAuth } = require('../middleware/auth');

const publicUser = (u) => ({ id: u.id, username: u.username, full_name: u.full_name, role: u.role });

// POST /auth/login  { username, password } -> { token, user }
// GET  /auth/me     (Bearer) -> { user }
function loginRouter({ repo, config, dummyHash }) {
  const router = express.Router();

  router.post('/login', async (req, res, next) => {
    try {
      const { error, value } = validateLogin(req.body);
      if (error) return res.status(400).json({ error });

      const user = await repo.findByUsername(value.username);
      // Siempre se compara contra un hash (real o falso) para no filtrar si el usuario existe.
      const ok = await verifyPassword(value.password, user ? user.password_hash : dummyHash);
      if (!user || !ok || !user.active) {
        return res.status(401).json({ error: 'Credenciales inválidas' });
      }
      return res.json({ token: signToken(user, config.jwt), user: publicUser(user) });
    } catch (err) {
      return next(err);
    }
  });

  router.get('/me', requireAuth({ repo, config }), (req, res) => res.json({ user: req.user }));

  return router;
}

module.exports = { loginRouter, publicUser };
