import {
  ApiError, CAMPOS_BORRADOR, CAMPOS_REVISION, borradorInput, canCreateInmueble, canEditInmueble,
  canCreateBorrador, canEditMarca, orgPath, writeInput, validatePhoto, type ApiClient, type InmuebleCreate,
  type MarcaUpdate, type Organizacion, type UsuarioActual,
} from "./api";
import {
  ACCIONES_REVISION, FORMATOS_BORRADOR, type BorradorContenido, type Inmueble, type Marca,
  type MediaAsset, type RevisionBorrador,
} from "../types";

export const CARACAS = "11111111-1111-4111-8111-111111111111";
export const VALENCIA = "22222222-2222-4222-8222-222222222222";
export const DEMO_USER: UsuarioActual = {
  sub: "usuario-ab", email: "usuario-ab@demo.invalid", nombre: "Usuario AB DEMO",
  organizaciones: [
    { id: CARACAS, slug: "demo-caracas", nombre_comercial: "Inmobiliaria DEMO Caracas", rol: "gerente" },
    { id: VALENCIA, slug: "demo-valencia", nombre_comercial: "Inmobiliaria DEMO Valencia", rol: "asesor" },
  ],
};

type BorradorGuardado = Omit<BorradorContenido, "permisos">;
const membresiaDemo = (org: string) => org === CARACAS
  ? "11111111-1111-4111-8111-111111111112" : "22222222-2222-4222-8222-222222222223";

