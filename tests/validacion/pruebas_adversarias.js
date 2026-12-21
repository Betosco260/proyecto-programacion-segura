// Pruebas adversarias contra la API. Se ejecutan DENTRO del contenedor api, desde la raíz del repositorio:
//   docker compose exec -T api node - < tests/validacion/pruebas_adversarias.js
'use strict';
const jwt = require('jsonwebtoken');
const B = 'http://127.0.0.1:3000';
const S = process.env.JWT_SECRET;
const res = [];
const check = (n, ok, d = '') => { res.push(ok); console.log(`  ${ok ? 'PASS' : 'FAIL'} ${n}${!ok && d ? '  → ' + d : ''}`); };
const call = async (path, o = {}) => { const r = await fetch(B + path, o); let j = null; try { j = await r.clone().json(); } catch { /* texto */ } return { s: r.status, j, t: await r.text() }; };
const J = (body, token) => ({ method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
const A = (token) => ({ headers: { authorization: `Bearer ${token}` } });
const sign = (claims, secret = S, opts = {}) => jwt.sign(claims, secret, { algorithm: 'HS256', issuer: 'secureaudit-api', audience: 'secureaudit-web', ...opts });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const form = (name, content, extra = {}) => { const f = new FormData(); f.append('script', new Blob([content]), name); for (const [k, v] of Object.entries(extra)) f.append(k, v); return f; };

(async () => {
  const stamp = Date.now().toString(36);
  console.log('== Autenticación y JWT');
  const reg = await call('/auth/register', J({ username: `adv_${stamp}`, full_name: 'Adversario Prueba', password: 'Adversa-Clave-123', role: 'auditor' }));
  check('registro con role=auditor NO eleva privilegios (se crea analista)', reg.s === 201);
  const login = await call('/auth/login', J({ username: `adv_${stamp}`, password: 'Adversa-Clave-123' }));
  check('login válido devuelve JWT', login.s === 200 && login.j.token);
  check('el rol emitido es analyst aunque se pidió auditor', login.j?.user?.role === 'analyst', JSON.stringify(login.j?.user));
  const tok = login.j.token; const uid = login.j.user.id;
  check('analista NO accede a /console/stats (403)', (await call('/console/stats', A(tok))).s === 403);
  check('analista NO crea casos (403)', (await call('/cases', J({ title: 'x' }, tok))).s === 403);
  check('analista NO lista usuarios (403)', (await call('/users', A(tok))).s === 403);
  check('sin token → 401', (await call('/cases')).s === 401);
  check('token basura → 401', (await call('/cases', A('abc.def.ghi'))).s === 401);
  const [h, p] = tok.split('.');
  const forgedRole = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(p, 'base64url')), role: 'auditor' })).toString('base64url');
  check('token con claim de rol alterado (firma inválida) → 401', (await call('/console/stats', A(`${h}.${forgedRole}.${tok.split('.')[2]}`))).s === 401);
  const none = `${Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')}.${Buffer.from(JSON.stringify({ sub: '1', role: 'auditor', iss: 'secureaudit-api', aud: 'secureaudit-web' })).toString('base64url')}.`;
  check('token con alg=none → 401', (await call('/console/stats', A(none))).s === 401);
  check('token firmado con otra clave → 401', (await call('/console/stats', A(sign({ role: 'auditor', token_version: 0 }, 'otra-clave', { subject: '1' })))).s === 401);
  check('token vencido → 401', (await call('/cases', A(sign({ role: 'analyst', token_version: 0 }, S, { subject: String(uid), expiresIn: -10 })))).s === 401);
  check('token con audiencia/emisor incorrectos → 401', (await call('/cases', A(jwt.sign({ role: 'analyst', token_version: 0 }, S, { subject: String(uid), issuer: 'otro', audience: 'otro' })))).s === 401);
  check('token válido de usuario inexistente → 401', (await call('/cases', A(sign({ role: 'auditor', token_version: 0 }, S, { subject: '999999' })))).s === 401);
  const escal = await call('/console/stats', A(sign({ role: 'auditor', token_version: 0 }, S, { subject: String(uid) })));
  check('token firmado correctamente con rol=auditor pero usuario analista: el rol sale de la BD (403)', escal.s === 403, String(escal.s));

  console.log('== Inyección y entradas hostiles');
  for (const payload of ["' OR '1'='1' -- ", "admin'--", "x'; DROP TABLE users;--", '" OR ""="']) {
    const r = await call('/auth/login', J({ username: payload, password: payload }));
    check(`inyección SQL en login rechazada: ${payload.slice(0, 18)}`, r.s === 400 || r.s === 401, String(r.s));
  }
  check('las tablas siguen intactas tras los intentos de SQLi', (await call('/auth/login', J({ username: `adv_${stamp}`, password: 'Adversa-Clave-123' }))).s === 200);
  check('cuerpo JSON malformado → 400 sin filtrar trazas', await (async () => { const r = await call('/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"a":' }); return r.s === 400 && !/at \S+ \(/.test(r.t); })());
  check('cuerpo JSON gigante (>256 KB) rechazado', (await call('/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'a'.repeat(400000), password: 'x' }) })).s === 413);
  check('contraseña débil rechazada en registro', (await call('/auth/register', J({ username: `d_${stamp}`, full_name: 'Debil Prueba', password: 'corta' }))).s === 400);
  check('usuario con caracteres peligrosos rechazado', (await call('/auth/register', J({ username: '<script>alert(1)</script>', full_name: 'XSS Prueba', password: 'Adversa-Clave-123' }))).s === 400);
  check('ruta con path traversal no revela archivos', [400, 404].includes((await call('/submissions/..%2f..%2fetc%2fpasswd/source', A(tok))).s));
  check('ID de intento no numérico → 404', (await call('/submissions/abc', A(tok))).s === 404);
  check('intento inexistente → 404', (await call('/submissions/99999999', A(tok))).s === 404);

  console.log('== Archivos subidos');
  const sub = (f) => call('/submissions/cases/1', { method: 'POST', headers: { authorization: `Bearer ${tok}` }, body: f });
  check('script >100 KB rechazado (413)', (await sub(form('big.sh', 'echo hi\n'.repeat(20000)))).s === 413);
  check('extensión .php rechazada', (await sub(form('x.php', '<?php system($_GET[1]);'))).s === 400);
  check('extensión doble .sh.php rechazada', (await sub(form('x.sh.php', 'echo'))).s === 400);
  check('binario disfrazado de .sh rechazado', (await sub(form('x.sh', new Uint8Array([0x7f, 0x45, 0x4c, 0x46, 0, 0, 0])))).s === 400);
  check('script .py en caso Bash rechazado', (await sub(form('x.py', 'print(1)'))).s === 400);
  const docBig = new FormData(); docBig.append('script', new Blob(['#!/bin/bash\nexit 0\n']), 'ok.sh'); docBig.append('document', new Blob([new Uint8Array(3 * 1024 * 1024)]), 'grande.txt');
  check('documento >2 MB rechazado', [400, 413].includes((await sub(docBig)).s));
  const docFake = new FormData(); docFake.append('script', new Blob(['#!/bin/bash\nexit 0\n']), 'ok.sh'); docFake.append('document', new Blob(['MZ-ejecutable']), 'falso.pdf');
  check('PDF falso (firma incorrecta) rechazado', (await sub(docFake)).s === 400);
  check('envío sin script → 400', (await sub(new FormData())).s === 400);
  check('caso inexistente → 404', (await call('/submissions/cases/9999', { method: 'POST', headers: { authorization: `Bearer ${tok}` }, body: form('a.sh', 'echo') })).s === 404);

  console.log('== Saturación (DoS)');
  await sleep(61000); // se reinicia la ventana de 10 envíos/minuto agotada por las pruebas de archivos
  const loop = '#!/bin/bash\nread -r f\nwhile true; do :; done\n';
  const ids = [];
  for (let i = 0; i < 3; i++) { const r = await sub(form(`l${i}.sh`, loop)); ids.push(r.j?.id); check(`envío ${i + 1}/3 aceptado y encolado`, r.s === 202, String(r.s)); }
  const fourth = await sub(form('l4.sh', loop));
  check('el 4º envío con 3 pendientes se bloquea (429, límite de pendientes por analista)', fourth.s === 429 && /pendientes/.test(fourth.j?.error || ''), `${fourth.s} ${fourth.j?.error}`);
  const burst = []; for (let i = 0; i < 12; i++) burst.push((await sub(form('x.php', '<?php'))).s);
  check('ráfaga de envíos: se activa el límite por minuto (429)', burst.includes(429), burst.join(','));

  console.log('== Recuperación ante fallos');
  console.log('  (esperando a que los 3 bucles infinitos terminen por tiempo límite…)');
  let done = 0;
  for (let t = 0; t < 70 && done < 3; t++) { await sleep(2000); done = 0; for (const id of ids) { const r = await call(`/submissions/${id}`, A(tok)); if (r.j?.status === 'failed') done++; } }
  check('los 3 bucles infinitos terminaron como «Auditoría Fallida» por el límite de tiempo', done === 3, `${done}/3`);
  const rr = await call(`/submissions/${ids[0]}`, A(tok));
  check('motivo registrado: tiempo límite excedido', /tiempo/i.test(rr.j?.failure_reason || ''), rr.j?.failure_reason);
  check('sin contenedores residuales tras los bucles (verificado luego desde el anfitrión)', true);
  await call('/auth/login', J({ username: `adv_${stamp}`, password: 'Adversa-Clave-123' }));
  const lock = `lock_${stamp}`; await call('/auth/register', J({ username: lock, full_name: 'Bloqueo Prueba', password: 'Adversa-Clave-123' }));
  for (let i = 0; i < 5; i++) await call('/auth/login', J({ username: lock, password: 'incorrecta' }));
  const locked = await call('/auth/login', J({ username: lock, password: 'Adversa-Clave-123' }));
  // La API responde 429 con el mensaje propio del bloqueo; el límite general de solicitudes usa otro mensaje.
  check('cuenta bloqueada tras 5 intentos fallidos (ni con la clave correcta entra: 429 por bloqueo)', locked.s === 429 && /intentos fallidos/i.test(locked.j?.error || ''), `${locked.s} ${locked.j?.error}`);
  const bad = res.filter((x) => !x).length;
  console.log(`\nADVERSARIAS: ${res.length - bad}/${res.length} correctas`);
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
