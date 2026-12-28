"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { ApiError, type BorradorUpdate } from "../lib/api";
import {
  ESTADOS_BORRADOR, FORMATOS_BORRADOR, type AccionRevision, type BorradorContenido,
  type EstadoBorrador, type FormatoBorrador, type RevisionBorrador,
} from "../types";
import { useCrm } from "./crm-provider";
import styles from "./borradores-contenido.module.css";

const estados: Record<EstadoBorrador, string> = {
  pendiente_aprobacion: "Pendiente de aprobación", requiere_cambios: "Requiere cambios", aprobado: "Aprobado",
};
const formatos: Record<FormatoBorrador, string> = {
  reel: "Reel", carrusel: "Carrusel", historia: "Historia", post: "Publicación",
};
const acciones = {
  aprobar: {
    boton: "Aprobar", confirmacion: "Confirmar aprobación", historial: "Aprobación",
    ayuda: "El borrador quedará aprobado. Esta acción no lo publica en Instagram.",
    resultado: "Borrador aprobado.",
  },
  requerir_cambios: {
    boton: "Devolver con cambios", confirmacion: "Confirmar devolución", historial: "Devolución con cambios",
    ayuda: "El borrador volverá a edición. Indica qué debe cambiar antes de reenviarlo.",
    resultado: "Borrador devuelto con cambios.",
  },
  reenviar: {
    boton: "Reenviar a revisión", confirmacion: "Confirmar reenvío", historial: "Reenvío a revisión",
    ayuda: "El borrador volverá a quedar pendiente de aprobación.",
    resultado: "Borrador reenviado a revisión.",
  },
} satisfies Record<AccionRevision, Record<string, string>>;

const fechaRevision = new Intl.DateTimeFormat("es-VE", {
  dateStyle: "medium", timeStyle: "short", timeZone: "America/Caracas",
});

function noDisponible(error: unknown) {
  return error instanceof ApiError && [401, 403, 404].includes(error.status);
}

function mensajeError(error: unknown, fallback: string) {
  return noDisponible(error) ? "No tienes acceso a este recurso o ya no está disponible."
    : error instanceof ApiError ? error.message : fallback;
}

function Estado({ estado }: { estado: EstadoBorrador }) {
  return <span className={`status ${styles.estado}`} data-estado={estado}>{estados[estado]}</span>;
}

export function BorradoresContenido({ inmuebleId }: { inmuebleId: string }) {
  const titulo = useId();
  const [estado, setEstado] = useState<EstadoBorrador | "">("");
  return <section className={`panel ${styles.panel}`} aria-labelledby={titulo}>
    <div className="panel-top">
      <div>
        <h2 id={titulo}>Borradores de contenido</h2>
      </div>
      <label className="field">Estado de los borradores
        <select value={estado} onChange={event => setEstado(event.target.value as EstadoBorrador | "")}>
          <option value="">Todos los estados</option>
          {ESTADOS_BORRADOR.map(value => <option key={value} value={value}>{estados[value]}</option>)}
        </select>
      </label>
    </div>
    <BorradoresPorEstado key={`${inmuebleId}:${estado}`} inmuebleId={inmuebleId} estado={estado} />
  </section>;
}

