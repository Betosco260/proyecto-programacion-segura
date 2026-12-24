#!/usr/bin/env python3
import json
import os
import shutil
import subprocess
import sys
import tarfile
import time

JOB = "/work/job"
SOL = "/work/sol"
TARGET = "/srv/target"
# Debe coincidir con Dockerfile y run-solution para que la limpieza identifique los procesos del analista.
UID = GID = 20001
MAX_OUT = 64 * 1024
ENV_ROOT = {"PATH": "/usr/local/bin:/usr/bin:/bin", "LANG": "C.UTF-8", "TARGET": TARGET}

def drop_privileges():
    os.setgroups([])
    os.setgid(GID)
    os.setuid(UID)

def sandbox_limits():
    import resource
    resource.setrlimit(resource.RLIMIT_FSIZE, (MAX_OUT * 4, MAX_OUT * 4))
    resource.setrlimit(resource.RLIMIT_NPROC, (64, 64))
    resource.setrlimit(resource.RLIMIT_NOFILE, (256, 256))
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))

def sandbox_preexec():
    sandbox_limits()
    drop_privileges()

def mount_info():
    mounts = {}
    with open("/proc/self/mountinfo") as fh:
        for line in fh:
            left, _, right = line.partition(" - ")
            fields = left.split()
            if len(fields) > 4 and right.split():
                mounts[fields[4].replace("\\040", " ")] = right.split()[0]
    return mounts

def check_environment():
    problems = []
    if not os.statvfs("/").f_flag & os.ST_RDONLY:
        problems.append("la raíz del contenedor no es de solo lectura")
    mounts = mount_info()
    for path in (JOB.rsplit("/", 1)[0], TARGET):
        if mounts.get(path) != "tmpfs":
            problems.append(f"{path} debe ser un tmpfs")
    try:
        nets = [n for n in os.listdir("/sys/class/net") if n != "lo"]
    except OSError:
        nets = []
    if nets:
        problems.append("el contenedor tiene red (" + ", ".join(sorted(nets)) + ")")
    return problems

def lock_verifiers():
    # Los verificadores deben quedar fuera del alcance del usuario que ejecuta la solución.
    os.chown(JOB, 0, 0)
    os.chmod(JOB, 0o700)
    for name in os.listdir(JOB):
        path = os.path.join(JOB, name)
        os.chown(path, 0, 0)
        os.chmod(path, 0o600)
    bad = [p for p in [JOB] + [os.path.join(JOB, n) for n in os.listdir(JOB)]
           if os.stat(p).st_uid != 0 or os.stat(p).st_mode & 0o077]
    if bad:
        raise RuntimeError("verificadores accesibles")

def reap_orphans():
    # Si el ejecutor actúa como PID 1, hereda hijos huérfanos. Los zombis siguen
    # ocupando cupos del límite de procesos hasta que waitpid recoge su estado.
    # WNOHANG evita esperar a hijos que todavía están en ejecución.
    try:
        while os.waitpid(-1, os.WNOHANG)[0]:
            pass
    except ChildProcessError:
        pass

def kill_sandbox_processes():
    # Pueden aparecer nuevos hijos durante el recorrido de /proc. Las pasadas
    # se limitan para que la limpieza también tenga un tiempo acotado.
    for _ in range(50):
        found = False
        for entry in os.listdir("/proc"):
            if not entry.isdigit():
                continue
            try:
                with open(f"/proc/{entry}/status") as fh:
                    status = fh.read()
                uid = int(next(l for l in status.splitlines() if l.startswith("Uid:")).split()[1])
                zombie = "\nState:\tZ" in status
                if uid == UID and not zombie:
                    os.kill(int(entry), 9)
                    found = True
            except (OSError, StopIteration, ValueError):
                continue
        reap_orphans()
        if not found:
            return
        time.sleep(0.05)

def reset_target():
    for name in os.listdir(TARGET):
        path = os.path.join(TARGET, name)
        if os.path.isdir(path) and not os.path.islink(path):
            shutil.rmtree(path, ignore_errors=True)
        else:
            os.unlink(path)

def run(cmd, timeout, stdin_path=None, stdout_path=None, user=False, env=None, cwd=None):
    stdin = open(stdin_path, "rb") if stdin_path else subprocess.DEVNULL
    out = open(stdout_path, "wb") if stdout_path else subprocess.DEVNULL
    errf = open("/work/stderr", "ab")
    try:
        # La sesión independiente permite terminar el grupo con killpg al vencer el plazo.
        proc = subprocess.Popen(
            cmd, stdin=stdin, stdout=out, stderr=errf, cwd=cwd or (TARGET if user else "/work"),
            env=env or ENV_ROOT, start_new_session=True,
            preexec_fn=sandbox_preexec if user else None,
        )
        try:
            return proc.wait(timeout=timeout), False
        except subprocess.TimeoutExpired:
            try:
                os.killpg(proc.pid, 9)
            except OSError:
                pass
            proc.wait()
            return None, True
    finally:
        for handle in (stdin, out, errf):
            if hasattr(handle, "close"):
                handle.close()

