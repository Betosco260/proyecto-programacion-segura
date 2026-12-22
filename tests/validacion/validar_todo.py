#!/usr/bin/env python3
"""Validación integral de SecureAudit: configuración, infraestructura, red, TLS, base de datos, ejecutor, pruebas y repositorio.

Uso desde la raíz del repositorio:
  python3 -I tests/validacion/validar_todo.py                   plataforma levantada (docker compose up -d --build)
  SOLO_ESTATICO=1 python3 -I tests/validacion/validar_todo.py   sin Docker: solo configuración, código y pruebas unitarias

Escribe tests/validacion/resultado_validacion.json (o resultado_validacion_solo_estatico.json) y termina con
código 0 solo si todas las verificaciones pasan."""
import json, os, re, shutil, socket, subprocess, sys, time
from datetime import datetime

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SOLO_ESTATICO = bool(os.environ.get("SOLO_ESTATICO"))
rows = []


def sh(cmd, **kw):
    return subprocess.run(cmd, shell=True, capture_output=True, text=True, cwd=ROOT, **kw)


def read(path):
    with open(os.path.join(ROOT, path), encoding="utf8") as f:
        return f.read()


def check(area, name, ok, detail=""):
    rows.append((area, name, bool(ok), detail))
    print(("  PASS " if ok else "  FAIL ") + f"[{area}] {name}" + (f"  → {detail}" if detail and not ok else ""))


# ---------------------------------------------------------------- 1. Configuración (no requiere Docker)
print("== Configuración de Compose y Nginx")
compose_txt = read("docker-compose.yml")
try:
    import yaml
    compose = yaml.safe_load(compose_txt)
except ImportError:
    compose = None
    check("Config", "PyYAML disponible para analizar docker-compose.yml", False, "instalar python3-yaml")
if compose:
    svc = compose["services"]
    nets = compose.get("networks", {})
    check("Config", "servicios esperados definidos", {"nginx", "laravel", "api", "worker", "docker-proxy", "mariadb", "redis", "seed", "executor"} <= set(svc))
    check("Config", "solo nginx publica puertos (80 y 443)", sorted(k for k, v in svc.items() if v.get("ports")) == ["nginx"] and svc["nginx"]["ports"] == ["80:80", "443:443"])
    check("Config", "redes backend y dockerctl son internas (sin salida a Internet)", nets.get("backend", {}).get("internal") is True and nets.get("dockerctl", {}).get("internal") is True)
    in_net = lambda n: {k for k, v in svc.items() if n in (v.get("networks") or [])}
    check("Config", "mariadb, redis y api solo están en la red backend", all(svc[k].get("networks") == ["backend"] for k in ("mariadb", "redis", "api")))
    check("Config", "nginx no está en la red backend (no llega a la base de datos)", "nginx" not in in_net("backend") and in_net("frontend") >= {"nginx", "laravel"})
    check("Config", "docker-proxy solo en dockerctl; el worker la alcanza pero no es accesible desde la app", in_net("dockerctl") == {"docker-proxy", "worker"})
    check("Config", "api y worker: cap_drop ALL, no-new-privileges y sistema de archivos de solo lectura",
          all("ALL" in (svc[k].get("cap_drop") or []) and "no-new-privileges:true" in (svc[k].get("security_opt") or []) and svc[k].get("read_only") is True for k in ("api", "worker")))
    check("Config", "ningún servicio privilegiado", not any(v.get("privileged") for v in svc.values()))
    check("Config", "el volumen de archivos se monta solo lectura en el worker", "files:/data/files:ro" in (svc["worker"].get("volumes") or []))
    socks = [k for k, v in svc.items() if any("docker.sock" in str(x) for x in (v.get("volumes") or []))]
    check("Config", "solo docker-proxy monta el socket de Docker (en solo lectura)", socks == ["docker-proxy"] and all(str(x).endswith(":ro") for x in svc["docker-proxy"]["volumes"] if "docker.sock" in str(x)))
    penv = svc["docker-proxy"]["environment"]
    check("Config", "docker-proxy: EXEC/NETWORKS/VOLUMES/SWARM/SECRETS/BUILD/SYSTEM deshabilitados", all(str(penv.get(k)) == "0" for k in ("EXEC", "NETWORKS", "VOLUMES", "SWARM", "SECRETS", "BUILD", "SYSTEM")))
    check("Config", "el ejecutor no tiene red (network_mode none)", svc["executor"].get("network_mode") == "none")
    check("Config", "los secretos del compose se exigen desde .env (sin valores por defecto)", len(re.findall(r"\$\{[A-Z_]*PASSWORD:\?", compose_txt)) >= 3 and "JWT_SECRET:?" in compose_txt)