function BorradoresPorEstado({ inmuebleId, estado }: { inmuebleId: string; estado: EstadoBorrador | "" }) {
  const { api, organizacion, reportError } = useCrm();
  const [items, setItems] = useState<BorradorContenido[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [selected, setSelected] = useState("");
  const [attempt, setAttempt] = useState(0);
  const detailId = useId();

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    api.getBorradores(organizacion.id, { inmueble_id: inmuebleId, estado: estado || undefined }, signal)
      .then(list => { if (!signal.aborted) setItems(list); })
      .catch(cause => {
        if (signal.aborted) return;
        setError(cause);
        reportError(cause);
      });
    return () => controller.abort();
  }, [api, organizacion.id, inmuebleId, estado, attempt]);

  function actualizaLista(item: BorradorContenido) {
    setItems(previous => {
      if (!previous) return previous;
      if (estado && item.estado !== estado) return previous.filter(row => row.id !== item.id);
      if (previous.some(row => row.id === item.id)) return previous.map(row => row.id === item.id ? item : row);
      return [item, ...previous];
    });
  }

  if (error) return <>
    <p className="error" role="alert">{mensajeError(error, "No se pudo cargar la lista de borradores.")}</p>
    {!noDisponible(error) && <button className="button" type="button" onClick={() => { setError(null); setAttempt(value => value + 1); }}>Reintentar lista</button>}
  </>;
  if (!items) return <p role="status">Cargando borradores…</p>;

  return <div className={styles.workspace}>
    <div>
      {items.length === 0
        ? <p className={styles.callout}>{estado ? "No hay borradores con este estado." : "Este inmueble todavía no tiene borradores de contenido."}</p>
        : <ul className={styles.list} aria-label="Borradores del inmueble">
          {items.map(item => <li key={item.id}>
            <button className={styles.draft} type="button" aria-current={item.id === selected ? "true" : undefined}
              aria-controls={selected ? detailId : undefined} onClick={() => {
                if (item.id === selected) document.getElementById(detailId)?.focus();
                else setSelected(item.id);
              }}>
              <span className={styles.draftTitle}>{item.titulo}</span>
              <span className={styles.draftMeta}>{formatos[item.formato]} <Estado estado={item.estado} /></span>
            </button>
          </li>)}
        </ul>}
    </div>
    {selected
      ? <BorradorDetalle key={selected} headingId={detailId} id={selected} inmuebleId={inmuebleId} onChange={actualizaLista}
          onUnavailable={() => setItems(previous => previous?.filter(row => row.id !== selected) ?? null)} />
      : items.length > 0 && <p className={styles.callout}>Selecciona un borrador para ver su contenido y su historial de revisión.</p>}
  </div>;
}

type Campos = Pick<BorradorContenido, "titulo" | "caption" | "guion" | "formato"> & { etiquetas: string };
const camposDe = (borrador: BorradorContenido): Campos => ({
  titulo: borrador.titulo, caption: borrador.caption, guion: borrador.guion,
  formato: borrador.formato, etiquetas: borrador.hashtags.join(" "),
});

