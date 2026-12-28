from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
from pathlib import Path
from threading import Barrier, Event
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event, text
from sqlalchemy.engine import make_url
from sqlalchemy.exc import DBAPIError, IntegrityError, ProgrammingError
from sqlalchemy.orm import sessionmaker

from app.auth import get_token_verifier
from app.config import Settings
from app.db import TenantSession, get_db
from app.main import create_app
from tests.datos import ORG_A, ORG_B, ORG_SUSP, SUB_A, SUB_B, SUB_CONS, SUB_SUSP

ORGS = '/api/v2/organizaciones'
ACEPTAR = '/api/v2/me/invitaciones/aceptar'
NUEVA = {'slug': 'agencia-demo-nueva', 'nombre_comercial': 'Agencia ficticia', 'moneda_preferida': 'VES'}
MIGRATIONS = Path(__file__).resolve().parents[2] / 'db' / 'migrations'


def _ddl(migracion='0008_incorporacion_demo'):
    sql = (MIGRATIONS / f'{migracion}.sql').read_text()
    return sql.split('-- Inicio DDL Alembic')[1].split('-- Fin DDL Alembic')[0]


@pytest.fixture(scope='module')
def onboarding_engine(admin_engine, pg_admin_url):
    password = uuid4().hex
    with admin_engine.begin() as conn:
        # El esquema espejo no crea rah_app; con TEST_SCHEMA_SQL se usa el rol real de 0001.
        if not conn.scalar(text("SELECT 1 FROM pg_roles WHERE rolname = 'rah_app'")):
            conn.exec_driver_sql("""
                CREATE ROLE rah_app LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
                GRANT USAGE ON SCHEMA public TO rah_app;
                GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO rah_app;
                REVOKE UPDATE, DELETE ON public.auditoria_eventos FROM rah_app;
            """)
        conn.exec_driver_sql(f"ALTER ROLE rah_app PASSWORD '{password}'")
        # Ejecuta el mismo DDL que Alembic; no suplanta la revisión 0007 ausente en este worktree.
        conn.exec_driver_sql(_ddl())
    engine = create_engine(make_url(pg_admin_url).set(username='rah_app', password=password), pool_size=4)
    try:
        yield engine
    finally:
        engine.dispose()
        with admin_engine.begin() as conn:
            # Solo filas de los tests en la BD desechable; el downgrade exige una tabla vacía.
            conn.exec_driver_sql('TRUNCATE public.invitaciones')
            conn.exec_driver_sql(_ddl('0008_incorporacion_demo_down'))


@pytest.fixture
def client_onboarding(onboarding_engine, seed, verifier):
    sesion = sessionmaker(bind=onboarding_engine, class_=TenantSession, expire_on_commit=False)

    def test_db():
        with sesion() as db:
            yield db

    app = create_app(Settings(enable_onboarding_demo=True))
    app.dependency_overrides[get_db] = test_db
    app.dependency_overrides[get_token_verifier] = lambda: verifier
    with TestClient(app) as client:
        yield client


def _auth(firmante, sub, **kwargs):
    return {'Authorization': f'Bearer {firmante.token(sub, **kwargs)}'}


def _emitir(client, firmante, sub=SUB_A, org=ORG_A, rol='consulta'):
    return client.post(f'{ORGS}/{org}/invitaciones', headers=_auth(firmante, sub), json={'rol': rol})


def test_desactivado_por_defecto(firmante):
    with TestClient(create_app(Settings(_env_file=None, enable_onboarding_demo=False))) as client:
        headers = _auth(firmante, SUB_A)
        for ruta in (ORGS, f'{ORGS}/{ORG_A}/invitaciones', ACEPTAR):
            assert client.post(ruta, json={}, headers=headers).status_code == 404
        assert client.get(ORGS, headers=headers).status_code == 404


