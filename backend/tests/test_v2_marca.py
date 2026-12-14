"""Marca de organización (migración 0003): lectura, edición solo propietario y aislamiento A/B."""
from sqlalchemy import text

from tests.datos import ORG_A, ORG_B, SUB_A, SUB_AB, SUB_B, SUB_CONS, SUB_MKT, SUB_NADIE


def url(org) -> str:
    return f'/api/v2/organizaciones/{org}/marca'


def test_marca_por_defecto_sin_fila(client, auth_header):
    r = client.get(url(ORG_A), headers=auth_header(SUB_A))
    assert r.status_code == 200, r.text
    cuerpo = r.json()
    assert cuerpo['organizacion_id'] == str(ORG_A)
    assert cuerpo['nombre_publico'] == 'Inmobiliaria DEMO A (Caracas)'
    assert cuerpo['color_primario'] == '#1B6C80' and cuerpo['logo_asset_id'] is None


def test_patch_propietario_crea_y_actualiza(client, auth_header):
    h = auth_header(SUB_A)
    r = client.patch(url(ORG_A), json={'nombre_publico': 'Caracas Prime DEMO', 'color_primario': '#0A3D62',
                                       'whatsapp_comercial': '+58 412 000 0000'}, headers=h)
    assert r.status_code == 200, r.text
    assert r.json()['nombre_publico'] == 'Caracas Prime DEMO'
    assert r.json()['color_primario'] == '#0A3D62'
    # Segundo PATCH actualiza la misma fila, sin tocar lo no enviado.
    r = client.patch(url(ORG_A), json={'pie_publicaciones': 'Precio sujeto a verificación'}, headers=h)
    assert r.status_code == 200, r.text
    assert r.json()['nombre_publico'] == 'Caracas Prime DEMO'
    assert r.json()['pie_publicaciones'] == 'Precio sujeto a verificación'
    r = client.get(url(ORG_A), headers=h)
    assert r.json()['whatsapp_comercial'] == '+58 412 000 0000'


def test_patch_solo_propietario(client, auth_header):
    for sub in (SUB_AB, SUB_MKT, SUB_CONS):  # gerente, marketing y consulta en A
        r = client.patch(url(ORG_A), json={'nombre_publico': 'Intento DEMO'}, headers=auth_header(sub))
        assert r.status_code == 403, (sub, r.text)


def test_lectura_para_todos_los_roles(client, auth_header):
    for sub in (SUB_A, SUB_AB, SUB_MKT, SUB_CONS):
        r = client.get(url(ORG_A), headers=auth_header(sub))
        assert r.status_code == 200, (sub, r.text)


def test_aislamiento_entre_organizaciones(client, auth_header):
    r = client.patch(url(ORG_A), json={'nombre_publico': 'Solo A DEMO'}, headers=auth_header(SUB_A))
    assert r.status_code == 200, r.text
    # B no ve la marca de A: sin membresía en A es 403, y su propia marca sigue por defecto.
    r = client.get(url(ORG_A), headers=auth_header(SUB_B))
    assert r.status_code == 403
    r = client.get(url(ORG_B), headers=auth_header(SUB_B))
    assert r.status_code == 200 and r.json()['nombre_publico'] == 'Inmobiliaria DEMO B (Valencia)'
    # El propietario de B tampoco puede editar la marca de A.
    r = client.patch(url(ORG_A), json={'nombre_publico': 'Robo DEMO'}, headers=auth_header(SUB_B))
    assert r.status_code == 403
    r = client.get(url(ORG_A), headers=auth_header(SUB_A))
    assert r.json()['nombre_publico'] == 'Solo A DEMO'


def test_sin_membresia_403_y_sin_token_401(client, auth_header):
    assert client.get(url(ORG_A), headers=auth_header(SUB_NADIE)).status_code == 403
    assert client.get(url(ORG_A)).status_code == 401


def test_validacion(client, auth_header):
    h = auth_header(SUB_A)
    assert client.patch(url(ORG_A), json={'color_primario': 'azul'}, headers=h).status_code == 422
    assert client.patch(url(ORG_A), json={'nombre_publico': None}, headers=h).status_code == 422
    # El cliente no puede fijar la organización: campo extra rechazado.
    r = client.patch(url(ORG_A), json={'organizacion_id': str(ORG_B)}, headers=h)
    assert r.status_code == 422


def test_rls_directa_sin_contexto_no_ve_marca(client, auth_header, app_engine):
    r = client.patch(url(ORG_A), json={'nombre_publico': 'Solo A DEMO'}, headers=auth_header(SUB_A))
    assert r.status_code == 200, r.text
    with app_engine.connect() as conn:
        # Sin app.organizacion_id fijado, RLS no deja ver ninguna fila.
        assert conn.execute(text('SELECT count(*) FROM marca_organizacion')).scalar() == 0