def read_tail(path, limit):
    try:
        with open(path, "rb") as fh:
            return fh.read(limit).decode("utf-8", "replace")
    except OSError:
        return ""

def first_line(text):
    return (text.strip().splitlines() or [""])[0][:300]

def normalize(text):
    return "\n".join(line.rstrip() for line in text.strip().splitlines())

def main():
    started = time.monotonic()
    problems = check_environment()
    if problems:
        print("@@RESULT@@" + json.dumps({"status": "failed", "stages": [],
              "failure_reason": "Ejecutor mal configurado (contactar al Auditor): " + "; ".join(problems)}), flush=True)
        return
    os.makedirs(JOB, mode=0o700, exist_ok=True)
    os.makedirs(SOL, mode=0o755, exist_ok=True)
    with tarfile.open(fileobj=sys.stdin.buffer, mode="r|") as archive:
        archive.extractall(JOB, filter="data")
    shutil.move(f"{JOB}/solution", f"{SOL}/solution")
    os.chown(f"{SOL}/solution", 0, GID)
    os.chmod(f"{SOL}/solution", 0o440)
    lock_verifiers()
    cfg = json.load(open(f"{JOB}/config.json"))
    timeout = int(cfg["timeout"])
    os.chown(TARGET, UID, GID)

    env = dict(ENV_ROOT, SOLUTION_LANG=cfg["language"], SOLUTION_TIMEOUT=str(timeout), RUN_SOLUTION="/harness/run-solution")
    stages, result = [], {"status": "failed", "failure_reason": None}

    def stage(key, name, ok, message):
        stages.append({"key": key, "name": name, "ok": ok, "message": message})

    def finish(reason=None):
        result.update(stages=stages, duration_ms=int((time.monotonic() - started) * 1000))
        if reason:
            result["failure_reason"] = reason
        elif all(s["ok"] for s in stages):
            result["status"] = "approved"
        else:
            bad = next(s for s in stages if not s["ok"])
            result["failure_reason"] = f"{bad['name']}: {bad['message']}"
        print("@@RESULT@@" + json.dumps(result), flush=True)

    code, timed_out = run(["bash", "-s"], 15, stdin_path=f"{JOB}/init.sh", user=True, env=env)
    if code != 0:
        stage("init", "Inicialización del escenario", False, "El script de inicialización del Auditor falló: " + first_line(read_tail("/work/stderr", 500)))
        return finish("Error en el escenario de prueba (contactar al Auditor)")

    open("/work/stdout", "wb").close()
    code, timed_out = run(["/harness/run-solution"], timeout + 2, stdin_path=f"{JOB}/input.txt",
                          stdout_path="/work/stdout", cwd=TARGET, env=env)
    # Un hijo que sobreviva a la solución podría alterar el escenario durante la verificación.
    kill_sandbox_processes()
    actual = read_tail("/work/stdout", MAX_OUT)
    stderr = read_tail("/work/stderr", 2000)
    result["exit_code"] = code
    result["stdout"] = actual[:4000]
    result["stderr"] = stderr
    if timed_out or code == 137 or code == -9:
        stage("execution", "Ejecución de la solución", False, f"Tiempo límite de {timeout} s excedido (proceso terminado)")
        return finish("Auditoría Fallida: tiempo límite de ejecución excedido")
    if code != 0:
        stage("execution", "Ejecución de la solución", False, f"Error de ejecución o excepción no controlada (código {code})")
        return finish(f"Auditoría Fallida: error de ejecución (código {code})")
    stage("execution", "Ejecución de la solución", True, f"Terminó correctamente en el tiempo permitido ({timeout} s)")

    expected = open(f"{JOB}/expected.txt", encoding="utf-8").read()
    same = normalize(actual) == normalize(expected)
    stage("output", "Salida esperada", same, "La salida coincide" if same else "La salida no coincide con la esperada")

    code, timed_out = run(["bash", f"{JOB}/final.sh"], 15, stdout_path="/work/final_out", env=env)
    msg = first_line(read_tail("/work/final_out", 2000))
    ok = code == 0
    stage("final_state", "Estado final (remediación)", ok, msg or ("Vulnerabilidad corregida" if ok else "La vulnerabilidad persiste"))

    # El estado final se comprueba antes de reiniciar el escenario para la sanitización.
    reset_target()
    code, _ = run(["bash", "-s"], 15, stdin_path=f"{JOB}/init.sh", user=True, env=env)
    code, timed_out = run(["bash", f"{JOB}/sanitize.sh"], timeout * 4 + 5, stdout_path="/work/san_out", env=env)
    kill_sandbox_processes()
    msg = first_line(read_tail("/work/san_out", 2000))
    ok = code == 0
    stage("sanitization", "Sanitización de entradas", ok, msg or ("Resiste entradas maliciosas" if ok else "Vulnerable a inyección de comandos"))
    return finish()

if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print("@@RESULT@@" + json.dumps({"status": "failed", "failure_reason": f"Error interno del ejecutor: {type(exc).__name__}", "stages": [], "internal": True}))