def test_alta_atomica_solo_subject_y_auditoria(client_onboarding, firmante, admin_engine):
    client = client_onboarding
    assert client.post(ORGS, json=NUEVA).status_code == 401
    headers = _auth(firmante, 'nuevo-sub', extra={'email': f'{SUB_A}@ejemplo.invalid'})
    assert client.post(ORGS, headers=_auth(firmante, 'nuevo-sub', aud='otra-api'), json=NUEVA).status_code == 401
    assert client.post(ORGS, headers=headers, json=NUEVA | {'rol': 'gerente'}).status_code == 422
    response = client.post(ORGS, headers=headers | {'X-Organization-ID': str(ORG_B)}, json=NUEVA)
    assert response.status_code == 201, response.text
    org = response.json()
    assert org == {'id': org['id'], 'slug': NUEVA['slug'], 'nombre_comercial': NUEVA['nombre_comercial'],
                   'rol': 'propietario'}
    assert client.get('/api/v2/me/organizaciones', headers=headers).json() == [org]
    assert client.get(f'{ORGS}/{ORG_A}', headers=headers).status_code == 403
    assert client.get(ORGS, headers=headers).status_code in (404, 405)
    assert client.post(ORGS, headers=_auth(firmante, 'otra-identidad'), json=NUEVA).status_code == 409
    with admin_engine.connect() as conn:
        assert conn.scalar(text("SELECT email FROM usuarios WHERE subject = 'nuevo-sub'")).endswith('@onboarding.invalid')
        assert conn.scalar(text("SELECT count(*) FROM usuarios WHERE subject = 'otra-identidad'")) == 0
        assert conn.scalar(text("SELECT moneda_preferida FROM organizaciones WHERE id = :id"), org) == 'VES'
        assert conn.execute(text("""
            SELECT accion, usuario_sub, objetivo_id = organizacion_id, membresia_id IS NOT NULL
            FROM auditoria_eventos WHERE organizacion_id = :id
        """), org).one() == ('organizacion.crear', 'nuevo-sub', True, True)


def test_rol_solo_de_invitacion_y_aislamiento(client_onboarding, firmante, admin_engine, caplog):
    client = client_onboarding
    assert _emitir(client, firmante, sub=SUB_B).status_code == 403
    assert _emitir(client, firmante, sub=SUB_CONS).status_code == 403
    assert _emitir(client, firmante, org=uuid4()).status_code == 403
    assert _emitir(client, firmante, rol='propietario').status_code == 422
    assert _emitir(client, firmante, sub=SUB_SUSP, org=ORG_SUSP).status_code == 403
    emitida = _emitir(client, firmante, rol='marketing')
    assert emitida.status_code == 201, emitida.text
    assert emitida.headers['cache-control'] == 'no-store'
    invitacion = emitida.json()
    codigo = invitacion['codigo']
    headers = _auth(firmante, 'persona-invitada')
    assert client.post(ACEPTAR, json={'codigo': codigo}).status_code == 401
    invalida = client.post(ACEPTAR, headers=headers, json={'codigo': codigo, 'rol': 'gerente'})
    assert invalida.status_code == 422
    assert codigo not in invalida.text
    aceptada = client.post(ACEPTAR, headers=headers | {'X-Organization-ID': str(ORG_B)}, json={'codigo': codigo})
    assert aceptada.status_code == 200, aceptada.text
    assert (aceptada.json()['id'], aceptada.json()['rol']) == (str(ORG_A), 'marketing')
    assert client.get(f'{ORGS}/{ORG_B}', headers=headers).status_code == 403
    usada = client.post(ACEPTAR, headers=headers, json={'codigo': codigo})
    desconocida = client.post(ACEPTAR, headers=headers, json={'codigo': 'x' * 43})
    assert (usada.status_code, usada.json()) == (desconocida.status_code, desconocida.json())
    assert usada.status_code == 404
    assert codigo not in caplog.text
    with admin_engine.connect() as conn:
        digest, consumida, plazo = conn.execute(text("""
            SELECT codigo_digest, consumida_en IS NOT NULL, expira_en - creada_en
            FROM invitaciones WHERE id = :id
        """), invitacion).one()
        assert digest == sha256(codigo.encode()).digest()
        assert consumida and plazo.total_seconds() == 86400
        eventos = conn.execute(text("""
            SELECT accion, usuario_sub, detalle FROM auditoria_eventos
            WHERE organizacion_id = :org AND objetivo_id = :id ORDER BY creado_en
        """), {'org': ORG_A, 'id': invitacion['id']}).all()
        assert eventos == [('invitacion.emitir', SUB_A, {}), ('invitacion.aceptar', 'persona-invitada', {})]