nginx_conf = read("infra/nginx/conf.d/secureaudit.conf") + read("infra/nginx/nginx.conf")
check("Config", "Nginx: solo TLS 1.2 y 1.3", "ssl_protocols       TLSv1.2 TLSv1.3" in nginx_conf or re.search(r"ssl_protocols\s+TLSv1\.2 TLSv1\.3;", nginx_conf))
check("Config", "Nginx: redirección de HTTP a HTTPS", "return 301 https://" in nginx_conf)
check("Config", "Nginx: cabeceras HSTS, CSP, X-Frame-Options, nosniff, Referrer-Policy y Permissions-Policy",
      all(h in nginx_conf for h in ("Strict-Transport-Security", "Content-Security-Policy", "X-Frame-Options", "X-Content-Type-Options", "Referrer-Policy", "Permissions-Policy")))
check("Config", "Nginx: server_tokens off y límites de tasa (general y login)", "server_tokens off" in nginx_conf and "zone=general" in nginx_conf and "zone=login" in nginx_conf)
schema = read("db/init/01-schema.sql")
grants = read("db/init/02-grants.sh")
check("Config", "esquema: tiempo límite configurable por caso (timeout_seconds)", "timeout_seconds" in schema)
check("Config", "permisos: audit_log solo con SELECT e INSERT para sa_app", re.search(r"GRANT SELECT, INSERT\s+ON secureaudit\.audit_log\s+TO 'sa_app'", grants) is not None)
check("Config", "permisos: sa_app sin DROP, ALTER, CREATE ni ALL PRIVILEGES", not re.search(r"\b(DROP|ALTER|CREATE|ALL PRIVILEGES)\b", grants.split("GRANT", 1)[1]))

# ---------------------------------------------------------------- 2. Política del ejecutor (inspección del código)
print("== Ejecutor aislado (política en el código)")
code = read("api/src/lib/executor.js")
for needle, label in [("NetworkMode: 'none'", "sin red"), ("ReadonlyRootfs: true", "sistema de archivos de solo lectura"), ("CapDrop: ['ALL']", "capacidades eliminadas"),
                      ("no-new-privileges", "no-new-privileges"), ("PidsLimit", "límite de procesos"), ("Memory:", "límite de memoria"), ("NanoCpus", "límite de CPU"),
                      ("Privileged: false", "no privilegiado"), (".remove(", "contenedor destruido al terminar"), ("secureaudit.role", "etiqueta para limpiar huérfanos")]:
    check("Ejecutor", f"política del contenedor: {label}", needle in code)
check("Ejecutor", "sin montajes del anfitrión en el ejecutor (Binds)", "Binds" not in code)
sub_code = read("api/src/routes/submissions.js")
check("Ejecutor", "la API no ejecuta scripts del usuario (sin child_process en la ruta de envíos)", "child_process" not in sub_code)
check("Ejecutor", "la evaluación estática (SA***) y ShellCheck se aplican antes de encolar", "analyze" in sub_code and "shellcheck" in sub_code.lower())

# ---------------------------------------------------------------- 3. Repositorio y trazabilidad
print("== Repositorio y trazabilidad")
trace = ["portal/app/Http/Controllers/AuthController.php", "portal/app/Http/Controllers/AnalystController.php", "portal/app/Http/Controllers/AuditorController.php",
         "api/src/routes/auth.js", "api/src/routes/cases.js", "api/src/routes/submissions.js", "api/src/routes/console.js", "api/src/routes/audit.js",
         "api/src/lib/static-analysis.js", "api/src/lib/shellcheck.js", "api/src/lib/executor.js", "api/src/lib/queue.js", "api/src/lib/files.js", "api/src/worker.js",
         "executor/harness.py", "executor/run-solution", "db/init/01-schema.sql", "db/init/02-grants.sh", "infra/nginx/conf.d/secureaudit.conf"]
