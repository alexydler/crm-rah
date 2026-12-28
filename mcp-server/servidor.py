"""Servidor MCP de crm-rah: lectura y borradores, nada más.

Transporte local stdio para un cliente MCP en la máquina de desarrollo.
Habla SOLO con la API v2 del backend por HTTP, con el token OIDC del usuario:
la autorización sigue siendo la membresía activa en BD que verifica el backend
en cada request, con RLS detrás. Este servidor no toca PostgreSQL ni MinIO,
no guarda credenciales en código y no puede aprobar, programar ni publicar:
los borradores nacen en `pendiente_aprobacion` y la aprobación es humana,
fuera del MCP, en esta fase.

Variables de entorno:
- CRM_RAH_API_URL: base del backend (defecto http://127.0.0.1:18000).
- CRM_RAH_TOKEN: token OIDC (Bearer) del usuario; sin token, toda herramienta falla.
- CRM_RAH_ORGANIZACION_ID: organización por defecto (opcional; cada herramienta
  acepta `organizacion_id` para elegir otra donde el usuario tenga membresía).
"""
import os
from collections import Counter
from typing import Any, Literal
from uuid import UUID

import httpx
from mcp.server.fastmcp import FastMCP


class ErrorApi(RuntimeError):
    """Error de la API v2 sin filtrar el token ni detalles internos."""


def _uuid_canonico(valor: str, campo: str) -> str:
    try:
        return str(UUID(valor))
    except (AttributeError, TypeError, ValueError):
        raise ErrorApi(f'{campo} debe ser un UUID válido') from None


