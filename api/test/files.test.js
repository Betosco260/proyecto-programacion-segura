'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { checkFile } = require('../src/lib/files');

const limits = { scriptBytes: 100, documentBytes: 200 };
function validate(kind, originalname, content) {
  return checkFile(kind, { originalname, buffer: Buffer.from(content) }, limits);
}

test('acepta un script Python y rechaza extensiones desconocidas', () => {
  assert.equal(validate('script', 'ejemplo.py', 'print(1)'), null);
  assert.match(validate('script', 'ejemplo.exe', 'print(1)'), /debe ser/);
});

test('rechaza scripts vacíos, binarios y demasiado grandes', () => {
  assert.match(validate('script', 'ejemplo.py', ''), /vacío/);
  assert.match(validate('script', 'ejemplo.py', [0, 1, 2]), /no es texto/);
  assert.match(validate('script', 'ejemplo.py', 'x'.repeat(101)), /máximo/);
});

test('acepta la firma PDF y rechaza texto renombrado', () => {
  assert.equal(validate('document', 'ejemplo.pdf', '%PDF-1.7'), null);
  assert.match(validate('document', 'ejemplo.pdf', 'texto'), /PDF válido/);
});
