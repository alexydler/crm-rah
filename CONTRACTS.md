# CRM RAH VZLA · Contratos ejecutables v0.2 + multiagencia v0.3

**Estado claro:** lo definido abajo en v0.2 es el contrato del prototipo local monoempresa. La
arquitectura multiagencia y la API v2 de `docs/ARQUITECTURA_MULTIAGENCIA.md` y
`docs/CONTRATO_API_V2_PROPUESTO.md` se implementaron en el Sprint 02 y están fusionadas en
`main` (commit `8c0debb`): autenticación OIDC, membresía verificada en BD en cada request,
permisos por rol y RLS por organización existen y están probados en local con datos ficticios
(ver `backend/e2e/EVIDENCIA_E2E_SPRINT02.md`). Marca, auditoría persistente y asesor por cartera (migraciones `0003`–`0005`) están
fusionados en `main`. El MCP de lectura y borradores y los borradores de contenido
(migración `0006`, nacen en `pendiente_aprobacion`, sin publicar) están en la rama
`mcp-lectura-borradores`, pendiente de revisión del integrador; siguen pendientes las invitaciones y el E2E del
frontend contra el stack real. No declarar el sistema listo
para producción ni para datos reales. Antes de cambiar este archivo, revisar impacto con los
tres agentes.

## Mapa de responsabilidades

- **Antigravity:** `compose.yaml`, `db/`, `infra/`; no modifica frontend ni backend.
- **Claude Code:** `backend/`, `mcp-server/`; consume los modelos/contratos acordados.
- **OpenCode:** `frontend/` y `design/` (opcional); NO modifica `backend/templates/`.
- **Plantillas de render:** OpenCode entrega HTML/CSS en `frontend/design-templates/` (futuro); Claude valida y copia/publica en `backend/templates/`. El propietario final de `backend/templates/` es Claude.
- **Archivos compartidos:** `CONTRACTS.md`, `docs/` y la raíz se modifican solo tras revisión del integrador humano.

## Datos principales

### Inmueble

```json
{
  "id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
  "titulo": "DEMO · Apartamento ficticio",
  "tipo": "apartamento",
  "operacion": "venta",
  "precio": "85000.00",
  "moneda": "USD",
  "direccion": null,
  "zona": "Caracas · ubicación ficticia",
  "estado_ve": "Miranda",
  "municipio": "Baruta",
  "parroquia": null,
  "urbanizacion": "Zona ficticia",
  "codigo_referencia": "DEMO-RAH-001",
  "m2_construidos": "88.00",
  "m2_parcela": null,
  "habitaciones": 3,
  "banos": 2,
  "extras": {"terraza": true},
  "descripcion": "Registro de prueba",
  "estado": "borrador"
}
```

Enumeraciones: `tipo=apartamento|casa|quinta|townhouse|local|oficina|galpon|terreno`, `operacion=venta|alquiler`, `estado=borrador|disponible|reservado|cerrado`. Las superficies y habitaciones son opcionales según el tipo; nunca mostrar atributos vacíos en las piezas comerciales. Identificadores: UUID. Precio: decimal serializado como **string** en JSON para evitar errores de coma flotante. Moneda: **solo USD o VES** en esta fase; no hacer conversión ni inventar tasa de cambio. Los valores pertenecen a la moneda declarada.

### MediaAsset

```json
{
  "id": "uuid",
  "inmueble_id": "uuid",
  "tipo": "foto",
  "etiqueta_estancia": "salon",
  "orden": 0,
  "content_type": "image/jpeg",
  "url_temporal": "https://..."
}
```

Guardar `object_key` privado en base de datos, **jamás URLs firmadas**: se emiten con expiración al solicitar medios. Los originales no llevan marcas de agua. Las creatividades son derivados separados.

## API base v1 (prototipo, deshabilitada por defecto)

La API v1 del prototipo monoempresa está deshabilitada (`ENABLE_V1_DEMO=false`); solo se monta
en local con datos DEMO y una organización DEMO explícita. La API vigente es la v2, definida en
`docs/CONTRATO_API_V2_PROPUESTO.md`.

- `GET /health` → `200 {"status":"ok"}` si base de datos operativa.
- `GET /api/v1/inmuebles` → `200 Inmueble[]`; filtrable por `tipo` y `estado`.
- `POST /api/v1/inmuebles` → `201 Inmueble`; cuerpo `InmuebleCreate` sin `id`.
- `GET /api/v1/inmuebles/{uuid}` → `200 Inmueble` o `404`.
- `GET /api/v1/inmuebles/{uuid}/media` → `200 MediaAsset[]`.
- `POST /api/v1/inmuebles/{uuid}/media` (multipart, `archivo`, `etiqueta_estancia` opcional) → `201 MediaAsset`. Únicamente JPG/PNG/WEBP de hasta 12 MiB para esta fase.
- `GET /docs` → Swagger, **solo desarrollo local**.

