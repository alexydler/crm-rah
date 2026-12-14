# CRM RAH VZLA — SaaS multiagencia en desarrollo local (Sprint 02 fusionado)

Base **de desarrollo local** de un CRM inmobiliario multitenant: Next.js con BFF, FastAPI,
PostgreSQL 16 con RLS, MinIO y Keycloak. El Sprint 02 implementó la API v2 multiorganización
con login OIDC, membresía verificada en BD en cada request, permisos por rol y aislamiento
A/B probado en local (ver `backend/e2e/EVIDENCIA_E2E_SPRINT02.md`). Incluye organizaciones y
usuarios DEMO ficticios, altas de inmuebles, ficha detallada y carga de imágenes originales.
NO incluye IA ejecutándose, MCP operativo, editor 3D, publicación, ni emisión de contratos;
esos son hitos posteriores. No es un sistema listo para producción: solo datos ficticios, no
exponer por Internet, no ofrecer a clientes aún (ver `docs/SEGURIDAD_ANTES_DE_PRODUCCION.md`).


## Decisión v0.3: producto para todas las inmobiliarias venezolanas

- Modelo de negocio y arquitectura: **SaaS multitenant** para agencias inmobiliarias independientes, no exclusivo de una franquicia.
- **Estado:** el Sprint 02 implementó el aislamiento multiagencia (organizaciones, roles, RLS en PostgreSQL, prefijos privados en MinIO, pruebas cruzadas A/B) y está fusionado en `main`. La API v1 del prototipo monoempresa está deshabilitada por defecto. Siguen pendientes los endpoints de marca, la auditoría persistente y el asesor por cartera. No admitir datos reales, no exponer por Internet, no ofrecer a clientes aún.
- Lectura obligatoria: `docs/ARQUITECTURA_MULTIAGENCIA.md`, `docs/CONTRATO_API_V2_PROPUESTO.md`, `docs/SPRINT_02_MULTIAGENCIA.md`, `db/design/ESQUEMA_OBJETIVO.md`.
- Siguiente hito tras cerrar los pendientes del Sprint 02: fábrica de marketing por marca (Sprint 03).
- Nombre `RAH` interno provisional, sin vínculo oficial ni licencia de Rent-A-House; revisar marca antes de comercializar.

## Requisitos

- Docker Desktop con Docker Compose v2; recursos sugeridos: 6 GB RAM libres.
- Puertos **3000, 8000, 9000, 9001 y 5432** libres en tu ordenador.
- Si el equipo no tiene Docker, usarlo primero en un ordenador con Docker; el sistema no está desplegado en nube.

## Arranque

```bash
cp .env.example .env
# revisa .env: son credenciales SOLO para desarrollo local
docker compose up --build -d
# tras arrancar
docker compose ps
curl http://localhost:8000/health
```

- **CRM:** http://localhost:3000
- **API:** http://localhost:8000/docs
- **MinIO local:** http://localhost:9001 (credenciales en `.env`)

Los puertos se vinculan a `127.0.0.1`; no se exponen en la red local por defecto. Las tres propiedades DEMO solo se insertan al crearse una base de datos nueva. Para leer logs: `docker compose logs -f backend` o `docker compose logs -f frontend`.

## Flujo de prueba

1. Abre el CRM e inicia sesión con un usuario DEMO de Keycloak (ver `infra/README.md`).
2. Verifica el selector de organización y cambia de agencia si el usuario pertenece a dos.
3. Haz clic en **Nuevo inmueble**, completa los datos y guarda.
4. Abre la ficha del inmueble y sube una foto JPEG, PNG o WebP inferior a 12 MiB (requiere rol propietario o gerente).
5. Comprueba que aparece la miniatura sin deformar y que el archivo está almacenado en el bucket privado, bajo el prefijo de la organización.

## Comandos

```bash
docker compose down         # conserva datos
docker compose logs --tail=80 backend
docker compose down -v      # ELIMINA datos locales: solo para reiniciar DEMO
```

## Trabajo con tres agentes

Leer `CONTRACTS.md`, `AGENTS.md` y `docs/SPRINT_01.md` antes de dar prompts. Separar trabajo en ramas/worktrees y fusionar con tests. Nunca compartir credenciales reales en los prompts.

## Limitaciones verificadas

El stack completo se ejecutó en local durante el Sprint 02: backend pytest 68/68 contra
PostgreSQL real y E2E 39/39 contra Docker real (ver `backend/e2e/EVIDENCIA_E2E_SPRINT02.md`).
Queda pendiente la prueba E2E del frontend contra el stack real completa. Las versiones de
contenedores son de desarrollo; auditarlas antes del despliegue. MinIO se sirve desde imágenes
de Chainguard fijadas por digest porque `minio/minio` y `minio/mc` ya no se pueden descargar.

## Ajustes de la versión Venezuela

- Nombre interno: **CRM RAH VZLA** (provisional, sin vínculo oficial presumido con Rent-A-House).
- Formulario con monedas USD/VES y estado/municipio/parroquia/urbanización.
- Nuevas categorías de inmueble y referencia interna opcional.
- Ejemplos ficticios de Caracas, Valencia y Maracaibo.
- Para no mezclar la versión anterior, esta copia utiliza un proyecto Compose, BD, usuario, bucket y volúmenes aislados.
- **Si tienes datos previos, no ejecutes `docker compose down -v` para migrarlos**. Los `init.sql` solo se aplican a un volumen nuevo; el esquema multiagencia se aplica con migraciones Alembic (`0001`, `0002`) sobre la base existente.

## Sobre ECC

ECC de `affaan-m/ECC` es una herramienta para **desarrollar** con Claude Code y otros agentes. NO está integrado como dependencia de ejecución del CRM. Ver `docs/ECC_ADOPCION.md`.
