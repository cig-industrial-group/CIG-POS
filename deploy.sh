#!/usr/bin/env bash
#
# LICENCIA PROPIETARIA Y CONFIDENCIAL — CIG POS
#
# Titular de todos los derechos: © 2026 Emmanuel Caballero De La Rosa
# (Tijuana, Baja California, México).
# Contacto: caballeroemmanuel966@gmail.com · emmanuel@emmanuel-mx.com
#
# Queda ESTRICTAMENTE PROHIBIDO copiar, modificar, distribuir, sublicenciar,
# vender, explotar comercialmente, realizar ingeniería inversa, descompilar
# o desensamblar este software, así como eliminar u ocultar este aviso,
# sin autorización previa, expresa y por escrito del titular.
# Ver LICENSE.md para el texto completo de la licencia.
#
# ============================================================================
# deploy.sh — Instalador de producción CIG POS (ESTRICTAMENTE IDEMPOTENTE)
# ============================================================================
# Ejecutar como root: sudo bash deploy.sh
#
# Pasos:
#   1. Análisis del servidor (SO, RAM ≥ 2GB, disco ≥ 10GB libres).
#   2. Verificación de puertos 8888 (API) y 15432 (PostgreSQL) libres.
#   3. Endurecimiento: usuario de servicio cigpos (nologin) + UFW
#      (deny incoming por defecto, allow SSH, allow 8888, 15432 SOLO localhost).
#   4. Aprovisionamiento de PostgreSQL en 15432 con credenciales de alta entropía.
#   5. Migraciones idempotentes + alta del token de configuración.
#   6. SETUP_TOKEN criptográfico (64 hex) mostrado UNA sola vez (validez 15 min).
#
# El instalador NO crea usuarios administradores ni tiendas: eso se hace en /setup.

set -Eeuo pipefail

# ---------- Constantes ----------
readonly CIG_SERVICE_USER="cigpos"
readonly CIG_API_PORT=8888
readonly CIG_PG_PORT=15432
readonly CIG_DB_NAME="cigpos"
readonly CIG_DB_USER="cigpos_app"
readonly CIG_INSTALL_DIR="/opt/cigpos"
readonly CIG_ENV_FILE="/opt/cigpos/.env"
readonly MIN_RAM_MB=2048
readonly MIN_DISK_MB=10240
readonly SETUP_TOKEN_VALIDITY_MIN=15

# ---------- Utilidades ----------
log()  { printf '\033[1;32m[cig-pos]\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m[cig-pos]\033[0m %s\n' "$*"; }
err()  { printf '\033[1;31m[cig-pos]\033[0m %s\n' "$*" >&2; }

require_root() {
  if [[ "$(id -u)" -ne 0 ]]; then
    err "Este instalador debe ejecutarse como root (sudo bash deploy.sh)."
    exit 1
  fi
}

# ============================================================================
# 1. ANÁLISIS DEL SERVIDOR
# ============================================================================
analyze_server() {
  log "=== 1/6 Análisis del servidor ==="

  # SO
  if [[ -r /etc/os-release ]]; then
    # shellcheck disable=SC1091
    . /etc/os-release
    log "Sistema operativo: ${PRETTY_NAME:-desconocido}"
  else
    warn "No se pudo leer /etc/os-release; continuando con detección mínima."
  fi
  if ! command -v systemctl >/dev/null 2>&1; then
    warn "systemctl no disponible: se instalarán los servicios pero no se activarán."
  fi

  # RAM ≥ 2GB
  local ram_mb
  ram_mb=$(awk '/MemTotal/ {printf "%d", $2/1024}' /proc/meminfo)
  if (( ram_mb < MIN_RAM_MB )); then
    err "RAM insuficiente: ${ram_mb}MB detectados, se requieren ≥ ${MIN_RAM_MB}MB."
    exit 1
  fi
  log "RAM: ${ram_mb}MB (≥ ${MIN_RAM_MB}MB) OK"

  # Disco ≥ 10GB libres
  local disk_mb
  disk_mb=$(df -Pm / | awk 'NR==2 {print $4}')
  if (( disk_mb < MIN_DISK_MB )); then
    err "Almacenamiento insuficiente: ${disk_mb}MB libres, se requieren ≥ ${MIN_DISK_MB}MB."
    exit 1
  fi
  log "Almacenamiento libre: ${disk_mb}MB (≥ ${MIN_DISK_MB}MB) OK"
}

