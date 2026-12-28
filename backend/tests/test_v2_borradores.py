"""Borradores de contenido (migración 0006): nacen pendientes, permisos y aislamiento A/B.

Nada se aprueba ni publica en esta fase: el estado solo puede ser pendiente_aprobacion.
"""
from tests.datos import (
    ORG_A, ORG_B, SUB_A, SUB_ASESOR_A, SUB_ASESOR_A2, SUB_B, SUB_CONS, SUB_MKT, SUB_NADIE,
)


def url(org) -> str:
    return f'/api/v2/organizaciones/{org}/borradores-contenido'


def crear_inmueble(client, auth_header, sub=SUB_A, org=ORG_A, **extra):
    datos = {'titulo': 'Apartamento DEMO en Chacao', 'tipo': 'apartamento', 'operacion': 'venta',
             'precio': '85000.00', 'moneda': 'USD', 'zona': 'Chacao', 'estado': 'disponible'}
    datos.update(extra)
    r = client.post(f'/api/v2/organizaciones/{org}/inmuebles', json=datos, headers=auth_header(sub))
    assert r.status_code == 201, r.text
    return r.json()


def payload(inmueble_id, **extra):
    datos = {'inmueble_id': inmueble_id, 'formato': 'reel', 'titulo': 'Reel DEMO Chacao',
             'caption': 'Apartamento DEMO en Chacao. Información sujeta a verificación.',
             'guion': 'Plano de fachada, sala, cocina y cierre con la marca.',
             'hashtags': ['Caracas', '#inmuebles', 'caracas']}
    datos.update(extra)
    return datos


def test_crear_borrador_nace_pendiente_y_se_lista(client, auth_header):
    inmueble = crear_inmueble(client, auth_header)
    r = client.post(url(ORG_A), json=payload(inmueble['id']), headers=auth_header(SUB_MKT))
    assert r.status_code == 201, r.text
    cuerpo = r.json()
    assert cuerpo['estado'] == 'pendiente_aprobacion'
    assert cuerpo['canal'] == 'instagram' and cuerpo['formato'] == 'reel'
    assert cuerpo['organizacion_id'] == str(ORG_A) and cuerpo['inmueble_id'] == inmueble['id']
    assert cuerpo['hashtags'] == ['#Caracas', '#inmuebles', '#caracas']
    r = client.get(url(ORG_A), headers=auth_header(SUB_CONS))
    assert r.status_code == 200 and [b['id'] for b in r.json()] == [cuerpo['id']]
    r = client.get(f"{url(ORG_A)}/{cuerpo['id']}", headers=auth_header(SUB_A))
    assert r.status_code == 200 and r.json()['titulo'] == 'Reel DEMO Chacao'
    r = client.get(url(ORG_A), params={'inmueble_id': inmueble['id']}, headers=auth_header(SUB_A))
    assert len(r.json()) == 1


def test_cliente_no_puede_fijar_estado_ni_organizacion(client, auth_header):
    inmueble = crear_inmueble(client, auth_header)
    for extra in ({'estado': 'publicado'}, {'organizacion_id': str(ORG_B)},
                  {'creado_por_membresia_id': inmueble['id']}):
        r = client.post(url(ORG_A), json=payload(inmueble['id'], **extra), headers=auth_header(SUB_A))
        assert r.status_code == 422, (extra, r.text)


def test_consulta_no_crea_y_sin_membresia_403(client, auth_header):
    inmueble = crear_inmueble(client, auth_header)
    r = client.post(url(ORG_A), json=payload(inmueble['id']), headers=auth_header(SUB_CONS))
    assert r.status_code == 403
    r = client.post(url(ORG_A), json=payload(inmueble['id']), headers=auth_header(SUB_NADIE))
    assert r.status_code == 403
    assert client.post(url(ORG_A), json=payload(inmueble['id'])).status_code == 401


def test_asesor_solo_borradores_de_su_cartera(client, auth_header):
    propio = crear_inmueble(client, auth_header, sub=SUB_ASESOR_A)
    r = client.post(url(ORG_A), json=payload(propio['id']), headers=auth_header(SUB_ASESOR_A))
    assert r.status_code == 201, r.text
    ajeno = crear_inmueble(client, auth_header, sub=SUB_ASESOR_A2, titulo='Casa DEMO ajena')
    r = client.post(url(ORG_A), json=payload(ajeno['id']), headers=auth_header(SUB_ASESOR_A))
    assert r.status_code == 403


def test_aislamiento_entre_organizaciones(client, auth_header):
    inmueble_a = crear_inmueble(client, auth_header)
    r = client.post(url(ORG_A), json=payload(inmueble_a['id']), headers=auth_header(SUB_A))
    borrador_id = r.json()['id']
    # B no lista ni lee el borrador de A, ni puede crear borrador sobre inmueble de A.
    assert client.get(url(ORG_A), headers=auth_header(SUB_B)).status_code == 403
    assert client.get(f'{url(ORG_B)}/{borrador_id}', headers=auth_header(SUB_B)).status_code == 404
    r = client.post(url(ORG_B), json=payload(inmueble_a['id']), headers=auth_header(SUB_B))
    assert r.status_code == 404
    assert client.get(url(ORG_B), headers=auth_header(SUB_B)).json() == []


def test_auditoria_registra_creacion(client, auth_header, admin_engine):
    from sqlalchemy import text
    inmueble = crear_inmueble(client, auth_header)
    r = client.post(url(ORG_A), json=payload(inmueble['id']), headers=auth_header(SUB_MKT))
    assert r.status_code == 201, r.text
    with admin_engine.connect() as conn:
        filas = conn.execute(text(
            "SELECT accion, objetivo_id::text FROM auditoria_eventos WHERE accion = 'borrador.crear'"
        )).all()
    assert filas == [('borrador.crear', r.json()['id'])]
