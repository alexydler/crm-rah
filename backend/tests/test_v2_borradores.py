"""Borradores de contenido: creación, revisión interna, permisos y aislamiento A/B."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from threading import Barrier
from uuid import UUID

import pytest
from sqlalchemy import event, text
from sqlalchemy.exc import IntegrityError, ProgrammingError

from app.models import BorradorContenido, BorradorRevision
from tests.datos import (
    APP_ROLE, ORG_A, ORG_B, SUB_A, SUB_AB, SUB_ASESOR_A, SUB_ASESOR_A2, SUB_B, SUB_CONS, SUB_MKT, SUB_NADIE,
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
    assert cuerpo['version'] == 1
    assert cuerpo['permisos'] == {'editar': True, 'revisar': False, 'reenviar': False}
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
    inmueble = crear_inmueble(client, auth_header)
    r = client.post(url(ORG_A), json=payload(inmueble['id']), headers=auth_header(SUB_MKT))
    assert r.status_code == 201, r.text
    with admin_engine.connect() as conn:
        filas = conn.execute(text(
            "SELECT accion, objetivo_id::text FROM auditoria_eventos WHERE accion = 'borrador.crear'"
        )).all()
    assert filas == [('borrador.crear', r.json()['id'])]


@pytest.fixture
def borrador(client, auth_header):
    inmueble = crear_inmueble(client, auth_header, sub=SUB_ASESOR_A)
    r = client.post(url(ORG_A), json=payload(inmueble['id']), headers=auth_header(SUB_A))
    assert r.status_code == 201, r.text
    return r.json()


def test_flujo_de_revision_y_auditoria(client, auth_header, borrador, admin_engine):
    ruta = f"{url(ORG_A)}/{borrador['id']}"
    revisiones = f'{ruta}/revisiones'
    propietario = auth_header(SUB_A)
    asesor = auth_header(SUB_ASESOR_A)
    gerente = auth_header(SUB_AB)
    assert borrador['permisos'] == {'editar': True, 'revisar': True, 'reenviar': False}
    assert client.get(revisiones, headers=asesor).json() == []
    with admin_engine.connect() as conn:
        inicial = conn.scalar(text('SELECT actualizado_en FROM borradores_contenido WHERE id=:id'),
                              {'id': borrador['id']})

    r = client.post(revisiones, headers=propietario,
                    json={'version': 1, 'accion': 'requerir_cambios', 'comentario': ' Revisar marca  '})
    assert r.status_code == 200, r.text
    assert r.json()['estado'] == 'requiere_cambios'
    assert r.json()['version'] == 2
    assert r.json()['permisos'] == {'editar': True, 'revisar': False, 'reenviar': True}
    filtrado = client.get(url(ORG_A), headers=asesor,
                         params={'estado': 'requiere_cambios', 'inmueble_id': borrador['inmueble_id']})
    assert [b['id'] for b in filtrado.json()] == [borrador['id']]
    r = client.post(revisiones, headers=gerente, json={'version': 2, 'accion': 'aprobar'})
    assert r.status_code == 409, r.text

    r = client.patch(ruta, headers=asesor, json={'version': 2, 'caption': '', 'hashtags': [' Único ', '#Único']})
    assert r.status_code == 200, r.text
    assert r.json()['version'] == 3
    assert r.json()['estado'] == 'requiere_cambios'
    assert r.json()['caption'] == '' and r.json()['hashtags'] == ['#Único']
    assert r.json()['titulo'] == borrador['titulo']
    r = client.post(revisiones, headers=asesor, json={'version': 2, 'accion': 'reenviar'})
    assert r.status_code == 409, r.text
    r = client.post(revisiones, headers=asesor, json={'version': 3, 'accion': 'reenviar', 'comentario': None})
    assert r.status_code == 200 and r.json()['version'] == 4, r.text
    assert r.json()['estado'] == 'pendiente_aprobacion'
    assert r.json()['permisos'] == {'editar': True, 'revisar': False, 'reenviar': False}
    r = client.post(revisiones, headers=gerente, json={'version': 4, 'accion': 'aprobar'})
    assert r.status_code == 200 and r.json()['version'] == 5, r.text
    assert r.json()['estado'] == 'aprobado'
    assert r.json()['permisos'] == {'editar': False, 'revisar': False, 'reenviar': False}

    assert client.patch(ruta, headers=propietario, json={'version': 5, 'guion': 'Otro'}).status_code == 409
    assert client.post(revisiones, headers=propietario, json={'version': 5, 'accion': 'aprobar'}).status_code == 409
    assert client.post(revisiones, headers=propietario, json={'version': 5, 'accion': 'reenviar'}).status_code == 409
    historial = client.get(revisiones, headers=auth_header(SUB_CONS))
    assert historial.status_code == 200, historial.text
    filas = historial.json()
    assert [(f['version'], f['accion'], f['comentario']) for f in filas] == [
        (5, 'aprobar', None), (4, 'reenviar', None), (2, 'requerir_cambios', 'Revisar marca'),
    ]
    assert filas[2]['creado_por_membresia_id'] == borrador['creado_por_membresia_id']
    assert len({f['creado_por_membresia_id'] for f in filas}) == 3
    for f in filas:
        assert set(f) == {'id', 'borrador_id', 'creado_por_membresia_id', 'accion', 'comentario', 'version', 'creado_en'}
        assert f['borrador_id'] == borrador['id']
        assert datetime.fromisoformat(f['creado_en']).utcoffset() == timedelta(0)
    with admin_engine.connect() as conn:
        eventos = conn.scalars(text('SELECT accion FROM auditoria_eventos WHERE objetivo_id = :id ORDER BY creado_en'),
                                {'id': borrador['id']}).all()
        actualizado = conn.scalar(text('SELECT actualizado_en FROM borradores_contenido WHERE id=:id'),
                                   {'id': borrador['id']})
    assert eventos == ['borrador.crear', 'borrador.requerir_cambios', 'borrador.editar', 'borrador.reenviar',
                       'borrador.aprobar']
    assert actualizado > inicial


def test_revision_roles_y_organizacion(client, auth_header, borrador, app_engine):
    ruta = f"{url(ORG_A)}/{borrador['id']}"
    revisiones = f'{ruta}/revisiones'
    cambio = {'version': 1, 'titulo': 'Título editado'}
    decision = {'version': 1, 'accion': 'aprobar'}
    for sub in (SUB_CONS, SUB_ASESOR_A2, SUB_NADIE, SUB_B):
        assert client.patch(ruta, headers=auth_header(sub), json=cambio).status_code == 403
        assert client.post(revisiones, headers=auth_header(sub), json=decision).status_code == 403
    for sub in (SUB_MKT, SUB_ASESOR_A):
        assert client.post(revisiones, headers=auth_header(sub), json=decision).status_code == 403
    asesor_ajeno = auth_header(SUB_ASESOR_A2)
    assert client.get(ruta, headers=asesor_ajeno).json()['permisos'] == {
        'editar': False, 'revisar': False, 'reenviar': False,
    }
    ruta_b = f"{url(ORG_B)}/{borrador['id']}"
    assert client.patch(ruta_b, headers=auth_header(SUB_B), json=cambio).status_code == 404
    assert client.post(f'{ruta_b}/revisiones', headers=auth_header(SUB_B), json=decision).status_code == 404
    assert client.get(f'{ruta_b}/revisiones', headers=auth_header(SUB_B)).status_code == 404
    assert client.get(revisiones, headers=auth_header(SUB_B)).status_code == 403

    r = client.patch(ruta, headers=auth_header(SUB_MKT), json=cambio)
    assert r.status_code == 200 and r.json()['version'] == 2, r.text
    r = client.post(revisiones, headers=auth_header(SUB_A),
                    json={'version': 2, 'accion': 'requerir_cambios', 'comentario': 'Corregir marca'})
    assert r.status_code == 200, r.text
    reenvio = {'version': 3, 'accion': 'reenviar'}
    assert client.post(revisiones, headers=asesor_ajeno, json=reenvio).status_code == 403
    assert client.post(revisiones, headers=auth_header(SUB_CONS), json=reenvio).status_code == 403
    assert client.get(revisiones, headers=asesor_ajeno).status_code == 200
    assert client.post(revisiones, headers=auth_header(SUB_MKT), json=reenvio).status_code == 200
    with app_engine.begin() as conn:
        conn.execute(text("SELECT set_config('app.organizacion_id', :org, true)"), {'org': str(ORG_B)})
        assert conn.scalar(text('SELECT count(*) FROM borrador_revisiones')) == 0
        conn.execute(text("SELECT set_config('app.organizacion_id', :org, true)"), {'org': str(ORG_A)})
        assert conn.scalar(text('SELECT count(*) FROM borrador_revisiones')) == 2
        assert conn.scalar(text("SELECT NOT has_table_privilege('borrador_revisiones', 'UPDATE,DELETE')"))


def test_validacion_revision_y_edicion(client, auth_header, borrador):
    ruta = f"{url(ORG_A)}/{borrador['id']}"
    headers = auth_header(SUB_A)
    for datos in (
        {}, {'titulo': 'Sin versión'}, {'version': 1}, {'version': 0, 'titulo': 'Título'},
        {'version': True, 'titulo': 'Título'}, {'version': '1', 'titulo': 'Título'},
        {'version': 1, 'titulo': 'X'}, {'version': 1, 'titulo': None}, {'version': 1, 'caption': None},
        {'version': 1, 'caption': 'x' * 2201}, {'version': 1, 'guion': 'x' * 10001}, {'version': 1, 'guion': None},
        {'version': 1, 'hashtags': None}, {'version': 1, 'hashtags': ['x'] * 31}, {'version': 1, 'hashtags': ['##']},
        {'version': 1, 'formato': None}, {'version': 1, 'formato': 'video'}, {'version': 1, 'estado': 'aprobado'},
    ):
        r = client.patch(ruta, headers=headers, json=datos)
        assert r.status_code == 422, (datos, r.text)
    for datos in (
        {'accion': 'aprobar'}, {'version': 0, 'accion': 'aprobar'}, {'version': 1, 'accion': 'publicar'},
        {'version': 1, 'accion': 'aprobar', 'comentario': 'x' * 2001},
        {'version': 1, 'accion': 'aprobar', 'organizacion_id': str(ORG_B)},
        {'version': 1, 'accion': 'requerir_cambios'}, {'version': 1, 'accion': 'requerir_cambios', 'comentario': ' \n '},
    ):
        r = client.post(f'{ruta}/revisiones', headers=headers, json=datos)
        assert r.status_code == 422, (datos, r.text)
    r = client.post(f'{ruta}/revisiones', headers=headers, json={'version': 1, 'accion': 'reenviar'})
    assert r.status_code == 409, r.text
    assert client.get(ruta, headers=headers).json()['version'] == 1
    assert client.get(f'{ruta}/revisiones', headers=headers).json() == []


def test_revision_concurrente_solo_aplica_una_vez(client, auth_header, borrador, app_engine, admin_engine):
    ruta = f"{url(ORG_A)}/{borrador['id']}"
    headers = auth_header(SUB_A)
    barrera = Barrier(2, timeout=10)

    def antes_del_lock(conn, cursor, statement, parameters, context, executemany):
        if 'FROM borradores_contenido' in statement and 'FOR UPDATE' in statement:
            barrera.wait()

    def revisar(datos):
        return client.post(f'{ruta}/revisiones', headers=headers, json={'version': 1, **datos})

    event.listen(app_engine, 'before_cursor_execute', antes_del_lock)
    try:
        with ThreadPoolExecutor(max_workers=2) as workers:
            resultados = list(workers.map(revisar, [
                {'accion': 'aprobar'}, {'accion': 'requerir_cambios', 'comentario': 'Revisar marca'},
            ]))
    finally:
        event.remove(app_engine, 'before_cursor_execute', antes_del_lock)
    assert sorted(r.status_code for r in resultados) == [200, 409]
    ganador = next(r.json() for r in resultados if r.status_code == 200)
    assert ganador['version'] == 2
    assert client.get(ruta, headers=headers).json() == ganador
    historial = client.get(f'{ruta}/revisiones', headers=headers).json()
    assert len(historial) == 1 and historial[0]['version'] == 2
    with admin_engine.connect() as conn:
        eventos = conn.scalars(text('SELECT accion FROM auditoria_eventos WHERE objetivo_id=:id ORDER BY creado_en'),
                                {'id': borrador['id']}).all()
    assert eventos == ['borrador.crear', f"borrador.{historial[0]['accion']}"]


def test_revision_se_revierte_si_falla_auditoria(client, auth_header, borrador, admin_engine):
    ruta = f"{url(ORG_A)}/{borrador['id']}"
    headers = auth_header(SUB_A)
    with admin_engine.begin() as conn:
        conn.exec_driver_sql(f'REVOKE INSERT ON auditoria_eventos FROM {APP_ROLE}')
    try:
        with pytest.raises(ProgrammingError, match='permission denied for table auditoria_eventos'):
            client.post(f'{ruta}/revisiones', headers=headers, json={'version': 1, 'accion': 'aprobar'})
    finally:
        with admin_engine.begin() as conn:
            conn.exec_driver_sql(f'GRANT INSERT ON auditoria_eventos TO {APP_ROLE}')

    assert client.get(ruta, headers=headers).json() == borrador
    assert client.get(f'{ruta}/revisiones', headers=headers).json() == []


def test_historial_devuelve_solo_las_ultimas_cien(client, auth_header, borrador, admin_engine):
    with admin_engine.begin() as conn:
        conn.execute(text("""
            INSERT INTO borrador_revisiones (organizacion_id, borrador_id, creado_por_membresia_id, accion, version)
            SELECT organizacion_id, id, creado_por_membresia_id, 'reenviar', n
            FROM borradores_contenido CROSS JOIN generate_series(2, 102) AS n WHERE id = :id
        """), {'id': borrador['id']})
        conn.execute(text('UPDATE borradores_contenido SET version=102 WHERE id=:id'), {'id': borrador['id']})
    r = client.get(f"{url(ORG_A)}/{borrador['id']}/revisiones", headers=auth_header(SUB_CONS))
    assert r.status_code == 200, r.text
    assert [fila['version'] for fila in r.json()] == list(range(102, 2, -1))


def test_constraints_borrador_en_postgres(borrador, admin_engine):
    tabla = BorradorContenido.__table__
    actualizar = tabla.update().where(tabla.c.id == UUID(borrador['id']))
    with admin_engine.begin() as conn:
        for campo, valor in (('canal', 'otro'), ('formato', 'video'), ('estado', 'publicado'), ('version', 0)):
            with pytest.raises(IntegrityError) as error, conn.begin_nested():
                conn.execute(actualizar.values({campo: valor}))
            assert error.value.orig.diag.constraint_name == f'borradores_contenido_{campo}_check'


def test_constraints_historial_en_postgres(borrador, admin_engine):
    insertar = BorradorRevision.__table__.insert().values(
        organizacion_id=ORG_A, borrador_id=UUID(borrador['id']),
        creado_por_membresia_id=UUID(borrador['creado_por_membresia_id']),
    )
    with admin_engine.begin() as conn:
        conn.execute(insertar.values(accion='requerir_cambios', comentario='á' * 2000, version=2))
        for constraint, cambios in (
            ('borrador_revisiones_accion_check', {'accion': 'publicar'}),
            ('borrador_revisiones_comentario_check', {'comentario': 'á' * 2001}),
            ('borrador_revisiones_comentario_check', {'accion': 'requerir_cambios', 'comentario': ' \t\n '}),
            ('borrador_revisiones_comentario_check', {'accion': 'requerir_cambios', 'comentario': None}),
            ('borrador_revisiones_version_check', {'version': 1}),
            ('uq_borrador_revisiones_org_borrador_version', {'version': 2}),
        ):
            valores = {'accion': 'aprobar', 'version': 3} | cambios
            with pytest.raises(IntegrityError) as error, conn.begin_nested():
                conn.execute(insertar.values(**valores))
            assert error.value.orig.diag.constraint_name == constraint
