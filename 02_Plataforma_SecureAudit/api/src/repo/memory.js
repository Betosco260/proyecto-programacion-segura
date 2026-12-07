'use strict';
const { DuplicateUserError } = require('./mysql');

// Repositorio en memoria con la misma interfaz que el de MariaDB (se usa en las pruebas).
function createMemoryRepo(seed = []) {
  const users = seed.map((u, i) => ({ id: i + 1, active: 1, token_version: 0, ...u }));
  let nextId = users.length + 1;
  const copy = (u) => (u ? { ...u } : null);

  return {
    async findByUsername(username) { return copy(users.find((u) => u.username === username)); },
    async findById(id) { return copy(users.find((u) => u.id === Number(id))); },
    async create({ username, full_name: fullName, password_hash: hash, role }) {
      if (users.some((u) => u.username === username)) throw new DuplicateUserError('usuario duplicado');
      const user = { id: nextId++, username, full_name: fullName, password_hash: hash, role, active: 1, token_version: 0 };
      users.push(user);
      return copy(user);
    },
    async updatePassword(id, hash) {
      const user = users.find((u) => u.id === Number(id));
      user.password_hash = hash;
      user.token_version += 1;
      return copy(user);
    },
    _all: () => users,
  };
}

module.exports = { createMemoryRepo };
