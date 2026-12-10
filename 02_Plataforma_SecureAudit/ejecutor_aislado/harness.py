#!/usr/bin/env python3
"""Harness de auditoría: corre DENTRO del contenedor aislado (sin red, rootfs de solo lectura, sin privilegios).

Recibe por stdin un tar con: config.json, init.sh, input.txt, expected.txt, sanitize.sh, final.sh, solution.
La solución del analista se ejecuta como uid 20001 sin capacidades; los verificadores del Auditor
viven en /work/job (root, 0700) y el analista no puede leerlos ni alterarlos.
Imprime una única línea  @@RESULT@@{json}  con el resultado de cada etapa.
"""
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
UID = GID = 20001
MAX_OUT = 64 * 1024
ENV_ROOT = {"PATH": "/usr/local/bin:/usr/bin:/bin", "LANG": "C.UTF-8", "TARGET": TARGET}


def drop_privileges():
    os.setgroups([])
    os.setgid(GID)
    os.setuid(UID)


def kill_sandbox_processes():
    """Elimina cualquier proceso residual del analista antes de verificar el estado final."""
    for entry in os.listdir("/proc"):
        if not entry.isdigit():
            continue
        try:
            with open(f"/proc/{entry}/status") as fh:
                uid_line = next(line for line in fh if line.startswith("Uid:"))
            if int(uid_line.split()[1]) == UID:
                os.kill(int(entry), 9)
        except (OSError, StopIteration, ValueError):
            continue


def reset_target():
    for name in os.listdir(TARGET):
        path = os.path.join(TARGET, name)
        if os.path.isdir(path) and not os.path.islink(path):
            shutil.rmtree(path, ignore_errors=True)
        else:
            os.unlink(path)


def run(cmd, timeout, stdin_path=None, stdout_path=None, user=False, env=None, cwd=None):
    """Ejecuta cmd con límite de tiempo; devuelve (exit_code|None, timed_out)."""
    stdin = open(stdin_path, "rb") if stdin_path else subprocess.DEVNULL
    out = open(stdout_path, "wb") if stdout_path else subprocess.DEVNULL
    errf = open("/work/stderr", "ab")
    try:
        proc = subprocess.Popen(
            cmd, stdin=stdin, stdout=out, stderr=errf, cwd=cwd or (TARGET if user else "/work"),
            env=env or ENV_ROOT, start_new_session=True,
            preexec_fn=(lambda: (drop_privileges(), __import__("resource").setrlimit(
                __import__("resource").RLIMIT_FSIZE, (MAX_OUT * 4, MAX_OUT * 4)))) if user else None,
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
    os.makedirs(JOB, mode=0o700, exist_ok=True)
    os.makedirs(SOL, mode=0o755, exist_ok=True)
    with tarfile.open(fileobj=sys.stdin.buffer, mode="r|") as archive:
        archive.extractall(JOB, filter="data")
    shutil.move(f"{JOB}/solution", f"{SOL}/solution")
    os.chown(f"{SOL}/solution", 0, GID)
    os.chmod(f"{SOL}/solution", 0o440)  # legible solo por root y el grupo sandbox
    os.chmod(JOB, 0o700)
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

    # 1) Escenario vulnerable
    code, timed_out = run(["bash", "-s"], 15, stdin_path=f"{JOB}/init.sh", user=True, env=env)
    if code != 0:
        stage("init", "Inicialización del escenario", False, "El script de inicialización del Auditor falló: " + first_line(read_tail("/work/stderr", 500)))
        return finish("Error en el escenario de prueba (contactar al Auditor)")

    # 2) Ejecución de la solución con las entradas de validación (límite de tiempo obligatorio)
    open("/work/stdout", "wb").close()
    code, timed_out = run(["/harness/run-solution"], timeout + 2, stdin_path=f"{JOB}/input.txt",
                          stdout_path="/work/stdout", cwd=TARGET, env=env)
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

    # 3) Salida esperada
    expected = open(f"{JOB}/expected.txt", encoding="utf-8").read()
    same = normalize(actual) == normalize(expected)
    stage("output", "Salida esperada", same, "La salida coincide" if same else "La salida no coincide con la esperada")

    # 4) Estado final del servidor de pruebas
    code, timed_out = run(["bash", f"{JOB}/final.sh"], 15, stdout_path="/work/final_out", env=env)
    msg = first_line(read_tail("/work/final_out", 2000))
    ok = code == 0
    stage("final_state", "Estado final (remediación)", ok, msg or ("Vulnerabilidad corregida" if ok else "La vulnerabilidad persiste"))

    # 5) Sanitización: escenario nuevo + entradas maliciosas elegidas por el Auditor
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
    except Exception as exc:  # error del harness: clasificar como fallida sin filtrar trazas
        print("@@RESULT@@" + json.dumps({"status": "failed", "failure_reason": f"Error interno del ejecutor: {type(exc).__name__}", "stages": []}))
