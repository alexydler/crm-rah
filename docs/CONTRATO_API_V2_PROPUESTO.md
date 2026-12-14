# Contrato de API v2 · multiinmobiliaria

**Estado:** IMPLEMENTADO en el Sprint 02 y fusionado en `main` (commit `8c0debb`); los
endpoints de marca se implementaron después (migración `0003`). Solo invitaciones sigue con
contrato definido y backend pendiente. El nombre de archivo conserva «PROPUESTO» por las referencias existentes. No confundir con
los endpoints v1 del prototipo, deshabilitados por defecto (`ENABLE_V1_DEMO=false`). Esto no es
un sistema listo para producción ni para datos reales: ver
`docs/SEGURIDAD_ANTES_DE_PRODUCCION.md`.

## Reglas transversales

- Rutas privadas: `/api/v2/organizaciones/{organizacion_id}/...` (UUID). El alias
  `GET /api/v2/organizaciones` NO existe: las organizaciones del usuario se obtienen de
  `GET /api/v2/me` o `GET /api/v2/me/organizaciones`.
- La identidad llega de un token OIDC verificado en servidor con JWKS (`iss`, `aud=crm-rah-api`,
  `exp`); **no** confiar en `X-Organization-ID` ni en `organizacion_id` del JSON de entrada como
  autorización. La organización de la URL, el JSON, las cabeceras o los claims del token nunca
  autoriza: la autorización sale siempre de la membresía activa verificada en base de datos en
  cada request, y solo después se fija `app.organizacion_id` con `set_config(..., true)` para
  RLS. Control por recurso adicional para datos asignados a asesores (pendiente, ver permisos).
- Respuestas JSON, UUID, precio decimal como string, fechas ISO 8601 UTC, idioma español; la
  moneda no se convierte automáticamente entre USD/VES.
- Códigos de error: `401` no autenticado; `403` sin membresía activa en la organización o rol sin
  permiso (misma respuesta exista o no la organización); `404` registro no existente o ajeno a la
  organización; `409` referencia duplicada **dentro de la misma organización** o intento de
  revocar la propia membresía; `413` fotografía mayor de 12 MiB; `422` validación (incluye enviar
  `id`, `organizacion_id` o `creado_por` desde el cliente); `503` autenticación no configurada o
  proveedor de identidad no disponible (la API v2 falla cerrada).
- Medios privados con URL firmada de 900 s, emitida solo tras verificar `organizacion_id`,
  `inmueble_id` y pertenencia del asset.
- `organizacion_id` y `creado_por` son valores del servidor, NUNCA aceptados del cliente en
  operaciones ordinarias.

## Identidad y organización

| Método | Ruta | Permiso / resultado |
| --- | --- | --- |
| GET | `/api/v2/me` | Usuario autenticado y sus organizaciones activas (forma abajo) |
| GET | `/api/v2/me/organizaciones` | Organizaciones a las que pertenece, con su rol en cada una |
| GET | `/api/v2/organizaciones/{org_id}` | Miembro activo de esa organización |
| DELETE | `/api/v2/organizaciones/{org_id}/membresias/{membresia_id}` | Solo propietario; `204`, marca la membresía `inactiva`, no borra la fila. `404` si la membresía no es de la organización; `409` si intenta revocar la suya |
| GET | `/api/v2/organizaciones/{org_id}/marca` | Cualquier rol con lectura. Si la organización aún no tiene fila de marca, devuelve la marca por defecto derivada de su nombre comercial, sin persistirla |
| PATCH | `/api/v2/organizaciones/{org_id}/marca` | Solo propietario; crea la fila si no existe y actualiza los campos enviados |
| POST | `/api/v2/organizaciones/{org_id}/invitaciones` | Propietario, crea invitación con rol permitido. **Posterior al primer corte seguro, no implementado** |

### Formas JSON de identidad y organización

```json
// GET /api/v2/me
{
  "sub": "subject-oidc-del-usuario",
  "email": "asesor@inmobiliaria-demo.example",
  "nombre": "Nombre ficticio",
  "organizaciones": [
    {
      "id": "11111111-1111-4111-8111-111111111111",
      "slug": "demo-caracas",
      "nombre_comercial": "Inmobiliaria DEMO Caracas",
      "rol": "asesor"
    }
  ]
}
```