def test_vencida_y_membresia_existente_no_se_reactiva(client_onboarding, firmante, admin_engine):
    client = client_onboarding
    headers = _auth(firmante, SUB_CONS)
    activa = _emitir(client, firmante, rol='gerente').json()
    assert client.post(ACEPTAR, headers=headers, json={'codigo': activa['codigo']}).status_code == 409
    with admin_engine.begin() as conn:
        conn.execute(text("""
            UPDATE membresias SET estatus = 'inactiva'
            WHERE organizacion_id = :org AND usuario_id = (SELECT id FROM usuarios WHERE subject = :sub)
        """), {'org': ORG_A, 'sub': SUB_CONS})
    assert client.post(ACEPTAR, headers=headers, json={'codigo': activa['codigo']}).status_code == 409
    with admin_engine.connect() as conn:
        assert conn.execute(text("""
            SELECT rol, estatus FROM membresias
            WHERE organizacion_id = :org AND usuario_id = (SELECT id FROM usuarios WHERE subject = :sub)
        """), {'org': ORG_A, 'sub': SUB_CONS}).one() == ('consulta', 'inactiva')
    assert client.post(ACEPTAR, headers=_auth(firmante, 'otra-persona'),
                       json={'codigo': activa['codigo']}).status_code == 200

    vencida = _emitir(client, firmante, sub=SUB_B, org=ORG_B).json()
    with admin_engine.begin() as conn:
        conn.execute(text("""
            UPDATE invitaciones SET creada_en = now() - interval '25 hours', expira_en = now() - interval '1 hour'
            WHERE id = :id
        """), vencida)
    respuesta = client.post(ACEPTAR, headers=headers, json={'codigo': vencida['codigo']})
    assert (respuesta.status_code, respuesta.json()) == (404, {'detail': 'Invitación no disponible'})


def test_consumo_concurrente_en_conexiones_distintas(client_onboarding, firmante, admin_engine):
    client = client_onboarding
    invitacion = _emitir(client, firmante, sub=SUB_B, org=ORG_B, rol='asesor').json()
    barrera = Barrier(2, timeout=5)

    def aceptar(sub):
        headers = _auth(firmante, sub)
        barrera.wait()
        return client.post(ACEPTAR, headers=headers, json={'codigo': invitacion['codigo']})

    with ThreadPoolExecutor(max_workers=2) as executor:
        resultados = list(executor.map(aceptar, ('concurrente-a', 'concurrente-b')))
    assert sorted(r.status_code for r in resultados) == [200, 404]
    confirmada = next(r.json() for r in resultados if r.status_code == 200)
    assert (confirmada['id'], confirmada['rol']) == (str(ORG_B), 'asesor')
    with admin_engine.connect() as conn:
        assert conn.scalar(text("""
            SELECT count(*) FROM membresias m JOIN usuarios u ON u.id = m.usuario_id
            WHERE m.organizacion_id = :org AND u.subject IN ('concurrente-a', 'concurrente-b')
        """), {'org': ORG_B}) == 1
        assert conn.scalar(text("""
            SELECT count(*) FROM auditoria_eventos WHERE objetivo_id = :id AND accion = 'invitacion.aceptar'
        """), invitacion) == 1


