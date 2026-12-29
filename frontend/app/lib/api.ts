import {
  ACCIONES_REVISION, ESTADOS_BORRADOR, FORMATOS_BORRADOR,
  type AccionRevision, type BorradorContenido, type Estado, type EstadoBorrador, type Inmueble,
  type Marca, type MediaAsset, type RevisionBorrador, type Tipo,
} from "../types";

export const USE_MOCKS = process.env.NEXT_PUBLIC_USE_MOCKS !== "false";
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const ROLES = ["propietario", "gerente", "asesor", "marketing", "consulta"] as const;
export type Rol = typeof ROLES[number];
export interface Organizacion { id: string; slug: string; nombre_comercial: string; rol: Rol }
export interface UsuarioActual { sub: string; email: string | null; nombre: string | null; organizaciones: Organizacion[] }
export const canCreateInmueble = (rol: Rol) => ["propietario", "gerente", "asesor"].includes(rol);
export const canEditInmueble = (rol: Rol) => ["propietario", "gerente"].includes(rol);
export const canEditMarca = (rol: Rol) => rol === "propietario";
export type MarcaUpdate = Partial<Omit<Marca, "organizacion_id">>;
export type InmuebleCreate = Omit<Inmueble, "id" | "organizacion_id">;
export type InmuebleUpdate = Partial<InmuebleCreate>;
export interface Filtros { tipo?: Tipo; estado?: Estado }
export interface FiltrosBorrador { inmueble_id: string; estado?: EstadoBorrador }
export type BorradorUpdate = { version: number } & Partial<Pick<BorradorContenido, "titulo" | "caption" | "guion" | "hashtags" | "formato">>;
export interface RevisionCreate { version: number; accion: AccionRevision; comentario?: string | null }
export interface BorradorCreate { inmueble_id: string; canal: "instagram"; formato: "post"; titulo: string; caption: string; guion: string; hashtags: string[] }
export const canCreateBorrador = (rol: Rol) => ["propietario", "gerente", "asesor", "marketing"].includes(rol);
export interface ApiClient {
  getMe(signal?: AbortSignal): Promise<UsuarioActual>;
  getOrganizaciones(signal?: AbortSignal): Promise<Organizacion[]>;
  getOrganizacion(org: string, signal?: AbortSignal): Promise<Organizacion>;
  getInmuebles(org: string, filtros?: Filtros, signal?: AbortSignal): Promise<Inmueble[]>;
  createInmueble(org: string, input: InmuebleCreate, signal?: AbortSignal): Promise<Inmueble>;
  getInmueble(org: string, id: string, signal?: AbortSignal): Promise<Inmueble>;
  updateInmueble(org: string, id: string, input: InmuebleUpdate, signal?: AbortSignal): Promise<Inmueble>;
  getMarca(org: string, signal?: AbortSignal): Promise<Marca>;
  updateMarca(org: string, input: MarcaUpdate, signal?: AbortSignal): Promise<Marca>;
  getMedia(org: string, id: string, signal?: AbortSignal): Promise<MediaAsset[]>;
  uploadMedia(org: string, id: string, archivo: File, etiqueta?: string, signal?: AbortSignal): Promise<MediaAsset>;
  getBorradores(org: string, filtros: FiltrosBorrador, signal?: AbortSignal): Promise<BorradorContenido[]>;
  createBorrador(org: string, input: BorradorCreate, signal?: AbortSignal): Promise<BorradorContenido>;
  getBorrador(org: string, id: string, signal?: AbortSignal): Promise<BorradorContenido>;
  updateBorrador(org: string, id: string, input: BorradorUpdate, signal?: AbortSignal): Promise<BorradorContenido>;
  getRevisiones(org: string, id: string, signal?: AbortSignal): Promise<RevisionBorrador[]>;
  createRevision(org: string, id: string, input: RevisionCreate, signal?: AbortSignal): Promise<BorradorContenido>;
  clearOrganization(org: string): void;
  dispose(): void;
}

