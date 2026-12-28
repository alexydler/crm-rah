"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Organizacion } from "../lib/api";
import { onboarding, OnboardingError, ROLES_INVITABLES } from "../lib/onboarding";

type Accion = "crear" | "aceptar" | "emitir";

const ERRORES: Record<Accion, Record<number, string>> = {
  crear: { 404: "El alta DEMO no está habilitada.", 409: "Ese identificador ya está en uso. Elige otro." },
  aceptar: {
    404: "La invitación no está disponible. Revisa el código o pide uno nuevo al propietario.",
    409: "Ya tienes una membresía en esta agencia. Si está inactiva, consulta al propietario.",
  },
  emitir: {
    403: "Solo un propietario activo puede invitar. Revisa tus membresías antes de volver a intentarlo.",
    404: "La emisión DEMO no está habilitada.",
  },
};

export function Incorporacion() {
  const [organizaciones, setOrganizaciones] = useState<Organizacion[] | null>(null);
  const [errorSesion, setErrorSesion] = useState<number>();
  const [intento, setIntento] = useState(0);
  const [accion, setAccion] = useState<Accion>();
  const enviando = useRef(false);
  const [error, setError] = useState<{ accion: Accion; mensaje: string }>();
  const [exito, setExito] = useState<{ accion: Accion; organizacion: Organizacion }>();
  const [invitacion, setInvitacion] = useState<Awaited<ReturnType<typeof onboarding.emitir>>>();
  const tituloCodigo = useRef<HTMLHeadingElement>(null);
  const botonEmitir = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    onboarding.organizaciones(controller.signal).then(items => {
      if (!controller.signal.aborted) setOrganizaciones(items);
    }).catch(causa => {
      if (!controller.signal.aborted) setErrorSesion(causa instanceof OnboardingError ? causa.status : 0);
    });
    return () => controller.abort();
  }, [intento]);

  useEffect(() => {
    if (invitacion) tituloCodigo.current?.focus();
  }, [invitacion]);

  async function enviar(event: FormEvent<HTMLFormElement>, tipo: Accion) {
    event.preventDefault();
    if (enviando.current) return;
    enviando.current = true;
    const formulario = event.currentTarget;
    const datos = new FormData(formulario);
    setAccion(tipo);
    setError(undefined);
    setExito(undefined);
    try {
      if (tipo === "emitir") {
        setInvitacion(await onboarding.emitir(String(datos.get("org")), String(datos.get("rol"))));
      } else {
        const resultado = tipo === "crear"
          ? await onboarding.crear({
            slug: String(datos.get("slug")),
            nombre_comercial: String(datos.get("nombre")),
            moneda_preferida: String(datos.get("moneda")),
          })
          : await onboarding.aceptar(String(datos.get("codigo")).trim());
        setOrganizaciones(items => [...(items || []).filter(org => org.id !== resultado.id), resultado]);
        setExito({ accion: tipo, organizacion: resultado });
        formulario.reset();
      }
    } catch (causa) {
      const status = causa instanceof OnboardingError ? causa.status : 0;
      if (status === 401) {
        setOrganizaciones(null);
        setInvitacion(undefined);
        setErrorSesion(401);
      } else {
        const mensaje = ERRORES[tipo][status]
          || (status === 403 ? "Tu cuenta no está autorizada para esta acción."
            : status === 422 ? "Revisa los datos del formulario."
              : "No se pudo completar la solicitud. Revisa si se guardó antes de volver a intentarlo.");
        setError({ accion: tipo, mensaje });
      }
    } finally {
      enviando.current = false;
      setAccion(undefined);
    }
  }

  if (errorSesion === 401) return (
    <section className="panel p-5">
      <p role="alert">Inicia sesión con una cuenta del Keycloak local para continuar.</p>
      <a className="button primary" href="/auth/login?destino=incorporacion">Iniciar sesión con Keycloak</a>
    </section>
  );
  if (errorSesion !== undefined) return (
    <section className="panel p-5">
      <p role="alert">{errorSesion === 403
        ? "Tu cuenta no está autorizada para acceder a la incorporación."
        : "No pudimos comprobar tu sesión y tus membresías."}</p>
      <button className="button" onClick={() => { setErrorSesion(undefined); setIntento(n => n + 1); }}>Volver a comprobar</button>
    </section>
  );
  if (!organizaciones) return <p role="status">Comprobando tu sesión y tus membresías…</p>;

  const propias = organizaciones.filter(org => org.rol === "propietario");

  function estado(tipo: Accion) {
    return <>
      {error?.accion === tipo && <p className="error" role="alert">{error.mensaje}</p>}
      <p role="status" className="m-0">
        {exito?.accion === tipo && <>
          {tipo === "crear" ? "Agencia creada: " : "Invitación aceptada: "}
          <strong>{exito.organizacion.nombre_comercial}</strong> · Rol: {exito.organizacion.rol}.{" "}
          <a className="underline" href="/">Abrir CRM</a>
        </>}
      </p>
    </>;
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <section className="panel p-5" aria-labelledby="alta-titulo">
        <h2 id="alta-titulo">Crear agencia</h2>
        <p>Tu cuenta quedará como propietaria.</p>
        <form method="post" onSubmit={event => enviar(event, "crear")}>
          <fieldset className="grid gap-3" disabled={!!accion}>
            <label className="grid gap-1">Nombre comercial
              <input name="nombre" required maxLength={160} />
            </label>
            <label className="grid gap-1">Identificador de agencia
              <input name="slug" required maxLength={80} pattern="[a-z0-9]+(-[a-z0-9]+)*"
                aria-describedby="ayuda-slug" autoCapitalize="none" spellCheck={false} />
            </label>
            <small id="ayuda-slug">Usa minúsculas, números y guiones entre palabras. Ejemplo: agencia-demo.</small>
            <label className="grid gap-1">Moneda preferida
              <select name="moneda"><option value="USD">USD</option><option value="VES">VES</option></select>
            </label>
            <button className="button primary justify-self-start" type="submit">
              {accion === "crear" ? "Creando agencia…" : "Crear agencia"}
            </button>
          </fieldset>
        </form>
        {estado("crear")}
      </section>

      <section className="panel p-5" aria-labelledby="aceptar-titulo">
        <h2 id="aceptar-titulo">Aceptar invitación</h2>
        <p>Ingresa el código de un solo uso. El código ya incluye el rol que asignó el propietario.</p>
        <form method="post" onSubmit={event => enviar(event, "aceptar")}>
          <fieldset className="grid gap-3" disabled={!!accion}>
            <label className="grid gap-1">Código de invitación
              <input name="codigo" type="password" maxLength={128} required autoComplete="off"
                autoCapitalize="none" spellCheck={false} />
            </label>
            <button className="button primary justify-self-start" type="submit">
              {accion === "aceptar" ? "Aceptando invitación…" : "Aceptar invitación"}
            </button>
          </fieldset>
        </form>
        {estado("aceptar")}
      </section>

      <section className="panel p-5 sm:col-span-2" aria-labelledby="emitir-titulo">
        <h2 id="emitir-titulo">Invitar a tu equipo</h2>
        {propias.length === 0 ? <p>Para emitir un código necesitas una membresía propietaria.</p> :
          <form method="post" onSubmit={event => enviar(event, "emitir")}>
            <fieldset className="flex flex-wrap items-end gap-3" disabled={!!accion || !!invitacion}>
              <label className="grid min-w-0 gap-1">Agencia
                <select name="org">{propias.map(org => <option key={org.id} value={org.id}>{org.nombre_comercial}</option>)}</select>
              </label>
              <label className="grid gap-1">Rol de la persona invitada
                <select name="rol" defaultValue="consulta">
                  {ROLES_INVITABLES.map(rol => <option key={rol} value={rol}>{rol}</option>)}
                </select>
              </label>
              <button ref={botonEmitir} className="button primary" type="submit">
                {accion === "emitir" ? "Generando código…" : "Generar código"}
              </button>
            </fieldset>
          </form>}
        {estado("emitir")}
        {invitacion && (
          <div className="mt-5 border border-dashed border-(--teal) p-4">
            <h3 ref={tituloCodigo} tabIndex={-1}>Código de entrega manual</h3>
            <p>Rol: {invitacion.rol}. Vence el{" "}
              <time dateTime={invitacion.expira_en}>{new Date(invitacion.expira_en).toLocaleString("es-VE", {
                dateStyle: "medium", timeStyle: "short",
              })}</time>. Solo se muestra aquí y solo se puede usar una vez.</p>
            <label className="grid max-w-full gap-1">Código (selecciona y copia)
              <input className="font-mono sm:w-96" readOnly value={invitacion.codigo} autoComplete="off"
                onFocus={event => event.currentTarget.select()} spellCheck={false} />
            </label>
            <button className="button mt-3" onClick={() => {
              setInvitacion(undefined);
              requestAnimationFrame(() => botonEmitir.current?.focus());
            }}>Ocultar código</button>
          </div>
        )}
      </section>
    </div>
  );
}
