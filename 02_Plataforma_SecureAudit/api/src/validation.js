'use strict';
const { checkPolicy } = require('./passwords');

const USERNAME_RE = /^[a-zA-Z0-9_.-]{3,40}$/;
const isString = (v) => typeof v === 'string';

// Cada validador devuelve { error } o { value }. Solo se aceptan cadenas
// (evita que lleguen objetos o arreglos inesperados a la base de datos).
function validateLogin(body = {}) {
  const { username, password } = body;
  if (!isString(username) || !isString(password) || !username || !password || password.length > 128) {
    return { error: 'Usuario y contraseña son obligatorios' };
  }
  return { value: { username: username.trim().toLowerCase(), password } };
}

function validateRegister(body = {}) {
  const { username, full_name: fullName, password } = body;
  if (!isString(username) || !USERNAME_RE.test(username)) {
    return { error: 'Usuario inválido (3 a 40 caracteres: letras, números, _ . -)' };
  }
  if (!isString(fullName) || fullName.trim().length < 3 || fullName.trim().length > 120) {
    return { error: 'El nombre completo debe tener entre 3 y 120 caracteres' };
  }
  const policy = checkPolicy(password);
  if (policy) return { error: policy };
  // El rol NUNCA se lee del cuerpo: todo registro público es Analista.
  return { value: { username: username.toLowerCase(), full_name: fullName.trim(), password } };
}

function validatePasswordChange(body = {}) {
  const { current_password: current, new_password: next } = body;
  if (!isString(current) || !current || current.length > 128) return { error: 'La contraseña actual es obligatoria' };
  const policy = checkPolicy(next);
  if (policy) return { error: policy };
  if (next === current) return { error: 'La contraseña nueva debe ser distinta a la actual' };
  return { value: { current_password: current, new_password: next } };
}

module.exports = { validateLogin, validateRegister, validatePasswordChange };
