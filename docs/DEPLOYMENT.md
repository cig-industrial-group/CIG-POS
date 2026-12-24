<!--
LICENCIA PROPIETARIA Y CONFIDENCIAL — CIG POS

Titular de todos los derechos: © 2026 Emmanuel Caballero De La Rosa
(Tijuana, Baja California, México).
Contacto: caballeroemmanuel966@gmail.com · emmanuel@emmanuel-mx.com

Queda ESTRICTAMENTE PROHIBIDO copiar, modificar, distribuir, sublicenciar,
vender, explotar comercialmente, realizar ingeniería inversa, descompilar
o desensamblar este software, así como eliminar u ocultar este aviso,
sin autorización previa, expresa y por escrito del titular.
Ver LICENSE.md para el texto completo de la licencia.
-->

# Despliegue de producción con deploy.sh

## Requisitos previos

- Servidor Linux con `systemd` (Debian/Ubuntu con apt o RHEL/Fedora con dnf).
- Acceso root (`sudo bash deploy.sh`).
- **RAM ≥ 2 GB** y **≥ 10 GB** de almacenamiento libre (verificados por el instalador).
- Node.js ≥ 22 instalado (para compilar y ejecutar; el instalador usa `npm ci`).
- Puertos **8888** (API) y **15432** (PostgreSQL) libres.

## Ejecución

```bash
cd cig-pos
sudo bash deploy.sh
```

## Qué hace, paso a paso

### 1. Análisis del servidor
Lee `/etc/os-release`, mide RAM desde `/proc/meminfo` y disco con `df`.
Si no cumple los mínimos, **aborta** con mensaje claro antes de tocar nada.

### 2. Verificación de puertos
Comprueba con `ss -tlnp` que 8888 y 15432 estén libres; si alguno está
ocupado, aborta mostrando el proceso que lo retiene.

### 3. Endurecimiento (hardening)
- Crea el usuario de servicio **`cigpos`** con shell `/usr/sbin/nologin`
  (sin login interactivo). Idempotente: si ya existe, continúa.
- Configura **UFW**:
  ```
  ufw default deny incoming
  ufw default allow outgoing
  ufw allow OpenSSH
  ufw allow 8888/tcp            # API CIG POS
  ufw allow from 127.0.0.1 to any port 15432 proto tcp   # PostgreSQL SOLO localhost
  ufw deny 15432/tcp            # bloqueado desde el exterior
  ```

### 4. Aprovisionamiento de PostgreSQL
- Instala PostgreSQL si falta (apt/dnf).
- Reconfigura el puerto a **15432** con `listen_addresses = 'localhost'`
  (idempotente: solo añade la línea si no coincide).
- Crea el rol `cigpos_app` con contraseña de **256 bits** leída de
  `/dev/urandom` y la base de datos `cigpos` con owner dedicado.

### 5. Instalación y migraciones
- Copia el proyecto a `/opt/cigpos/app` (propietario `cigpos`).
- `npm ci` + `npm run build`.
- Ejecuta `scripts/db-migrate.mjs` — migraciones **idempotentes**.
- Genera `/opt/cigpos/.env` (permisos `0600`, propietario `cigpos`) con el
  `CIG_JWT_SECRET` de alta entropía (se preserva en re-ejecuciones).
- Instala el servicio systemd `cigpos-api.service` con `NoNewPrivileges`,
  `ProtectSystem=strict` y reinicio automático.

### 6. SETUP_TOKEN
Si el setup no está completado, genera un token de **64 hex (256 bits)**,
almacena su SHA-256 en `setup_state` y lo muestra **una sola vez** en
consola con validez de 15 minutos. Ver [INITIAL_SETUP.md](INITIAL_SETUP.md).

## Idempotencia (re-ejecutar es seguro)

| Paso | Re-ejecución |
| --- | --- |
| Usuario cigpos | Ya existe → OK |
| UFW | `reset` + mismas reglas → estado idéntico |
| PostgreSQL puerto | Ya coincide → no duplica |
| Rol/BD | `SELECT 1 FROM pg_roles/pg_database` antes de crear |
| Contraseña BD | Solo se regenera si no había `.env` previo |
| Migraciones | Tabla `schema_migrations` salta las aplicadas |
| JWT_SECRET | Se preserva del `.env` existente |
| SETUP_TOKEN | Solo si `setup_completed = FALSE` |

## Verificación post-instalación

```bash
systemctl status cigpos-api          # activo (running)
curl http://127.0.0.1:8888/health    # {"ok":true,...}
ss -tlnp | grep 15432                # solo 127.0.0.1:15432
sudo -u postgres psql -p 15432 -d cigpos -c "SELECT count(*) FROM schema_migrations;"
```
