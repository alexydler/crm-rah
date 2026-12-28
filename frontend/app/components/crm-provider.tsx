"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { ApiError, createRealApi, USE_MOCKS, type ApiClient, type Organizacion, type UsuarioActual } from "../lib/api";
import { createMockApi } from "../lib/mock-api";
import { ENABLE_ONBOARDING_DEMO } from "../lib/onboarding";
import { ErrorScreen } from "./error-screen";
import { MesaIcon } from "./mesa-icon";

interface CrmContext {
  api: ApiClient;
  usuario: UsuarioActual;
  organizaciones: Organizacion[];
  organizacion: Organizacion;
  selectOrganizacion(id: string): void;
  reportError(error: unknown): void;
}
const Context = createContext<CrmContext | null>(null);
export function useCrm() {
  const value = useContext(Context);
  if (!value) throw new Error("La pantalla requiere una sesión y una organización");
  return value;
}
export function CrmProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [api] = useState(() => USE_MOCKS ? createMockApi() : createRealApi());
  const [identity, setIdentity] = useState<{ usuario: UsuarioActual; organizaciones: Organizacion[] } | null>(null);
  const [selected, setSelected] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  const [validating, setValidating] = useState(true);
  // Estas páginas gestionan su propio acceso; incluye el 404 de incorporación deshabilitada.
  const sinContexto = pathname === "/login" || pathname === "/bienvenida" || pathname === "/incorporacion";
  const mostrarIncorporacion = ENABLE_ONBOARDING_DEMO && !USE_MOCKS;

  function reportError(cause: unknown) {
    if (cause instanceof ApiError && cause.status === 401) {
      setIdentity(null);
      setSelected("");
      try { if (identity) sessionStorage.removeItem(`crm:organizacion:${USE_MOCKS ? "mock" : "real"}:${identity.usuario.sub}`); } catch {}
      router.replace("/login?motivo=sesion");
    }
  }
  useEffect(() => {
    if (sinContexto) return;
    const controller = new AbortController();
    setValidating(true);
    setError(null);
    Promise.all([api.getMe(controller.signal), api.getOrganizaciones(controller.signal)]).then(([usuario, items]) => {
      if (controller.signal.aborted) return;
      const organizaciones = usuario.organizaciones.filter(org => items.some(item => item.id === org.id));
      if (!organizaciones.length) throw new ApiError(403);
      const key = `crm:organizacion:${USE_MOCKS ? "mock" : "real"}:${usuario.sub}`;
      let saved = "";
      try { saved = sessionStorage.getItem(key) || ""; } catch {}
      const org = organizaciones.find(o => o.id === saved) || organizaciones[0];
      try { sessionStorage.setItem(key, org.id); } catch {}
      setSelected(org.id);
      setIdentity({ usuario, organizaciones });
    }).catch(cause => {
      if (controller.signal.aborted) return;
      setError(cause);
      if (cause instanceof ApiError && [401, 403].includes(cause.status)) { setIdentity(null); setSelected(""); }
      if (cause instanceof ApiError && cause.status === 401) router.replace("/login?motivo=sesion");
    }).finally(() => { if (!controller.signal.aborted) setValidating(false); });
    return () => controller.abort();
  }, [api, sinContexto, attempt, router]);
  useEffect(() => {
    const refresh = () => setAttempt(v => v + 1);
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, []);
  useEffect(() => () => api.dispose(), [api]);

  if (sinContexto) return <>{children}</>;
  if (mostrarIncorporacion && error instanceof ApiError && error.status === 403) return (
    <main className="wrap main">
      <ErrorScreen error={error} />
      <p><Link href="/incorporacion" className="button primary">Crear agencia o aceptar invitación</Link></p>
    </main>
  );
  if (error) return <main className="wrap main"><ErrorScreen error={error} retry={() => setAttempt(v => v + 1)} /></main>;
  if (!identity) return <main className="wrap main"><p role="status">Comprobando sesión y membresías…</p></main>;
  const org = identity.organizaciones.find(item => item.id === selected);
  if (!org) return <main className="wrap main"><ErrorScreen error={new ApiError(403)} /></main>;
  const context: CrmContext = {
    api, ...identity, organizacion: org, reportError,
    selectOrganizacion(id) {
      if (!identity.organizaciones.some(o => o.id === id)) return;
      api.clearOrganization(selected);
      try { sessionStorage.setItem(`crm:organizacion:${USE_MOCKS ? "mock" : "real"}:${identity.usuario.sub}`, id); } catch {}
      setSelected(id);
      router.replace("/");
    },
  };
  // Remontar todo el ámbito descarta fichas, formularios y peticiones de la otra agencia.
  return <Context.Provider value={context}>
    {validating && <p className="wrap" role="status">Comprobando sesión y membresías…</p>}
    <div hidden={validating} inert={validating}><OrganizationFrame key={`${identity.usuario.sub}:${org.id}:${org.rol}`}>{children}</OrganizationFrame></div>
  </Context.Provider>;
}

function OrganizationFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { api, organizacion, organizaciones, selectOrganizacion, reportError } = useCrm();
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setReady(false); setError(null);
    api.getOrganizacion(organizacion.id, controller.signal).then(() => {
      if (!controller.signal.aborted) setReady(true);
    }).catch(cause => { if (!controller.signal.aborted) { setError(cause); reportError(cause); } });
    return () => { controller.abort(); api.clearOrganization(organizacion.id); };
  }, [api, organizacion.id, attempt]);
  return <div className="mesa-app">
    <a href="#mesa-contenido" className="mesa-skip">Ir al contenido</a>
    <aside className="mesa-rail">
      <Link href="/" className="mesa-brand"><span><MesaIcon name="home" /></span> Mi mesa inmobiliaria</Link>
      <nav className="mesa-nav" aria-label="Secciones">
        <Link href="/" aria-current={pathname === "/" || pathname.startsWith("/inmuebles/") ? "page" : undefined}><MesaIcon name="home" /> Inmuebles</Link>
        <Link href="/publicaciones" aria-current={pathname === "/publicaciones" ? "page" : undefined}><MesaIcon name="draft" /> Publicaciones</Link>
        <Link href="/marca" aria-current={pathname === "/marca" ? "page" : undefined}><MesaIcon name="palette" /> Marca</Link>
        {ENABLE_ONBOARDING_DEMO && !USE_MOCKS && <Link href="/incorporacion"><MesaIcon name="people" /> Incorporación</Link>}
      </nav>
      <Link className="mesa-rail-pie" href="/bienvenida">Ver presentación <MesaIcon name="arrow" /></Link>
    </aside>
    <header className="mesa-top">
      <div className="mesa-agencia">
        {organizaciones.length > 1 ? <label className="field">Inmobiliaria<select value={organizacion.id} onChange={e => selectOrganizacion(e.target.value)}>{organizaciones.map(org => <option key={org.id} value={org.id}>{org.nombre_comercial}</option>)}</select></label>
          : <><span>Inmobiliaria</span><strong>{organizacion.nombre_comercial}</strong></>}
      </div>
      <details className="mesa-cuenta">
        <summary><MesaIcon name="more" /> Cuenta</summary>
        <div className="mesa-cuenta-menu">
          <p aria-label={`Rol en esta inmobiliaria: ${organizacion.rol}`}>Rol: <strong>{organizacion.rol}</strong></p>
          <p>{USE_MOCKS ? "Sesión simulada" : "Sesión local"}</p>
          <Link href="/bienvenida" className="mesa-link">Ver presentación</Link>
          {!USE_MOCKS && <form action="/auth/logout" method="post"><button className="button" type="submit">Cerrar sesión local</button></form>}
        </div>
      </details>
    </header>
    <main className="mesa-main" id="mesa-contenido" tabIndex={-1}>
      {error ? <ErrorScreen error={error} retry={() => setAttempt(v => v + 1)} /> : !ready ? <p role="status">Cargando inmobiliaria…</p> : children}
    </main>
    <footer className="mesa-footer">DEMO local · Datos ficticios · Sin afiliación oficial a Rent-A-House</footer>
  </div>;
}