`email` y `nombre` pueden ser `null`. `GET /api/v2/me/organizaciones` devuelve directamente el
array de organizaciones (sin paginación) y `GET /api/v2/organizaciones/{org_id}` devuelve un solo
objeto organización, siempre con el `rol` del usuario en esa organización.

## Permisos por rol

Roles: `propietario`, `gerente`, `asesor`, `marketing`, `consulta`.

| Acción | Roles permitidos |
| --- | --- |
| Leer organización, inmuebles y medios | propietario, gerente, asesor, marketing, consulta |
| Crear inmueble | propietario, gerente, asesor |
| Editar inmueble | propietario, gerente; asesor solo los de su cartera |
| Subir fotografías | propietario, gerente; asesor solo en los de su cartera |
| Editar la marca de la organización | propietario |
| Gestionar miembros (revocar membresías) | propietario |

Asesor por cartera (migración `0005`): cada inmueble puede llevar `asignado_membresia_id`, la
membresía del asesor dueño, con FK compuesta que exige que sea de la misma organización
(asignar una membresía de otra organización devuelve `422`). El asesor edita y sube fotos solo
de inmuebles asignados a su membresía; al crear sin asignado se le asigna a sí mismo, no puede
crear para otra membresía ni reasignar. Propietario y gerente asignan, reasignan y desasignan
(`asignado_membresia_id: null`) libremente dentro de la organización.

## Inmuebles

| Método | Ruta | Resultado |
| --- | --- | --- |
| GET | `/api/v2/organizaciones/{org_id}/inmuebles?tipo=&estado=` | Solo inmuebles de la organización, máximo 100, más recientes primero |
| POST | `/api/v2/organizaciones/{org_id}/inmuebles` | 201, inmueble creado bajo org validada; `409` si la referencia ya existe en la organización |
| GET | `/api/v2/organizaciones/{org_id}/inmuebles/{inmueble_id}` | Ficha de esa organización o 404 |
| PATCH | `/api/v2/organizaciones/{org_id}/inmuebles/{inmueble_id}` | Actualiza campos permitidos; la acción queda en la auditoría persistente |
| GET | `/api/v2/organizaciones/{org_id}/inmuebles/{inmueble_id}/media` | Lista autorizada de medios y URLs temporales de 900 s |
| POST | `/api/v2/organizaciones/{org_id}/inmuebles/{inmueble_id}/media` | Sube medio privado, valida MIME y tamaño; `413` si supera 12 MiB |

## Inmueble v2 (ejemplo ficticio)

```json
{
  "id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
  "organizacion_id": "11111111-1111-4111-8111-111111111111",
  "codigo_referencia": "VAL-001",
  "titulo": "DEMO - apartamento ficticio",
  "tipo": "apartamento",
  "operacion": "venta",
  "precio": "85000.00",
  "moneda": "USD",
  "estado_ve": "Carabobo",
  "municipio": "Valencia",
  "parroquia": null,
  "urbanizacion": "Sector ficticio",
  "zona": "Zona ficticia",
  "estado": "borrador"
}
```

El POST omite `id` y `organizacion_id`. El servidor los asigna. Dos organizaciones distintas pueden tener la referencia `VAL-001` sin conflicto.

## Marca de agencia (migración `0003_marca_organizacion`)

```json
{
  "nombre_publico": "Inmobiliaria DEMO A",
  "logo_asset_id": null,
  "color_primario": "#1B6C80",
  "color_secundario": "#FFFFFF",
  "whatsapp_comercial": null,
  "pie_publicaciones": "Información sujeta a verificación"
}
```

No imprimir teléfonos, direcciones privadas de clientes ni fotografías no autorizadas en creatividades. Para logo, usar archivo autorizado almacenado en privado.

## Auditoría persistente

Crear y editar inmuebles, subir medios, emitir URLs firmadas, revocar membresías y editar la
marca registran un evento en `auditoria_eventos` (migración `0004`) dentro de la misma
transacción que la acción, con RLS por organización y sin tokens ni datos personales: solo
`organizacion_id`, `usuario_sub`, `membresia_id`, `accion` y `objetivo_id`. La aplicación solo
inserta y lee eventos; no los actualiza ni los borra.