export class ApiError extends Error {
  constructor(public readonly status: number) {
    const messages: Record<number, string> = {
      0: "No se pudo conectar. Revisa la conexión e inténtalo de nuevo.",
      401: "Tu sesión terminó. Inicia sesión de nuevo.",
      403: "No tienes permiso para realizar esta acción en esta inmobiliaria.",
      404: "El recurso no existe o no está disponible en esta inmobiliaria.",
      409: "La referencia interna ya existe en esta inmobiliaria.",
      413: "La fotografía supera el máximo de 12 MiB.",
      415: "Solo se admiten fotografías JPG, PNG o WEBP.",
      422: "Revisa los campos: hay datos incompletos o no válidos.",
      502: "La respuesta de la API no coincide con el contrato esperado.",
      503: "El proveedor de identidad no está disponible. Tu sesión no se ha cerrado. Inténtalo de nuevo.",
    };
    super(messages[status] || "No se pudo completar la operación. Inténtalo de nuevo.");
    this.name = "ApiError";
  }
}

export function orgPath(org: string): string {
  if (!UUID.test(org)) throw new ApiError(404);
  return `/api/v2/organizaciones/${org}`;
}
export function inmueblePath(org: string, id: string): string {
  if (!UUID.test(id)) throw new ApiError(404);
  return `${orgPath(org)}/inmuebles/${id}`;
}
function borradorPath(org: string, id: string): string {
  if (!UUID.test(id)) throw new ApiError(404);
  return `${orgPath(org)}/borradores-contenido/${id}`;
}
function borrador(item: BorradorContenido, org: string, scope: { id?: string; inmueble_id?: string; estado?: EstadoBorrador }): BorradorContenido {
  if (item?.organizacion_id !== org || (scope.id && item.id !== scope.id)
    || (scope.inmueble_id && item.inmueble_id !== scope.inmueble_id)) throw new ApiError(404);
  if (![item.id, item.inmueble_id, item.creado_por_membresia_id].every(id => typeof id === "string" && UUID.test(id))
    || item.canal !== "instagram" || !FORMATOS_BORRADOR.includes(item.formato)
    || !ESTADOS_BORRADOR.includes(item.estado) || (scope.estado && item.estado !== scope.estado)
    || !Number.isSafeInteger(item.version) || item.version < 1
    || ![item.titulo, item.caption, item.guion].every(text => typeof text === "string")
    || !Array.isArray(item.hashtags) || item.hashtags.some(tag => typeof tag !== "string")
    || !item.permisos || ![item.permisos.editar, item.permisos.revisar, item.permisos.reenviar].every(flag => typeof flag === "boolean")) throw new ApiError(502);
  return item;
}
function revision(item: RevisionBorrador, id: string): RevisionBorrador {
  if (item?.borrador_id !== id) throw new ApiError(404);
  if (![item.id, item.creado_por_membresia_id].every(value => typeof value === "string" && UUID.test(value))
    || !ACCIONES_REVISION.includes(item.accion) || !Number.isSafeInteger(item.version) || item.version < 2
    || (item.comentario !== null && typeof item.comentario !== "string")
    || typeof item.creado_en !== "string" || !Number.isFinite(Date.parse(item.creado_en))) throw new ApiError(502);
  return item;
}
export function borradorInput<T extends BorradorUpdate | RevisionCreate>(input: T, fields: readonly string[]): T {
  if (!Number.isSafeInteger(input.version) || input.version < 1
    || Object.keys(input).some(key => key !== "version" && !fields.includes(key))) throw new ApiError(422);
  return input;
}
export const CAMPOS_BORRADOR = ["titulo", "caption", "guion", "hashtags", "formato"] as const;
export const CAMPOS_REVISION = ["accion", "comentario"] as const;
export function writeInput<T extends object>(input: T): T {
  if (["id", "organizacion_id", "creado_por"].some(key => key in input)) throw new ApiError(422);
  const nonNullable = ["titulo", "tipo", "operacion", "precio", "moneda", "zona", "extras", "descripcion", "estado"];
  if (Object.entries(input).some(([key, value]) => nonNullable.includes(key) && value === null)) throw new ApiError(422);
  return Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined)) as T;
}
export function validatePhoto(file: File): void {
  if (file.size > 12 * 1024 * 1024) throw new ApiError(413);
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw new ApiError(415);
}

