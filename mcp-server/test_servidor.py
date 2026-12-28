"""Pruebas del cliente MCP contra una API v2 simulada en memoria (httpx MockTransport).

Verifican rutas, cabecera de autorización y manejo de errores; la autorización real
(membresía en BD + RLS) la prueban los tests del backend.
"""
import httpx
import pytest

from servidor import CrmRahApi, ErrorApi

ORG = '11111111-1111-4111-8111-111111111111'
INMUEBLE = {'id': 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'titulo': 'Apartamento DEMO en Chacao',
            'zona': 'Chacao', 'precio': '85000.00', 'moneda': 'USD',
            'asignado_membresia_id': 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'}


def api_con(handler, token='token-ficticio'):
    return CrmRahApi('http://127.0.0.1:18000', token, ORG,
                     transport=httpx.MockTransport(handler))


def test_listar_y_buscar_inmuebles_con_token():
    def handler(request):
        assert request.headers['Authorization'] == 'Bearer token-ficticio'
        assert request.url.path == f'/api/v2/organizaciones/{ORG}/inmuebles'
        return httpx.Response(200, json=[INMUEBLE, INMUEBLE | {'id': 'c' * 36, 'titulo': 'Casa DEMO',
                                                                'zona': 'Valencia'}])
    api = api_con(handler)
    assert len(api.listar_inmuebles()) == 2
    encontrados = api.listar_inmuebles(texto='chacao')
    assert [i['titulo'] for i in encontrados] == ['Apartamento DEMO en Chacao']


def test_ver_inmueble_incluye_fotos():
    def handler(request):
        if request.url.path.endswith('/media'):
            return httpx.Response(200, json=[{'id': 'f1', 'url_temporal': 'https://ejemplo.invalid/f'}])
        return httpx.Response(200, json=INMUEBLE)
    salida = api_con(handler).ver_inmueble(INMUEBLE['id'])
    assert salida['inmueble']['precio'] == '85000.00'
    assert salida['fotos'][0]['url_temporal'].startswith('https://')


def test_crear_borrador_no_envia_estado():
    def handler(request):
        import json
        cuerpo = json.loads(request.content)
        assert 'estado' not in cuerpo and 'organizacion_id' not in cuerpo
        assert cuerpo['canal'] == 'instagram'
        return httpx.Response(201, json=cuerpo | {'id': 'd1', 'estado': 'pendiente_aprobacion'})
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