# ============================================================================
# 2. VERIFICACIÓN DE PUERTOS
# ============================================================================
check_ports() {
  log "=== 2/6 Verificación de puertos ${CIG_API_PORT} y ${CIG_PG_PORT} ==="
  local port
  for port in "${CIG_API_PORT}" "${CIG_PG_PORT}"; do
    if ss -H -tlnp 2>/dev/null | awk '{print $4}' | grep -qE "[:.]${port}\$"; then
      err "El puerto ${port} está en uso. Libérelo antes de continuar."
      ss -H -tlnp 2>/dev/null | grep -E "[:.]${port}\$" || true
      exit 1
    fi
    log "Puerto ${port} libre OK"
  done
}

# ============================================================================
# 3. ENDURECIMIENTO (HARDENING)
# ============================================================================
harden_system() {
  log "=== 3/6 Endurecimiento del sistema ==="

  # Usuario de servicio sin login (idempotente).
  if id "${CIG_SERVICE_USER}" >/dev/null 2>&1; then
    log "Usuario de servicio ${CIG_SERVICE_USER} ya existe OK"
  else
    useradd --system --shell /usr/sbin/nologin --home-dir /nonexistent "${CIG_SERVICE_USER}"
    log "Usuario de servicio ${CIG_SERVICE_USER} creado (shell /usr/sbin/nologin) OK"
  fi

  # UFW: instalar si falta (idempotente).
  if ! command -v ufw >/dev/null 2>&1; then
    if command -v apt-get >/dev/null 2>&1; then
      DEBIAN_FRONTEND=noninteractive apt-get install -y -qq ufw >/dev/null
    elif command -v dnf >/dev/null 2>&1; then
      dnf install -y -q ufw >/dev/null
    else
      warn "No se pudo instalar UFW (sin apt/dnf). Configure el firewall manualmente."
    fi
  fi

  if command -v ufw >/dev/null 2>&1; then
    ufw --force reset >/dev/null 2>&1 || true
    ufw default deny incoming >/dev/null
    ufw default allow outgoing >/dev/null
    ufw allow OpenSSH >/dev/null 2>&1 || ufw allow 22/tcp >/dev/null
    ufw allow "${CIG_API_PORT}/tcp" comment 'CIG POS API' >/dev/null
    # PostgreSQL SOLO localhost (regla explícita + denegación externa).
    ufw allow from 127.0.0.1 to any port "${CIG_PG_PORT}" proto tcp comment 'CIG POS PostgreSQL solo localhost' >/dev/null
    ufw deny "${CIG_PG_PORT}/tcp" comment 'CIG POS PostgreSQL bloqueado externamente' >/dev/null
    ufw --force enable >/dev/null
    log "UFW: deny incoming por defecto; SSH y ${CIG_API_PORT}/tcp permitidos; ${CIG_PG_PORT} restringido a 127.0.0.1 OK"
  fi
}

