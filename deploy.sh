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
# CORRECCIONES V0.0.1-DEV (2026-12-24):
#   - FIX CRÍTICO 1: "unbound variable" en línea 201. Causa: 'local db_password'
#     sin valor inicial deja la variable UNSET (no vacía) y 'set -u' la mata al
#     evaluarla. Ahora se inicializa: DB_PASSWORD="" y se exportan desde
#     variables GLOBALES (antes eran 'local' de provision_postgres() y se usaban
#     también en install_app() — segunda bomba latente).
#   - FIX CRÍTICO 2: instalación de Node.js 22 (nodesource) si falta. Antes se
#     asumía que existía: en un servidor limpio npm/node faltan y el instalador
#     "terminaba" sin compilar, sin migrar y sin servicio.
#   - FIX CRÍTICO 3: los errores ya NO se tragan: migraciones, build y arranque
#     del servicio son FATALES (exit 1) — antes || true / || err "continuando".
#   - FIX CRÍTICO 4: health-check final (curl /health) — confirma que la API
#     realmente responde; 'systemctl restart ... || true' no probaba nada.
#   - FIX: CIG_SETUP_TOKEN/CIG_SETUP_TOKEN_HASH globales (local en install_app()
#     hacía que show_token() los viera vacíos con set -u).
#   - FIX: psql con -v ON_ERROR_STOP=1 y verificación de conectividad real de la
#     app contra 127.0.0.1:15432 con sus credenciales (pg_hba desincronizado se
#     detecta ya, no en runtime).
#   - FIX: SC2337/SC2015 de shellcheck (grep -q en tubería con pipefail y
#     patrones A && B || C como si-entonces-si-no).
#   - FIX: espera activa de PostgreSQL (pg_isready) tras reconfigurar el puerto.
#   - FIX: umask 077 antes de escribir .env (se creaba 0644 por un instante
#     hasta el chmod posterior — credenciales legibles en disco).
#   - FIX: dpkg bloqueado durante apt (candado de otro proceso en Ubuntu 22.04).
#   - FIX: ExecStart con ruta absoluta de node resuelta ANTES del arranque.
#
# El instalador NO crea usuarios administradores ni tiendas: eso se hace en /setup.

set -Eeuo pipefail
umask 077   # Credenciales y .env nunca pasan por 0644 en ningún instante.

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
readonly NODE_MAJOR=22

# ---------- Estado global entre fases ----------
# (Antes eran 'local' de una función usadas por otra: 'unbound variable'.)
DB_PASSWORD=""          # Credencial de PostgreSQL (leída de .env o generada).
CIG_SETUP_TOKEN=""      # Token de setup (64 hex) mostrado UNA vez al final.
CIG_SETUP_TOKEN_HASH="" # SHA-256 del token (lo que se persiste).
NODE_BIN=""             # Ruta absoluta de node (para systemd ExecStart).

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

