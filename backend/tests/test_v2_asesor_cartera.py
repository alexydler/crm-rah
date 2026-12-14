"""Asesor por cartera (migración 0005): el asesor edita y sube fotos solo de sus inmuebles."""
from io import BytesIO

import pytest
from PIL import Image
from sqlalchemy import text

from tests.datos import ORG_A, ORG_B, SUB_A, SUB_AB, SUB_ASESOR_A, SUB_ASESOR_A2, SUB_B, SUB_MKT

BASE = {
    'titulo': 'DEMO - apartamento ficticio', 'tipo': 'apartamento', 'operacion': 'venta',
    'precio': '85000.00', 'moneda': 'USD', 'zona': 'Zona ficticia',
}


def membresia_id(admin_engine, org, sub):
    with admin_engine.connect() as conn:
        return conn.execute(text(
            'SELECT m.id FROM membresias m JOIN usuarios u ON u.id = m.usuario_id '
            'WHERE m.organizacion_id = :org AND u.subject = :sub'),
            {'org': org, 'sub': sub}).scalar()


def png() -> bytes:
    buf = BytesIO()
    Image.new('RGB', (4, 4), (27, 108, 128)).save(buf, format='PNG')
    return buf.getvalue()


@pytest.fixture
def cartera(client, auth_header, admin_engine):
    """Inmueble de A asignado al asesor A, creado por el propietario."""
    asignado = membresia_id(admin_engine, ORG_A, SUB_ASESOR_A)
    r = client.post(f'/api/v2/organizaciones/{ORG_A}/inmuebles',
                    json=BASE | {'asignado_membresia_id': str(asignado)}, headers=auth_header(SUB_A))
    assert r.status_code == 201, r.text
    return {'inmueble': r.json(), 'asignado': asignado}


def test_asesor_edita_y_sube_fotos_de_su_cartera(client, auth_header, cartera):
    inmueble_id = cartera['inmueble']['id']
    assert cartera['inmueble']['asignado_membresia_id'] == str(cartera['asignado'])
    h = auth_header(SUB_ASESOR_A)
    r = client.patch(f'/api/v2/organizaciones/{ORG_A}/inmuebles/{inmueble_id}',
                     json={'precio': '82000.00'}, headers=h)
    assert r.status_code == 200, r.text
    r = client.post(f'/api/v2/organizaciones/{ORG_A}/inmuebles/{inmueble_id}/media', headers=h,
                    files={'archivo': ('salon.png', png(), 'image/png')})
    assert r.status_code == 201, r.text


def test_otro_asesor_no_edita_cartera_ajena(client, auth_header, cartera):
    inmueble_id = cartera['inmueble']['id']
    h = auth_header(SUB_ASESOR_A2)
    r = client.patch(f'/api/v2/organizaciones/{ORG_A}/inmuebles/{inmueble_id}',
                     json={'precio': '1.00'}, headers=h)
    assert r.status_code == 403
    r = client.post(f'/api/v2/organizaciones/{ORG_A}/inmuebles/{inmueble_id}/media', headers=h,
                    files={'archivo': ('salon.png', png(), 'image/png')})
    assert r.status_code == 403
    # Leer sí puede: la lectura es de todos los roles.
    r = client.get(f'/api/v2/organizaciones/{ORG_A}/inmuebles/{inmueble_id}', headers=h)
    assert r.status_code == 200


def test_asesor_no_edita_inmueble_sin_asignar(client, auth_header):
    r = client.post(f'/api/v2/organizaciones/{ORG_A}/inmuebles', json=BASE, headers=auth_header(SUB_A))
    assert r.status_code == 201 and r.json()['asignado_membresia_id'] is None
    inmueble_id = r.json()['id']
    r = client.patch(f'/api/v2/organizaciones/{ORG_A}/inmuebles/{inmueble_id}',
                     json={'precio': '1.00'}, headers=auth_header(SUB_ASESOR_A))
    assert r.status_code == 403


def test_asesor_crea_para_su_cartera(client, auth_header, admin_engine):
    propia = membresia_id(admin_engine, ORG_A, SUB_ASESOR_A)
    r = client.post(f'/api/v2/organizaciones/{ORG_A}/inmuebles', json=BASE,
                    headers=auth_header(SUB_ASESOR_A))
    assert r.status_code == 201, r.text
    assert r.json()['asignado_membresia_id'] == str(propia)
    # No puede crear asignando a otro asesor.
    otra = membresia_id(admin_engine, ORG_A, SUB_ASESOR_A2)
    r = client.post(f'/api/v2/organizaciones/{ORG_A}/inmuebles',
                    json=BASE | {'asignado_membresia_id': str(otra)}, headers=auth_header(SUB_ASESOR_A))
    assert r.status_code == 403


def test_asesor_no_reasigna(client, auth_header, admin_engine, cartera):
    inmueble_id = cartera['inmueble']['id']
    otra = membresia_id(admin_engine, ORG_A, SUB_ASESOR_A2)
    r = client.patch(f'/api/v2/organizaciones/{ORG_A}/inmuebles/{inmueble_id}',
                     json={'asignado_membresia_id': str(otra)}, headers=auth_header(SUB_ASESOR_A))
    assert r.status_code == 403


def test_gerente_reasigna_y_propietario_desasigna(client, auth_header, admin_engine, cartera):
    inmueble_id = cartera['inmueble']['id']
    otra = membresia_id(admin_engine, ORG_A, SUB_ASESOR_A2)
    r = client.patch(f'/api/v2/organizaciones/{ORG_A}/inmuebles/{inmueble_id}',
                     json={'asignado_membresia_id': str(otra)}, headers=auth_header(SUB_AB))
    assert r.status_code == 200, r.text
    assert r.json()['asignado_membresia_id'] == str(otra)
    # El asesor anterior pierde el acceso de edición; el nuevo lo gana.
    r = client.patch(f'/api/v2/organizaciones/{ORG_A}/inmuebles/{inmueble_id}',
                     json={'precio': '1.00'}, headers=auth_header(SUB_ASESOR_A))
    assert r.status_code == 403
    r = client.patch(f'/api/v2/organizaciones/{ORG_A}/inmuebles/{inmueble_id}',
                     json={'precio': '81000.00'}, headers=auth_header(SUB_ASESOR_A2))
    assert r.status_code == 200, r.text
    r = client.patch(f'/api/v2/organizaciones/{ORG_A}/inmuebles/{inmueble_id}',
                     json={'asignado_membresia_id': None}, headers=auth_header(SUB_A))
    assert r.status_code == 200 and r.json()['asignado_membresia_id'] is None


def test_asignado_de_otra_organizacion_422(client, auth_header, admin_engine):
    membresia_b = membresia_id(admin_engine, ORG_B, SUB_B)
    r = client.post(f'/api/v2/organizaciones/{ORG_A}/inmuebles',
                    json=BASE | {'asignado_membresia_id': str(membresia_b)}, headers=auth_header(SUB_A))
    assert r.status_code == 422


def test_marketing_sigue_sin_editar(client, auth_header, cartera):
    inmueble_id = cartera['inmueble']['id']
    r = client.patch(f'/api/v2/organizaciones/{ORG_A}/inmuebles/{inmueble_id}',
                     json={'precio': '1.00'}, headers=auth_header(SUB_MKT))
    assert r.status_code == 403
