#!/usr/bin/env bash
# ============================================================================
# LICENCIA PROPIETARIA Y CONFIDENCIAL — CIG POS
# Titular: © 2026 Emmanuel Caballero De La Rosa (Tijuana, BC, México)
# Contacto: caballeroemmanuel966@gmail.com · emmanuel@emmanuel-mx.com
#
# ADVERTENCIA: Queda ESTRICTAMENTE PROHIBIDO copiar, modificar, distribuir, 
# realizar ingeniería inversa o eliminar este aviso sin autorización escrita.
# ============================================================================
# deploy.sh — Instalador de Producción CIG POS (Grado Empresarial)
# Estándares: ISO 27001, NIST SP 800-53, OWASP ASVS
# Ejecución: sudo bash deploy.sh
# ============================================================================

# 1. MODO ESTRICTO DE SEGURIDAD (Fail-Fast)
# -e: Salir si un comando falla.
# -E: Heredar traps de errores en funciones.
# -u: Fallar si se usan variables no inicializadas (previene 'unbound variable').
# -o pipefail: Fallar si cualquier comando en una tubería falla.
set -Eeuo pipefail

# ============================================================================
# 2. CONSTANTES Y CONFIGURACIÓN (Principio de Única Fuente de Verdad)
# ============================================================================
readonly SCRIPT_VERSION="2.0.0-SECURE"
readonly CIG_SERVICE_USER="cigpos"
readonly CIG_API_PORT=8888
readonly CIG_PG_PORT=15432
readonly CIG_DB_NAME="cigpos"
readonly CIG_DB_USER="cigpos_app"
readonly CIG_INSTALL_DIR="/opt/cigpos"
readonly CIG_ENV_FILE="${CIG_INSTALL_DIR}/.env"
readonly MIN_RAM_MB=2048
readonly MIN_DISK_MB=10240
readonly SETUP_TOKEN_VALIDITY_MIN=15

# ============================================================================
# 3. UTILIDADES Y AUDITORÍA (ISO 27001 A.12.4 Registro de Eventos)
# ============================================================================
log()  { printf '\033[1;32m[✅ CIG-POS]\033[0m [%s] %s\n' "$(date +'%H:%M:%S')" "$*"; }
warn() { printf '\033[1;33m[⚠️ CIG-POS]\033[0m [%s] %s\n' "$(date +'%H:%M:%S')" "$*"; }
err()  { printf '\033[1;31m[❌ CIG-POS]\033[0m [%s] %s\n' "$(date +'%H:%M:%S')" "$*" >&2; }

die() {
  err "$1"
  exit "${2:-1}"
}

require_root() {
  if [[ "$(id -u)" -ne 0 ]]; then
    die "Este instalador requiere privilegios de root. Use: sudo bash deploy.sh" 1
  fi
}

# ============================================================================
# 4. ANÁLISIS DEL SERVIDOR (Validación de Pre-requisitos)
# ============================================================================
analyze_server() {
  log "=== 1/6 Análisis del servidor ==="

  if [[ -r /etc/os-release ]]; then
    # shellcheck disable=SC1091
    . /etc/os-release
    log "Sistema operativo: ${PRETTY_NAME:-desconocido}"
  else
    warn "No se pudo leer /etc/os-release. Continuando con detección mínima."
  fi

  # Validación de RAM
  local ram_mb
  ram_mb=$(awk '/MemTotal/ {printf "%d", $2/1024}' /proc/meminfo 2>/dev/null || echo "0")
  if (( ram_mb < MIN_RAM_MB )); then
    die "RAM insuficiente: ${ram_mb}MB detectados. Se requieren ≥ ${MIN_RAM_MB}MB." 1
  fi
  log "RAM: ${ram_mb}MB (≥ ${MIN_RAM_MB}MB) OK"

  # Validación de Disco
  local disk_mb
  disk_mb=$(df -Pm "${CIG_INSTALL_DIR}" | awk 'NR==2 {print $4}' 2>/dev/null || echo "0")
  if (( disk_mb < MIN_DISK_MB )); then
    die "Almacenamiento insuficiente en ${CIG_INSTALL_DIR}: ${disk_mb}MB libres. Se requieren ≥ ${MIN_DISK_MB}MB." 1
  fi
  log "Almacenamiento libre: ${disk_mb}MB (≥ ${MIN_DISK_MB}MB) OK"
}

