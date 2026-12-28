from datetime import datetime, timezone
from decimal import Decimal
from typing import Annotated, Any, ClassVar, Literal, Self
from uuid import UUID

from pydantic import (
    AfterValidator, BaseModel, ConfigDict, Field, StringConstraints, field_validator, model_validator, with_config,
)
from typing_extensions import Required, TypedDict


Tipo = Literal['apartamento', 'casa', 'quinta', 'townhouse', 'local', 'oficina', 'galpon', 'terreno']
Operacion = Literal['venta', 'alquiler']
Estado = Literal['borrador', 'disponible', 'reservado', 'cerrado']


class InmuebleCreate(BaseModel):
    titulo: str = Field(min_length=3, max_length=180)
    tipo: Tipo
    operacion: Operacion
    precio: Decimal = Field(ge=0, max_digits=14, decimal_places=2)
    moneda: str = Field(default='USD', min_length=3, max_length=3)
    direccion: str | None = Field(default=None, max_length=250)
    zona: str = Field(min_length=2, max_length=120)
    estado_ve: str | None = Field(default=None, max_length=100)
    municipio: str | None = Field(default=None, max_length=100)
    parroquia: str | None = Field(default=None, max_length=100)
    urbanizacion: str | None = Field(default=None, max_length=120)
    codigo_referencia: str | None = Field(default=None, max_length=80)
    m2_construidos: Decimal | None = Field(default=None, ge=0)
    m2_parcela: Decimal | None = Field(default=None, ge=0)
    habitaciones: int | None = Field(default=None, ge=0, le=100)
    banos: int | None = Field(default=None, ge=0, le=100)
    extras: dict[str, Any] = Field(default_factory=dict)
    descripcion: str = Field(default='', max_length=10000)
    estado: Estado = 'borrador'

    @field_validator('moneda')
    @classmethod
    def normalize_currency(cls, value: str) -> str:
        if not value.isalpha():
            raise ValueError('La moneda debe tener tres letras ISO 4217')
        value = value.upper()
        if value not in ('USD', 'VES'):
            raise ValueError('Solo USD o VES en la primera versión para Venezuela')
        return value


class InmuebleOut(InmuebleCreate):
    id: UUID
    model_config = ConfigDict(from_attributes=True)


class MediaOut(BaseModel):
    id: UUID
    inmueble_id: UUID
    tipo: str
    etiqueta_estancia: str | None
    orden: int
    content_type: str
    url_temporal: str


# ---------------------------------------------------------------------------------------------
# API v2 (multiorganización). Ver docs/CONTRATO_API_V2_PROPUESTO.md.
# `id`, `organizacion_id` y `creado_por` los asigna el servidor: el cliente no puede enviarlos
# (extra='forbid' → 422) para que un intento de fijar la organización sea visible y no se ignore.
# ---------------------------------------------------------------------------------------------

Rol = Literal['propietario', 'gerente', 'asesor', 'marketing', 'consulta']


class InmuebleCreateV2(InmuebleCreate):
    model_config = ConfigDict(extra='forbid')

    # Membresía del asesor dueño de la cartera; debe ser de la misma organización.
    # Si crea un asesor y no lo envía, se le asigna a sí mismo.
    asignado_membresia_id: UUID | None = None


class InmueblePatchV2(BaseModel):
    """Campos editables; todos opcionales. Los campos requeridos en creación no aceptan null."""

    model_config = ConfigDict(extra='forbid')

    titulo: str | None = Field(default=None, min_length=3, max_length=180)
    tipo: Tipo | None = None
    operacion: Operacion | None = None
    precio: Decimal | None = Field(default=None, ge=0, max_digits=14, decimal_places=2)
    moneda: str | None = Field(default=None, min_length=3, max_length=3)
    direccion: str | None = Field(default=None, max_length=250)
    zona: str | None = Field(default=None, min_length=2, max_length=120)
    estado_ve: str | None = Field(default=None, max_length=100)
    municipio: str | None = Field(default=None, max_length=100)
    parroquia: str | None = Field(default=None, max_length=100)
    urbanizacion: str | None = Field(default=None, max_length=120)
    codigo_referencia: str | None = Field(default=None, max_length=80)
    m2_construidos: Decimal | None = Field(default=None, ge=0)
    m2_parcela: Decimal | None = Field(default=None, ge=0)
    habitaciones: int | None = Field(default=None, ge=0, le=100)
    banos: int | None = Field(default=None, ge=0, le=100)
    extras: dict[str, Any] | None = None
    descripcion: str | None = Field(default=None, max_length=10000)
    estado: Estado | None = None
    asignado_membresia_id: UUID | None = None

    NO_NULL: ClassVar[tuple[str, ...]] = ('titulo', 'tipo', 'operacion', 'precio', 'moneda', 'zona', 'extras', 'descripcion', 'estado')

    @field_validator('moneda')
    @classmethod
    def normalize_currency(cls, value: str | None) -> str | None:
        return None if value is None else InmuebleCreate.normalize_currency(value)

    def cambios(self) -> dict[str, Any]:
        data = self.model_dump(exclude_unset=True)
        nulos = [k for k in self.NO_NULL if k in data and data[k] is None]
        if nulos:
            raise ValueError(f'No se admite null en: {", ".join(nulos)}')
        return data


class InmuebleOutV2(InmuebleOut):
    organizacion_id: UUID
    asignado_membresia_id: UUID | None = None


class OrganizacionOut(BaseModel):
    id: UUID
    slug: str
    nombre_comercial: str
    rol: Rol


