"""Auditoría persistente (migración 0004): cada acción sensible deja evento en su organización."""
from io import BytesIO

from PIL import Image
from sqlalchemy import text

from tests.datos import ORG_A, ORG_B, SUB_A, SUB_AB, SUB_B

BASE = {
    'titulo': 'DEMO - apartamento ficticio', 'tipo': 'apartamento', 'operacion': 'venta',
    'precio': '85000.00', 'moneda': 'USD', 'zona': 'Zona ficticia',
}


def eventos(admin_engine, org=None):
    sql = ('SELECT organizacion_id, usuario_sub, accion, objetivo_id, detalle '
           'FROM auditoria_eventos')
    params = {}
    if org is not None:
        sql += ' WHERE organizacion_id = :org'
        params['org'] = org
    sql += ' ORDER BY creado_en, accion'
    with admin_engine.connect() as conn:
        return conn.execute(text(sql), params).all()


def png() -> bytes:
    buf = BytesIO()
    Image.new('RGB', (4, 4), (27, 108, 128)).save(buf, format='PNG')
    return buf.getvalue()


def test_crear_y_editar_inmueble_auditan(client, auth_header, admin_engine):
    h = auth_header(SUB_A)
    r = client.post(f'/api/v2/organizaciones/{ORG_A}/inmuebles', json=BASE, headers=h)
    assert r.status_code == 201, r.text
    inmueble_id = r.json()['id']
    r = client.patch(f'/api/v2/organizaciones/{ORG_A}/inmuebles/{inmueble_id}',
                     json={'precio': '90000.00'}, headers=h)
    assert r.status_code == 200, r.text

    filas = eventos(admin_engine, ORG_A)
    assert [f.accion for f in filas] == ['inmueble.crear', 'inmueble.editar']
    assert all(str(f.objetivo_id) == inmueble_id for f in filas)
    assert all(f.usuario_sub == SUB_A for f in filas)
    # Sin datos personales: el detalle va vacío y no hay email ni nombre en el evento.
    assert all(f.detalle == {} for f in filas)


def test_media_subir_y_emitir_urls_auditan(client, auth_header, admin_engine):
    h = auth_header(SUB_A)
    r = client.post(f'/api/v2/organizaciones/{ORG_A}/inmuebles', json=BASE, headers=h)
    inmueble_id = r.json()['id']
    r = client.post(f'/api/v2/organizaciones/{ORG_A}/inmuebles/{inmueble_id}/media', headers=h,
                    files={'archivo': ('salon.png', png(), 'image/png')})
    assert r.status_code == 201, r.text
    media_id = r.json()['id']
    r = client.get(f'/api/v2/organizaciones/{ORG_A}/inmuebles/{inmueble_id}/media', headers=h)
    assert r.status_code == 200 and len(r.json()) == 1

    acciones = [(f.accion, str(f.objetivo_id)) for f in eventos(admin_engine, ORG_A)]
    assert ('media.subir', media_id) in acciones
    assert ('media.emitir_urls', inmueble_id) in acciones


def test_revocar_membresia_y_editar_marca_auditan(client, auth_header, admin_engine):
    h = auth_header(SUB_A)
    with admin_engine.connect() as conn:
        membresia_ab = conn.execute(text(
            "SELECT m.id FROM membresias m JOIN usuarios u ON u.id = m.usuario_id "
            "WHERE m.organizacion_id = :org AND u.subject = :sub"),
            {'org': ORG_A, 'sub': SUB_AB}).scalar()
    r = client.delete(f'/api/v2/organizaciones/{ORG_A}/membresias/{membresia_ab}', headers=h)
    assert r.status_code == 204, r.text
    r = client.patch(f'/api/v2/organizaciones/{ORG_A}/marca',
                     json={'nombre_publico': 'Caracas Prime DEMO'}, headers=h)
    assert r.status_code == 200, r.text

    acciones = [f.accion for f in eventos(admin_engine, ORG_A)]
    assert acciones == ['membresia.revocar', 'marca.editar']


def test_auditoria_aislada_por_organizacion(client, auth_header, admin_engine, app_engine):
    r = client.post(f'/api/v2/organizaciones/{ORG_A}/inmuebles', json=BASE, headers=auth_header(SUB_A))
    assert r.status_code == 201, r.text
    r = client.post(f'/api/v2/organizaciones/{ORG_B}/inmuebles', json=BASE, headers=auth_header(SUB_B))
    assert r.status_code == 201, r.text

    assert len(eventos(admin_engine, ORG_A)) == 1
    assert len(eventos(admin_engine, ORG_B)) == 1
    # Con el rol de aplicación y sin contexto RLS no se ve ningún evento.
    with app_engine.connect() as conn:
        assert conn.execute(text('SELECT count(*) FROM auditoria_eventos')).scalar() == 0


def test_accion_fallida_no_deja_evento(client, auth_header, admin_engine):
    h = auth_header(SUB_A)
    r = client.post(f'/api/v2/organizaciones/{ORG_A}/inmuebles',
                    json=BASE | {'codigo_referencia': 'REF-001'}, headers=h)
    assert r.status_code == 201, r.text
    r = client.post(f'/api/v2/organizaciones/{ORG_A}/inmuebles',
                    json=BASE | {'codigo_referencia': 'REF-001'}, headers=h)
    assert r.status_code == 409
    # Solo el evento de la creación exitosa; el intento duplicado no audita.
    assert [f.accion for f in eventos(admin_engine, ORG_A)] == ['inmueble.crear']