function BorradorDetalle({ headingId, id, inmuebleId, onChange, onUnavailable }: {
  headingId: string;
  id: string;
  inmuebleId: string;
  onChange(item: BorradorContenido): void;
  onUnavailable(): void;
}) {
  const { api, organizacion, reportError } = useCrm();
  const [detail, setDetail] = useState<{ item: BorradorContenido; campos: Campos } | null>(null);
  const [task, setTask] = useState("");
  const [result, setResult] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [conflict, setConflict] = useState(false);
  const [action, setAction] = useState<AccionRevision | null>(null);
  const [comment, setComment] = useState("");
  const controller = useRef<AbortController | null>(null);
  const inFlight = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const confirmation = useRef<HTMLLegendElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const instructionsId = useId();
  const review = action ? acciones[action] : null;

  function hideUnavailable() {
    setDetail(null);
    setAction(null);
    setComment("");
    onUnavailable();
  }

  async function run(
    label: string, request: (signal: AbortSignal) => Promise<BorradorContenido>, success: string, focusAfter = false,
  ) {
    const signal = controller.current?.signal;
    if (!signal || signal.aborted || inFlight.current) return;
    inFlight.current = true;
    setTask(label);
    setError(null);
    setResult("");
    try {
      const item = await request(signal);
      if (signal.aborted) return;
      if (item.inmueble_id !== inmuebleId) throw new ApiError(404);
      setDetail({ item, campos: camposDe(item) });
      setConflict(false);
      setAction(null);
      setComment("");
      setResult(success);
      onChange(item);
      if (focusAfter) heading.current?.focus();
    } catch (cause) {
      if (signal.aborted) return;
      if (cause instanceof ApiError && cause.status === 409) setConflict(true);
      else {
        if (noDisponible(cause)) {
          hideUnavailable();
          setConflict(false);
        }
        setError(cause);
      }
      reportError(cause);
    } finally {
      if (!signal.aborted) {
        inFlight.current = false;
        setTask("");
      }
    }
  }

  function load(reload = false) {
    void run("Cargando borrador…", signal => api.getBorrador(organizacion.id, id, signal),
      reload ? "Se cargó la versión más reciente. Se descartaron los cambios sin guardar." : "", reload);
  }

  useEffect(() => {
    const scope = new AbortController();
    controller.current = scope;
    inFlight.current = false;
    heading.current?.focus();
    load();
    return () => scope.abort();
  }, [api, organizacion.id, id, inmuebleId]);

  useEffect(() => { if (action) confirmation.current?.focus(); }, [action]);

  function cambiar<K extends keyof Campos>(campo: K, valor: Campos[K]) {
    setDetail(previous => previous && { ...previous, campos: { ...previous.campos, [campo]: valor } });
    setResult("");
  }

  const item = detail?.item;
  const campos = detail?.campos;
  const editable = !!item && item.estado !== "aprobado" && item.permisos.editar;
  const revisable = !!item && item.estado === "pendiente_aprobacion" && item.permisos.revisar;
  const reenviable = !!item && item.estado === "requiere_cambios" && item.permisos.reenviar;
  const hashtags = campos?.etiquetas.split(/[,\s]+/u).filter(Boolean) ?? [];
  const dirty = !!item && !!campos && (campos.titulo !== item.titulo || campos.caption !== item.caption
    || campos.guion !== item.guion || campos.formato !== item.formato || hashtags.join(" ") !== item.hashtags.join(" "));
  const unavailable = !!error && noDisponible(error);
  const fieldsLocked = !!task || conflict || !!action;

  function guardar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!item || !campos || !editable || !dirty || fieldsLocked) return;
    if (campos.titulo.trim().length < 3 || hashtags.length > 30 || hashtags.some(tag => !tag.replace(/^#+/u, "") || tag.replace(/^#+/u, "").length > 60)) {
      setError("Usa un título de al menos 3 caracteres y hasta 30 hashtags válidos de 60 caracteres como máximo.");
      return;
    }
    const input: BorradorUpdate = { version: item.version, titulo: campos.titulo.trim(), caption: campos.caption,
      guion: campos.guion, formato: campos.formato, hashtags };
    void run("Guardando cambios…", signal => api.updateBorrador(organizacion.id, id, input, signal), "Cambios guardados.");
  }

  function confirmar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!item || !action || !review || task || conflict || dirty || (action === "reenviar" ? !reenviable : !revisable)) return;
    const note = comment.trim();
    if (action === "requerir_cambios" && !note) {
      setError("Indica qué cambios necesita el borrador.");
      return;
    }
    void run("Registrando decisión…", signal => api.createRevision(organizacion.id, id, {
      version: item.version, accion: action, comentario: note || null,
    }, signal), review.resultado, true);
  }

  function mostrarConfirmacion(next: AccionRevision, button: HTMLButtonElement) {
    trigger.current = button;
    setError(null);
    setResult("");
    setAction(next);
  }

  return <section className={styles.detail} aria-labelledby={headingId}>
    <h3 tabIndex={-1} ref={heading} id={headingId}>{item?.titulo || "Detalle del borrador"}</h3>
    {item && <p className={styles.draftMeta}><Estado estado={item.estado} /> {formatos[item.formato]} · Versión {item.version}</p>}
    <div role="status">{task || result}</div>
    {conflict && <div className={styles.conflict}>
      <p role="alert">Versión desactualizada. El borrador cambió desde que lo abriste. Recarga la última versión para continuar; se descartarán los cambios y comentarios sin guardar.</p>
      <button className="button" type="button" disabled={!!task} onClick={() => load(true)}>Recargar versión y descartar cambios</button>
    </div>}
    {!!error && <p className="error" role="alert">{typeof error === "string"
      ? error : mensajeError(error, "No se pudo completar la solicitud del borrador.")}</p>}
    {!detail && !task && !!error && !unavailable && <button className="button" type="button" onClick={() => load()}>Reintentar detalle</button>}
    {item && campos && <>
      {editable
        ? <form onSubmit={guardar}>
          <fieldset className={styles.fields} disabled={fieldsLocked}>
            <legend className={styles.subheading}>Editar contenido</legend>
            <label className="field">Título<input required minLength={3} maxLength={180} value={campos.titulo} onChange={event => cambiar("titulo", event.target.value)} /></label>
            <label className="field">Formato<select value={campos.formato} onChange={event => cambiar("formato", event.target.value as FormatoBorrador)}>
              {FORMATOS_BORRADOR.map(value => <option key={value} value={value}>{formatos[value]}</option>)}
            </select></label>
            <label className="field">Texto para Instagram (caption)<textarea rows={4} maxLength={2200} value={campos.caption} onChange={event => cambiar("caption", event.target.value)} /></label>
            <label className="field">Guion<textarea rows={5} maxLength={10000} value={campos.guion} onChange={event => cambiar("guion", event.target.value)} /></label>
            <label className="field">Hashtags <span className={styles.hint}>Sepáralos con espacios o comas.</span>
              <input value={campos.etiquetas} onChange={event => cambiar("etiquetas", event.target.value)} />
            </label>
            <div className="button-row">
              <button className="button primary" type="submit" disabled={!dirty}>Guardar cambios</button>
              {dirty && !conflict && <button className="button" type="button" onClick={() => {
                setDetail({ item, campos: camposDe(item) }); setError(null);
              }}>Descartar cambios</button>}
            </div>
          </fieldset>
        </form>
        : <dl className={styles.copy}>
          <div><dt>Texto para Instagram (caption)</dt><dd>{item.caption || "Sin texto."}</dd></div>
          <div><dt>Guion</dt><dd>{item.guion || "Sin guion."}</dd></div>
          <div><dt>Hashtags</dt><dd>{item.hashtags.join(" ") || "Sin hashtags."}</dd></div>
        </dl>}
      {(revisable || reenviable) && <div className={styles.workflow} hidden={!!review}>
        {dirty && <p className={styles.hint}>Guarda o descarta los cambios del borrador antes de continuar con la revisión.</p>}
        <div className="button-row">
          {(revisable ? ["aprobar", "requerir_cambios"] as const : ["reenviar"] as const).map(next =>
            <button key={next} type="button" className="button" disabled={dirty || conflict || !!task}
              onClick={event => mostrarConfirmacion(next, event.currentTarget)}>{acciones[next].boton}</button>)}
        </div>
      </div>}
      {review && <form className={styles.workflow} onSubmit={confirmar}>
        <fieldset className={styles.fields} disabled={!!task || conflict} aria-describedby={instructionsId}>
          <legend className={styles.subheading} tabIndex={-1} ref={confirmation}>{review.confirmacion}</legend>
          <p id={instructionsId}>{review.ayuda}</p>
          <label className="field">{action === "requerir_cambios" ? "Comentario (obligatorio)" : "Comentario (opcional)"}
            <textarea rows={3} maxLength={2000} value={comment} required={action === "requerir_cambios"}
              onChange={event => { setComment(event.target.value); setError(null); }} />
          </label>
          <div className="button-row">
            <button type="submit" className="button primary" disabled={action === "requerir_cambios" && !comment.trim()}>{review.confirmacion}</button>
            <button type="button" className="button" onClick={() => {
              setAction(null); setComment(""); setError(null);
              requestAnimationFrame(() => { if (trigger.current?.isConnected) trigger.current.focus(); else heading.current?.focus(); });
            }}>Cancelar</button>
          </div>
        </fieldset>
      </form>}
      <Historial key={item.version} id={item.id} onUnavailable={cause => {
        controller.current?.abort();
        hideUnavailable();
        setConflict(false);
        setTask("");
        setResult("");
        setError(cause);
      }} />
    </>}
  </section>;
}

