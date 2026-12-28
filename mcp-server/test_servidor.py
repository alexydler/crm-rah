"""Pruebas del cliente MCP contra una API v2 simulada en memoria (httpx MockTransport).

Verifican rutas, cabecera de autorización y manejo de errores; la autorización real
(membresía en BD + RLS) la prueban los tests del backend.
"""
import asyncio
import json

import httpx
import pytest

from servidor import CrmRahApi, ErrorApi, crear_servidor

ORG = '1111111a-1111-4111-8111-111111111111'
OTRO_INMUEBLE = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
FOTO = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
INMUEBLE = {'id': 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'titulo': 'Apartamento DEMO en Chacao',
            'zona': 'Chacao', 'precio': '85000.00', 'moneda': 'USD',
            'asignado_membresia_id': 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'}
BORRADOR = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'


def api_con(handler, token='token-ficticio', org=ORG):
    return CrmRahApi('http://127.0.0.1:18000', token, org,
                     transport=httpx.MockTransport(handler))


def test_listar_y_buscar_inmuebles_con_token():
    def handler(request):
        assert request.headers['Authorization'] == 'Bearer token-ficticio'
        assert request.url.path == f'/api/v2/organizaciones/{ORG}/inmuebles'
        return httpx.Response(200, json=[INMUEBLE, INMUEBLE | {'id': OTRO_INMUEBLE, 'titulo': 'Casa DEMO',
                                                                'zona': 'Valencia'}])
    api = api_con(handler)
    assert len(api.listar_inmuebles()) == 2
    encontrados = api.listar_inmuebles(texto='chacao')
    assert [i['titulo'] for i in encontrados] == ['Apartamento DEMO en Chacao']


def test_ver_inmueble_incluye_fotos():
    ruta = f'/api/v2/organizaciones/{ORG}/inmuebles/{INMUEBLE["id"]}'
    llamadas = []

    def handler(request):
        llamadas.append(request.url.path)
        if request.url.path == f'{ruta}/media':
            return httpx.Response(200, json=[{'id': FOTO, 'url_temporal': 'https://ejemplo.invalid/f'}])
        return httpx.Response(200, json=INMUEBLE)

    salida = api_con(handler, org=ORG.upper()).ver_inmueble(INMUEBLE['id'].upper())
    assert llamadas == [ruta, f'{ruta}/media']
    assert salida['inmueble']['precio'] == '85000.00'
    assert salida['fotos'][0]['url_temporal'].startswith('https://')


def test_crear_borrador_no_envia_estado():
    def handler(request):
        cuerpo = json.loads(request.content)
        assert 'estado' not in cuerpo and 'organizacion_id' not in cuerpo
        assert cuerpo['canal'] == 'instagram'
        return httpx.Response(201, json=cuerpo | {'id': BORRADOR, 'estado': 'pendiente_aprobacion'})
    borrador = api_con(handler).crear_borrador_contenido(
        INMUEBLE['id'], 'Reel DEMO', caption='Texto DEMO', hashtags=['Caracas'])
    assert borrador['estado'] == 'pendiente_aprobacion'


def test_sin_token_falla_sin_llamar():
    api = api_con(lambda r: httpx.Response(200, json=[]), token='')
    with pytest.raises(ErrorApi, match='CRM_RAH_TOKEN'):
        api.listar_inmuebles()


def test_error_403_se_reporta_sin_token():
    def handler(request):
        return httpx.Response(403, json={'detail': 'Sin membresía activa en esta organización'})
    with pytest.raises(ErrorApi, match='403') as exc:
        api_con(handler).listar_inmuebles()
    assert 'token-ficticio' not in str(exc.value)


def test_resumen_cartera_agrupa_por_asignado():
    def handler(request):
        return httpx.Response(200, json=[INMUEBLE, INMUEBLE | {'asignado_membresia_id': None}])
    resumen = api_con(handler).resumen_cartera()
    assert resumen['total_inmuebles'] == 2
    assert {f['asignado_membresia_id'] for f in resumen['por_membresia_asignada']} == {
        INMUEBLE['asignado_membresia_id'], 'sin_asignar'}


def test_editar_reenviar_y_listar_revisiones():
    ruta = f'/api/v2/organizaciones/{ORG}/borradores-contenido/{BORRADOR}'
    llamadas = []

    def handler(request):
        assert request.headers['Authorization'] == 'Bearer token-ficticio'
        cuerpo = json.loads(request.content) if request.content else None
        llamadas.append((request.method, request.url.path, cuerpo))
        return httpx.Response(200, json=[])

    api = api_con(handler)
    api.editar_borrador_contenido(BORRADOR, 2, caption='', hashtags=[])
    api.reenviar_borrador_contenido(BORRADOR, 3, 'Texto actualizado')
    api.listar_revisiones_borrador(BORRADOR)
    assert llamadas == [
        ('PATCH', ruta, {'version': 2, 'caption': '', 'hashtags': []}),
        ('POST', f'{ruta}/revisiones', {'version': 3, 'accion': 'reenviar', 'comentario': 'Texto actualizado'}),
        ('GET', f'{ruta}/revisiones', None),
    ]


def test_listar_borradores_filtra_estado_y_mantiene_obtener():
    ruta = f'/api/v2/organizaciones/{ORG}/borradores-contenido'

    def handler(request):
        if request.url.path == ruta:
            assert dict(request.url.params) == {'estado': 'requiere_cambios', 'inmueble_id': INMUEBLE['id']}
            return httpx.Response(200, json=[{'id': BORRADOR}])
        assert request.url.path == f'{ruta}/{BORRADOR}'
        return httpx.Response(200, json={'id': BORRADOR, 'version': 2})

    api = api_con(handler)
    assert api.listar_borradores_contenido(INMUEBLE['id'], ORG, 'requiere_cambios') == [{'id': BORRADOR}]
    assert api.ver_borrador_contenido(BORRADOR)['version'] == 2
    assert api.ver_borrador_contenido(BORRADOR.upper(), ORG)['version'] == 2


def test_ver_borrador_rechaza_id_invalido_antes_de_llamar():
    api = api_con(lambda _: pytest.fail('No debe llamar a la API'))
    with pytest.raises(ErrorApi, match='borrador_id debe ser un UUID válido'):
        api.ver_borrador_contenido('no-es-uuid')


@pytest.mark.parametrize('organizacion_id', ['', 'no-es-uuid'])
def test_organizacion_explicita_invalida_no_llama_ni_usa_el_default(organizacion_id):
    api = api_con(lambda _: pytest.fail('No debe llamar a la API'))
    with pytest.raises(ErrorApi, match='organizacion_id debe ser un UUID válido'):
        api.ver_marca(organizacion_id)


def test_organizacion_por_defecto_invalida_no_llama():
    api = api_con(lambda _: pytest.fail('No debe llamar a la API'), org='no-es-uuid')
    with pytest.raises(ErrorApi, match='organizacion_id debe ser un UUID válido'):
        api.listar_inmuebles()


def test_ver_inmueble_rechaza_id_invalido_antes_de_llamar():
    api = api_con(lambda _: pytest.fail('No debe llamar a la API'))
    with pytest.raises(ErrorApi, match='inmueble_id debe ser un UUID válido'):
        api.ver_inmueble('no-es-uuid')


def test_mcp_no_expone_decisiones_de_revision():
    servidor = crear_servidor(api_con(lambda r: httpx.Response(200, json=[])))
    herramientas = {tool.name: tool.inputSchema for tool in asyncio.run(servidor.list_tools())}
    assert set(herramientas) == {
        'listar_organizaciones', 'listar_inmuebles', 'ver_inmueble', 'ver_marca', 'resumen_cartera',
        'crear_borrador_contenido', 'listar_borradores_contenido', 'ver_borrador_contenido',
        'editar_borrador_contenido', 'reenviar_borrador_contenido', 'listar_revisiones_borrador',
    }
    assert set(herramientas['reenviar_borrador_contenido']['required']) == {'borrador_id', 'version'}
    assert 'accion' not in herramientas['reenviar_borrador_contenido']['properties']
