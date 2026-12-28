# Registro de cambios

## MCP de lectura y borradores (rama `mcp-lectura-borradores`, pendiente de fusionar)
- Servidor MCP local por stdio en `mcp-server/` (ver su README): lee organizaciones,
  inmuebles con fotos, marca y resumen de cartera, y crea/lista borradores de contenido.
  Habla solo con la API v2 con el token OIDC del usuario; la autorización sigue siendo
  membresía en BD + roles + RLS. No aprueba, programa, publica ni responde mensajes.
- Borradores de contenido: migración `0006` (`borradores_contenido`, RLS, FK compuestas
  a inmueble y membresía de la misma organización) y endpoints
  `GET/POST /api/v2/organizaciones/{id}/borradores-contenido` (+ detalle). Nacen siempre
  en `pendiente_aprobacion`; el cliente no puede fijar estado ni organización (422).
  Crear exige propietario/gerente/marketing/asesor (asesor solo su cartera); `consulta`
  solo lee. Cada creación queda en auditoría (`borrador.crear`).
- Pruebas: backend pytest 95/95 contra PostgreSQL real (esquema espejo y SQL reales
  init+0001..0006); cadena Alembic 0001→0006 con downgrade a 0005 y vuelta a head;
  MCP 6/6 con API simulada y `tools/list` verificado por stdio.
- Pendiente en la Mac del integrador: bajar la rama, `scripts/dev-up.sh` (aplica 0006),
  token OIDC local y prueba con un cliente MCP real. Publicar en Instagram sigue siendo
  exportación manual hasta aprobar el cambio de contrato.
- Sigue siendo DEMO local con datos ficticios; no listo para producción ni datos reales.

## Cierre del Sprint 02 (rama `cierre-sprint02`, pendiente de fusionar)
- Marca por organización: migración `0003` con RLS, `GET /api/v2/organizaciones/{id}/marca`
  para todos los roles (sin fila devuelve la marca por defecto) y `PATCH` solo propietario;
  pantalla `/marca` en el frontend (solo lectura si no es propietario) y ruta permitida en el BFF.
- Auditoría persistente: migración `0004` (`auditoria_eventos`, RLS, el rol de app solo inserta
  y lee); cada acción sensible escribe su evento en la misma transacción, sin datos personales.
- Asesor por cartera: migración `0005` (`inmuebles.asignado_membresia_id` con FK compuesta a la
  misma organización); el asesor edita y sube fotos solo de su cartera.
- `scripts/dev-up.sh`: arranque local en un comando con overrides de puertos, migraciones,
  seeds y frontend real en el puerto 3100; redirect 3100 añadido al realm DEV.
- Pruebas: backend pytest 89/89 contra PostgreSQL real y contra los SQL reales; frontend
  typecheck, 28 tests unitarios y build en modo mock y real; cadena Alembic `0001`→`0005`
  verificada con el CLI, incluido downgrade a `0002` y vuelta a head.
- Pendiente: E2E del frontend contra el stack real en la máquina de desarrollo, invitaciones,
  decisión sobre Chainguard como fuente de MinIO y apertura del Sprint 03.
- Sigue siendo DEMO local con datos ficticios; no listo para producción ni datos reales.

## Sprint 02 — Multiagencia implementado (fusionado en `main`, commit `8c0debb`)
- API v2 bajo `/api/v2`: identidad (`/me`), organizaciones, inmuebles, medios con URL firmada
  de 900 s y revocación de membresías (solo propietario, marca `inactiva`).
- Seguridad: token OIDC verificado con JWKS, membresía activa comprobada en BD en cada request
  antes de fijar el contexto RLS, permisos por rol, API v1 deshabilitada por defecto.
- BD: migraciones Alembic `0001` (esquema, RLS, rol `rah_app` sin BYPASSRLS) y `0002`
  (lectura por `app.usuario_sub`); seeds con organizaciones DEMO Caracas y Valencia.
- Frontend: login OIDC con BFF, selector de organización y vistas contra la API v2.
- Pruebas: backend pytest 68/68 contra PostgreSQL real, E2E 39/39 contra Docker real,
  frontend typecheck, tests unitarios y build. Pendiente: E2E del frontend contra el stack
  real completa, endpoints de marca, auditoría persistente y asesor por cartera.
- Sigue siendo DEMO local con datos ficticios; no listo para producción ni datos reales.

## v0.3 — Arquitectura + diseño del Sprint 02 (histórico)
- Aprobado mercado inicial: **todas las inmobiliarias venezolanas**.
- Diseño de aislamiento de datos multiempresa, roles, identidad OIDC, MinIO y RLS.
- API v2, pruebas cruzadas A/B, migración segura y reparto de tareas para Antigravity, Claude Code y OpenCode.
- No se alteraron `db/init.sql`, el backend o el frontend existentes para evitar presentar una seguridad parcial o ficticia. Ejecución actual sigue siendo v0.2 local y DEMO.

## v0.2 — Prototipo Venezuela
- Categorías de inmueble Venezuela, ubicación, moneda USD/VES, tres inmuebles DEMO.
