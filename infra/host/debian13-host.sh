#!/usr/bin/env bash
set -euo pipefail

ADMIN_USER="${ADMIN_USER:-}"
SSH_PORT="${SSH_PORT:-22}"
DRY_RUN="${DRY_RUN:-0}"
AQUI="$(cd "$(dirname "$0")" && pwd)"

run() {
  if [[ "$DRY_RUN" == 1 ]]; then echo "[dry-run] $*"; else "$@"; fi
}
escribir() {
  if [[ "$DRY_RUN" == 1 ]]; then echo "[dry-run] escribir $1"; cat >/dev/null; else install -m "$2" /dev/stdin "$1"; fi
}
paso() { echo; echo "==> $*"; }

[[ $EUID -eq 0 || "$DRY_RUN" == 1 ]] || { echo "Corre este script como root (sudo)." >&2; exit 1; }
[[ -n "$ADMIN_USER" ]] || { echo "Define ADMIN_USER (el usuario que entrará por SSH). Ej: sudo ADMIN_USER=usuario $0" >&2; exit 1; }
[[ -f "$AQUI/99-secureaudit-sshd.conf" ]] || { echo "No encuentro 99-secureaudit-sshd.conf junto al script." >&2; exit 1; }

if [[ -r /etc/os-release ]]; then
  # shellcheck source=/dev/null
  . /etc/os-release
  [[ "${ID:-}" == debian && "${VERSION_ID:-}" == 13 ]] || echo "AVISO: esto está pensado para Debian 13 y se detectó ${PRETTY_NAME:-otro sistema}."
fi

# Antes de desactivar las contraseñas, comprobar que el administrador tenga una llave instalada.
LLAVES="/home/$ADMIN_USER/.ssh/authorized_keys"
if [[ "$DRY_RUN" != 1 ]]; then
  id "$ADMIN_USER" >/dev/null 2>&1 || { echo "El usuario $ADMIN_USER no existe." >&2; exit 1; }
  [[ -s "$LLAVES" ]] || { echo "$ADMIN_USER no tiene llaves en $LLAVES. Agrega tu llave pública primero o te quedarías sin acceso." >&2; exit 1; }
fi

paso "Paquetes: firewall, fail2ban, actualizaciones automáticas y auditoría"
run apt-get update -q
run env DEBIAN_FRONTEND=noninteractive apt-get install -y -q ufw fail2ban unattended-upgrades auditd

paso "SSH: solo llaves, sin root, sin reenvíos"
DESTINO=/etc/ssh/sshd_config.d/99-secureaudit.conf
if [[ "$DRY_RUN" == 1 ]]; then
  echo "[dry-run] instalar $DESTINO con AllowUsers $ADMIN_USER y validar con sshd -t"
else
  mkdir -p /etc/ssh/sshd_config.d
  { cat "$AQUI/99-secureaudit-sshd.conf"; echo; echo "AllowUsers $ADMIN_USER"; } | install -m 644 /dev/stdin "$DESTINO"
  [[ "$SSH_PORT" == 22 ]] || echo "Port $SSH_PORT" >>"$DESTINO"
  sshd -t || { rm -f "$DESTINO"; echo "sshd rechazó la configuración; se quitó el archivo." >&2; exit 1; }
  # sshd usa el primer valor aplicable. Otro archivo puede tener precedencia sobre esta configuración.
  efectivo="$(sshd -T)"
  for par in "permitrootlogin no" "passwordauthentication no" "kbdinteractiveauthentication no" "pubkeyauthentication yes"; do
    grep -qix "$par" <<<"$efectivo" || { rm -f "$DESTINO"; echo "Otro archivo de SSH contradice '$par'. Revisa /etc/ssh/sshd_config y /etc/ssh/sshd_config.d/. No se recargó SSH." >&2; exit 1; }
  done
  systemctl reload ssh
fi

paso "Firewall (ufw): todo cerrado salvo SSH, HTTP y HTTPS"
run ufw default deny incoming
run ufw default allow outgoing
run ufw limit "${SSH_PORT}/tcp"
run ufw allow 80/tcp
run ufw allow 443/tcp
run ufw --force enable

paso "fail2ban: bloquea IP con intentos fallidos de SSH"
escribir /etc/fail2ban/jail.d/secureaudit.local 644 <<JAIL
[sshd]
enabled  = true
port     = ${SSH_PORT}
backend  = systemd
maxretry = 3
findtime = 10m
bantime  = 1h
JAIL
run systemctl enable --now fail2ban
run systemctl restart fail2ban

paso "Actualizaciones de seguridad automáticas"
escribir /etc/apt/apt.conf.d/20auto-upgrades 644 <<APT
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
APT

paso "Parámetros del kernel (red y memoria)"
# Docker necesita el reenvío IPv4 para las redes de los contenedores.
escribir /etc/sysctl.d/99-secureaudit.conf 644 <<SYS
net.ipv4.conf.all.rp_filter = 1
net.ipv4.conf.default.rp_filter = 1
net.ipv4.conf.all.accept_redirects = 0
net.ipv4.conf.default.accept_redirects = 0
net.ipv6.conf.all.accept_redirects = 0
net.ipv4.conf.all.send_redirects = 0
net.ipv4.conf.all.accept_source_route = 0
net.ipv4.conf.all.log_martians = 1
net.ipv4.icmp_echo_ignore_broadcasts = 1
net.ipv4.tcp_syncookies = 1
kernel.kptr_restrict = 2
kernel.dmesg_restrict = 1
fs.protected_hardlinks = 1
fs.protected_symlinks = 1
SYS
run sysctl --system

paso "Auditoría (auditd): cambios en cuentas, SSH y el socket de Docker"
escribir /etc/audit/rules.d/secureaudit.rules 640 <<AUD
-w /etc/passwd -p wa -k cuentas
-w /etc/shadow -p wa -k cuentas
-w /etc/sudoers -p wa -k sudo
-w /etc/sudoers.d/ -p wa -k sudo
-w /etc/ssh/sshd_config -p wa -k ssh
-w /etc/ssh/sshd_config.d/ -p wa -k ssh
-w /var/run/docker.sock -p wa -k docker
AUD
run systemctl enable --now auditd
run augenrules --load

paso "Docker: sin privilegios nuevos, registros acotados, contenedores vivos al reiniciar el demonio"
if [[ "$DRY_RUN" != 1 && -s /etc/docker/daemon.json ]]; then
  echo "Ya existe /etc/docker/daemon.json; no se modifica. Agrega a mano: no-new-privileges, live-restore, userland-proxy=false y límites de log (max-size 10m, max-file 3)."
else
  escribir /etc/docker/daemon.json 644 <<DOCK
{
  "no-new-privileges": true,
  "live-restore": true,
  "userland-proxy": false,
  "log-driver": "json-file",
  "log-opts": { "max-size": "10m", "max-file": "3" }
}
DOCK
  if [[ "$DRY_RUN" != 1 ]] && command -v docker >/dev/null; then systemctl restart docker; fi
fi

paso "Listo"
echo "Prueba desde OTRA terminal que puedes entrar por SSH con tu llave antes de cerrar esta sesión."
