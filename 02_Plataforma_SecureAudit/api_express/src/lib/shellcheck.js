'use strict';
const { spawn } = require('node:child_process');

const LEVELS = { error: 'alta', warning: 'media', info: 'baja', style: 'baja' };

/**
 * ShellCheck sobre scripts Bash enviados (análisis estático: el código NUNCA se ejecuta).
 * Se invoca sin shell, leyendo el script por stdin, con tiempo límite. Los "error" (sintaxis inválida) rechazan el envío.
 */
function shellcheck(source) {
  return new Promise((resolve) => {
    const child = spawn('shellcheck', ['-f', 'json', '-s', 'bash', '-'], { stdio: ['pipe', 'pipe', 'ignore'] });
    let out = '';
    const timer = setTimeout(() => child.kill('SIGKILL'), 5000);
    child.stdout.on('data', (d) => { if (out.length < 500000) out += d; });
    child.on('error', () => { clearTimeout(timer); resolve([]); }); // sin binario: se omite, no se bloquea el flujo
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