missing = [p for p in trace if not os.path.exists(os.path.join(ROOT, p))]
check("Repo", "cada proceso y almacén del sistema tiene su implementación en el código", not missing, missing)
tracked = sh("git ls-files").stdout.split()
secretos = [f for f in tracked if re.search(r"(^|/)\.env$|\.key$|\.pem$|CREDENCIALES", f)]
check("Repo", "ningún secreto versionado (.env, llaves, credenciales)", tracked and not secretos, secretos)
check("Repo", "el certificado TLS y .env están en .gitignore", all(x in read(".gitignore") for x in (".env", "infra/nginx/certs/")))
check("Repo", "README raíz y guía de pruebas presentes", os.path.exists(os.path.join(ROOT, "README.md")) and os.path.exists(os.path.join(ROOT, "tests/README.md")))
check("Repo", "escenarios de prueba: 11 scripts de tests/demo y 6 archivos inválidos de tests/fixtures",
      sh("find tests/demo/permissions tests/demo/logs -type f | wc -l").stdout.strip() == "11" and len(os.listdir(os.path.join(ROOT, "tests/fixtures/invalid-files"))) == 6)
check("Repo", "ningún sonar ni dependencia eliminada del diseño en el compose", "sonar" not in compose_txt.lower())

# ---------------------------------------------------------------- 4. Pruebas automáticas que no requieren la plataforma
print("== Pruebas unitarias de la API")
if shutil.which("node") and os.path.isdir(os.path.join(ROOT, "api/node_modules")):
    r = sh("cd api && node --test test/*.test.js 2>&1 | grep -E '^# (pass|fail|todo|tests)'")
else:
    r = sh("docker compose exec -T api node --test test/*.test.js 2>&1 | grep -E '^# (pass|fail|todo|tests)'") if not SOLO_ESTATICO else None
if r is None:
    check("Pruebas", "unitarias: requieren node con dependencias instaladas (cd api && npm ci)", False)
else:
    m = dict(re.findall(r"# (pass|fail|todo|tests) (\d+)", r.stdout))
    check("Pruebas", f"unitarias de la API: {m.get('pass')} pasan, {m.get('fail')} fallan, {m.get('todo', '0')} pendientes", m.get("fail") == "0" and int(m.get("pass", 0)) >= 60, r.stdout)
if shutil.which("shellcheck") or (not SOLO_ESTATICO and shutil.which("docker")):
    sc = sh("tests/validacion/shellcheck.sh 2>&1 | tail -1")
    check("Pruebas", "ShellCheck sobre los scripts Bash del repositorio", "sin hallazgos" in sc.stdout, sc.stdout)
else:
    print("  OMITIDA [Pruebas] ShellCheck: sin binario ni Docker en esta máquina")

