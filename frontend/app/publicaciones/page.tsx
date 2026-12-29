"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BorradoresContenido } from "../components/borradores-contenido";
import { useCrm } from "../components/crm-provider";
import { ErrorScreen } from "../components/error-screen";
import { MesaIcon } from "../components/mesa-icon";
import { PortadaCopy } from "../components/portada-copy";
import { formatMoney, type Inmueble, type MediaAsset } from "../types";

const dias = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];

export default function Publicaciones() {
  const { api, organizacion, reportError } = useCrm();
  const [inmuebles, setInmuebles] = useState<Inmueble[] | null>(null);
  const [selected, setSelected] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    const scope = new AbortController();
    api.getInmuebles(organizacion.id, {}, scope.signal).then(items => {
      if (!scope.signal.aborted) setInmuebles(items);
    }).catch(cause => {
      if (scope.signal.aborted) return;
      setError(cause);
      reportError(cause);
    });
    return () => scope.abort();
  }, [api, organizacion.id, intento]);

  const inmueble = inmuebles?.find(item => item.id === selected) ?? inmuebles?.[0];
  if (error) return <ErrorScreen error={error} retry={() => { setError(null); setIntento(value => value + 1); }} />;

  return <div className="mesa-publicaciones">
    <div className="heading-row">
      <div><h1>Publicaciones</h1><p className="subtitle">Prepara y revisa tus borradores para Instagram.</p></div>
      <nav className="button-row mesa-publicacion-atajos" aria-label="Ir a una sección de Publicaciones">
        {inmueble && <a href="#revision-publicaciones" className="button mesa-atajo-revision"><MesaIcon name="draft" /> Ir a revisión</a>}
        <a href="#agenda-publicaciones" className="button"><MesaIcon name="calendar" /> Ver agenda</a>
        <PortadaCopy inmueble={inmueble} />
      </nav>
    </div>
    {inmuebles === null ? <p role="status">Cargando inmuebles…</p> : inmueble ? <>
      <section className="mesa-publicacion-selector" aria-label="Inmueble para la publicación">
        <label className="field">Elige el inmueble
          <select value={inmueble.id} onChange={event => setSelected(event.target.value)}>
            {inmuebles.map(item => <option key={item.id} value={item.id}>{item.titulo}</option>)}
          </select>
        </label>
        <Link href={`/inmuebles/${inmueble.id}`} className="mesa-link">Abrir ficha <MesaIcon name="arrow" /></Link>
      </section>
      <div className="mesa-publicacion-grid" key={inmueble.id}>
        <VistaPublicacion inmueble={inmueble} />
        <div id="revision-publicaciones" tabIndex={-1}><BorradoresContenido inmuebleId={inmueble.id} /></div>
      </div>
    </> : <p>Tu cartera está vacía. <Link href="/" className="mesa-link">Ir a Inmuebles</Link></p>}
    <section className="mesa-agenda" id="agenda-publicaciones" aria-labelledby="agenda-titulo">
      <div className="panel-top">
        <h2 id="agenda-titulo">Agenda de publicaciones</h2>
        <span className="status">Vista de referencia</span>
      </div>
      <p>Así se organizaría una semana. La programación y la publicación en Instagram aún no están disponibles.</p>
      <ol className="mesa-semana" aria-label="Ejemplo de semana, sin publicaciones programadas">
        {dias.map(dia => <li key={dia}><strong>{dia}</strong><span>Sin programación</span></li>)}
      </ol>
    </section>
  </div>;
}

function VistaPublicacion({ inmueble }: { inmueble: Inmueble }) {
  const { api, organizacion, reportError } = useCrm();
  const [foto, setFoto] = useState<MediaAsset | null>(null);
  const [cargando, setCargando] = useState(true);
  const [sinFoto, setSinFoto] = useState(false);

  useEffect(() => {
    const scope = new AbortController();
    api.getMedia(organizacion.id, inmueble.id, scope.signal).then(items => {
      if (!scope.signal.aborted) setFoto(items.find(item => item.tipo === "foto") ?? null);
    }).catch(cause => {
      if (scope.signal.aborted) return;
      setSinFoto(true);
      reportError(cause);
    }).finally(() => { if (!scope.signal.aborted) setCargando(false); });
    return () => scope.abort();
  }, [api, inmueble.id, organizacion.id]);

  return <section className="mesa-vista" aria-labelledby="vista-publicacion">
    <h2 id="vista-publicacion">Vista previa</h2>
    <p>Composición de referencia · No es un video</p>
    <div className="mesa-placa">
      {foto && !sinFoto ? <img src={foto.url_temporal} referrerPolicy="no-referrer" alt={foto.etiqueta_estancia || "Foto del inmueble"}
        onError={() => setSinFoto(true)} /> : <div className="mesa-placa-foto"><MesaIcon name="image" />
        <span>{cargando ? "Cargando fotografía…" : sinFoto ? "Fotografía no disponible" : "Este inmueble no tiene fotos"}</span>
      </div>}
      <div className="mesa-placa-copy">
        <span>{inmueble.operacion === "venta" ? "En venta" : "En alquiler"}</span>
        <strong>{inmueble.titulo}</strong>
        <span>{inmueble.zona}</span>
        <b>{formatMoney(inmueble.precio, inmueble.moneda)}</b>
      </div>
    </div>
    <p className="mesa-vista-agencia">{organizacion.nombre_comercial}</p>
  </section>;
}
