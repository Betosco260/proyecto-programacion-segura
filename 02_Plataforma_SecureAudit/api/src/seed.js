'use strict';
// Siembra única: crea la tabla users, un Auditor y un Analista de demostración, y deja a sa_app
// (el usuario con mínimos privilegios que usa la API) solo SELECT/INSERT/UPDATE sobre users.
// Corre una vez como servicio "seed" de Compose, con la contraseña root, y se apaga.
const mysql = require('mysql2/promise');
const { USERS_TABLE } = require('./schema');
const { hashPassword, checkPolicy } = require('./passwords');

const need = (name) => {
  const v = process.env[name];
  if (!v) throw new Error(`Falta ${name} en .env (corre ./setup.sh)`);
  return v;
};

async function main() {
  const dbName = process.env.DB_NAME || 'secureaudit';
  const cost = Number(process.env.BCRYPT_COST || 12);
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || 'db',
    user: 'root',
    password: need('MARIADB_ROOT_PASSWORD'),
    database: dbName,
  });

  await conn.query(USERS_TABLE);

  const seeds = [
    { username: need('SEED_AUDITOR_USERNAME'), full_name: 'Auditor', password: need('SEED_AUDITOR_PASSWORD'), role: 'auditor' },
    { username: need('SEED_ANALYST_USERNAME'), full_name: 'Analista de demostración', password: need('SEED_ANALYST_PASSWORD'), role: 'analyst' },
  ];
  for (const s of seeds) {
    const policy = checkPolicy(s.password);
    if (policy) throw new Error(`Contraseña de ${s.username}: ${policy}`);
    const hash = await hashPassword(s.password, cost);
    // INSERT IGNORE: si el usuario ya existe no se toca (no pisa contraseñas cambiadas).
    const [res] = await conn.execute(
      'INSERT IGNORE INTO users (username, full_name, password_hash, role) VALUES (?, ?, ?, ?)',
      [s.username.toLowerCase(), s.full_name, hash, s.role]
    );
    console.log(`[seed] ${s.username} (${s.role}): ${res.affectedRows ? 'creado' : 'ya existía'}`);
  }

  // Usuario de la API con mínimos privilegios (si el SQL de db/init ya lo creó, no se toca).
  await conn.query('CREATE USER IF NOT EXISTS ?@\'%\' IDENTIFIED BY ?', ['sa_app', need('SA_APP_PASSWORD')]);
  await conn.query(`GRANT SELECT, INSERT, UPDATE ON \`${dbName.replace(/`/g, '')}\`.users TO ?@'%'`, ['sa_app']);
  console.log('[seed] permisos mínimos de sa_app sobre users listos');

  await conn.end();
}

main().catch((err) => {
  console.error('[seed] error:', err.message);
  process.exit(1);
});
