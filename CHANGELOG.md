# Registro de cambios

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