# ============================================================================
# 4. APROVISIONAMIENTO DE POSTGRESQL
# ============================================================================
provision_postgres() {
  log "=== 4/6 Aprovisionamiento de PostgreSQL (puerto ${CIG_PG_PORT}) ==="

  if ! command -v psql >/dev/null 2>&1; then
    if command -v apt-get >/dev/null 2>&1; then
      export DEBIAN_FRONTEND=noninteractive
      apt-get update -qq >/dev/null
      apt-get install -y -qq postgresql >/dev/null
    elif command -v dnf >/dev/null 2>&1; then
      dnf install -y -q postgresql-server >/dev/null
      postgresql-setup --initdb >/dev/null 2>&1 || true
    else
      err "No hay gestor de paquetes soportado (apt/dnf). Instale PostgreSQL 14+ manualmente."
      exit 1
    fi
  fi

  systemctl enable --now postgresql >/dev/null 2>&1 || true

  # Reconfigurar puerto a 15432 de forma idempotente.
  local pg_conf
  pg_conf=$(su - postgres -s /bin/bash -c "psql -tAc 'SHOW config_file;'" 2>/dev/null | tr -d '[:space:]')
  if [[ -z "${pg_conf}" || ! -f "${pg_conf}" ]]; then
    for candidate in /etc/postgresql/*/main/postgresql.conf /var/lib/pgsql/data/postgresql.conf; do
      if [[ -f "${candidate}" ]]; then pg_conf="${candidate}"; break; fi
    done
  fi
  if [[ -n "${pg_conf}" && -f "${pg_conf}" ]]; then
    if grep -qE "^\s*port\s*=\s*${CIG_PG_PORT}\b" "${pg_conf}"; then
      log "PostgreSQL ya escucha en ${CIG_PG_PORT} OK"
    else
      {
        echo ""
        echo "# CIG POS — puerto dedicado (deploy.sh)"
        echo "port = ${CIG_PG_PORT}"
        echo "listen_addresses = 'localhost'"
      } >> "${pg_conf}"
      systemctl restart postgresql >/dev/null 2>&1 || true
      log "PostgreSQL reconfigurado al puerto ${CIG_PG_PORT} (solo localhost) OK"
    fi
  else
    warn "No se localizó postgresql.conf; verifique el puerto ${CIG_PG_PORT} manualmente."
  fi

  # Rol y base de datos (idempotentes, credenciales de alta entropía).
  local db_password
  if [[ -f "${CIG_ENV_FILE}" ]]; then
    db_password=$(grep -E '^CIG_DB_PASSWORD=' "${CIG_ENV_FILE}" | cut -d= -f2- || true)
  fi
  if [[ -z "${db_password}" ]]; then
    db_password=$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')
  fi

  su - postgres -s /bin/bash -c "psql -p ${CIG_PG_PORT} -tAc \"SELECT 1 FROM pg_roles WHERE rolname='${CIG_DB_USER}'\"" 2>/dev/null | grep -q 1 \
    && log "Rol ${CIG_DB_USER} ya existe OK" \
    || su - postgres -s /bin/bash -c "psql -p ${CIG_PG_PORT} -c \"CREATE ROLE ${CIG_DB_USER} LOGIN PASSWORD '${db_password}';\"" >/dev/null

  # Refrescar la contraseña solo si el archivo .env no existía (idempotencia de credenciales).
  if ! grep -qE '^CIG_DB_PASSWORD=' "${CIG_ENV_FILE}" 2>/dev/null; then
    su - postgres -s /bin/bash -c "psql -p ${CIG_PG_PORT} -c \"ALTER ROLE ${CIG_DB_USER} PASSWORD '${db_password}';\"" >/dev/null
  fi

  su - postgres -s /bin/bash -c "psql -p ${CIG_PG_PORT} -tAc \"SELECT 1 FROM pg_database WHERE datname='${CIG_DB_NAME}'\"" 2>/dev/null | grep -q 1 \
    && log "Base de datos ${CIG_DB_NAME} ya existe OK" \
    || su - postgres -s /bin/bash -c "psql -p ${CIG_PG_PORT} -c \"CREATE DATABASE ${CIG_DB_NAME} OWNER ${CIG_DB_USER};\"" >/dev/null
}

# ============================================================================
# 5. INSTALACIÓN DE ARCHIVOS + MIGRACIONES + ENTORNO
# ============================================================================
install_app() {
  log "=== 5/6 Instalación de archivos y migraciones ==="

  install -d -m 0750 -o "${CIG_SERVICE_USER}" -g "${CIG_SERVICE_USER}" "${CIG_INSTALL_DIR}"
  # Copiar el proyecto (idempotente).
  rsync -a --delete --exclude node_modules --exclude .git ./ "${CIG_INSTALL_DIR}/app/" 2>/dev/null \
    || cp -a ./ "${CIG_INSTALL_DIR}/app/"
  chown -R "${CIG_SERVICE_USER}:${CIG_SERVICE_USER}" "${CIG_INSTALL_DIR}"

  # Compilar dentro del directorio de instalación.
  if command -v npm >/dev/null 2>&1; then
    (cd "${CIG_INSTALL_DIR}/app" && npm ci --no-audit --no-fund >/dev/null 2>&1 || npm install --no-audit --no-fund >/dev/null 2>&1)
    (cd "${CIG_INSTALL_DIR}/app" && npm run build >/dev/null 2>&1 || true)
  fi

  # Generar SETUP_TOKEN (solo si el setup no está completado).
  local setup_token=""
  local token_hash=""
  local completed
  completed=$(su - postgres -s /bin/bash -c "psql -p ${CIG_PG_PORT} -d ${CIG_DB_NAME} -tAc \"SELECT setup_completed FROM setup_state WHERE id=1\"" 2>/dev/null | tr -d '[:space:]' || true)
  if [[ "${completed}" == "t" || "${completed}" == "true" ]]; then
    log "Setup ya completado previamente: no se genera nuevo SETUP_TOKEN."
  else
    setup_token=$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')  # 64 hex = 256 bits
    token_hash=$(printf '%s' "${setup_token}" | sha256sum | cut -d' ' -f1)
  fi

  # Ejecutar migraciones (idempotentes) si hay Node disponible.
  if command -v node >/dev/null 2>&1; then
    (cd "${CIG_INSTALL_DIR}/app" && \
      CIG_DB_HOST=127.0.0.1 CIG_DB_PORT="${CIG_PG_PORT}" CIG_DB_NAME="${CIG_DB_NAME}" \
      CIG_DB_USER="${CIG_DB_USER}" CIG_DB_PASSWORD="${db_password:-$(grep -E '^CIG_DB_PASSWORD=' "${CIG_ENV_FILE}" 2>/dev/null | cut -d= -f2-)}" \
      node scripts/db-migrate.mjs) || err "Las migraciones fallaron; revise scripts/db-migrate.mjs."
  fi

  # Registrar el SETUP_TOKEN en setup_state (hash + fecha).
  if [[ -n "${token_hash}" ]]; then
    su - postgres -s /bin/bash -c "psql -p ${CIG_PG_PORT} -d ${CIG_DB_NAME} -c \"INSERT INTO setup_state (id, setup_token_hash, setup_token_generated_at, setup_completed) VALUES (1, '${token_hash}', now(), false) ON CONFLICT (id) DO UPDATE SET setup_token_hash = EXCLUDED.setup_token_hash, setup_token_generated_at = now(), setup_completed = false;\"" >/dev/null
  fi

  # Archivo .env (idempotente: preserva JWT_SECRET existente).
  local jwt_secret
  jwt_secret=$(grep -E '^CIG_JWT_SECRET=' "${CIG_ENV_FILE}" 2>/dev/null | cut -d= -f2- || true)
  if [[ -z "${jwt_secret}" ]]; then
    jwt_secret=$(head -c 48 /dev/urandom | od -An -tx1 | tr -d ' \n')
  fi
  cat > "${CIG_ENV_FILE}" <<EOF
NODE_ENV=production
HOST=0.0.0.0
PORT=${CIG_API_PORT}
CIG_DB_HOST=127.0.0.1
CIG_DB_PORT=${CIG_PG_PORT}
CIG_DB_NAME=${CIG_DB_NAME}
CIG_DB_USER=${CIG_DB_USER}
CIG_DB_PASSWORD=${db_password}
CIG_JWT_SECRET=${jwt_secret}
CIG_JWT_TTL_SECONDS=28800
CIG_LOG_LEVEL=info
CIG_RATE_LIMIT_MAX=300
CIG_RATE_LIMIT_WINDOW_MS=60000
EOF
  chown "${CIG_SERVICE_USER}:${CIG_SERVICE_USER}" "${CIG_ENV_FILE}"
  chmod 0600 "${CIG_ENV_FILE}"
  log "Entorno de producción generado en ${CIG_ENV_FILE} (permisos 0600) OK"

  # Servicio systemd (idempotente).
  if command -v systemctl >/dev/null 2>&1; then
    cat > /etc/systemd/system/cigpos-api.service <<EOF
[Unit]
Description=CIG POS API (propietario: Emmanuel Caballero De La Rosa)
After=network.target postgresql.service

[Service]
Type=simple
User=${CIG_SERVICE_USER}
Group=${CIG_SERVICE_USER}
WorkingDirectory=${CIG_INSTALL_DIR}/app
EnvironmentFile=${CIG_ENV_FILE}
ExecStart=$(command -v node) ${CIG_INSTALL_DIR}/app/apps/api/dist/main.js
Restart=on-failure
RestartSec=5
NoNewPrivileges=true
ProtectSystem=strict
ReadWritePaths=${CIG_INSTALL_DIR}

[Install]
WantedBy=multi-user.target
EOF
    systemctl daemon-reload
    systemctl enable cigpos-api >/dev/null 2>&1 || true
    systemctl restart cigpos-api || true
    log "Servicio systemd cigpos-api instalado y activado OK"
  fi
}

# ============================================================================
# 6. TOKEN FINAL
# ============================================================================
show_token() {
  log "=== 6/6 Resultado ==="
  if [[ -n "${setup_token:-}" ]]; then
    echo ""
    echo "╔══════════════════════════════════════════════════════════════╗"
    echo "║  SETUP_TOKEN (válido ${SETUP_TOKEN_VALIDITY_MIN} minutos — NO lo comparta)      ║"
    echo "╚══════════════════════════════════════════════════════════════╝"
    echo ""
    echo "  ${setup_token}"
    echo ""
    echo "  1. Abra http://<servidor>:${CIG_API_PORT}/setup"
    echo "  2. Pegue el token y cree el usuario ADMIN (el instalador no lo hace)."
    echo "  3. Tiendas, ubicaciones y cajas se crean desde dentro del sistema."
    echo ""
  else
    log "El sistema ya estaba configurado. Ejecución idempotente completada."
  fi
  log "API: 0.0.0.0:${CIG_API_PORT} · PostgreSQL: 127.0.0.1:${CIG_PG_PORT}"
}

# ============================================================================
# ORQUESTACIÓN
# ============================================================================
main() {
  require_root
  analyze_server
  check_ports
  harden_system
  provision_postgres
  install_app
  show_token
}

main "$@"
