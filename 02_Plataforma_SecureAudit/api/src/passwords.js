'use strict';
const bcrypt = require('bcryptjs');

// bcrypt solo usa los primeros 72 bytes: se rechaza más largo para no truncar en silencio.
const MAX_BYTES = 72;
const MIN_CHARS = 10;

function checkPolicy(password) {
  if (typeof password !== 'string') return 'La contraseña es obligatoria';
  if (password.length < MIN_CHARS) return `La contraseña debe tener al menos ${MIN_CHARS} caracteres`;
  if (Buffer.byteLength(password, 'utf8') > MAX_BYTES) return `La contraseña no puede pasar de ${MAX_BYTES} bytes`;
  return null;
}

const hashPassword = (password, cost) => bcrypt.hash(password, cost);
const verifyPassword = (password, hash) => bcrypt.compare(password, hash);

// Hash falso para comparar cuando el usuario no existe: el login tarda lo mismo
// exista o no el usuario y no filtra qué usuarios están registrados.
function makeDummyHash(cost) {
  return bcrypt.hashSync('contraseña-que-nadie-usa', cost);
}

module.exports = { checkPolicy, hashPassword, verifyPassword, makeDummyHash, MIN_CHARS, MAX_BYTES };
