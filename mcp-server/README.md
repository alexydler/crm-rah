# Servidor MCP de crm-rah — lectura y borradores

Servidor MCP local (stdio) para que un cliente MCP —por ejemplo Muse— trabaje
sobre el CRM vivo sin tocar la base de datos: lee inmuebles, fotos y marca,
y permite crear, editar y reenviar borradores de contenido para revisión interna.

## Alcance y límites

Herramientas:

| Herramienta | Qué hace |
|---|---|
| `listar_organizaciones` | Organizaciones donde el usuario del token tiene membresía activa, con su rol |
| `listar_inmuebles` | Lista/busca inmuebles (texto libre, `tipo`, `estado`) |
| `ver_inmueble` | Detalle de un inmueble con sus fotos (URLs temporales firmadas por el backend) |
| `ver_marca` | Marca de la organización (nombre público, colores, WhatsApp, pie) |
| `resumen_cartera` | Inmuebles por membresía asignada (la API aún no expone lista de asesores) |
| `crear_borrador_contenido` | Crea un borrador (`caption`, `guion`, `hashtags`, `formato`) ligado a un inmueble |
| `listar_borradores_contenido` | Lista borradores con filtros opcionales de inmueble y estado |
| `ver_borrador_contenido` | Detalle de un borrador |
| `editar_borrador_contenido` | Actualiza los campos enviados en un borrador editable, con su versión vigente |
| `reenviar_borrador_contenido` | Solicita otra revisión de un borrador en `requiere_cambios`, con su versión vigente |
| `listar_revisiones_borrador` | Lista decisiones y reenvíos desde la versión más reciente |

Límites de esta fase, por diseño:

- **No aprueba, no devuelve para cambios, no programa, no publica y no responde mensajes.**
  Todo borrador nace en `pendiente_aprobacion`; las decisiones de revisión son humanas y fuera del MCP. Publicar en
  Instagram sigue siendo exportación manual hasta que el integrador apruebe el cambio
  de contrato.
- Habla **solo con la API v2** del backend por HTTP, con el token OIDC del usuario.
  La autorización es la de siempre: membresía activa verificada en BD en cada request,
  permisos por rol y RLS por organización. No expone PostgreSQL ni MinIO a un modelo
  y no lleva credenciales en código.
- Crear, editar y reenviar borradores exige rol propietario, gerente, marketing o asesor
  (el asesor solo sobre inmuebles de su cartera). El rol `consulta` solo lee.
- Las mutaciones quedan en la auditoría persistente. Si editar o reenviar devuelve `409`,
  consulta el borrador para ver su estado y versión actuales.

## Cómo levantarlo (Mac, stack local)

Requisitos: el stack local arriba con `scripts/dev-up.sh` (backend en el puerto
18000 con los overrides de siempre; esquema actualizado hasta la migración `0007`) y un token OIDC
válido del usuario en Keycloak local. El token caduca: si la API responde 401, hay
que obtener uno nuevo.

```bash
cd mcp-server
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
CRM_RAH_API_URL=http://127.0.0.1:18000 \
CRM_RAH_TOKEN='<token OIDC del usuario>' \
CRM_RAH_ORGANIZACION_ID='<uuid de la organización>' \
.venv/bin/python servidor.py
```

Variables:

- `CRM_RAH_API_URL`: base del backend (defecto `http://127.0.0.1:18000`).
- `CRM_RAH_TOKEN`: token Bearer del usuario. Obligatorio; sin él toda herramienta falla.
- `CRM_RAH_ORGANIZACION_ID`: organización por defecto (opcional; cada herramienta
  acepta `organizacion_id` para otra organización donde haya membresía).

## Ejemplo de configuración de cliente MCP

Sin secretos reales: sustituye el token y el UUID por los tuyos, y no subas ese
archivo al repo.

```json
{
  "mcpServers": {
    "crm-rah": {
      "command": "/ruta/a/crm-rah/mcp-server/.venv/bin/python",
      "args": ["/ruta/a/crm-rah/mcp-server/servidor.py"],
      "env": {
        "CRM_RAH_API_URL": "http://127.0.0.1:18000",
        "CRM_RAH_TOKEN": "<token OIDC del usuario>",
        "CRM_RAH_ORGANIZACION_ID": "<uuid de la organización>"
      }
    }
  }
}
```

## Pruebas

```bash
cd mcp-server && .venv/bin/pip install pytest && .venv/bin/python -m pytest test_servidor.py -q
```

Los tests del MCP usan una API simulada en memoria (rutas, cabecera, errores).
La autorización real —membresía, roles, RLS, aislamiento entre organizaciones— la
prueban los tests del backend (`backend/tests/test_v2_borradores.py`) contra
PostgreSQL real.

Sigue siendo DEMO local con datos ficticios; no listo para producción ni datos reales.