Código HTTP de validación: `422`. El modelo de error sigue FastAPI: `{"detail": ...}`. Cualquier cambio de esquema obliga actualizar pruebas de contrato.

## Contratos futuros (NO IMPLEMENTADOS)

- `POST /api/v1/render/carrusel`: `{inmueble_id, plantilla, media_ids, branding}` → trabajo asíncrono y URL temporal; **sin publicación automática**.
- `POST /api/v1/render/reel`: `{inmueble_id, escenas, subtitulos, audio_asset_id?}` → trabajo asíncrono.
- `POST /api/v1/contratos/documento/borrador`: NO aplicable como plantilla española de arras: queda pendiente sustituir por borradores locales con revisión jurídica venezolana.
- `POST /api/v1/publicaciones/{canal}/exportar`: prevalidación y exportación; publicar en un portal solo tras acceso oficial y autorización.

## Fronteras de seguridad

- Desde el Sprint 02 la API v2 tiene autenticación OIDC, roles, aislamiento multiinquilino con
  RLS y URLs de medios firmadas tras verificar pertenencia, probado en local con datos
  ficticios. Siguen sin existir: auditoría persistente (hoy solo el log `rah.auditoria`),
  backups automáticos, política de retención y cumplimiento de protección de datos aplicable
  en Venezuela: **SOLO DATOS FICTICIOS Y HOST LOCAL**.
- Antes de ingresar datos reales de clientes: completar `docs/SEGURIDAD_ANTES_DE_PRODUCCION.md`
  (auditoría persistente, cifrado/secretos, política de retención, backups, permisos de imagen
  y cumplimiento legal aplicable en Venezuela).
- Ningún agente firma contratos, publica anuncios, gasta presupuesto publicitario ni cambia estados críticos sin confirmación humana.

## Localización Venezuela — alcance

- Código interno de propiedad opcional, no sustituye el identificador oficial de una franquicia.
- Geografía: `zona` sigue siendo obligatoria por compatibilidad; `estado_ve`, `municipio`, `parroquia`, `urbanizacion` son opcionales.
- Precios: `USD` o `VES` por inmueble; no hay cambio automático ni tasa implícita.
- Publicidad: solamente exportación manual (Instagram, WhatsApp, Facebook, portales con acceso concedido); nunca importar o publicar en sistemas privados por scraping.
- CRM multiagencia: cada organización tiene sus clientes y cartera aislados por membresía y
  RLS desde el Sprint 02; compartir datos entre agencias requiere consentimiento y políticas de
  acceso que aún NO existen, y el registro de acciones hoy va solo al log `rah.auditoria`.
- RAH se usa como nombre interno provisional; no implica licencia de marca, patrocinio o integración con Rent-A-House.

## Decisión v0.3 (implementada en Sprint 02)

1. Producto multiempresa: cada inmobiliaria es `organizacion` con `organizacion_id` en todo recurso privado.
2. API `/api/v2/organizaciones/{organizacion_id}/...`, identidad OIDC y membresía validada en BD en cada request, permisos por rol (ver tabla en `docs/CONTRATO_API_V2_PROPUESTO.md`).
3. PostgreSQL RLS + FK compuestas, prefijos privados S3 (`organizaciones/{org}/inmuebles/{id}/originales/...`) y URLs temporales tras autorización; nunca fiarse del org id enviado por el cliente.
4. Marca/branding por empresa: contrato definido y endpoints implementados (migración `0003`, GET para todos los roles, PATCH solo propietario); misma plataforma, clientes/carteras aislados.
5. Migraciones Alembic `0001` (esquema, RLS, rol `rah_app` sin BYPASSRLS), `0002` (lectura por `app.usuario_sub`), `0003` (marca), `0004` (auditoría) y `0005` (asesor por cartera); cada cambio de esquema va en una migración nueva, nunca editar `0001` ni `0002`, y `db/init.sql` no actualiza volúmenes existentes.
6. Pruebas de aislamiento A/B del Sprint 02 ejecutadas en local: backend pytest 89/89 contra PostgreSQL real (también contra los SQL reales `init.sql` + `0001`–`0005`) y E2E 39/39 contra Docker real (ver `backend/e2e/EVIDENCIA_E2E_SPRINT02.md`). No habilitan datos reales ni producción.
7. Ver `docs/SPRINT_02_MULTIAGENCIA.md`; las secciones v0.2 anteriores describen el prototipo y su API v1, hoy deshabilitada por defecto.