export function allowedV2Path(path: string, method: string): boolean {
  if (method === "GET" && ["/api/v2/me", "/api/v2/me/organizaciones"].includes(path)) return true;
  const parts = path.split("/");
  if (parts.slice(0, 4).join("/") !== "/api/v2/organizaciones" || !UUID.test(parts[4] || "")) return false;
  if (parts.length === 5) return method === "GET";
  if (parts.length === 6 && parts[5] === "marca") return ["GET", "PATCH"].includes(method);
  if (parts[5] === "borradores-contenido") {
    if (parts.length === 6) return ["GET", "POST"].includes(method);
    if (!UUID.test(parts[6] || "")) return false;
    if (parts.length === 7) return ["GET", "PATCH"].includes(method);
    return parts.length === 8 && parts[7] === "revisiones" && ["GET", "POST"].includes(method);
  }
  if (parts[5] !== "inmuebles") return false;
  if (parts.length === 6) return ["GET", "POST"].includes(method);
  if (!UUID.test(parts[6] || "")) return false;
  if (parts.length === 7) return ["GET", "PATCH"].includes(method);
  return parts.length === 8 && parts[7] === "media" && ["GET", "POST"].includes(method);
}

export function createRealApi(transport: typeof fetch = fetch): ApiClient {
  async function request<T>(path: string, signal?: AbortSignal, init?: RequestInit): Promise<T> {
    let response: Response;
    try {
      response = await transport(path, { ...init, signal, cache: "no-store", credentials: "same-origin" });
    } catch (error) {
      if (signal?.aborted) throw error;
      throw new ApiError(0);
    }
    if (!response.ok) throw new ApiError(response.status);
    try { return await response.json() as T; } catch { throw new ApiError(502); }
  }
  const body = (method: string, input: object): RequestInit => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(writeInput(input)) });
  function organization(item: Organizacion): Organizacion {
    if (!item || !UUID.test(item.id) || typeof item.slug !== "string" || typeof item.nombre_comercial !== "string" || !ROLES.includes(item.rol)) throw new ApiError(502);
    return item;
  }
  function property(item: Inmueble, org: string, id?: string): Inmueble {
    if (item?.organizacion_id !== org || (id && item.id !== id)) throw new ApiError(404);
    if (!UUID.test(item.id) || typeof item.precio !== "string" || !["USD", "VES"].includes(item.moneda) || [item.m2_construidos, item.m2_parcela].some(value => value != null && typeof value !== "string")) throw new ApiError(502);
    return item;
  }
  function marca(item: Marca, org: string): Marca {
    if (item?.organizacion_id !== org) throw new ApiError(404);
    const color = /^#[0-9A-Fa-f]{6}$/;
    if (typeof item.nombre_publico !== "string" || !color.test(item.color_primario) || !color.test(item.color_secundario)
      || (item.logo_asset_id !== null && !UUID.test(item.logo_asset_id))
      || (item.whatsapp_comercial !== null && typeof item.whatsapp_comercial !== "string")
      || typeof item.pie_publicaciones !== "string") throw new ApiError(502);
    return item;
  }
  function asset(item: MediaAsset, id: string): MediaAsset {
    if (item?.inmueble_id !== id) throw new ApiError(404);
    return item;
  }
  return {
    async getMe(signal) {
      const me = await request<UsuarioActual>("/api/v2/me", signal);
      if (!me || typeof me.sub !== "string" || !me.sub || (me.email !== null && typeof me.email !== "string") || (me.nombre !== null && typeof me.nombre !== "string") || !Array.isArray(me.organizaciones)) throw new ApiError(502);
      me.organizaciones.forEach(organization);
      return me;
    },
    async getOrganizaciones(signal) {
      const orgs = await request<Organizacion[]>("/api/v2/me/organizaciones", signal);
      if (!Array.isArray(orgs)) throw new ApiError(502);
      return orgs.map(organization);
    },
    async getOrganizacion(org, signal) {
      const item = await request<Organizacion>(orgPath(org), signal);
      if (item?.id !== org) throw new ApiError(404);
      return organization(item);
    },
    async getInmuebles(org, filtros = {}, signal) {
      const query = new URLSearchParams();
      if (filtros.tipo) query.set("tipo", filtros.tipo);
      if (filtros.estado) query.set("estado", filtros.estado);
      const items = await request<Inmueble[]>(`${orgPath(org)}/inmuebles${query.size ? `?${query}` : ""}`, signal);
      if (!Array.isArray(items)) throw new ApiError(502);
      return items.map(item => property(item, org));
    },
    createInmueble: async (org, input, signal) => property(await request(`${orgPath(org)}/inmuebles`, signal, body("POST", input)), org),
    getInmueble: async (org, id, signal) => property(await request(inmueblePath(org, id), signal), org, id),
    updateInmueble: async (org, id, input, signal) => property(await request(inmueblePath(org, id), signal, body("PATCH", input)), org, id),
    async getMarca(org, signal) {
      return marca(await request(`${orgPath(org)}/marca`, signal), org);
    },
    async updateMarca(org, input, signal) {
      return marca(await request(`${orgPath(org)}/marca`, signal, body("PATCH", input)), org);
    },
    async getMedia(org, id, signal) {
      const items = await request<MediaAsset[]>(`${inmueblePath(org, id)}/media`, signal);
      if (!Array.isArray(items)) throw new ApiError(502);
      return items.map(item => asset(item, id));
    },
    async uploadMedia(org, id, archivo, etiqueta, signal) {
      validatePhoto(archivo);
      const form = new FormData();
      form.append("archivo", archivo);
      if (etiqueta) form.append("etiqueta_estancia", etiqueta);
      return asset(await request(`${inmueblePath(org, id)}/media`, signal, { method: "POST", body: form }), id);
    },
    async getBorradores(org, filtros, signal) {
      if (!UUID.test(filtros.inmueble_id)) throw new ApiError(404);
      const query = new URLSearchParams({ inmueble_id: filtros.inmueble_id });
      if (filtros.estado) query.set("estado", filtros.estado);
      const items = await request<BorradorContenido[]>(`${orgPath(org)}/borradores-contenido?${query}`, signal);
      if (!Array.isArray(items)) throw new ApiError(502);
      return items.map(item => borrador(item, org, filtros));
    },
    createBorrador: async (org, input, signal) =>
      borrador(await request(`${orgPath(org)}/borradores-contenido`, signal, body("POST", input)), org, { inmueble_id: input.inmueble_id }),
    getBorrador: async (org, id, signal) => borrador(await request(borradorPath(org, id), signal), org, { id }),
    updateBorrador: async (org, id, input, signal) =>
      borrador(await request(borradorPath(org, id), signal, body("PATCH", borradorInput(input, CAMPOS_BORRADOR))), org, { id }),
    async getRevisiones(org, id, signal) {
      const items = await request<RevisionBorrador[]>(`${borradorPath(org, id)}/revisiones`, signal);
      if (!Array.isArray(items)) throw new ApiError(502);
      return items.map(item => revision(item, id));
    },
    createRevision: async (org, id, input, signal) =>
      borrador(await request(`${borradorPath(org, id)}/revisiones`, signal, body("POST", borradorInput(input, CAMPOS_REVISION))), org, { id }),
    clearOrganization() {},
    dispose() {},
  };
}
