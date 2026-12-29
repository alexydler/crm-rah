"use client";
// Portada y copy (PLAN_PORTADA_Y_COPY.md): pegar ficha o completar a mano,
// elegir foto con encuadre, descargar PNG 1080×1080 y copy editable.
// Todo local: el texto pegado no se guarda ni sale del navegador.
import { useEffect, useRef, useState } from "react";
import { canCreateBorrador } from "../lib/api";
import {
  atributos, datosVacios, extraerFicha, generarCopy, precioVisible, retirado,
  type DatosPortada,
} from "../lib/portada-copy";
import type { Inmueble } from "../types";
import { useCrm } from "./crm-provider";

const campos: [keyof DatosPortada, string][] = [
  ["tipo", "Tipo"], ["operacion", "Operación"], ["urbanizacion", "Urbanización"],
  ["zona", "Zona"], ["precio", "Precio"], ["superficie", "Superficie m²"],
  ["habitaciones", "Habitaciones"], ["banos", "Baños"], ["mediosBanos", "Medios baños"],
  ["estacionamiento", "Estacionamiento"], ["referenciaMls", "Referencia MLS"],
  ["estado", "Estado"], ["usuarioInstagram", "Usuario de Instagram"],
];

export function PortadaCopy({ inmueble }: { inmueble?: Inmueble }) {
  const { api, organizacion, reportError } = useCrm();
  const [abierto, setAbierto] = useState(false);
  const [pegado, setPegado] = useState("");
  const [datos, setDatos] = useState<DatosPortada>(datosVacios);
  const [avisos, setAvisos] = useState<string[]>([]);
  const [fotoUrl, setFotoUrl] = useState("");
  const [encuadre, setEncuadre] = useState({ x: 50, y: 50, zoom: 1 });
  const [copy, setCopy] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [guardando, setGuardando] = useState(false);
  const fotoLocal = useRef("");

  useEffect(() => () => { if (fotoLocal.current) URL.revokeObjectURL(fotoLocal.current); }, []);
  useEffect(() => { // al cambiar de agencia se limpia todo lo temporal
    setPegado(""); setDatos(datosVacios); setAvisos([]); setCopy(""); setMensaje("");
  }, [organizacion.id]);

  const bloqueado = retirado(datos);
  const set = (k: keyof DatosPortada, v: string) => setDatos(d => ({ ...d, [k]: v }));

  function extraer() {
    const r = extraerFicha(pegado);
    setDatos(d => ({ ...r.datos, usuarioInstagram: d.usuarioInstagram }));
    setAvisos(r.avisos);
    setPegado(""); // el texto pegado se descarta tras extraer
    setMensaje("Datos extraídos en tu navegador. Revisa y corrige lo necesario.");
  }
  function desdeCrm() {
    if (!inmueble) return;
    setDatos({ ...datosVacios, tipo: inmueble.tipo, operacion: inmueble.operacion,
      urbanizacion: inmueble.urbanizacion ?? "", zona: inmueble.zona,
      precio: inmueble.precio, moneda: inmueble.moneda,
      superficie: inmueble.m2_construidos ?? inmueble.m2_parcela ?? "",
      habitaciones: inmueble.habitaciones?.toString() ?? "",
      banos: inmueble.banos?.toString() ?? "", estado: "activo",
      descripcion: inmueble.descripcion ?? "" });
    setAvisos([]); setMensaje("Datos tomados de la ficha del CRM. Revísalos antes de descargar.");
    api.getMedia(organizacion.id, inmueble.id)
      .then(items => { const f = items.find(i => i.tipo === "foto"); if (f) setFotoUrl(f.url_temporal); })
      .catch(reportError);
  }
  function fotoSesion(file?: File) {
    if (!file) return;
    if (fotoLocal.current) URL.revokeObjectURL(fotoLocal.current);
    fotoLocal.current = URL.createObjectURL(file);
    setFotoUrl(fotoLocal.current);
  }
  async function descargar() {
    const c = document.createElement("canvas"); c.width = 1080; c.height = 1080;
    const ctx = c.getContext("2d"); if (!ctx) return;
    ctx.fillStyle = "#FAF7F4"; ctx.fillRect(0, 0, 1080, 1080);
    if (fotoUrl) {
      try {
        const img = await createImageBitmap(await (await fetch(fotoUrl)).blob());
        const escala = Math.max(1080 / img.width, 640 / img.height) * encuadre.zoom;
        const w = 1080 / escala, h = 640 / escala;
        ctx.drawImage(img, (img.width - w) * encuadre.x / 100, (img.height - h) * encuadre.y / 100, w, h, 0, 0, 1080, 640);
        img.close();
      } catch { ctx.fillStyle = "#E5DEDA"; ctx.fillRect(0, 0, 1080, 640); }
    } else { ctx.fillStyle = "#E5DEDA"; ctx.fillRect(0, 0, 1080, 640); }
    ctx.fillStyle = "#CF102D"; ctx.fillRect(0, 640, 1080, 10);
    ctx.fillStyle = "#181514"; ctx.textBaseline = "top";
    ctx.font = "700 54px 'Source Sans 3', sans-serif";
    ctx.fillText(datos.urbanizacion || datos.zona || "Inmueble", 64, 690, 952);
    ctx.font = "400 36px 'Source Sans 3', sans-serif"; ctx.fillStyle = "#5A5452";
    ctx.fillText([datos.tipo, datos.operacion && `en ${datos.operacion}`].filter(Boolean).join(" · "), 64, 765, 952);
    const precio = precioVisible(datos);
    if (precio) { ctx.fillStyle = "#CF102D"; ctx.font = "700 58px 'Source Sans 3', sans-serif"; ctx.fillText(precio, 64, 830, 952); }
    ctx.fillStyle = "#181514"; ctx.font = "600 38px 'Source Sans 3', sans-serif";
    ctx.fillText(atributos(datos).join("   ·   "), 64, 920, 952);
    if (datos.usuarioInstagram) { ctx.font = "400 32px 'Source Sans 3', sans-serif"; ctx.fillStyle = "#5A5452"; ctx.fillText(datos.usuarioInstagram, 64, 985, 952); }
    c.toBlob(b => {
      if (!b) return;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(b); a.download = "portada-1080x1080.png"; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      setMensaje("Portada descargada. Descargarla no publica nada.");
    }, "image/png");
  }
  async function guardar() {
    if (!inmueble) return;
    const g = generarCopy(datos);
    setGuardando(true);
    try {
      await api.createBorrador(organizacion.id, {
        inmueble_id: inmueble.id, canal: "instagram", formato: "post",
        titulo: g.titulo, caption: copy || g.caption, guion: "", hashtags: g.hashtags,
      });
      setMensaje("Borrador guardado: pendiente de aprobación. Guardarlo no lo publica.");
    } catch (e) { reportError(e); setMensaje(e instanceof Error ? e.message : "No se pudo guardar."); }
    finally { setGuardando(false); }
  }

  if (!abierto) return <button type="button" className="button primary" onClick={() => setAbierto(true)}>
    Preparar portada y copy</button>;

  return <section className="portada-copy" aria-labelledby="portada-copy-titulo">
    <div className="panel-top">
      <h2 id="portada-copy-titulo">Preparar portada y copy</h2>
      <span className="status">{bloqueado ? "Retirado: solo revisión" : "En revisión"}</span>
    </div>
    <p>Todo se prepara en tu navegador. El texto pegado no se guarda. Aprobar o descargar no publica.</p>

    <h3>1. Pega la ficha o completa a mano</h3>
    <label className="field">Texto de la ficha
      <textarea rows={5} value={pegado} onChange={e => setPegado(e.target.value)}
        placeholder="Pega aquí el texto que tienes permitido usar" />
    </label>
    <div className="button-row">
      <button type="button" className="button" disabled={!pegado.trim()} onClick={extraer}>Extraer datos</button>
      {inmueble && <button type="button" className="button" onClick={desdeCrm}>Usar ficha del CRM</button>}
    </div>
    {avisos.length > 0 && <ul className="portada-avisos">{avisos.map(a => <li key={a}>{a}</li>)}</ul>}

    <h3>2. Revisa los datos</h3>
    <div className="portada-campos">
      {campos.map(([k, etiqueta]) => <label key={k} className="field">{etiqueta}
        <input value={datos[k]} onChange={e => set(k, e.target.value)} /></label>)}
      <label className="field">Moneda
        <select value={datos.moneda} onChange={e => set("moneda", e.target.value)}>
          <option value="">Sin confirmar</option><option value="USD">USD</option><option value="VES">VES</option>
        </select></label>
    </div>
    <label className="field">Descripción revisada
      <textarea rows={3} value={datos.descripcion} onChange={e => set("descripcion", e.target.value)} /></label>

    <h3>3. Elige la foto y el encuadre</h3>
    <label className="field">Foto autorizada para esta sesión
      <input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => fotoSesion(e.target.files?.[0])} /></label>
    <div className="portada-previa" aria-label="Vista previa de la portada">
      {fotoUrl
        ? <img src={fotoUrl} alt="Foto elegida para la portada"
            style={{ objectPosition: `${encuadre.x}% ${encuadre.y}%`, transform: `scale(${encuadre.zoom})` }} />
        : <span>Sin foto todavía</span>}
      <div className="portada-previa-datos">
        <strong>{datos.urbanizacion || datos.zona || "Inmueble"}</strong>
        <span>{[datos.tipo, datos.operacion && `en ${datos.operacion}`].filter(Boolean).join(" · ")}</span>
        {precioVisible(datos) && <b>{precioVisible(datos)}</b>}
        <span>{atributos(datos).join(" · ")}</span>
      </div>
    </div>
    {(["x", "y"] as const).map(eje => <label key={eje} className="field">
      Encuadre {eje === "x" ? "horizontal" : "vertical"}
      <input type="range" min={0} max={100} value={encuadre[eje]}
        onChange={e => setEncuadre(v => ({ ...v, [eje]: Number(e.target.value) }))} /></label>)}
    <label className="field">Acercamiento
      <input type="range" min={1} max={2} step={0.05} value={encuadre.zoom}
        onChange={e => setEncuadre(v => ({ ...v, zoom: Number(e.target.value) }))} /></label>

    <h3>4. Descarga la portada y edita el copy</h3>
    <div className="button-row">
      <button type="button" className="button primary" disabled={bloqueado} onClick={descargar}>
        Descargar portada 1080 × 1080</button>
      <button type="button" className="button" onClick={() => setCopy(generarCopy(datos).caption)}>
        Generar copy desde los datos</button>
    </div>
    {bloqueado && <p>Estado retirado: la salida lista para compartir está deshabilitada.</p>}
    <label className="field">Copy editable
      <textarea rows={8} maxLength={2200} value={copy} onChange={e => setCopy(e.target.value)} /></label>
    <div className="button-row">
      <button type="button" className="button" disabled={!copy || bloqueado}
        onClick={() => navigator.clipboard?.writeText(copy).then(() => setMensaje("Copy copiado."))}>
        Copiar copy</button>
      {inmueble && canCreateBorrador(organizacion.rol)
        ? <button type="button" className="button" disabled={guardando || bloqueado} onClick={guardar}>
            Guardar como borrador pendiente de aprobación</button>
        : <span>{inmueble ? "Tu rol no puede guardar borradores." : "Sin inmueble del CRM solo puedes copiar y descargar."}</span>}
    </div>
    {mensaje && <p role="status">{mensaje}</p>}
  </section>;
}