class CrmRahApi:
    def __init__(self, base_url: str, token: str, organizacion_id: str | None = None,
                 transport: httpx.BaseTransport | None = None):
        self.base_url = base_url.rstrip('/')
        self.token = token
        self.organizacion_id = organizacion_id
        self._transport = transport

    @classmethod
    def desde_entorno(cls) -> 'CrmRahApi':
        return cls(
            base_url=os.environ.get('CRM_RAH_API_URL', 'http://127.0.0.1:18000'),
            token=os.environ.get('CRM_RAH_TOKEN', ''),
            organizacion_id=os.environ.get('CRM_RAH_ORGANIZACION_ID') or None,
        )

    def _org(self, organizacion_id: str | None) -> str:
        org = self.organizacion_id if organizacion_id is None else organizacion_id
        if org is None:
            raise ErrorApi('Falta organizacion_id: pásalo en la herramienta o define CRM_RAH_ORGANIZACION_ID')
        return _uuid_canonico(org, 'organizacion_id')

    def _request(self, metodo: str, ruta: str, **kwargs: Any) -> Any:
        if not self.token:
            raise ErrorApi('Falta CRM_RAH_TOKEN: el MCP necesita el token OIDC del usuario')
        with httpx.Client(base_url=self.base_url, transport=self._transport, timeout=30) as client:
            try:
                respuesta = client.request(
                    metodo, ruta, headers={'Authorization': f'Bearer {self.token}'}, **kwargs)
            except httpx.HTTPError as exc:
                raise ErrorApi(f'No se pudo hablar con la API de crm-rah en {self.base_url}: {exc}') from None
        if respuesta.status_code >= 400:
            detalle = ''
            try:
                detalle = str(respuesta.json().get('detail', ''))
            except ValueError:
                pass
            raise ErrorApi(f'API crm-rah {respuesta.status_code}: {detalle or respuesta.reason_phrase}')
        return respuesta.json()

    # ------------------------------------------------------------------ lectura

    def listar_organizaciones(self) -> Any:
        return self._request('GET', '/api/v2/me/organizaciones')

    def listar_inmuebles(self, organizacion_id: str | None = None, texto: str | None = None,
                         tipo: str | None = None, estado: str | None = None) -> Any:
        params = {k: v for k, v in (('tipo', tipo), ('estado', estado)) if v}
        inmuebles = self._request(
            'GET', f'/api/v2/organizaciones/{self._org(organizacion_id)}/inmuebles', params=params)
        if texto:
            buscado = texto.lower()
            inmuebles = [i for i in inmuebles if buscado in ' '.join(
                str(i.get(campo) or '') for campo in
                ('titulo', 'zona', 'urbanizacion', 'municipio', 'codigo_referencia')).lower()]
        return inmuebles

    def ver_inmueble(self, inmueble_id: str, organizacion_id: str | None = None) -> Any:
        org = self._org(organizacion_id)
        inmueble_id = _uuid_canonico(inmueble_id, 'inmueble_id')
        ruta = f'/api/v2/organizaciones/{org}/inmuebles/{inmueble_id}'
        inmueble = self._request('GET', ruta)
        fotos = self._request('GET', f'{ruta}/media')
        return {'inmueble': inmueble, 'fotos': fotos}

    def ver_marca(self, organizacion_id: str | None = None) -> Any:
        return self._request('GET', f'/api/v2/organizaciones/{self._org(organizacion_id)}/marca')

    def resumen_cartera(self, organizacion_id: str | None = None) -> Any:
        """Inmuebles por membresía asignada (la API aún no expone lista de asesores)."""
        inmuebles = self.listar_inmuebles(organizacion_id)
        conteo = Counter(i.get('asignado_membresia_id') or 'sin_asignar' for i in inmuebles)
        return {'total_inmuebles': len(inmuebles),
                'por_membresia_asignada': [{'asignado_membresia_id': k, 'inmuebles': v}
                                           for k, v in conteo.most_common()]}

    # ------------------------------------------------------------------ borradores

    def crear_borrador_contenido(self, inmueble_id: str, titulo: str, caption: str = '',
                                 guion: str = '', hashtags: list[str] | None = None,
                                 formato: str = 'reel', organizacion_id: str | None = None) -> Any:
        """Crea un borrador pendiente de aprobación. No aprueba ni publica nada."""
        return self._request(
            'POST', f'/api/v2/organizaciones/{self._org(organizacion_id)}/borradores-contenido',
            json={'inmueble_id': inmueble_id, 'canal': 'instagram', 'formato': formato,
                  'titulo': titulo, 'caption': caption, 'guion': guion,
                  'hashtags': hashtags or []})

    def listar_borradores_contenido(self, inmueble_id: str | None = None,
                                    organizacion_id: str | None = None, estado: str | None = None) -> Any:
        params = {k: v for k, v in (('inmueble_id', inmueble_id), ('estado', estado)) if v}
        return self._request(
            'GET', f'/api/v2/organizaciones/{self._org(organizacion_id)}/borradores-contenido',
            params=params)

    def ver_borrador_contenido(self, borrador_id: str, organizacion_id: str | None = None) -> Any:
        return self._request('GET', self._ruta_borrador(borrador_id, organizacion_id))

    def _ruta_borrador(self, borrador_id: str, organizacion_id: str | None) -> str:
        org = self._org(organizacion_id)
        borrador = _uuid_canonico(borrador_id, 'borrador_id')
        return f'/api/v2/organizaciones/{org}/borradores-contenido/{borrador}'

    def editar_borrador_contenido(
        self, borrador_id: str, version: int, *, titulo: str | None = None, caption: str | None = None,
        guion: str | None = None, hashtags: list[str] | None = None, formato: str | None = None,
        organizacion_id: str | None = None,
    ) -> Any:
        campos = {'titulo': titulo, 'caption': caption, 'guion': guion, 'hashtags': hashtags, 'formato': formato}
        cambios = {campo: valor for campo, valor in campos.items() if valor is not None}
        return self._request('PATCH', self._ruta_borrador(borrador_id, organizacion_id),
                             json={'version': version, **cambios})

    def reenviar_borrador_contenido(
        self, borrador_id: str, version: int, comentario: str | None = None, organizacion_id: str | None = None,
    ) -> Any:
        return self._request(
            'POST', f'{self._ruta_borrador(borrador_id, organizacion_id)}/revisiones',
            json={'version': version, 'accion': 'reenviar', 'comentario': comentario},
        )

    def listar_revisiones_borrador(self, borrador_id: str, organizacion_id: str | None = None) -> Any:
        return self._request('GET', f'{self._ruta_borrador(borrador_id, organizacion_id)}/revisiones')


