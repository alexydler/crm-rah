import type { Organizacion } from "./api";

export const ENABLE_ONBOARDING_DEMO = process.env.NEXT_PUBLIC_ENABLE_ONBOARDING_DEMO === "true";

const UUID = "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}";
const INVITACIONES = new RegExp(`^/api/v2/organizaciones/${UUID}/invitaciones$`);

export function allowedOnboardingPath(path: string, method: string): boolean {
  if (method !== "POST") return false;
  // La comparación de coincidencia completa también rechaza un salto de línea final.
  return path === "/api/v2/organizaciones"
    || path === "/api/v2/me/invitaciones/aceptar"
    || INVITACIONES.exec(path)?.[0] === path;
}

export const ROLES_INVITABLES = ["gerente", "asesor", "marketing", "consulta"] as const;
type RolInvitable = typeof ROLES_INVITABLES[number];

interface InvitacionEmitida {
  id: string;
  codigo: string;
  rol: RolInvitable;
  expira_en: string;
}

export class OnboardingError extends Error {
  constructor(readonly status: number) {
    super("No se pudo completar la incorporación");
  }
}

async function request<T>(path: string, options: RequestInit): Promise<T> {
  const response = await fetch(path, { ...options, credentials: "same-origin", cache: "no-store" });
  if (!response.ok) throw new OnboardingError(response.status);
  return response.json() as Promise<T>;
}

function post<T>(path: string, datos: object) {
  return request<T>(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(datos),
  });
}

export const onboarding = {
  organizaciones(signal: AbortSignal) {
    return request<Organizacion[]>("/api/v2/me/organizaciones", { signal });
  },
  crear(datos: { slug: string; nombre_comercial: string; moneda_preferida: string }) {
    return post<Organizacion>("/api/v2/organizaciones", datos);
  },
  emitir(orgId: string, rol: string) {
    return post<InvitacionEmitida>(`/api/v2/organizaciones/${encodeURIComponent(orgId)}/invitaciones`, { rol });
  },
  aceptar(codigo: string) {
    return post<Organizacion>("/api/v2/me/invitaciones/aceptar", { codigo });
  },
};