@pytest.mark.parametrize('cambiar, restaurar', [
    ("""UPDATE membresias SET rol = 'gerente' WHERE id = :emisor""",
     """UPDATE membresias SET rol = 'propietario' WHERE id = :emisor"""),
    ("""UPDATE usuarios SET estado = 'bloqueado' WHERE subject = :sub""",
     """UPDATE usuarios SET estado = 'activo' WHERE subject = :sub"""),
    ("""UPDATE organizaciones SET estatus = 'suspendida' WHERE id = :org""",
     """UPDATE organizaciones SET estatus = 'activa' WHERE id = :org"""),
])
def test_canje_revalida_elegibilidad_del_emisor(client_onboarding, firmante, admin_engine, cambiar, restaurar):
    client = client_onboarding
    invitacion = _emitir(client, firmante).json()
    with admin_engine.begin() as conn:
        emisor = conn.scalar(text('SELECT emitida_por_membresia_id FROM invitaciones WHERE id = :id'), invitacion)
        params = {'org': ORG_A, 'emisor': emisor, 'sub': SUB_A}
        conn.execute(text(cambiar), params)

    invitado = 'sin-membresia-emisor-inelegible'
    headers = _auth(firmante, invitado, extra={'email': f'{SUB_A}@ejemplo.invalid'})
    respuesta = client.post(ACEPTAR, headers=headers, json={'codigo': invitacion['codigo']})
    desconocida = client.post(ACEPTAR, headers=headers, json={'codigo': 'x' * 43})
    assert (respuesta.status_code, respuesta.json()) == (desconocida.status_code, desconocida.json())
    assert respuesta.status_code == 404
    with admin_engine.begin() as conn:
        assert conn.scalar(text('SELECT consumida_en IS NULL FROM invitaciones WHERE id = :id'), invitacion)
        assert conn.scalar(text('SELECT count(*) FROM usuarios WHERE subject = :sub'), {'sub': invitado}) == 0
        assert conn.scalar(text("""
            SELECT count(*) FROM auditoria_eventos WHERE objetivo_id = :id AND accion = 'invitacion.aceptar'
        """), invitacion) == 0
        conn.execute(text(restaurar), params)

    # El rechazo no consume: la elegibilidad es al canje y vuelve si se restaura dentro del plazo.
    assert client.post(ACEPTAR, headers=headers, json={'codigo': invitacion['codigo']}).status_code == 200


def test_canje_espera_revocacion_concurrente(onboarding_engine, client_onboarding, firmante, admin_engine):
    client = client_onboarding
    invitacion = _emitir(client, firmante).json()
    intento_bloqueo = Event()

    def observar_bloqueo(conn, cursor, statement, parameters, context, executemany):
        if 'FOR SHARE OF m, u, o' in statement:
            intento_bloqueo.set()

    def aceptar():
        return client.post(ACEPTAR, headers=_auth(firmante, 'invitado-tras-revocacion'),
                           json={'codigo': invitacion['codigo']})

    event.listen(onboarding_engine, 'before_cursor_execute', observar_bloqueo)
    try:
        with ThreadPoolExecutor(max_workers=1) as executor:
            with admin_engine.begin() as conn:
                conn.execute(text("""
                    UPDATE membresias SET estatus = 'inactiva'
                    WHERE id = (SELECT emitida_por_membresia_id FROM invitaciones WHERE id = :id)
                """), invitacion)
                resultado = executor.submit(aceptar)
                assert intento_bloqueo.wait(timeout=5)
                with pytest.raises(TimeoutError):
                    resultado.result(timeout=0.2)
            respuesta = resultado.result(timeout=5)
    finally:
        event.remove(onboarding_engine, 'before_cursor_execute', observar_bloqueo)
    assert (respuesta.status_code, respuesta.json()) == (404, {'detail': 'Invitación no disponible'})
    with admin_engine.connect() as conn:
        assert conn.scalar(text('SELECT consumida_en IS NULL FROM invitaciones WHERE id = :id'), invitacion)