def crear_servidor(api: CrmRahApi | None = None) -> FastMCP:
    api = api or CrmRahApi.desde_entorno()
    mcp = FastMCP('crm-rah-lectura-borradores')

    @mcp.tool()
    def listar_organizaciones() -> Any:
        """Organizaciones donde el usuario del token tiene membresía activa, con su rol."""
        return api.listar_organizaciones()

    @mcp.tool()
    def listar_inmuebles(texto: str | None = None, tipo: str | None = None,
                         estado: str | None = None, organizacion_id: str | None = None) -> Any:
        """Lista/busca inmuebles de la organización (texto libre, tipo y estado opcionales)."""
        return api.listar_inmuebles(organizacion_id, texto, tipo, estado)

    @mcp.tool()
    def ver_inmueble(inmueble_id: str, organizacion_id: str | None = None) -> Any:
        """Detalle de un inmueble con sus fotos (URLs temporales firmadas por el backend)."""
        return api.ver_inmueble(inmueble_id, organizacion_id)

    @mcp.tool()
    def ver_marca(organizacion_id: str | None = None) -> Any:
        """Marca de la organización: nombre público, colores, WhatsApp y pie de publicaciones."""
        return api.ver_marca(organizacion_id)

    @mcp.tool()
    def resumen_cartera(organizacion_id: str | None = None) -> Any:
        """Cuántos inmuebles tiene cada membresía asignada (cartera por asesor)."""
        return api.resumen_cartera(organizacion_id)

    @mcp.tool()
    def crear_borrador_contenido(inmueble_id: str, titulo: str, caption: str = '', guion: str = '',
                                 hashtags: list[str] | None = None, formato: str = 'reel',
                                 organizacion_id: str | None = None) -> Any:
        """Crea un borrador de contenido en pendiente_aprobacion. NO publica nada."""
        return api.crear_borrador_contenido(
            inmueble_id, titulo, caption, guion, hashtags, formato, organizacion_id)

    @mcp.tool()
    def listar_borradores_contenido(
        inmueble_id: str | None = None, organizacion_id: str | None = None,
        estado: Literal['pendiente_aprobacion', 'requiere_cambios', 'aprobado'] | None = None,
    ) -> Any:
        """Lista los borradores de contenido, con filtros opcionales por inmueble y estado."""
        return api.listar_borradores_contenido(inmueble_id, organizacion_id, estado)

    @mcp.tool()
    def ver_borrador_contenido(borrador_id: str, organizacion_id: str | None = None) -> Any:
        """Detalle de un borrador de contenido."""
        return api.ver_borrador_contenido(borrador_id, organizacion_id)

    @mcp.tool()
    def editar_borrador_contenido(
        borrador_id: str, version: int, titulo: str | None = None, caption: str | None = None,
        guion: str | None = None, hashtags: list[str] | None = None,
        formato: Literal['reel', 'carrusel', 'historia', 'post'] | None = None, organizacion_id: str | None = None,
    ) -> Any:
        """Edita al menos un campo de un borrador no aprobado. Usa la versión devuelta por la API."""
        return api.editar_borrador_contenido(
            borrador_id, version, titulo=titulo, caption=caption, guion=guion, hashtags=hashtags, formato=formato,
            organizacion_id=organizacion_id,
        )

    @mcp.tool()
    def reenviar_borrador_contenido(
        borrador_id: str, version: int, comentario: str | None = None, organizacion_id: str | None = None,
    ) -> Any:
        """Reenvía a revisión un borrador en requiere_cambios. Usa la versión devuelta por la API."""
        return api.reenviar_borrador_contenido(borrador_id, version, comentario, organizacion_id)

    @mcp.tool()
    def listar_revisiones_borrador(borrador_id: str, organizacion_id: str | None = None) -> Any:
        """Lista las últimas decisiones y reenvíos del borrador, desde la versión más reciente."""
        return api.listar_revisiones_borrador(borrador_id, organizacion_id)

    return mcp


if __name__ == '__main__':
    crear_servidor().run(transport='stdio')
