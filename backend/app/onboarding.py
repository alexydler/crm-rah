"""Alta e invitaciones para el CRM DEMO local."""
from datetime import datetime, timedelta
from hashlib import sha256
from re import fullmatch
from secrets import token_urlsafe
from typing import Annotated, Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.routing import APIRoute
from pydantic import BaseModel, ConfigDict, StringConstraints
from sqlalchemy import text
from sqlalchemy.engine import RowMapping
from sqlalchemy.orm import Session

from .auth import Usuario, get_current_user
from .db import bind_tenant, get_db
from .schemas import OrganizacionOut
from .tenancy import GESTIONAR_MIEMBROS, Contexto, requiere

RolInvitable = Literal['gerente', 'asesor', 'marketing', 'consulta']


class RutaSinEco(APIRoute):
    def get_route_handler(self):
        handler = super().get_route_handler()

        async def validar(request: Request) -> Response:
            try:
                return await handler(request)
            except RequestValidationError:
                # Los errores de FastAPI pueden incluir `input` del body, incluso en campos extra.
                raise HTTPException(422, 'Datos de incorporación inválidos') from None

        return validar


router = APIRouter(prefix='/api/v2', tags=['incorporación DEMO'], route_class=RutaSinEco)


class DatosOrganizacion(BaseModel):
    model_config = ConfigDict(extra='forbid')

    slug: Annotated[str, StringConstraints(
        min_length=1, max_length=80, pattern=r'^[a-z0-9]+(-[a-z0-9]+)*$',
    )]
    nombre_comercial: Annotated[str, StringConstraints(
        strip_whitespace=True, min_length=1, max_length=160, pattern=r'^[^\x00]+$',
    )]
    moneda_preferida: Literal['USD', 'VES'] = 'USD'


class DatosInvitacion(BaseModel):
    model_config = ConfigDict(extra='forbid')

    rol: RolInvitable


class CodigoInvitacion(BaseModel):
    model_config = ConfigDict(extra='forbid')

    codigo: Annotated[str, StringConstraints(min_length=1, max_length=128)]


class InvitacionOut(BaseModel):
    id: UUID
    codigo: str
    rol: RolInvitable
    expira_en: datetime


def sujeto_onboarding(usuario: Usuario = Depends(get_current_user)) -> str:
    if not 1 <= len(usuario.sub) <= 120 or '\x00' in usuario.sub:
        raise HTTPException(403, 'Identidad no disponible para esta operación')
    return usuario.sub


def _usuario_activo(db: Session, sub: str) -> UUID:
    # El esquema legado exige email no nulo. Guardamos un identificador local .invalid
    # y no guardamos ni consultamos el email de OIDC. El subject es la única clave de identidad.
    nuevo_id = uuid4()
    db.execute(text("""
        INSERT INTO public.usuarios (id, subject, email)
        VALUES (:id, :sub, :placeholder)
        ON CONFLICT DO NOTHING
    """), {'id': nuevo_id, 'sub': sub, 'placeholder': f'{nuevo_id}@onboarding.invalid'})
    usuario_id = db.scalar(text("""
        SELECT id FROM public.usuarios
        WHERE subject = :sub AND estado = 'activo'
        FOR SHARE
    """), {'sub': sub})
    if usuario_id is None:
        raise HTTPException(403, 'Identidad no disponible para esta operación')
    return usuario_id


def _agregar_membresia(db: Session, org_id: UUID, usuario_id: UUID, rol: str) -> UUID:
    membresia_id = db.scalar(text("""
        INSERT INTO public.membresias (organizacion_id, usuario_id, rol, estatus)
        VALUES (:org, :usuario, :rol, 'activa')
        ON CONFLICT (organizacion_id, usuario_id) DO NOTHING
        RETURNING id
    """), {'org': org_id, 'usuario': usuario_id, 'rol': rol})
    if membresia_id is None:
        raise HTTPException(409, 'Ya existe una membresía en esta agencia')
    return membresia_id


def _auditar(db: Session, org_id: UUID, sub: str, membresia_id: UUID, accion: str, objetivo: UUID) -> None:
    db.execute(text("""
        INSERT INTO public.auditoria_eventos (organizacion_id, usuario_sub, membresia_id, accion, objetivo_id)
        VALUES (:org, :sub, :membresia, :accion, :objetivo)
    """), {'org': org_id, 'sub': sub, 'membresia': membresia_id, 'accion': accion, 'objetivo': objetivo})