def test_downgrade_no_borra_invitaciones_vigentes(client_onboarding, firmante, admin_engine):
    invitacion = _emitir(client_onboarding, firmante).json()
    with pytest.raises(DBAPIError, match='se conservarán todas las filas'), admin_engine.begin() as conn:
        conn.exec_driver_sql(_ddl('0008_incorporacion_demo_down'))
    with admin_engine.connect() as conn:
        assert conn.scalar(text('SELECT consumida_en IS NULL FROM invitaciones WHERE id = :id'), invitacion)
    respuesta = client_onboarding.post(ACEPTAR, headers=_auth(firmante, 'despues-del-downgrade'),
                                       json={'codigo': invitacion['codigo']})
    assert respuesta.status_code == 200


def test_permisos_sql_rls_y_contexto(onboarding_engine, client_onboarding, firmante, admin_engine):
    respuesta = _emitir(client_onboarding, firmante)
    digest = sha256(respuesta.json()['codigo'].encode()).digest()
    with pytest.raises(ProgrammingError), onboarding_engine.begin() as conn:
        conn.execute(text('SELECT codigo_digest FROM invitaciones'))
    with onboarding_engine.begin() as conn:
        assert conn.execute(text('SELECT * FROM public.onboarding_consumir_invitacion(:digest)'),
                            {'digest': digest}).all() == []
    with admin_engine.connect() as conn:
        propietaria_b = conn.scalar(text("""
            SELECT id FROM membresias WHERE organizacion_id = :org AND rol = 'propietario'
        """), {'org': ORG_B})
    insercion_cruzada = text("""
        INSERT INTO invitaciones (organizacion_id, id, emitida_por_membresia_id, rol,
                                  codigo_digest, creada_en, expira_en)
        VALUES (:org, :id, :membresia, 'consulta', :digest, now(), now() + interval '24 hours')
    """)
    datos = {'org': ORG_A, 'id': uuid4(), 'membresia': propietaria_b, 'digest': bytes(32)}
    with pytest.raises(ProgrammingError, match='row-level security'), onboarding_engine.begin() as conn:
        conn.execute(text("SELECT set_config('app.organizacion_id', :org, true), set_config('app.usuario_sub', :sub, true)"),
                     {'org': str(ORG_A), 'sub': SUB_A})
        conn.execute(insercion_cruzada, datos)
    with pytest.raises(IntegrityError) as error, admin_engine.begin() as conn:
        conn.execute(insercion_cruzada, datos)
    assert error.value.orig.sqlstate == '23503'
    with admin_engine.connect() as conn:
        assert conn.execute(text("""
            SELECT r.rolsuper, r.rolbypassrls, r.rolcanlogin,
                   c.relforcerowsecurity, c.relrowsecurity,
                   pg_has_role('rah_app', r.oid, 'MEMBER'),
                   has_function_privilege('public', p.oid, 'EXECUTE'),
                   has_column_privilege(r.oid, c.oid, 'emitida_por_membresia_id', 'SELECT'),
                   has_table_privilege(r.oid, 'public.membresias', 'SELECT'),
                   has_table_privilege(r.oid, 'public.usuarios', 'SELECT'),
                   has_table_privilege(r.oid, 'public.organizaciones', 'SELECT')
            FROM pg_proc p JOIN pg_roles r ON r.oid = p.proowner
            JOIN pg_class c ON c.oid = 'public.invitaciones'::regclass
            WHERE p.oid = 'public.onboarding_consumir_invitacion(bytea)'::regprocedure
        """)).one() == (False, False, False, True, True, False, False, True, False, False, False)


def test_cors_del_backend_solo_origen_configurado(client_onboarding):
    headers = {'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'Content-Type'}
    permitida = client_onboarding.options(ACEPTAR, headers=headers | {'Origin': 'http://localhost:3000'})
    assert permitida.status_code == 200
    assert permitida.headers['access-control-allow-origin'] == 'http://localhost:3000'
    rechazada = client_onboarding.options(ACEPTAR, headers=headers | {'Origin': 'https://otro.invalid'})
    assert rechazada.status_code == 400
    assert 'access-control-allow-origin' not in rechazada.headers