function Historial({ id, onUnavailable }: { id: string; onUnavailable(error: unknown): void }) {
  const { api, organizacion, reportError } = useCrm();
  const [revisiones, setRevisiones] = useState<RevisionBorrador[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    api.getRevisiones(organizacion.id, id, signal).then(rows => {
      if (!signal.aborted) setRevisiones([...rows].sort((a, b) => b.version - a.version || Date.parse(b.creado_en) - Date.parse(a.creado_en)));
    }).catch(cause => {
      if (signal.aborted) return;
      if (noDisponible(cause)) onUnavailable(cause);
      else setError(cause);
      reportError(cause);
    });
    return () => controller.abort();
  }, [api, organizacion.id, id, attempt]);

  return <div className={styles.history}>
    <h4 className={styles.subheading}>Historial de revisión</h4>
    {error ? <>
      <p className="error" role="alert">{mensajeError(error, "No se pudo cargar el historial.")}</p>
      <button className="button" type="button" onClick={() => { setError(null); setAttempt(value => value + 1); }}>Reintentar historial</button>
    </> : !revisiones ? <p role="status">Cargando historial…</p>
      : revisiones.length === 0 ? <p className={styles.hint}>Todavía no se registran decisiones de revisión.</p>
      : <ol>
        {revisiones.map(revision => <li key={revision.id}>
          <strong>{acciones[revision.accion].historial}</strong>
          <div className={styles.hint}>Versión {revision.version} · <time dateTime={revision.creado_en}>{fechaRevision.format(new Date(revision.creado_en))}</time></div>
          {revision.comentario && <p className={styles.note}>{revision.comentario}</p>}
        </li>)}
      </ol>}
  </div>;
}
