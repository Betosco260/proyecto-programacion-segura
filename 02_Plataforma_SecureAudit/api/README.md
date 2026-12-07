# API de SecureAudit (Express)

Autenticación y roles. Laravel no decide permisos: reenvía el JWT y esta API valida firma, vencimiento, usuario activo y rol en cada solicitud.

| Método y ruta | Auth | Cuerpo | Respuesta |
|---|---|---|---|
| `POST /auth/login` | no | `{username, password}` | `{token, user:{id,username,full_name,role}}` |
| `POST /auth/register` | no | `{username, full_name, password}` | `201 {user}` (siempre rol `analyst`) |
| `POST /auth/password` | Bearer | `{current_password, new_password}` | `{message, token}` (el token nuevo reemplaza al anterior) |
| `GET /auth/me` | Bearer | | `{user}` |
| `GET /health` | no | | `{status:"ok"}` |

Errores: `{ "error": "mensaje" }` con 400 (datos inválidos), 401 (sin autenticar o credenciales malas), 403 (sin permiso), 409 (usuario repetido).

Roles: `analyst` y `auditor`. Contraseña: 10 a 72 bytes, guardada con bcrypt (costo 12).
JWT: HS256, 1 h, `iss=secureaudit-api`, `aud=secureaudit-portal`, `tv` = versión del token (sube al cambiar la contraseña).

## Pruebas
```
npm install
npm test
```

## Intentos y archivos (Fase 3)

| Método y ruta | Quién | Qué hace |
|---|---|---|
| `POST /submissions/cases/:caseId` | analyst | multipart: `script` (.py, ≤100 KB) y `document` opcional (.pdf/.txt/.md, ≤5 MB). Responde `202 {submission}` y lo encola |
| `GET /submissions` | ambos | analyst: los suyos; auditor: todos |
| `GET /submissions/:id` | dueño o auditor | estado del intento (`queued`, `running`, `done`, `failed`) |
| `GET /submissions/:id/report` | dueño o auditor | `{status, score, report}` |
| `GET /submissions/:id/source` y `/document` | dueño o auditor | descarga (siempre como adjunto) |

Un intento ajeno responde 404, igual que uno que no existe. Los archivos se guardan en un volumen privado con nombre aleatorio y permisos 0600; nunca pasan por nginx.

La cola (BullMQ sobre Redis) la consume `src/worker.js`. Hasta la Fase 4 el worker **no ejecuta** el script: marca el intento como `failed` con "Ejecutor aún no disponible". Los ejemplos de `examples/python/` usan una convención propuesta (JSON en stdout) que hay que confirmar con el equipo.
