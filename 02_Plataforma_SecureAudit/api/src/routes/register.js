'use strict';
const express = require('express');
const { validateRegister } = require('../validation');
const { hashPassword } = require('../passwords');
const { DuplicateUserError } = require('../repo/mysql');
const { publicUser } = require('./login');

// POST /auth/register  { username, full_name, password } -> 201 { user }  (siempre rol "analyst")
function registerRouter({ repo, config }) {
  const router = express.Router();

  router.post('/register', async (req, res, next) => {
    try {
      const { error, value } = validateRegister(req.body);
      if (error) return res.status(400).json({ error });

      const hash = await hashPassword(value.password, config.bcryptCost);
      const user = await repo.create({ username: value.username, full_name: value.full_name, password_hash: hash, role: 'analyst' });
      return res.status(201).json({ user: publicUser(user) });
    } catch (err) {
      if (err instanceof DuplicateUserError) return res.status(409).json({ error: 'Ese nombre de usuario ya existe' });
      return next(err);
    }
  });

  return router;
}

module.exports = { registerRouter };