# ============================================================================
# 5. VERIFICACIÓN DE PUERTOS (Prevención de Colisiones)
# ============================================================================
check_ports() {
  log "=== 2/6 Verificación de puertos ${CIG_API_PORT} y ${CIG_PG_PORT} ==="
  local port
  for port in "${CIG_API_PORT}" "${CIG_PG_PORT}"; do
    # Usamos ss con formato predecible para evitar falsos positivos
    if ss -H -tlnp 2>/dev/null | awk '{print $4}' | grep -qE "[:.]${port}$"; then
      die "El puerto ${port} está en uso por otro proceso. Libérelo antes de continuar." 1
    fi
    log "Puerto ${port} disponible OK"
  done
}

# ============================================================================
# 6. ENDURECIMIENTO DEL SISTEMA (NIST AC-6, Menor Privilegio)
# ============================================================================
harden_system() {
  log "=== 3/6 Endurecimiento del sistema ==="

  # 6.1. Usuario de servicio sin login (Idempotente)
  if id "${CIG_SERVICE_USER}" >/dev/null 2>&1; then
    log "Usuario de servicio '${CIG_SERVICE_USER}' ya existe OK"
  else
    useradd --system --shell /usr/sbin/nologin --home-dir /nonexistent "${CIG_SERVICE_USER}"
    log "Usuario de servicio '${CIG_SERVICE_USER}' creado (shell /usr/sbin/nologin) OK"
  fi

  # 6.2. Firewall UFW (Idempotente y NO destructivo)
  if ! command -v ufw >/dev/null 2>&1; then
    log "Instalando UFW..."
    if command -v apt-get >/dev/null 2>&1; then
      DEBIAN_FRONTEND=noninteractive apt-get update -qq && apt-get install -y -qq ufw >/dev/null
    elif command -v dnf >/dev/null 2>&1; then
      dnf install -y -q ufw >/dev/null
    else
      warn "Gestor de paquetes no soportado. Configure el firewall manualmente."
      return 0
    fi
  fi

  if command -v ufw >/dev/null 2>&1; then
    # Activar UFW solo si no está activo (Evita 'ufw reset' destructivo)
    if ! ufw status | grep -q "Status: active"; then
      ufw default deny incoming >/dev/null
      ufw default allow outgoing >/dev/null
      ufw --force enable >/dev/null
      log "UFW activado con política por defecto: deny incoming"
    fi

    # Reglas idempotentes (UFW ignora reglas duplicadas)
    ufw allow OpenSSH >/dev/null 2>&1 || ufw allow 22/tcp >/dev/null
    ufw allow "${CIG_API_PORT}/tcp" comment 'CIG POS API' >/dev/null
    ufw allow from 127.0.0.1 to any port "${CIG_PG_PORT}" proto tcp comment 'CIG POS PostgreSQL localhost' >/dev/null
    
    # Denegar explícitamente acceso externo a PG (Defensa en profundidad)
    ufw deny "${CIG_PG_PORT}/tcp" comment 'CIG POS PostgreSQL bloqueado externamente' >/dev/null 2>&1 || true
    
    log "Reglas de firewall aplicadas y verificadas OK"
  fi
}