def _agencia_con_emisor_elegible(db: Session, org_id: UUID, membresia_id: UUID, *,
                                sub_emisor: str | None = None) -> RowMapping | None:
    # Emisión: vincula la membresía con el subject de la sesión. Canje: la FK compuesta
    # identifica al emisor desde la invitación; el subject de la sesión es del destinatario.
    # Los tres bloqueos mantienen la elegibilidad hasta el fin de la transacción.
    return db.execute(text("""
        SELECT o.slug, o.nombre_comercial
        FROM public.membresias AS m
        JOIN public.usuarios AS u ON u.id = m.usuario_id
        JOIN public.organizaciones AS o ON o.id = m.organizacion_id
        WHERE m.organizacion_id = :org AND m.id = :membresia
          AND u.subject = COALESCE(:sub_emisor, u.subject)
          AND m.rol = 'propietario' AND m.estatus = 'activa' AND u.estado = 'activo' AND o.estatus = 'activa'
        FOR SHARE OF m, u, o
    """), {'org': org_id, 'membresia': membresia_id, 'sub_emisor': sub_emisor}).mappings().one_or_none()


@router.post('/organizaciones', response_model=OrganizacionOut, status_code=201)
def crear_organizacion(datos: DatosOrganizacion, sub: str = Depends(sujeto_onboarding),
                       db: Session = Depends(get_db)):
    org_id = uuid4()
    with db.begin():
        # Únicamente sobre el UUID nuevo generado por el servidor: la org aún no existe.
        bind_tenant(db, org_id, sub)
        usuario_id = _usuario_activo(db, sub)
        creada = db.scalar(text("""
            INSERT INTO public.organizaciones (id, slug, nombre_comercial, moneda_preferida)
            VALUES (:id, :slug, :nombre_comercial, :moneda_preferida)
            ON CONFLICT (slug) DO NOTHING
            RETURNING id
        """), {'id': org_id, **datos.model_dump()})
        if creada is None:
            raise HTTPException(409, 'El identificador de agencia ya está en uso')
        membresia = _agregar_membresia(db, org_id, usuario_id, 'propietario')
        _auditar(db, org_id, sub, membresia, 'organizacion.crear', org_id)
    return OrganizacionOut(id=org_id, slug=datos.slug, nombre_comercial=datos.nombre_comercial, rol='propietario')


@router.post('/organizaciones/{org_id}/invitaciones', response_model=InvitacionOut, status_code=201)
def emitir_invitacion(datos: DatosInvitacion, response: Response,
                      ctx: Contexto = Depends(requiere(GESTIONAR_MIEMBROS)), db: Session = Depends(get_db)):
    if _agencia_con_emisor_elegible(db, ctx.organizacion_id, ctx.membresia_id, sub_emisor=ctx.usuario.sub) is None:
        raise HTTPException(403, 'Sin membresía propietaria activa en esta organización')

    codigo = token_urlsafe(32)
    invitacion_id = uuid4()
    ahora = db.scalar(text('SELECT pg_catalog.clock_timestamp()'))
    expira = ahora + timedelta(hours=24)
    db.execute(text("""
        INSERT INTO public.invitaciones (organizacion_id, id, emitida_por_membresia_id, rol,
                                         codigo_digest, creada_en, expira_en)
        VALUES (:org, :id, :membresia, :rol, :digest, :ahora, :expira)
    """), {'org': ctx.organizacion_id, 'id': invitacion_id, 'membresia': ctx.membresia_id,
           'rol': datos.rol, 'digest': sha256(codigo.encode()).digest(), 'ahora': ahora, 'expira': expira})
    _auditar(db, ctx.organizacion_id, ctx.usuario.sub, ctx.membresia_id, 'invitacion.emitir', invitacion_id)
    db.commit()
    response.headers['Cache-Control'] = 'no-store'
    return InvitacionOut(id=invitacion_id, codigo=codigo, rol=datos.rol, expira_en=expira)


@router.post('/me/invitaciones/aceptar', response_model=OrganizacionOut)
def aceptar_invitacion(datos: CodigoInvitacion, sub: str = Depends(sujeto_onboarding),
                       db: Session = Depends(get_db)):
    if fullmatch(r'[A-Za-z0-9_-]{43}', datos.codigo) is None:
        raise HTTPException(404, 'Invitación no disponible')
    with db.begin():
        bind_tenant(db, None, sub)
        invitacion = db.execute(text("""
            SELECT * FROM public.onboarding_consumir_invitacion(:digest)
        """), {'digest': sha256(datos.codigo.encode()).digest()}).mappings().one_or_none()
        if invitacion is None:
            raise HTTPException(404, 'Invitación no disponible')

        # El tenant viene exclusivamente del código reclamado. Un 404/409 revierte el reclamo.
        org_id = invitacion['organizacion_id']
        bind_tenant(db, org_id, sub)
        org = _agencia_con_emisor_elegible(db, org_id, invitacion['emitida_por_membresia_id'])
        if org is None:
            raise HTTPException(404, 'Invitación no disponible')
        usuario_id = _usuario_activo(db, sub)
        rol = invitacion['rol']
        membresia = _agregar_membresia(db, org_id, usuario_id, rol)
        _auditar(db, org_id, sub, membresia, 'invitacion.aceptar', invitacion['id'])
    return OrganizacionOut(id=org_id, rol=rol, **org)
