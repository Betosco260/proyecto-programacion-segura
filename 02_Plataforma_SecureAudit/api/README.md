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