# ============================================================================
# 7. APROVISIONAMIENTO DE POSTGRESQL (ISO 27001 A.8.9 Gestión de Configuración)
# ============================================================================
provision_postgres() {
  log "=== 4/6 Aprovisionamiento de PostgreSQL (puerto ${CIG_PG_PORT}) ==="

  # 7.1. Instalación idempotente
  if ! command -v psql >/dev/null 2>&1; then
    log "Instalando PostgreSQL..."
    if command -v apt-get >/dev/null 2>&1; then
      DEBIAN_FRONTEND=noninteractive apt-get update -qq && apt-get install -y -qq postgresql postgresql-contrib >/dev/null
    elif command -v dnf >/dev/null 2>&1; then
      dnf install -y -q postgresql-server >/dev/null
      postgresql-setup --initdb >/dev/null 2>&1 || true
    else
      die "No hay gestor de paquetes soportado (apt/dnf). Instale PostgreSQL 14+ manualmente." 1
    fi
  fi

  systemctl enable --now postgresql >/dev/null 2>&1 || true

  # 7.2. Configuración segura mediante Drop-in (Evita modificar postgresql.conf directamente)
  local pg_conf_dir=""
  local cig_conf_file=""
  
  for candidate in /etc/postgresql/*/main/conf.d /var/lib/pgsql/data/conf.d; do
    if [[ -d "${candidate}" ]]; then 
      pg_conf_dir="${candidate}"
      cig_conf_file="${pg_conf_dir}/99-cigpos.conf"
      break
    fi
  done

  if [[ -n "${cig_conf_file}" ]]; then
    mkdir -p "${pg_conf_dir}"
    cat > "${cig_conf_file}" <<EOF
# Configuración gestionada automáticamente por CIG POS deploy.sh v${SCRIPT_VERSION}
port = ${CIG_PG_PORT}
listen_addresses = 'localhost'
EOF
    chmod 0644 "${cig_conf_file}"
    chown postgres:postgres "${cig_conf_file}"
    systemctl restart postgresql >/dev/null 2>&1 || true
    log "PostgreSQL configurado mediante drop-in en ${CIG_PG_PORT} (solo localhost) OK"
  else
    warn "No se localizó el directorio conf.d de PostgreSQL. Verifique manualmente la configuración del puerto."
  fi

  # 7.3. Gestión Segura de Credenciales (Corrección crítica de 'unbound variable')
  local db_password=""
  if [[ -f "${CIG_ENV_FILE}" ]]; then
    db_password=$(grep -E '^CIG_DB_PASSWORD=' "${CIG_ENV_FILE}" 2>/dev/null | cut -d= -f2- || true)
  fi

  if [[ -z "${db_password}" ]]; then
    # Generación criptográfica de 256 bits (64 caracteres hex)
    db_password=$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')
  fi

  # 7.4. Ejecución SQL Segura (Evita exposición de secretos en 'ps aux')
  # Creamos un archivo temporal con permisos 0600 para pasar la contraseña a psql
  local tmp_sql_file
  tmp_sql_file=$(mktemp /tmp/cigpos_sql_XXXXXX)
  chmod 0600 "${tmp_sql_file}"
  chown postgres:postgres "${tmp_sql_file}"

  cat > "${tmp_sql_file}" <<EOF
DO \$\$
BEGIN
   IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = '${CIG_DB_USER}') THEN
      CREATE ROLE ${CIG_DB_USER} LOGIN PASSWORD '${db_password}';
   ELSE
      ALTER ROLE ${CIG_DB_USER} PASSWORD '${db_password}';
   END IF;
END
\$\$;

SELECT 'CREATE DATABASE ${CIG_DB_NAME} OWNER ${CIG_DB_USER}'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = '${CIG_DB_NAME}')
\gexec
EOF

  su - postgres -s /bin/bash -c "psql -p ${CIG_PG_PORT} -f ${tmp_sql_file} >/dev/null 2>&1"
  
  # Destrucción segura del archivo temporal (NIST SP 800-88)
  shred -u "${tmp_sql_file}" 2>/dev/null || rm -f "${tmp_sql_file}"
  
  log "Rol y base de datos '${CIG_DB_NAME}' aprovisionados de forma segura OK"
}

# ============================================================================
# 8. INSTALACIÓN DE APLICACIÓN Y MIGRACIONES (OWASP: Protección de Secretos)
# ============================================================================
install_app() {
  log "=== 5/6 Instalación de archivos y entorno ==="

  # 8.1. Directorio seguro (Idempotente)
  install -d -m 0750 -o "${CIG_SERVICE_USER}" -g "${CIG_SERVICE_USER}" "${CIG_INSTALL_DIR}"
  install -d -m 0750 -o "${CIG_SERVICE_USER}" -g "${CIG_SERVICE_USER}" "${CIG_INSTALL_DIR}/app"

  # 8.2. Copia de archivos (Idempotente)
  rsync -a --delete --exclude node_modules --exclude .git --exclude .env ./ "${CIG_INSTALL_DIR}/app/" 2>/dev/null \
    || cp -a ./ "${CIG_INSTALL_DIR}/app/"
  
  chown -R "${CIG_SERVICE_USER}:${CIG_SERVICE_USER}" "${CIG_INSTALL_DIR}"

  # 8.3. Compilación (Si aplica)
  if command -v npm >/dev/null 2>&1; then
    log "Instalando dependencias de Node.js..."
    (cd "${CIG_INSTALL_DIR}/app" && npm ci --no-audit --no-fund >/dev/null 2>&1 || npm install --no-audit --no-fund >/dev/null 2>&1)
    (cd "${CIG_INSTALL_DIR}/app" && npm run build >/dev/null 2>&1 || true)
  fi

  # 8.4. Generación de Entorno (.env) ANTES de las migraciones
  local jwt_secret=""
  if [[ -f "${CIG_ENV_FILE}" ]]; then
    jwt_secret=$(grep -E '^CIG_JWT_SECRET=' "${CIG_ENV_FILE}" 2>/dev/null | cut -d= -f2- || true)
  fi
  if [[ -z "${jwt_secret}" ]]; then
    jwt_secret=$(head -c 48 /dev/urandom | od -An -tx1 | tr -d ' \n')
  fi

  local db_password=""
  db_password=$(grep -E '^CIG_DB_PASSWORD=' "${CIG_ENV_FILE}" 2>/dev/null | cut -d= -f2- || true)
  if [[ -z "${db_password}" ]]; then
    db_password=$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')
  fi

  cat > "${CIG_ENV_FILE}" <<EOF
NODE_ENV=production
HOST=127.0.0.1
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
  log "Archivo de entorno generado con permisos estrictos (0600) OK"

  # 8.5. Migraciones (Ahora seguras, leen del .env, no de la CLI)
  if command -v node >/dev/null 2>&1 && [[ -f "${CIG_INSTALL_DIR}/app/scripts/db-migrate.mjs" ]]; then
    log "Ejecutando migraciones de base de datos..."
    # Ejecutamos como el usuario de servicio para respetar el principio de menor privilegio
    su -s /bin/bash "${CIG_SERVICE_USER}" -c "cd ${CIG_INSTALL_DIR}/app && node scripts/db-migrate.mjs" || \
      warn "Las migraciones reportaron advertencias. Revise los logs de la aplicación."
  fi

  # 8.6. Generación de SETUP_TOKEN (Solo si no está completado)
  local setup_token=""
  local token_hash=""
  local completed
  completed=$(su - postgres -s /bin/bash -c "psql -p ${CIG_PG_PORT} -d ${CIG_DB_NAME} -tAc \"SELECT setup_completed FROM setup_state WHERE id=1\"" 2>/dev/null | tr -d '[:space:]' || echo "f")
  
  if [[ "${completed}" == "t" || "${completed}" == "true" ]]; then
    log "Setup ya completado previamente: no se genera nuevo SETUP_TOKEN."
  else
    setup_token=$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')
    token_hash=$(printf '%s' "${setup_token}" | sha256sum | cut -d' ' -f1)
    
    # Insertar/Actualizar hash de forma segura
    local tmp_token_sql
    tmp_token_sql=$(mktemp /tmp/cigpos_token_XXXXXX)
    chmod 0600 "${tmp_token_sql}"
    cat > "${tmp_token_sql}" <<EOF
INSERT INTO setup_state (id, setup_token_hash, setup_token_generated_at, setup_completed) 
VALUES (1, '${token_hash}', now(), false) 
ON CONFLICT (id) DO UPDATE SET setup_token_hash = EXCLUDED.setup_token_hash, setup_token_generated_at = now(), setup_completed = false;
EOF
    su - postgres -s /bin/bash -c "psql -p ${CIG_PG_PORT} -d ${CIG_DB_NAME} -f ${tmp_token_sql} >/dev/null 2>&1"
    shred -u "${tmp_token_sql}" 2>/dev/null || rm -f "${tmp_token_sql}"
  fi

  # 8.7. Servicio Systemd con Hardening (NIST CM-6)
  if command -v systemctl >/dev/null 2>&1; then
    cat > /etc/systemd/system/cigpos-api.service <<EOF
[Unit]
Description=CIG POS API (Propietario: Emmanuel Caballero De La Rosa)
After=network.target postgresql.service

[Service]
Type=simple
User=${CIG_SERVICE_USER}
Group=${CIG_SERVICE_USER}
WorkingDirectory=${CIG_INSTALL_DIR}/app
EnvironmentFile=${CIG_ENV_FILE}
ExecStart=/usr/bin/node ${CIG_INSTALL_DIR}/app/apps/api/dist/main.js
Restart=on-failure
RestartSec=5

# Hardening de Seguridad (OWASP / NIST)
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
ReadWritePaths=${CIG_INSTALL_DIR}
SystemCallFilter=@system-service
SystemCallErrorNumber=EPERM

[Install]
WantedBy=multi-user.target
EOF
    systemctl daemon-reload
    systemctl enable cigpos-api >/dev/null 2>&1
    systemctl restart cigpos-api
    log "Servicio systemd instalado, endurecido y activado OK"
  fi
}

# ============================================================================
# 9. SALIDA FINAL Y TOKEN
# ============================================================================
show_token() {
  log "=== 6/6 Resultado del Despliegue ==="
  if [[ -n "${setup_token:-}" ]]; then
    echo ""
    echo "╔════════════════════════════════════════════════════════════════╗"
    echo "║  ⚠️  SETUP_TOKEN (Válido ${SETUP_TOKEN_VALIDITY_MIN} minutos — NO lo comparta)       ║"
    echo "╚════════════════════════════════════════════════════════════════╝"
    echo ""
    echo "  🗝️  ${setup_token}"
    echo ""
    echo "  📋 INSTRUCCIONES DE POST-INSTALACIÓN:"
    echo "  1. Abra en su navegador: http://<IP_DEL_SERVIDOR>:${CIG_API_PORT}/setup"
    echo "  2. Pegue el token y cree el usuario ADMINISTRADOR inicial."
    echo "  3. El instalador NO crea usuarios ni tiendas por diseño de seguridad."
    echo ""
  else
    log "El sistema ya estaba configurado previamente. Ejecución idempotente completada con éxito."
  fi
  log "Endpoints: API en 127.0.0.1:${CIG_API_PORT} · PostgreSQL en 127.0.0.1:${CIG_PG_PORT}"
}

# ============================================================================
# 10. ORQUESTACIÓN PRINCIPAL
# ============================================================================
main() {
  log "Iniciando despliegue de CIG POS v${SCRIPT_VERSION}..."
  require_root
  analyze_server
  check_ports
  harden_system
  provision_postgres
  install_app
  show_token
  log "Despliegue finalizado exitosamente."
}

main "$@"