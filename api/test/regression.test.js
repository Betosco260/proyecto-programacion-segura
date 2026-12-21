'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { analyze, verdict } = require('../src/lib/static-analysis');

test('identifica un bucle Bash cuya condición es el comando dos puntos', () => {
  const findings = analyze('while :; do printf "%s" "x"; done');
  assert.ok(findings.some(({ rule }) => rule === 'SA010'));
});

test('la detección de bucles conserva el número de línea', () => {
  assert.equal(analyze('#!/bin/bash\nwhile true; do :; done')[0].line, 2);
});

test('el análisis aprueba un script válido sin hallazgos', () => {
  assert.deepEqual(verdict(analyze('printf "%s" "hola"')), { approved: true, reason: null });
});