export function createMockApi(user: UsuarioActual | null = structuredClone(DEMO_USER)): ApiClient {
  const organizaciones: Organizacion[] = structuredClone(DEMO_USER.organizaciones);
  const inmuebles: Inmueble[] = organizaciones.flatMap((org, i) => [{
    id: i ? "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1" : "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
    organizacion_id: org.id, titulo: `DEMO - Apartamento ficticio en ${i ? "Valencia" : "Caracas"}`,
    tipo: "apartamento", operacion: "venta", precio: i ? "3200000.00" : "85000.00", moneda: i ? "VES" : "USD",
    zona: `${i ? "Valencia" : "Caracas"} - ubicación ficticia`, estado_ve: i ? "Carabobo" : "Miranda",
    municipio: i ? "Valencia" : "Baruta", urbanizacion: "Sector DEMO", codigo_referencia: "DEMO-001",
    m2_construidos: "88.00", habitaciones: 3, banos: 2, estado: "borrador",
    descripcion: "Solo datos ficticios para probar el frontend. No es una oferta inmobiliaria.",
  }]);
  const marcas = new Map<string, Marca>(organizaciones.map(org => [org.id, {
    organizacion_id: org.id, nombre_publico: org.nombre_comercial, logo_asset_id: null,
    color_primario: "#1B6C80", color_secundario: "#FFFFFF", whatsapp_comercial: null,
    pie_publicaciones: "Información sujeta a verificación",
  }]));
  const media = new Map<string, { asset: Omit<MediaAsset, "url_temporal">; archivo: File }[]>();
  const urls = new Map<string, string>();
  const borradores: BorradorGuardado[] = inmuebles.map((item, index) => ({
    id: index ? "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2" : "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2",
    organizacion_id: item.organizacion_id, inmueble_id: item.id, canal: "instagram",
    creado_por_membresia_id: index ? membresiaDemo(item.organizacion_id) : "11111111-1111-4111-8111-111111111113",
    titulo: index ? "DEMO · Historia del apartamento de Valencia" : "DEMO · Recorrido por el apartamento de Caracas",
    caption: "Conoce la distribución de este apartamento ficticio. Material para la demostración del CRM.",
    guion: "Abrir con un plano general de la sala. Cerrar con el plano de la terraza ficticia.",
    hashtags: ["#InmuebleFicticio", "#DemoCRM"], formato: index ? "historia" : "reel",
    estado: index ? "requiere_cambios" : "pendiente_aprobacion", version: index ? 2 : 1,
  }));
  const revisiones: RevisionBorrador[] = [{
    id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3", borrador_id: borradores[1].id,
    creado_por_membresia_id: "22222222-2222-4222-8222-222222222224",
    accion: "requerir_cambios", comentario: "Aclara que el recorrido es ilustrativo.",
    version: 2, creado_en: "2026-10-03T14:00:00Z",
  }];
  function session(signal?: AbortSignal) {
    signal?.throwIfAborted();
    if (!user) throw new ApiError(401);
    return user;
  }
  function member(org: string, signal?: AbortSignal, action?: "create" | "edit") {
    const current = session(signal);
    orgPath(org);
    const membership = current.organizaciones.find(m => m.id === org);
    if (!membership || !organizaciones.some(o => o.id === org)) throw new ApiError(403);
    if ((action === "create" && !canCreateInmueble(membership.rol)) || (action === "edit" && !canEditInmueble(membership.rol))) throw new ApiError(403);
    return membership;
  }
  function property(org: string, id: string, signal?: AbortSignal, action?: "edit") {
    member(org, signal, action);
    const item = inmuebles.find(p => p.id === id && p.organizacion_id === org);
    if (!item) throw new ApiError(404);
    return item;
  }
  function draft(org: string, id: string, signal?: AbortSignal) {
    const membership = member(org, signal);
    const item = borradores.find(value => value.organizacion_id === org && value.id === id);
    if (!item) throw new ApiError(404);
    return { item, membership };
  }
  function draftResponse(item: BorradorGuardado, membership: Organizacion): BorradorContenido {
    const canWrite = ["propietario", "gerente", "asesor", "marketing"].includes(membership.rol)
      && item.creado_por_membresia_id === membresiaDemo(membership.id);
    return structuredClone({ ...item, permisos: {
      editar: canWrite && item.estado !== "aprobado",
      revisar: ["propietario", "gerente"].includes(membership.rol) && item.estado === "pendiente_aprobacion",
      reenviar: canWrite && item.estado === "requiere_cambios",
    } });
  }
  function validate(org: string, input: InmuebleCreate, id?: string) {
    if (!input.titulo?.trim() || input.titulo.trim().length < 3 || !input.zona?.trim() || typeof input.precio !== "string" || !/^\d{1,12}(\.\d{1,2})?$/.test(input.precio) || !["USD", "VES"].includes(input.moneda)) throw new ApiError(422);
    if ([input.m2_construidos, input.m2_parcela].some(value => value != null && (typeof value !== "string" || !/^\d+(\.\d+)?$/.test(value)))) throw new ApiError(422);
    if (input.codigo_referencia && inmuebles.some(p => p.organizacion_id === org && p.id !== id && p.codigo_referencia === input.codigo_referencia)) throw new ApiError(409);
  }
  function response(org: string, asset: Omit<MediaAsset, "url_temporal">, archivo: File): MediaAsset {
    const url = URL.createObjectURL(archivo);
    urls.set(url, org);
    return { ...structuredClone(asset), url_temporal: url };
  }
  function clearOrganization(org: string) {
    for (const [url, owner] of urls) if (owner === org) { URL.revokeObjectURL(url); urls.delete(url); }
  }
  return {
    async getMe(signal) { return structuredClone(session(signal)); },
    async getOrganizaciones(signal) {
      return structuredClone(session(signal).organizaciones);
    },
    async getOrganizacion(org, signal) { return structuredClone(member(org, signal)); },
    async getInmuebles(org, filtros = {}, signal) {
      member(org, signal);
      return structuredClone(inmuebles.filter(p => p.organizacion_id === org && (!filtros.tipo || p.tipo === filtros.tipo) && (!filtros.estado || p.estado === filtros.estado)));
    },
    async createInmueble(org, input, signal) {
      member(org, signal, "create");
      writeInput(input);
      validate(org, input);
      const item: Inmueble = { ...input, id: crypto.randomUUID(), organizacion_id: org };
      inmuebles.unshift(item);
      return structuredClone(item);
    },
    async getInmueble(org, id, signal) { return structuredClone(property(org, id, signal)); },
    async updateInmueble(org, id, input, signal) {
      const item = property(org, id, signal, "edit");
      const updated = { ...item, ...writeInput(input) };
      validate(org, updated, id);
      Object.assign(item, updated);
      return structuredClone(item);
    },
    async getMarca(org, signal) {
      member(org, signal);
      return structuredClone(marcas.get(org)!);
    },
    async updateMarca(org, input: MarcaUpdate, signal) {
      const membership = member(org, signal);
      if (!canEditMarca(membership.rol)) throw new ApiError(403);
      const cambios = writeInput(input);
      const color = /^#[0-9A-Fa-f]{6}$/;
      if (("nombre_publico" in cambios && (!cambios.nombre_publico || cambios.nombre_publico.trim().length < 2))
        || ("color_primario" in cambios && !color.test(cambios.color_primario || ""))
        || ("color_secundario" in cambios && !color.test(cambios.color_secundario || ""))
        || ("pie_publicaciones" in cambios && cambios.pie_publicaciones === null)) throw new ApiError(422);
      const actualizada = { ...marcas.get(org)!, ...cambios };
      marcas.set(org, actualizada);
      return structuredClone(actualizada);
    },
    async getMedia(org, id, signal) {
      property(org, id, signal);
      clearOrganization(org);
      return (media.get(id) || []).map(({ asset, archivo }) => response(org, asset, archivo));
    },
    async uploadMedia(org, id, archivo, etiqueta, signal) {
      property(org, id, signal, "edit");
      validatePhoto(archivo);
      const asset: Omit<MediaAsset, "url_temporal"> = { id: crypto.randomUUID(), inmueble_id: id, tipo: "foto", etiqueta_estancia: etiqueta || null,
        orden: media.get(id)?.length || 0, content_type: archivo.type };
      media.set(id, [...media.get(id) || [], { asset, archivo }]);
      return response(org, asset, archivo);
    },
    async getBorradores(org, filtros, signal) {
      const membership = member(org, signal);
      property(org, filtros.inmueble_id, signal);
      return borradores.filter(item => item.organizacion_id === org && item.inmueble_id === filtros.inmueble_id
        && (!filtros.estado || item.estado === filtros.estado)).map(item => draftResponse(item, membership));
    },
    async createBorrador(org, input, signal) {
      const membership = member(org, signal);
      if (!canCreateBorrador(membership.rol)) throw new ApiError(403);
      const item = property(org, input.inmueble_id, signal);
      if (membership.rol === "asesor" && item.asignado_membresia_id !== membresiaDemo(org)) throw new ApiError(403);
      if (input.titulo.trim().length < 3 || input.titulo.length > 180 || input.caption.length > 2200 || input.hashtags.length > 30) throw new ApiError(422);
      const nuevo = { id: crypto.randomUUID(), organizacion_id: org, inmueble_id: input.inmueble_id,
        creado_por_membresia_id: membresiaDemo(org), canal: "instagram" as const, formato: input.formato,
        titulo: input.titulo, caption: input.caption, guion: input.guion, hashtags: input.hashtags,
        estado: "pendiente_aprobacion" as const, version: 1 };
      borradores.unshift(nuevo);
      return draftResponse(nuevo, membership);
    },
    async getBorrador(org, id, signal) {
      const { item, membership } = draft(org, id, signal);
      return draftResponse(item, membership);
    },
    async updateBorrador(org, id, input, signal) {
      const { item, membership } = draft(org, id, signal);
      if (!draftResponse(item, membership).permisos.editar) throw new ApiError(403);
      const { version, ...changes } = writeInput(borradorInput(input, CAMPOS_BORRADOR));
      if (version !== item.version) throw new ApiError(409);
      const updated = { ...item, ...changes };
      if (typeof updated.titulo !== "string" || updated.titulo.trim().length < 3 || updated.titulo.length > 180
        || typeof updated.caption !== "string" || updated.caption.length > 2200
        || typeof updated.guion !== "string" || updated.guion.length > 10000
        || !FORMATOS_BORRADOR.includes(updated.formato)
        || !Array.isArray(updated.hashtags) || updated.hashtags.length > 30
        || updated.hashtags.some(tag => typeof tag !== "string" || !tag.replace(/^[#\s]+/u, "") || tag.replace(/^[#\s]+/u, "").length > 60)) throw new ApiError(422);
      updated.hashtags = [...new Set(updated.hashtags.map(tag => `#${tag.trim().replace(/^#+/u, "").replaceAll(" ", "")}`))];
      Object.assign(item, updated, { version: version + 1 });
      return draftResponse(item, membership);
    },
    async getRevisiones(org, id, signal) {
      draft(org, id, signal);
      return structuredClone(revisiones.filter(item => item.borrador_id === id));
    },
    async createRevision(org, id, input, signal) {
      const { item, membership } = draft(org, id, signal);
      const { version, accion, comentario } = borradorInput(input, CAMPOS_REVISION);
      if (!ACCIONES_REVISION.includes(accion) || (comentario != null && typeof comentario !== "string")) throw new ApiError(422);
      const permisos = draftResponse(item, membership).permisos;
      if (accion === "reenviar" ? !permisos.reenviar : !permisos.revisar) throw new ApiError(403);
      if (version !== item.version) throw new ApiError(409);
      const note = comentario?.trim() || null;
      if (accion === "requerir_cambios" && !note) throw new ApiError(422);
      item.estado = accion === "aprobar" ? "aprobado" : accion === "requerir_cambios" ? "requiere_cambios" : "pendiente_aprobacion";
      item.version++;
      revisiones.unshift({
        id: crypto.randomUUID(), borrador_id: id, creado_por_membresia_id: membresiaDemo(org), accion,
        comentario: note, version: item.version, creado_en: new Date().toISOString(),
      });
      return draftResponse(item, membership);
    },
    clearOrganization,
    dispose() { for (const url of urls.keys()) URL.revokeObjectURL(url); urls.clear(); },
  };
}
