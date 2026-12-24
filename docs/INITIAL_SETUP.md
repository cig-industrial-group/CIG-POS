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

# Configuración inicial vía web (SETUP_TOKEN)

**Regla de la especificación**: el instalador NO crea el usuario administrador
ni las tiendas. Todo se hace desde la web tras validar un token efímero.

## 1. Obtener el token

Al final de `sudo bash deploy.sh`, la consola muestra:

```
╔══════════════════════════════════════════════════════════════╗
║  SETUP_TOKEN (válido 15 minutos — NO lo comparta)            ║
╚══════════════════════════════════════════════════════════════╝

  1a2b3c...  (64 caracteres hexadecimales, 256 bits de entropía)
```

El sistema guarda **solo el SHA-256** del token (`setup_state`), nunca el
valor plano. Validez estricta: **15 minutos** desde la generación.

## 2. Crear el primer ADMIN

```bash
curl -X POST http://<servidor>:8888/setup \
  -H 'Content-Type: application/json' \
  -d '{
    "setupToken": "<el-token-de-64-hex>",
    "businessName": "Comercial CIG SA de CV",
    "adminEmail": "admin@tuempresa.mx",
    "adminFullName": "Nombre Apellido",
    "adminPassword": "UnaContraseña#Muy-Segura12"
  }'
```

Respuesta `201`:
```json
{ "ok": true, "data": { "businessId": "…", "adminUserId": "…", "adminEmail": "…" } }
```

Validaciones del endpoint:
- Rechaza si ya existe cualquier usuario (`409` — setup completado).
- Rechaza si el token es incorrecto, expirado (>15 min) o ya consumido
  (`401`). La comparación es **timing-safe**: SHA-256 del token recibido vs
  hash almacenado con `crypto.timingSafeEqual`.
- La contraseña debe cumplir NIST SP 800-63B: ≥ 12 caracteres con
  mayúscula, minúscula, dígito y símbolo.
- Tras el éxito, el token queda **consumido para siempre**.

## 3. Iniciar sesión y crear la organización

```bash
TOKEN=$(curl -s -X POST http://<servidor>:8888/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@tuempresa.mx","password":"…"}' | jq -r .data.token)

# Moneda base del negocio
curl -X POST http://<servidor>:8888/org/currencies \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"businessId":"<id>","code":"MXN","name":"Peso mexicano","symbol":"$","exchangeRateToBase":"1.0000","isBase":true}'

# Tienda → Ubicación → Caja
curl -X POST http://<servidor>:8888/org/stores \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"businessId":"<id>","name":"CIG Zona Río","address":"Tijuana, BC"}'

curl -X POST http://<servidor>:8888/org/locations \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"storeId":"<storeId>","name":"Piso de venta","kind":"SALES_FLOOR"}'

curl -X POST http://<servidor>:8888/org/registers \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"storeId":"<storeId>","locationId":"<locationId>","name":"Caja 1"}'
```

## 4. Estado del setup

`GET /setup/status` → `{"setupCompleted": true|false}` (público, sin datos sensibles).
