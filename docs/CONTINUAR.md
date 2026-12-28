# Cómo continuar el proyecto

Guía de traspaso para el siguiente agente o modelo. Estado al **28-12-2026**, rama `main`.

Antes de cambiar código, lee [AGENTS.md](../AGENTS.md) y [CONTRACTS.md](../CONTRACTS.md). Para funciones nuevas, lee además el [contrato de la API v2](CONTRATO_API_V2_PROPUESTO.md) y la [arquitectura multiagencia](ARQUITECTURA_MULTIAGENCIA.md). Si esta guía contradice a `AGENTS.md`, manda `AGENTS.md`.

## Qué es

CRM multiagencia para inmobiliarias venezolanas. Componentes:

- `frontend/`: Next.js 16, con un BFF que hace el login OIDC y reenvía las llamadas a la API.
- `backend/`: FastAPI con API v2.
- `db/`: PostgreSQL 16 con RLS y migraciones Alembic.
- MinIO para las fotos y Keycloak 24 para el login.
- `mcp-server/`: servidor MCP local, solo de lectura y borradores.

Es una **DEMO local con datos ficticios**: no está lista para producción ni para datos reales. Lo pendiente está en [SEGURIDAD_ANTES_DE_PRODUCCION.md](SEGURIDAD_ANTES_DE_PRODUCCION.md) y en [infra/ops/README.md](../infra/ops/README.md).

## Qué funciona hoy

### API v2

Todas las rutas cuelgan de `/api/v2`.

| Área | Endpoints |
| --- | --- |
| Usuario | `GET /me`, `GET /me/organizaciones`, `POST /me/invitaciones/aceptar` |
| Organización | `GET /organizaciones/{org}`; `DELETE .../membresias/{id}` solo para propietario |
| Marca | `GET` y `PATCH /organizaciones/{org}/marca`; el `PATCH` solo para propietario |
| Inmuebles | `GET`/`POST .../inmuebles`, `GET`/`PATCH .../inmuebles/{id}` |
| Fotos | `GET`/`POST .../inmuebles/{id}/media`; URL firmada de 900 s |
| Borradores | listar, crear, ver y editar `.../borradores-contenido`, más revisiones (`aprobar`, `requerir_cambios`, `reenviar`) |
| Incorporación | `POST /organizaciones` y `POST .../invitaciones`; solo con `ENABLE_ONBOARDING_DEMO=true` |

### Permisos y aislamiento

Los permisos por rol están en [backend/app/tenancy.py](../backend/app/tenancy.py).

| Acción | Roles |
| --- | --- |
| Leer | Todos: propietario, gerente, asesor, marketing y consulta |
| Crear inmueble | Propietario, gerente y asesor |
| Editar inmueble y subir fotos | Propietario y gerente; el asesor solo en los inmuebles de su cartera (`asignado_membresia_id`) |
| Crear o editar borradores | Propietario, gerente, asesor y marketing |
| Aprobar o devolver borradores | Propietario y gerente |
| Editar la marca y gestionar miembros | Propietario |

- La organización que viene en la URL no autoriza nada: la membresía activa se comprueba en la base de datos en cada petición.
- Después, la RLS de PostgreSQL filtra por `app.organizacion_id`.
- Códigos de error: 401 sin sesión, 403 sin membresía o sin rol, 404 si el recurso es de otra agencia, 409 si hay conflicto.
- La auditoría se guarda en `auditoria_eventos`, que la aplicación no puede modificar ni borrar.

### Base de datos, frontend y MCP

- **Migraciones:** van de 0001 a 0008 y están en `db/alembic/versions/`; cada una tiene su SQL en `db/migrations/`.
  - 0001–0002: esquema base y RLS.
  - 0003: marca.
  - 0004: auditoría.
  - 0005: cartera del asesor.
  - 0006–0007: borradores y su revisión.
  - 0008: incorporación DEMO.
- **Frontend:**
  - Pantallas: Inmuebles, ficha de inmueble con galería, Marca, Publicaciones (vista previa, revisión de borradores y agenda de referencia), `/incorporacion` y `/bienvenida`.
  - Exporta una ficha PNG vertical de 1080 × 1350.
  - El diseño está descrito en [frontend/DESIGN.md](../frontend/DESIGN.md).
- **MCP:** lee inmuebles, fotos y marca, y crea, edita y reenvía borradores. **No aprueba ni publica.** Ver [mcp-server/README.md](../mcp-server/README.md).

## Cómo verificar (estado conocido: todo en verde)

| Prueba | Comando | Último resultado |
| --- | --- | --- |
| Backend con el esquema espejo | `cd backend && pytest` | 115/115 |
| Backend con los SQL reales | `TEST_SCHEMA_SQL` = `db/init.sql` y luego `db/migrations/0001…0008` sin los `_down`, separados por `:` | 115/115 |
| MCP | `cd mcp-server && pytest` | 14/14 |
| Frontend | `cd frontend && npx tsc --noEmit && npm test`, además de `npx tsx --test app/incorporacion/onboarding.test.ts` | 33/33 + 1 |
| Build del frontend | `NEXT_PUBLIC_USE_MOCKS=true npm run build` | OK |
| Navegador con datos simulados | `E2E_PORT=3199 npx playwright test` | 16/16 (escritorio y móvil) |
| Migraciones en una base vacía | `alembic upgrade head` y después los seeds | Llega a 0008 |