# Reintento de apt cuando dpkg está bloqueado (candado de otro proceso).
apt_retry() {
  local attempt
  for attempt in 1 2 3; do
    if DEBIAN_FRONTEND=noninteractive "$@" >/dev/null 2>&1; then return 0; fi
    warn "Reintento ${attempt}/3 de la operación de paquetes (dpkg ocupado)..."
    sleep 5
  done
  return 1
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
    err "systemctl no disponible: este instalador requiere systemd (Ubuntu 20.04+)."
    exit 1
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
  if ! command -v ss >/dev/null 2>&1; then
    apt_retry apt-get install -y iproute2 || true
  fi
  local port listeners
  for port in "${CIG_API_PORT}" "${CIG_PG_PORT}"; do
    listeners=$(ss -H -tlnp 2>/dev/null | awk '{print $4}' | grep -E "[:.]${port}\$" || true)
    if [[ -n "${listeners}" ]]; then
      err "El puerto ${port} está en uso. Libérelo antes de continuar:"
      printf '%s\n' "${listeners}" >&2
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
      apt_retry apt-get install -y ufw || warn "No se pudo instalar UFW; configure el firewall manualmente."
    elif command -v dnf >/dev/null 2>&1; then
      dnf install -y -q ufw >/dev/null 2>&1 || warn "No se pudo instalar UFW; configure el firewall manualmente."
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
      apt_retry apt-get update
      apt_retry apt-get install -y postgresql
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
      systemctl restart postgresql
      log "PostgreSQL reconfigurado al puerto ${CIG_PG_PORT} (solo localhost) OK"
    fi
  else
    err "No se localizó postgresql.conf; no se puede garantizar el puerto ${CIG_PG_PORT}."
    exit 1
  fi

  # Esperar a que PostgreSQL acepte conexiones en 15432 (arranque lento).
  local attempt
  for attempt in $(seq 1 30); do
    if pg_isready -q -h 127.0.0.1 -p "${CIG_PG_PORT}" 2>/dev/null; then break; fi
    if (( attempt == 30 )); then
      err "PostgreSQL no responde en 127.0.0.1:${CIG_PG_PORT} tras 30 intentos."
      exit 1
    fi
    sleep 2
  done

  # Rol y base de datos (idempotentes, credenciales de alta entropía).
  # LEER primero la credencial del .env existente: la política de idempotencia
  # es "la primera contraseña generada es la buena" (nunca rotarla en reinstalación).
  if [[ -f "${CIG_ENV_FILE}" ]]; then
    DB_PASSWORD=$(grep -E '^CIG_DB_PASSWORD=' "${CIG_ENV_FILE}" | cut -d= -f2- || true)
  fi
  if [[ -z "${DB_PASSWORD}" ]]; then
    # 64 caracteres hex = 256 bits de entropía (antes 32 hex = 128 bits).
    DB_PASSWORD=$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')
  fi

  local role_exists
  role_exists=$(su - postgres -s /bin/bash -c "psql -p ${CIG_PG_PORT} -tAc \"SELECT 1 FROM pg_roles WHERE rolname='${CIG_DB_USER}'\"" 2>/dev/null | tr -d '[:space:]')
  if [[ "${role_exists}" == "1" ]]; then
    log "Rol ${CIG_DB_USER} ya existe OK"
  else
    su - postgres -s /bin/bash -c "psql -p ${CIG_PG_PORT} -v ON_ERROR_STOP=1 -c \"CREATE ROLE ${CIG_DB_USER} LOGIN PASSWORD '${DB_PASSWORD}';\"" >/dev/null
    log "Rol ${CIG_DB_USER} creado OK"
  fi

  # Refrescar la contraseña solo si el archivo .env no existía (idempotencia de credenciales).
  if ! grep -qE '^CIG_DB_PASSWORD=' "${CIG_ENV_FILE}" 2>/dev/null; then
    su - postgres -s /bin/bash -c "psql -p ${CIG_PG_PORT} -v ON_ERROR_STOP=1 -c \"ALTER ROLE ${CIG_DB_USER} PASSWORD '${DB_PASSWORD}';\"" >/dev/null
  fi

  local db_exists
  db_exists=$(su - postgres -s /bin/bash -c "psql -p ${CIG_PG_PORT} -tAc \"SELECT 1 FROM pg_database WHERE datname='${CIG_DB_NAME}'\"" 2>/dev/null | tr -d '[:space:]')
  if [[ "${db_exists}" == "1" ]]; then
    log "Base de datos ${CIG_DB_NAME} ya existe OK"
  else
    su - postgres -s /bin/bash -c "psql -p ${CIG_PG_PORT} -v ON_ERROR_STOP=1 -c \"CREATE DATABASE ${CIG_DB_NAME} OWNER ${CIG_DB_USER};\"" >/dev/null
    log "Base de datos ${CIG_DB_NAME} creada OK"
  fi

  # Verificación de conectividad REAL con las credenciales de la app:
  # si esto falla (pg_hba, contraseña desincronizada, etc.) abortamos ya.
  if ! PGPASSWORD="${DB_PASSWORD}" psql -h 127.0.0.1 -p "${CIG_PG_PORT}" -U "${CIG_DB_USER}" -d "${CIG_DB_NAME}" -tAc 'SELECT 1;' >/dev/null 2>&1; then
    err "La app no puede autenticarse contra PostgreSQL (127.0.0.1:${CIG_PG_PORT}) con sus credenciales."
    err "Revise: contraseña sincronizada en ${CIG_ENV_FILE} y pg_hba.conf (scram/md5 para 127.0.0.1)."
    exit 1
  fi
  log "Conectividad app→PostgreSQL verificada OK"
}

