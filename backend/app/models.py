"""Modelos SQLAlchemy.

Alineados con la migración del DBA ``db/migrations/0001_sprint02_multiagencia.sql`` (rama
sprint02-db, commit 7994e89) y con ``db/design/ESQUEMA_OBJETIVO.md``. Estos modelos NO crean
tablas en runtime: el esquema lo gestiona Alembic en ``db/``.
"""
from datetime import datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import (
    DateTime, ForeignKey, ForeignKeyConstraint, Index, Integer, Numeric, SmallInteger, String, Text,
    UniqueConstraint, func, text,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID as PGUUID
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

# Valores de los CHECK de la migración 0001.
ROLES = ('propietario', 'gerente', 'asesor', 'marketing', 'consulta')
ESTATUS_ORGANIZACION = ('activa', 'suspendida', 'inactiva')
ESTATUS_MEMBRESIA = ('activa', 'inactiva', 'invitado')
ESTADO_USUARIO = ('activo', 'inactivo', 'bloqueado')


class Base(DeclarativeBase):
    pass


class Organizacion(Base):
    __tablename__ = 'organizaciones'

    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, server_default=func.gen_random_uuid())
    slug: Mapped[str] = mapped_column(String(80), unique=True)
    nombre_comercial: Mapped[str] = mapped_column(String(160))
    estatus: Mapped[str] = mapped_column(String(20), default='activa', server_default=text("'activa'"))
    moneda_preferida: Mapped[str] = mapped_column(String(3), default='USD', server_default=text("'USD'"))
    creado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    actualizado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Usuario(Base):
    """Identidad global (sin datos de agencias). ``subject`` = claim ``sub`` del token OIDC."""

    __tablename__ = 'usuarios'

    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, server_default=func.gen_random_uuid())
    proveedor_auth: Mapped[str] = mapped_column(String(40), default='keycloak', server_default=text("'keycloak'"))
    subject: Mapped[str] = mapped_column(String(120), unique=True)
    email: Mapped[str] = mapped_column(String(160), unique=True)
    nombre_completo: Mapped[str | None] = mapped_column(String(160))
    estado: Mapped[str] = mapped_column(String(20), default='activo', server_default=text("'activo'"))
    creado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    actualizado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Membresia(Base):
    """Un usuario global puede tener varias membresías, una por organización."""

    __tablename__ = 'membresias'
    __table_args__ = (
        UniqueConstraint('organizacion_id', 'usuario_id', name='uq_membresias_org_usuario'),
        # Destino de la FK compuesta de inmuebles.asignado_membresia_id (migración 0005).
        UniqueConstraint('organizacion_id', 'id', name='uq_membresias_org_id'),
    )

    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, server_default=func.gen_random_uuid())
    organizacion_id: Mapped[UUID] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey('organizaciones.id', ondelete='CASCADE')
    )
    usuario_id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), ForeignKey('usuarios.id', ondelete='CASCADE'))
    rol: Mapped[str] = mapped_column(String(30))
    estatus: Mapped[str] = mapped_column(String(20), default='activa', server_default=text("'activa'"))
    creado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class MarcaOrganizacion(Base):
    """Identidad visual de la agencia (migración 0003). Una fila por organización."""

    __tablename__ = 'marca_organizacion'

    organizacion_id: Mapped[UUID] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey('organizaciones.id', ondelete='CASCADE'), primary_key=True
    )
    nombre_publico: Mapped[str] = mapped_column(String(160))
    # Sin FK todavía: no existe tabla de assets; el logo autorizado se enlazará al crearla.
    logo_asset_id: Mapped[UUID | None] = mapped_column(PGUUID(as_uuid=True))
    color_primario: Mapped[str] = mapped_column(String(7), default='#1B6C80', server_default=text("'#1B6C80'"))
    color_secundario: Mapped[str] = mapped_column(String(7), default='#FFFFFF', server_default=text("'#FFFFFF'"))
    whatsapp_comercial: Mapped[str | None] = mapped_column(String(30))
    pie_publicaciones: Mapped[str] = mapped_column(
        String(200), default='Información sujeta a verificación',
        server_default=text("'Información sujeta a verificación'"),
    )
    creado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    actualizado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class AuditoriaEvento(Base):
    """Auditoría persistente (migración 0004). Solo identificadores, sin datos personales."""

    __tablename__ = 'auditoria_eventos'
    __table_args__ = (Index('idx_auditoria_org_creado', 'organizacion_id', 'creado_en'),)

    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, server_default=func.gen_random_uuid())
    organizacion_id: Mapped[UUID] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey('organizaciones.id', ondelete='CASCADE')
    )
    usuario_sub: Mapped[str] = mapped_column(String(120))
    membresia_id: Mapped[UUID | None] = mapped_column(PGUUID(as_uuid=True))
    accion: Mapped[str] = mapped_column(String(60))
    objetivo_id: Mapped[UUID | None] = mapped_column(PGUUID(as_uuid=True))
    detalle: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict, server_default=text("'{}'::jsonb"))
    creado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Inmueble(Base):
    __tablename__ = 'inmuebles'
    __table_args__ = (
        # Destino de las FK compuestas (organizacion_id, inmueble_id).
        UniqueConstraint('organizacion_id', 'id', name='uq_inmuebles_org_id'),
        # Referencia única POR organización, no global.
        Index(
            'idx_inmuebles_org_codigo_referencia', 'organizacion_id', 'codigo_referencia', unique=True,
            postgresql_where=text('codigo_referencia IS NOT NULL'),
        ),
        # La membresía asignada tiene que ser de la misma organización (migración 0005).
        ForeignKeyConstraint(
            ['organizacion_id', 'asignado_membresia_id'], ['membresias.organizacion_id', 'membresias.id'],
            name='fk_inmuebles_asignado_org',
        ),
    )

    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, server_default=func.gen_random_uuid())
    organizacion_id: Mapped[UUID] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey('organizaciones.id', ondelete='CASCADE')
    )
    titulo: Mapped[str] = mapped_column(String(180))
    tipo: Mapped[str] = mapped_column(String(24))
    operacion: Mapped[str] = mapped_column(String(12))
    precio: Mapped[Decimal] = mapped_column(Numeric(14, 2))
    moneda: Mapped[str] = mapped_column(String(3), default='USD')
    direccion: Mapped[str | None] = mapped_column(String(250))
    zona: Mapped[str] = mapped_column(String(120))
    estado_ve: Mapped[str | None] = mapped_column(String(100))
    municipio: Mapped[str | None] = mapped_column(String(100))
    parroquia: Mapped[str | None] = mapped_column(String(100))
    urbanizacion: Mapped[str | None] = mapped_column(String(120))
    codigo_referencia: Mapped[str | None] = mapped_column(String(80))
    m2_construidos: Mapped[Decimal | None] = mapped_column(Numeric(10, 2))
    m2_parcela: Mapped[Decimal | None] = mapped_column(Numeric(10, 2))
    habitaciones: Mapped[int | None] = mapped_column(SmallInteger)
    banos: Mapped[int | None] = mapped_column(SmallInteger)
    extras: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict)
    descripcion: Mapped[str] = mapped_column(Text, default='')
    estado: Mapped[str] = mapped_column(String(20), default='borrador')
    # Asesor dueño de la cartera (migración 0005); null = sin asignar.
    asignado_membresia_id: Mapped[UUID | None] = mapped_column(PGUUID(as_uuid=True))
    creado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    actualizado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class InmuebleMedia(Base):
    __tablename__ = 'inmueble_media'
    __table_args__ = (
        # Impide enlazar una foto a un inmueble de otra organización.
        ForeignKeyConstraint(
            ['organizacion_id', 'inmueble_id'], ['inmuebles.organizacion_id', 'inmuebles.id'],
            ondelete='CASCADE', name='fk_media_inmueble_org',
        ),
    )

    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, server_default=func.gen_random_uuid())
    organizacion_id: Mapped[UUID] = mapped_column(
        PGUUID(as_uuid=True)
    )
    inmueble_id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True))
    object_key: Mapped[str] = mapped_column(Text, unique=True)
    tipo: Mapped[str] = mapped_column(String(24), default='foto')
    etiqueta_estancia: Mapped[str | None] = mapped_column(String(60))
    orden: Mapped[int] = mapped_column(Integer, default=0)
    content_type: Mapped[str] = mapped_column(String(80))
    creado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


