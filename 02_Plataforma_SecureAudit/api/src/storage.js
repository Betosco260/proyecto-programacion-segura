'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

// Almacén de archivos privado: carpeta fuera de la raíz web (nginx no la ve) y con nombres
// aleatorios. El nombre que manda el usuario NUNCA se usa como ruta (evita path traversal).
function createStorage(dir) {
  const root = path.resolve(dir);
  const ready = fs.mkdir(root, { recursive: true, mode: 0o700 });

  const pathFor = (storedName) => {
    // stored_name viene de la base de datos, pero se valida igual como defensa en profundidad.
    if (!/^[0-9a-f-]{36}$/.test(storedName)) throw new Error('nombre de archivo inválido');
    return path.join(root, storedName);
  };

  return {
    async save(buffer) {
      await ready;
      const storedName = crypto.randomUUID();
      // flag "wx": falla si ya existe (nunca pisa otro archivo); permisos 0600: solo el dueño del proceso.
      await fs.writeFile(pathFor(storedName), buffer, { flag: 'wx', mode: 0o600 });
      return { storedName, sha256: crypto.createHash('sha256').update(buffer).digest('hex') };
    },
    async read(storedName) { return fs.readFile(pathFor(storedName)); },
    async remove(storedName) { await fs.rm(pathFor(storedName), { force: true }); },
    root,
  };
}

module.exports = { createStorage };