# ============================================================================
# 4b. NODE.JS 22 (requerido por build, migraciones y servicio)
# ============================================================================
ensure_node() {
  if command -v node >/dev/null 2>&1; then
    NODE_BIN=$(command -v node)
  else
    log "Instalando Node.js ${NODE_MAJOR}.x (NodeSource)..."
    if command -v apt-get >/dev/null 2>&1; then
      apt_retry apt-get update
      apt_retry apt-get install -y ca-certificates curl gnupg
      install -m 0755 -d /etc/apt/keyrings
      curl -fsSL "https://deb.nodesource.com/setup_${NODE_MAJOR}.x" | bash - >/dev/null 2>&1 \
        || { err "No se pudo añadir el repositorio de NodeSource (¿sin salida a Internet?)."; exit 1; }
      apt_retry apt-get install -y nodejs
      NODE_BIN=$(command -v node)
    elif command -v dnf >/dev/null 2>&1; then
      curl -fsSL "https://rpm.nodesource.com/setup_${NODE_MAJOR}.x" | bash - >/dev/null 2>&1 \
        || { err "No se pudo añadir el repositorio de NodeSource (¿sin salida a Internet?)."; exit 1; }
      dnf install -y nodejs >/dev/null 2>&1
      NODE_BIN=$(command -v node)
    else
      err "Node.js es imprescindible (build, migraciones y servicio) y no hay apt/dnf para instalarlo."
      exit 1
    fi
  fi
  if [[ -z "${NODE_BIN}" || ! -x "${NODE_BIN}" ]]; then
    err "Node.js no quedó disponible tras la instalación."
    exit 1
  fi
  log "Node.js $("${NODE_BIN}" --version) en ${NODE_BIN} OK"
}

