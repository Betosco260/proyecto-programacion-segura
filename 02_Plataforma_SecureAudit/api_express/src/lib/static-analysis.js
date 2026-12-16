'use strict';

// 1.5 Evaluación estática: hallazgos informativos sobre patrones peligrosos. Nunca ejecuta el código.
const RULES = [
  { id: 'SA001', severity: 'alta', re: /\beval\b/, msg: 'Uso de eval: riesgo de inyección de comandos' },
  { id: 'SA002', severity: 'alta', re: /\bos\.system\s*\(|shell\s*=\s*True/, msg: 'Ejecución de comandos mediante shell (Python)' },
  { id: 'SA003', severity: 'crítica', test: (l) => /\b(curl|wget)\b/.test(l) && /\|\s*(ba|z)?sh\b/.test(l), msg: 'Descarga y ejecución remota de código' },
  { id: 'SA004', severity: 'crítica', test: (l) => /\brm\s+-\w+\s+\/(\s|$)/.test(l) && /\s-\w*[rR]/.test(l), msg: 'Borrado recursivo de la raíz' },
  { id: 'SA005', severity: 'crítica', re: /\/var\/run\/docker\.sock|\/proc\/1\/|\/etc\/shadow/, msg: 'Acceso a recursos sensibles del anfitrión' },
  { id: 'SA006', severity: 'media', re: /\/dev\/(tcp|udp)\/|\bnc\s+-|\bsocket\.socket\b/, msg: 'Intento de conexión de red' },
  { id: 'SA007', severity: 'crítica', re: /:\s*\(\s*\)\s*\{\s*:\s*\|\s*:\s*&\s*\}\s*;\s*:/, msg: 'Patrón de fork bomb' },
  { id: 'SA008', severity: 'media', re: /\bchmod\s+(-R\s+)?(0?777|a\+rwx)\b/, msg: 'Permisos excesivos (777)' },
  { id: 'SA009', severity: 'baja', re: /\bsudo\b|\bsu\s+-/, msg: 'Intento de elevación de privilegios' },
  { id: 'SA010', severity: 'baja', re: /\bwhile\s+(?:true\b|:(?=[\s;]|$))|while\s+True\b/, msg: 'Bucle potencialmente infinito' },
];

function analyze(source) {
  const findings = [];
  source.split(/\r?\n/).forEach((line, idx) => {
    for (const rule of RULES) {
      if (rule.test ? rule.test(line) : rule.re.test(line)) findings.push({ rule: rule.id, severity: rule.severity, line: idx + 1, message: rule.msg });
    }
  });
  const critical = findings.filter((finding) => finding.severity === 'crítica');
  const advisory = findings.filter((finding) => finding.severity !== 'crítica');
  return [...critical, ...advisory].slice(0, 100);
}

/** Veredicto del proceso 1.5: se rechaza si hay hallazgos críticos o errores de ShellCheck (el script ni siquiera es válido). */
function verdict(findings) {
  const blocking = findings.filter((f) => f.severity === 'crítica' || f.blocking);
  return {
    approved: blocking.length === 0,
    reason: blocking.length ? blocking.slice(0, 3).map((f) => `${f.rule} línea ${f.line}: ${f.message}`).join('; ') : null,
  };
}

module.exports = { analyze, verdict };