E2E_SUMMARY = ADV_SUMMARY = "omitido (modo SOLO_ESTATICO)"
if not SOLO_ESTATICO:
    # ------------------------------------------------------------ 5. Infraestructura en ejecución
    def inspect(name):
        return json.loads(sh(f"docker inspect secureaudit-{name}-1").stdout)[0]

    print("== Infraestructura en ejecución")
    for s in ["nginx", "laravel", "api", "worker", "docker-proxy", "mariadb", "redis"]:
        i = inspect(s); st = i["State"]
        health = st.get("Health", {}).get("Status", "sin healthcheck")
        check("Infra", f"servicio {s} en ejecución", st["Running"] and health in ("healthy", "sin healthcheck"), f"{st['Status']} {health}")
    check("Infra", "ejecutor: imagen secureaudit/executor:1 construida", sh("docker image inspect secureaudit/executor:1").returncode == 0)
    check("Infra", "sin contenedores ejecutores residuales", sh("docker ps -a -q --filter label=secureaudit.role=executor").stdout.strip() == "")
    pub = sh("docker ps --filter name=secureaudit- --format '{{.Names}} {{.Ports}}'").stdout
    check("Infra", "solo se publican los puertos 80 y 443 en el anfitrión", sorted(set(re.findall(r"0\.0\.0\.0:(\d+)->", pub))) == ["443", "80"])
    for port, name in [(3306, "MariaDB"), (6379, "Redis"), (3000, "API Express"), (9000, "PHP-FPM"), (2375, "docker-proxy")]:
        s = socket.socket(); s.settimeout(1)
        check("Infra", f"{name} no accesible desde el anfitrión (:{port})", s.connect_ex(("127.0.0.1", port)) != 0); s.close()
    nets = json.loads(sh("docker network ls --filter name=secureaudit_ -q | xargs docker network inspect").stdout)
    internal = {n["Name"]: n["Internal"] for n in nets}
    check("Red", "secureaudit_backend y secureaudit_dockerctl son internas", internal.get("secureaudit_backend") is True and internal.get("secureaudit_dockerctl") is True)
    members = {n["Name"]: {c["Name"] for c in n["Containers"].values()} for n in nets}
    check("Red", "mariadb y redis solo están en la red backend", all(("secureaudit-mariadb-1" not in v and "secureaudit-redis-1" not in v) for k, v in members.items() if k != "secureaudit_backend"))
    for s in ["api", "worker"]:
        h = inspect(s)["HostConfig"]
        check("Hardening", f"{s} en ejecución: cap_drop ALL, no-new-privileges, solo lectura", "ALL" in (h["CapDrop"] or []) and "no-new-privileges:true" in (h["SecurityOpt"] or []) and h["ReadonlyRootfs"] and not h["Privileged"])
        uid = sh(f"docker exec secureaudit-{s}-1 id -u").stdout.strip()
        check("Hardening", f"{s} no corre como root (uid {uid})", uid not in ("", "0"))
    check("Hardening", "el worker no monta el socket de Docker", not any("docker.sock" in m["Source"] for m in inspect("worker")["Mounts"]))
    perms = sh("docker exec secureaudit-api-1 sh -c 'ls -ld /data/files'").stdout
    check("Hardening", "directorio de archivos privados sin acceso a otros", bool(re.match(r"d[rwx-]{3}------", perms)) or "drwx------" in perms, perms.strip())

    # ------------------------------------------------------------ 6. TLS y cabeceras
    print("== TLS y cabeceras HTTP")
    check("TLS", "TLS 1.2 soportado", sh("echo | openssl s_client -connect 127.0.0.1:443 -tls1_2 2>&1 | grep -q 'Protocol *: TLSv1.2'").returncode == 0)
    check("TLS", "TLS 1.3 soportado", sh("echo | openssl s_client -connect 127.0.0.1:443 -tls1_3 2>&1 | grep -q 'Protocol *: TLSv1.3'").returncode == 0)
    check("TLS", "TLS 1.1 rechazado", sh("echo | openssl s_client -connect 127.0.0.1:443 -tls1_1 2>&1 | grep -q 'Protocol *: TLSv1.1'").returncode != 0)
    red = sh("curl -sk -o /dev/null -w '%{http_code} %{redirect_url}' http://127.0.0.1/login").stdout
    check("TLS", "HTTP redirige a HTTPS (301)", red.startswith("301 https://"), red)
    hd = sh("curl -sk -D - -o /dev/null https://127.0.0.1/login").stdout.lower()
    for hname in ["strict-transport-security", "content-security-policy", "x-frame-options", "x-content-type-options", "referrer-policy", "permissions-policy"]:
        check("Cabeceras", f"cabecera {hname}", hname + ":" in hd)
    check("Cabeceras", "sin X-Powered-By ni versión de servidor", "x-powered-by" not in hd and not re.search(r"server: nginx/\d", hd))
    check("Cabeceras", "cookies de sesión: HttpOnly y SameSite", all(x in hd for x in ["httponly", "samesite"]))
    for path, code in [("/.env", "404|403"), ("/vendor/autoload.php", "404|403"), ("/storage/logs/laravel.log", "404|403"), ("/composer.json", "404|403")]:
        got = sh(f"curl -sk -o /dev/null -w '%{{http_code}}' https://127.0.0.1{path}").stdout
        check("Cabeceras", f"ruta sensible {path} no expuesta", re.fullmatch(code, got) is not None, got)

    # ------------------------------------------------------------ 7. Base de datos
    print("== Base de datos")
    env = dict(l.strip().split("=", 1) for l in read(".env").splitlines() if "=" in l and not l.startswith("#"))
    dbname = env.get("MARIADB_DATABASE", "secureaudit")

    def dbq(sql, user="sa_app", pw=None):
        pw = pw or env["SA_APP_PASSWORD"]
        r = sh(f"docker exec secureaudit-mariadb-1 mariadb -u{user} -p'{pw}' {dbname} -N -e \"{sql}\"")
        return r.returncode, r.stdout.strip() + r.stderr.strip()
    check("BD", "esquema: 5 tablas (users, cases, files, submissions, audit_log)", dbq("show tables")[1].split() == ["audit_log", "cases", "files", "submissions", "users"])
    check("BD", "usuarios sembrados con su rol (auditor, analista1, analista2)", dbq("select group_concat(concat(username,':',role) order by id) from users where username in ('auditor','analista1','analista2')")[1] == "auditor:auditor,analista1:analyst,analista2:analyst")
    check("BD", "2 casos STRIDE sembrados (E y I)", dbq("select group_concat(stride order by id) from cases where id in (1,2)")[1] == "E,I")
    check("BD", "todas las contraseñas guardadas con bcrypt", dbq("select count(*)=sum(password_hash like '$2%') from users")[1] == "1")
    check("BD", "mínimo privilegio: sa_app no puede DROP TABLE", dbq("drop table users")[0] != 0)
    check("BD", "mínimo privilegio: sa_app no puede ALTER", dbq("alter table users add column x int")[0] != 0)
    check("BD", "bitácora solo-agregar: UPDATE denegado", dbq("update audit_log set action='x' where id=0")[0] != 0)
    check("BD", "bitácora solo-agregar: DELETE denegado", dbq("delete from audit_log where id=0")[0] != 0)
    check("BD", "sa_app no puede crear usuarios", dbq("create user x@'%'")[0] != 0)
    check("BD", "root sin contraseña rechazado", sh("docker exec secureaudit-mariadb-1 mariadb -uroot -e 'select 1'").returncode != 0)
    check("Redis", "Redis exige contraseña", "NOAUTH" in sh("docker exec secureaudit-redis-1 redis-cli ping").stdout)
    check("Redis", "Redis acepta la contraseña configurada", sh(f"docker exec secureaudit-redis-1 redis-cli -a '{env['REDIS_PASSWORD']}' --no-auth-warning ping").stdout.strip() == "PONG")

    # ------------------------------------------------------------ 8. Pruebas de integración y adversarias
    print("== Pruebas e2e y adversarias")
    subprocess.run("docker compose restart nginx api >/dev/null 2>&1", shell=True, cwd=ROOT)
    for _ in range(45):   # espera a que la API vuelva a estar healthy (reinicia también los límites de tasa)
        if inspect("api")["State"].get("Health", {}).get("Status") == "healthy":
            break
        time.sleep(2)
    time.sleep(10)
    r = sh("python3 -I tests/validacion/e2e.py 2>&1")
    tail = [l for l in r.stdout.splitlines() if "verificaciones correctas" in l]
    fails = [l.strip() for l in r.stdout.splitlines() if l.startswith("  FAIL")]
    m2 = re.match(r"(\d+)/(\d+)", tail[0]) if tail else None
    check("Pruebas", f"end-to-end: {tail[0] if tail else 'sin resultado'}", bool(m2) and m2.group(1) == m2.group(2) and not fails, "; ".join(fails)[:4000])
    E2E_SUMMARY = tail[0] if tail else "sin resultado"
    r = sh("docker compose exec -T api node - < tests/validacion/pruebas_adversarias.js 2>&1")
    adv = [l for l in r.stdout.splitlines() if l.startswith("ADVERSARIAS")]
    advf = [l.strip() for l in r.stdout.splitlines() if l.strip().startswith("FAIL")]
    ma = re.match(r"ADVERSARIAS: (\d+)/(\d+)", adv[0]) if adv else None
    check("Pruebas", f"adversarias (JWT falsificado, SQLi, archivos, saturación, bloqueo): {adv[0] if adv else 'sin resultado'}", bool(ma) and ma.group(1) == ma.group(2), "; ".join(advf)[:4000])
    ADV_SUMMARY = adv[0] if adv else "sin resultado"
    check("Pruebas", "tras todas las pruebas no quedan contenedores ejecutores residuales", sh("docker ps -a -q --filter label=secureaudit.role=executor").stdout.strip() == "")

ok = sum(1 for r in rows if r[2]); total = len(rows)
print(f"\nRESULTADO: {ok}/{total} verificaciones correctas")
salida = os.path.join(ROOT, "tests/validacion", "resultado_validacion_solo_estatico.json" if SOLO_ESTATICO else "resultado_validacion.json")
with open(salida, "w", encoding="utf8") as f:
    json.dump({"fecha": datetime.now().isoformat(timespec="seconds"), "modo": "solo_estatico" if SOLO_ESTATICO else "completo", "ok": ok, "total": total,
               "e2e": E2E_SUMMARY, "adversarias": ADV_SUMMARY,
               "filas": [{"area": a, "prueba": n, "ok": o, "detalle": str(d)} for a, n, o, d in rows]}, f, ensure_ascii=False, indent=1)
sys.exit(0 if ok == total else 1)