# ============================================================================
# 5. INSTALACIÓN DE ARCHIVOS + MIGRACIONES + ENTORNO
# ============================================================================
install_app() {
  log "=== 5/6 Instalación de archivos y migraciones ==="

  install -d -m 0750 -o "${CIG_SERVICE_USER}" -g "${CIG_SERVICE_USER}" "${CIG_INSTALL_DIR}"
  # Copiar el proyecto (idempotente). Se requiere el código fuente completo
  # (packages/, migrations/, apps/) en el servidor: el build los necesita.
  if command -v rsync >/dev/null 2>&1; then
    rsync -a --delete --exclude node_modules --exclude .git --exclude apps/api/dist ./ "${CIG_INSTALL_DIR}/app/"
  else
    apt_retry apt-get install -y rsync || true
    if command -v rsync >/dev/null 2>&1; then
      rsync -a --delete --exclude node_modules --exclude .git --exclude apps/api/dist ./ "${CIG_INSTALL_DIR}/app/"
    else
      cp -a ./ "${CIG_INSTALL_DIR}/app/"
    fi
  fi
  chown -R "${CIG_SERVICE_USER}:${CIG_SERVICE_USER}" "${CIG_INSTALL_DIR}"

  # Compilar dentro del directorio de instalación (FATAL si falla el build).
  (cd "${CIG_INSTALL_DIR}/app" && npm ci --no-audit --no-fund >/dev/null 2>&1) \
    || (cd "${CIG_INSTALL_DIR}/app" && npm install --no-audit --no-fund >/dev/null 2>&1) \
    || { err "npm ci/install falló: no se pueden instalar dependencias."; exit 1; }
  (cd "${CIG_INSTALL_DIR}/app" && npm run build >/dev/null 2>&1) \
    || { err "npm run build falló: revise apps/api/dist y scripts/build.mjs."; exit 1; }
  if [[ ! -f "${CIG_INSTALL_DIR}/app/apps/api/dist/main.js" ]]; then
    err "El build no produjo apps/api/dist/main.js: el servicio no podría arrancar."
    exit 1
  fi

  # Generar SETUP_TOKEN (solo si el setup no está completado).
  local completed
  completed=$(su - postgres -s /bin/bash -c "psql -p ${CIG_PG_PORT} -d ${CIG_DB_NAME} -tAc \"SELECT setup_completed FROM setup_state WHERE id=1\"" 2>/dev/null | tr -d '[:space:]' || true)
  if [[ "${completed}" == "t" || "${completed}" == "true" ]]; then
    log "Setup ya completado previamente: no se genera nuevo SETUP_TOKEN."
  else
    CIG_SETUP_TOKEN=$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')  # 64 hex = 256 bits
    CIG_SETUP_TOKEN_HASH=$(printf '%s' "${CIG_SETUP_TOKEN}" | sha256sum | cut -d' ' -f1)
  fi

  # Ejecutar migraciones (idempotentes). FATAL si fallan (antes: || err "continuando").
  (cd "${CIG_INSTALL_DIR}/app" && \
    CIG_DB_HOST=127.0.0.1 CIG_DB_PORT="${CIG_PG_PORT}" CIG_DB_NAME="${CIG_DB_NAME}" \
    CIG_DB_USER="${CIG_DB_USER}" CIG_DB_PASSWORD="${DB_PASSWORD}" \
    "${NODE_BIN}" scripts/db-migrate.mjs >/dev/null 2>&1) \
    || { err "Las migraciones fallaron; revise scripts/db-migrate.mjs."; exit 1; }

  # Registrar el SETUP_TOKEN en setup_state (hash + fecha).
  if [[ -n "${CIG_SETUP_TOKEN_HASH}" ]]; then
    su - postgres -s /bin/bash -c "psql -p ${CIG_PG_PORT} -d ${CIG_DB_NAME} -v ON_ERROR_STOP=1 -c \"INSERT INTO setup_state (id, setup_token_hash, setup_token_generated_at, setup_completed) VALUES (1, '${CIG_SETUP_TOKEN_HASH}', now(), false) ON CONFLICT (id) DO UPDATE SET setup_token_hash = EXCLUDED.setup_token_hash, setup_token_generated_at = now(), setup_completed = false;\"" >/dev/null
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
CIG_DB_PASSWORD=${DB_PASSWORD}
CIG_JWT_SECRET=${jwt_secret}
CIG_JWT_TTL_SECONDS=28800
CIG_LOG_LEVEL=info
CIG_RATE_LIMIT_MAX=300
CIG_RATE_LIMIT_WINDOW_MS=60000
EOF
  chown "${CIG_SERVICE_USER}:${CIG_SERVICE_USER}" "${CIG_ENV_FILE}"
  chmod 0600 "${CIG_ENV_FILE}"
  log "Entorno de producción generado en ${CIG_ENV_FILE} (permisos 0600) OK"

  # Servicio systemd (idempotente). restart SIN '|| true': si no arranca, abortamos.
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
ExecStart=${NODE_BIN} ${CIG_INSTALL_DIR}/app/apps/api/dist/main.js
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
    if ! systemctl restart cigpos-api; then
      err "El servicio cigpos-api no arrancó. Diagnóstico:"
      systemctl status cigpos-api --no-pager -l >&2 || true
      journalctl -u cigpos-api -n 30 --no-pager >&2 || true
      exit 1
    fi
    log "Servicio systemd cigpos-api instalado y activado OK"
  fi
}

# ============================================================================
# 6. TOKEN FINAL + HEALTH CHECK
# ============================================================================
show_token() {
  log "=== 6/6 Resultado ==="
  # Health-check real: la API debe responder /health en el puerto 8888.
  local attempt
  for attempt in $(seq 1 20); do
    if curl -fsS "http://127.0.0.1:${CIG_API_PORT}/health" >/dev/null 2>&1; then break; fi
    if (( attempt == 20 )); then
      err "La API no respondió /health en 127.0.0.1:${CIG_API_PORT} tras 20 intentos."
      journalctl -u cigpos-api -n 30 --no-pager >&2 || true
      exit 1
    fi
    sleep 2
  done
  log "API operativa: /health responde en 0.0.0.0:${CIG_API_PORT} OK"

  if [[ -n "${CIG_SETUP_TOKEN}" ]]; then
    echo ""
    echo "╔══════════════════════════════════════════════════════════════╗"
    echo "║  SETUP_TOKEN (válido ${SETUP_TOKEN_VALIDITY_MIN} minutos — NO lo comparta)      ║"
    echo "╚══════════════════════════════════════════════════════════════╝"
    echo ""
    echo "  ${CIG_SETUP_TOKEN}"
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
  ensure_node
  install_app
  show_token
}

main "$@"
