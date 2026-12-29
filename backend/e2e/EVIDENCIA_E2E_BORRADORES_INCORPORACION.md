# Evidencia E2E · Borradores e incorporación (CONTINUAR.md punto 1)

- Fecha (UTC): 2026-12-29
- Estado: **código listo, corrida real pendiente**. En el entorno donde se amplió
  `run_e2e.py` no hay Docker (`docker: command not found`), así que el stack
  Keycloak + backend + PostgreSQL + MinIO no pudo levantarse y la corrida con
  tokens reales no se ejecutó. No se afirma ningún resultado de esa corrida.

## Qué cubre la ampliación (secciones 11 y 12 de `run_e2e.py`)

- Asesor (`usuario-a`) crea un borrador sobre su inmueble → 201 `pendiente_aprobacion` v1.
- Marketing (`usuario-marketing`) intenta aprobar → 403.
- Borrador de Caracas bajo la org Valencia → 404; bajo Caracas con `usuario-b` → 403.
- Gerente (`usuario-ab`) devuelve (`requerir_cambios`, v2), el asesor reenvía (v3)
  y el gerente aprueba (`aprobado`, v4, sin publicar). Historial verificado.
- Incorporación DEMO: propietario crea agencia ficticia → 201, emite invitación
  rol asesor → 201, `usuario-b` la canjea → membresía asesor, segundo canje → 404,
  y el invitado ya lee la agencia nueva → 200. El código de invitación no se
  imprime ni se guarda en la evidencia.

## Cómo correrlo (en una máquina con Docker)

```bash
scripts/dev-up.sh --sin-front   # o el stack equivalente, con ENABLE_ONBOARDING_DEMO=true en el backend
cd backend
E2E_API=http://localhost:18000 E2E_KEYCLOAK=http://localhost:18080 \
E2E_PASSWORD=... E2E_ADMIN_DB_URL=... E2E_APP_DB_URL=... \
python e2e/run_e2e.py --salida e2e/EVIDENCIA_E2E_BORRADORES_INCORPORACION.md
```

Sin `ENABLE_ONBOARDING_DEMO=true` las rutas de incorporación dan 404 y la
sección 12 lo reporta como falla con esa pista.

## Verificación ejecutada al ampliar (2026-12-29)

- `python -m py_compile backend/e2e/run_e2e.py` → OK.
- Backend `pytest -q` → 18 passed, 97 skipped (sin binarios de PostgreSQL en
  este entorno, las pruebas con BD real se saltan; en la Mac constan 115/115).
- MCP `pytest -q` → 14/14.
- Frontend `npx tsc --noEmit` → OK; `npm test` → 33/33;
  `npx tsx --test app/incorporacion/onboarding.test.ts` → 1/1.
- Datos 100 % ficticios; precios con moneda explícita (USD).
