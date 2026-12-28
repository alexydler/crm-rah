export type Tipo = "apartamento" | "casa" | "quinta" | "townhouse" | "local" | "oficina" | "galpon" | "terreno";
export type Operacion = "venta" | "alquiler";
export type Estado = "borrador" | "disponible" | "reservado" | "cerrado";
export type Moneda = "USD" | "VES";
export interface Inmueble {
  id: string;
  organizacion_id: string;
  titulo: string;
  tipo: Tipo;
  operacion: Operacion;
  precio: string;
  moneda: Moneda;
  direccion?: string | null;
  zona: string;
  estado_ve?: string | null;
  municipio?: string | null;
  parroquia?: string | null;
  urbanizacion?: string | null;
  codigo_referencia?: string | null;
  m2_construidos?: string | null;
  m2_parcela?: string | null;
  habitaciones?: number | null;
  banos?: number | null;
  extras?: Record<string, unknown>;
  descripcion?: string;
  estado: Estado;
  asignado_membresia_id?: string | null;
}
export interface Marca {
  organizacion_id: string;
  nombre_publico: string;
  logo_asset_id: string | null;
  color_primario: string;
  color_secundario: string;
  whatsapp_comercial: string | null;
  pie_publicaciones: string;
}
export interface MediaAsset {
  id: string;
  inmueble_id: string;
  tipo: string;
  etiqueta_estancia: string | null;
  orden: number;
  content_type: string;
  url_temporal: string;
}

export const ESTADOS_BORRADOR = ["pendiente_aprobacion", "requiere_cambios", "aprobado"] as const;
export const FORMATOS_BORRADOR = ["reel", "carrusel", "historia", "post"] as const;
export const ACCIONES_REVISION = ["aprobar", "requerir_cambios", "reenviar"] as const;
export type EstadoBorrador = typeof ESTADOS_BORRADOR[number];
export type FormatoBorrador = typeof FORMATOS_BORRADOR[number];
export type AccionRevision = typeof ACCIONES_REVISION[number];

export interface BorradorContenido {
  id: string;
  organizacion_id: string;
  inmueble_id: string;
  creado_por_membresia_id: string;
  canal: "instagram";
  formato: FormatoBorrador;
  titulo: string;
  caption: string;
  guion: string;
  hashtags: string[];
  estado: EstadoBorrador;
  version: number;
  permisos: { editar: boolean; revisar: boolean; reenviar: boolean };
}

export interface RevisionBorrador {
  id: string;
  borrador_id: string;
  creado_por_membresia_id: string;
  accion: AccionRevision;
  comentario: string | null;
  version: number;
  creado_en: string;
}

export function formatMoney(value: string, currency: string): string {
  if (currency === "USD") return `USD ${new Intl.NumberFormat("es-VE", { maximumFractionDigits: 2 }).format(Number(value))}`;
  if (currency === "VES") return `VES ${new Intl.NumberFormat("es-VE", { maximumFractionDigits: 2 }).format(Number(value))}`;
  return `${currency} ${new Intl.NumberFormat("es-VE").format(Number(value))}`;
}