Detalles para correrlas:

- **PostgreSQL para pytest:** se crea un cluster desechable con los binarios de `initdb` y `pg_ctl`. Si no los tienes, apunta `TEST_PG_ADMIN_URL` a un PostgreSQL 16 de usar y tirar.
- **Codificación:** crea la base en UTF-8 (`initdb -E UTF8`). Con SQL_ASCII, Alembic falla.
- **Esquema espejo:** cada migración nueva necesita su copia en `backend/tests/sql/rls_espejo_000N.sql` y una entrada en `backend/tests/conftest.py`.
- **Sin probar:** el recorrido completo en Docker con el login real de Keycloak, para borradores, revisión e incorporación (lo de 0006 a 0008). `backend/e2e/run_e2e.py` solo cubre lo del Sprint 02.

## Arranque local

- **Todo de una vez:** `scripts/dev-up.sh` levanta el stack, aplica `alembic upgrade head` y los seeds, y arranca el frontend real en `http://localhost:3100`.
- **Puertos:** el script usa 15432 para PostgreSQL, 18080 para Keycloak, 18000 para el backend y 3100 para el frontend, porque en la máquina del autor el 5432, 8000, 8080 y 3000 están ocupados.
- **Usuarios DEV:** `usuario-a`, `usuario-b`, `usuario-ab`, `usuario-propietario` y `usuario-marketing`, con la contraseña indicada en [infra/README.md](../infra/README.md).
- **Datos:** nunca uses `docker compose down -v`, porque borra los volúmenes.

## Qué sigue, en orden

1. **Prueba real de lo nuevo.** Amplía `backend/e2e/run_e2e.py` (o un `real.spec.ts` de Playwright) para cubrir, con tokens reales de Keycloak:
   - un asesor crea un borrador;
   - un gerente lo devuelve y después lo aprueba;
   - marketing no puede aprobarlo (403);
   - un borrador de otra agencia da 404;
   - la incorporación crea una agencia y una invitación, y la invitación se canjea.

   Guarda la evidencia en `backend/e2e/`, como se hizo en el Sprint 02.

2. **Portada y copy.** Implementa [frontend/PLAN_PORTADA_Y_COPY.md](../frontend/PLAN_PORTADA_Y_COPY.md); su paso 0 ya está cumplido. Hazlo por cortes, cada uno con sus pruebas:
   - (a) botón «Preparar portada y copy» en Publicaciones, formulario manual, foto con encuadre y PNG de 1080 × 1080, reutilizando `frontend/app/components/ficha-exportacion/png.ts`;
   - (b) pegar una ficha de Flex y extraer los datos en el navegador, siguiendo las reglas del plan;
   - (c) copy editable y opción de guardarlo como borrador (`formato: post`).

   **Restricciones:**
   - Todo se procesa en local: sin IA externa, sin automatizar Flex y sin guardar el texto pegado.
   - Las fichas de prueba deben ser **sintéticas**.

3. **Decisiones pendientes del integrador humano.** No las resuelvas por tu cuenta: pregunta y documenta la respuesta.
   - ¿Puede un asesor poner su inmueble en estado `publicado`? Hoy sí puede.
   - ¿Se permite asignar un inmueble a una membresía revocada o que no es de asesor? Hoy solo se comprueba que sea de la misma agencia.
   - ¿Se aceptan las imágenes de MinIO de Chainguard a largo plazo?
   - Para Flex: ¿hay autorización del MLS para exportar o leer por API?

4. **Endurecimiento antes de producción:** ver [infra/ops/README.md](../infra/ops/README.md). Incluye sesión compartida en lugar de en memoria, TLS, credenciales separadas para MinIO, cierre de sesión global y rotación de JWKS.

5. **Limpieza:** las ramas `entrega/*` y `sprint02-*` ya están fusionadas o han quedado obsoletas. Bórralas solo con permiso del integrador.

## Reglas que no se negocian

- Solo datos y fotos ficticios. Sin afiliación ni marca de Rent-A-House, y sin cuentas ni fotos de personas reales. El repo es **público**.
- USD y VES siempre explícitos, sin conversión implícita. Los precios van como string decimal.
- La autorización sale siempre de la membresía en la base de datos. Nada que venga del cliente autoriza: ni la URL, ni el JSON, ni las cabeceras, ni los claims del token.
- Nada se publica, aprueba ni cambia de estado crítico sin confirmación humana. El MCP no aprueba.
- Cada cambio de esquema va en una **migración nueva**, con su `_down`, su espejo en las pruebas y tests de aislamiento entre dos agencias (A/B). No edites las migraciones ya existentes.
- No cambies campos, enums ni endpoints del contrato sin actualizar [CONTRATO_API_V2_PROPUESTO.md](CONTRATO_API_V2_PROPUESTO.md) y los tests.
- Git:
  - nunca `git add .`; añade rutas explícitas;
  - ramas o PR por tarea;
  - informa qué pruebas ejecutaste de verdad y cuáles quedaron pendientes.
- No envíes PII, secretos ni código a terceros, y no actives IA de pago ni servicios remotos sin autorización.