# Valores del CHECK de la migración 0006. En esta fase solo existe el estado inicial:
# nada se aprueba, programa ni publica desde el MCP ni desde la API.
ESTADO_BORRADOR = ('pendiente_aprobacion',)
CANAL_BORRADOR = ('instagram',)
FORMATO_BORRADOR = ('reel', 'carrusel', 'historia', 'post')


class BorradorContenido(Base):
    """Borrador de contenido de marketing ligado a un inmueble (migración 0006).

    Nace siempre en ``pendiente_aprobacion``; la aprobación humana y cualquier
    publicación quedan fuera de esta fase (contrato: exportación manual).
    """

    __tablename__ = 'borradores_contenido'
    __table_args__ = (
        UniqueConstraint('organizacion_id', 'id', name='uq_borradores_org_id'),
        ForeignKeyConstraint(
            ['organizacion_id', 'inmueble_id'], ['inmuebles.organizacion_id', 'inmuebles.id'],
            ondelete='CASCADE', name='fk_borradores_inmueble_org',
        ),
        ForeignKeyConstraint(
            ['organizacion_id', 'creado_por_membresia_id'], ['membresias.organizacion_id', 'membresias.id'],
            name='fk_borradores_creado_por_org',
        ),
        Index('idx_borradores_org_estado', 'organizacion_id', 'estado', 'creado_en'),
    )

    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, server_default=func.gen_random_uuid())
    organizacion_id: Mapped[UUID] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey('organizaciones.id', ondelete='CASCADE')
    )
    inmueble_id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True))
    creado_por_membresia_id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True))
    canal: Mapped[str] = mapped_column(String(24), default='instagram', server_default=text("'instagram'"))
    formato: Mapped[str] = mapped_column(String(24), default='reel', server_default=text("'reel'"))
    titulo: Mapped[str] = mapped_column(String(180))
    caption: Mapped[str] = mapped_column(Text, default='', server_default=text("''"))
    guion: Mapped[str] = mapped_column(Text, default='', server_default=text("''"))
    hashtags: Mapped[list[str]] = mapped_column(JSONB, default=list, server_default=text("'[]'::jsonb"))
    estado: Mapped[str] = mapped_column(
        String(30), default='pendiente_aprobacion', server_default=text("'pendiente_aprobacion'")
    )
    creado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    actualizado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