class MeOut(BaseModel):
    sub: str
    email: str | None = None
    nombre: str | None = None
    organizaciones: list[OrganizacionOut]


class MarcaOut(BaseModel):
    organizacion_id: UUID
    nombre_publico: str
    logo_asset_id: UUID | None
    color_primario: str
    color_secundario: str
    whatsapp_comercial: str | None
    pie_publicaciones: str
    model_config = ConfigDict(from_attributes=True)


class MarcaPatch(BaseModel):
    """Campos editables de la marca; todos opcionales. Solo propietario (ver tenancy)."""

    model_config = ConfigDict(extra='forbid')

    nombre_publico: str | None = Field(default=None, min_length=2, max_length=160)
    logo_asset_id: UUID | None = None
    color_primario: str | None = Field(default=None, pattern=r'^#[0-9A-Fa-f]{6}$')
    color_secundario: str | None = Field(default=None, pattern=r'^#[0-9A-Fa-f]{6}$')
    whatsapp_comercial: str | None = Field(default=None, max_length=30)
    pie_publicaciones: str | None = Field(default=None, max_length=200)

    NO_NULL: ClassVar[tuple[str, ...]] = ('nombre_publico', 'color_primario', 'color_secundario', 'pie_publicaciones')

    def cambios(self) -> dict[str, Any]:
        data = self.model_dump(exclude_unset=True)
        nulos = [k for k in self.NO_NULL if k in data and data[k] is None]
        if nulos:
            raise ValueError(f'No se admite null en: {", ".join(nulos)}')
        return data


# ---------------------------------------------------------------------------------------------
# Borradores de contenido y revisión interna.
# El cliente no puede fijar `id`, `organizacion_id`, `creado_por_membresia_id` ni `estado`:
# todo borrador nace en `pendiente_aprobacion` y nada se publica en esta fase.
# ---------------------------------------------------------------------------------------------

CanalBorrador = Literal['instagram']
FormatoBorrador = Literal['reel', 'carrusel', 'historia', 'post']
EstadoBorrador = Literal['pendiente_aprobacion', 'requiere_cambios', 'aprobado']
AccionRevisionBorrador = Literal['aprobar', 'requerir_cambios', 'reenviar']
VersionBorrador = Annotated[int, Field(strict=True, gt=0)]
TituloBorrador = Annotated[str, Field(min_length=3, max_length=180)]
CaptionBorrador = Annotated[str, Field(max_length=2200)]
GuionBorrador = Annotated[str, Field(max_length=10000)]


def _normalizar_hashtags(valores: list[str]) -> list[str]:
    salida: list[str] = []
    for valor in valores:
        limpio = valor.strip().lstrip('#').replace(' ', '')
        if not limpio:
            raise ValueError('Hashtag vacío')
        if len(limpio) > 60:
            raise ValueError('Hashtag demasiado largo (máx. 60)')
        etiqueta = f'#{limpio}'
        if etiqueta not in salida:
            salida.append(etiqueta)
    return salida


HashtagsBorrador = Annotated[list[str], Field(max_length=30), AfterValidator(_normalizar_hashtags)]


class BorradorContenidoCreate(BaseModel):
    model_config = ConfigDict(extra='forbid')

    inmueble_id: UUID
    canal: CanalBorrador = 'instagram'
    formato: FormatoBorrador = 'reel'
    titulo: TituloBorrador
    caption: CaptionBorrador = ''
    guion: GuionBorrador = ''
    hashtags: HashtagsBorrador = Field(default_factory=list)


@with_config(ConfigDict(extra='forbid', json_schema_extra={'minProperties': 2}))
class _CamposBorradorPatch(TypedDict, total=False):
    version: Required[VersionBorrador]
    titulo: TituloBorrador
    caption: CaptionBorrador
    guion: GuionBorrador
    hashtags: HashtagsBorrador
    formato: FormatoBorrador


def _exigir_cambios(datos: _CamposBorradorPatch) -> _CamposBorradorPatch:
    if len(datos) == 1:
        raise ValueError('Envíe al menos un campo para editar')
    return datos


BorradorContenidoPatch = Annotated[_CamposBorradorPatch, AfterValidator(_exigir_cambios)]


class BorradorPermisos(BaseModel):
    editar: bool
    revisar: bool
    reenviar: bool


class BorradorContenidoOut(BaseModel):
    id: UUID
    organizacion_id: UUID
    inmueble_id: UUID
    creado_por_membresia_id: UUID
    canal: CanalBorrador
    formato: FormatoBorrador
    titulo: str
    caption: str
    guion: str
    hashtags: list[str]
    estado: EstadoBorrador
    version: VersionBorrador
    permisos: BorradorPermisos
    model_config = ConfigDict(from_attributes=True)


class BorradorRevisionCreate(BaseModel):
    model_config = ConfigDict(extra='forbid')

    version: VersionBorrador
    accion: AccionRevisionBorrador
    comentario: Annotated[str, StringConstraints(strip_whitespace=True, max_length=2000)] | None = None

    @model_validator(mode='after')
    def exigir_motivo(self) -> Self:
        if self.accion == 'requerir_cambios' and not self.comentario:
            raise ValueError('Indique el motivo para requerir cambios')
        return self


class BorradorRevisionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    borrador_id: UUID
    creado_por_membresia_id: UUID
    accion: AccionRevisionBorrador
    comentario: str | None
    version: VersionBorrador
    creado_en: datetime

    @field_validator('creado_en')
    @classmethod
    def en_utc(cls, valor: datetime) -> datetime:
        return valor.astimezone(timezone.utc)
