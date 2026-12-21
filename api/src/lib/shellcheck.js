'use strict';
const { spawn } = require('node:child_process');

const LEVELS = { error: 'alta', warning: 'media', info: 'baja', style: 'baja' };

function shellcheck(source) {
  return new Promise((resolve) => {
    const child = spawn('shellcheck', ['-f', 'json', '-s', 'bash', '-'], { stdio: ['pipe', 'pipe', 'ignore'] });
    let out = '';
    const timer = setTimeout(() => child.kill('SIGKILL'), 5000);
    child.stdout.on('data', (d) => { if (out.length < 500000) out += d; });
    // Si ShellCheck no arranca, solo quedan los hallazgos del análisis por patrones.
    child.on('error', () => { clearTimeout(timer); resolve([]); });
    child.on('close', () => {
      clearTimeout(timer);
      try {
        resolve(JSON.parse(out || '[]').slice(0, 40).map((c) => ({
          rule: `SC${c.code}`, severity: LEVELS[c.level] || 'baja', line: c.line, message: c.message, blocking: c.level === 'error', source: 'shellcheck',
        })));
      } catch { resolve([]); }
    });
    child.stdin.on('error', () => {});
    child.stdin.end(source);
  });
}

module.exports = { shellcheck };
