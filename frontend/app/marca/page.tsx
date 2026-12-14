"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import type { Marca } from "../types";
import { ApiError, canEditMarca } from "../lib/api";
import { useCrm } from "../components/crm-provider";
import { ErrorScreen } from "../components/error-screen";

type FormState = {
  nombre_publico: string;
  color_primario: string;
  color_secundario: string;
  whatsapp_comercial: string;
  pie_publicaciones: string;
};

export default function MarcaPage() {
  const { api, organizacion, reportError } = useCrm();
  const editable = canEditMarca(organizacion.rol);
  const request = useRef<AbortController | null>(null);
  const [marca, setMarca] = useState<Marca | null>(null);
  const [form, setForm] = useState<FormState | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    const controller = new AbortController();
    request.current = controller;
    setLoading(true); setError(null); setSaved(false);
    api.getMarca(organizacion.id, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      setMarca(result);
      setForm({
        nombre_publico: result.nombre_publico,
        color_primario: result.color_primario,
        color_secundario: result.color_secundario,
        whatsapp_comercial: result.whatsapp_comercial || "",
        pie_publicaciones: result.pie_publicaciones,
      });
    }).catch(e => {
      if (!controller.signal.aborted) { setError(e); reportError(e); }
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [api, organizacion.id]);

  function setField<K extends keyof FormState>(key: K, value: FormState[K]) {
    setSaved(false);
    setForm(previous => previous ? { ...previous, [key]: value } : previous);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editable || !form) { setError(new ApiError(403)); return; }
    const signal = request.current?.signal;
    if (!signal || signal.aborted || saving) return;
    setSaving(true); setError(null); setSaved(false);
    try {
      const updated = await api.updateMarca(organizacion.id, {
        nombre_publico: form.nombre_publico.trim(),
        color_primario: form.color_primario,
        color_secundario: form.color_secundario,
        whatsapp_comercial: form.whatsapp_comercial.trim() || null,
        pie_publicaciones: form.pie_publicaciones.trim(),
      }, signal);
      if (signal.aborted) return;
      setMarca(updated);
      setSaved(true);
    } catch (e) { if (!signal.aborted) { setError(e); reportError(e); } }
    finally { if (!signal.aborted) setSaving(false); }
  }

  if (error instanceof ApiError && [401, 403, 404].includes(error.status) && !marca) return <ErrorScreen error={error} />;

  return (
    <>
      <div className="eyebrow">IDENTIDAD DE LA AGENCIA</div>
      <div className="heading-row">
        <div>
          <h1>Marca de {organizacion.nombre_comercial}</h1>
          <p className="subtitle">Nombre público, colores y pie que usarán las piezas comerciales.</p>
        </div>
        {marca && (
          <div aria-hidden="true" style={{
            background: marca.color_primario, color: marca.color_secundario,
            borderRadius: 12, padding: "10px 16px", fontWeight: 700,
          }}>{marca.nombre_publico}</div>
        )}
      </div>
      {!!error && <div className="error" role="alert"><p>{error instanceof Error ? error.message : "No se pudo completar la solicitud."}</p></div>}
      {saved && <p role="status">Marca guardada.</p>}
      <section className="panel form-panel">
        {loading || !form ? <p className="muted">Cargando marca…</p> : (
          <form onSubmit={save} className="form-grid">
            {!editable && <p className="muted span-two">Solo el propietario puede editar la marca. Tu rol en esta inmobiliaria es {organizacion.rol}; puedes verla, pero no cambiarla.</p>}
            <label className="field span-two">Nombre público
              <input value={form.nombre_publico} disabled={!editable} required minLength={2} maxLength={160}
                onChange={e => setField("nombre_publico", e.target.value)} />
            </label>
            <label className="field">Color primario
              <input type="color" value={form.color_primario} disabled={!editable}
                onChange={e => setField("color_primario", e.target.value)} />
            </label>
            <label className="field">Color secundario
              <input type="color" value={form.color_secundario} disabled={!editable}
                onChange={e => setField("color_secundario", e.target.value)} />
            </label>
            <label className="field">WhatsApp comercial
              <input value={form.whatsapp_comercial} disabled={!editable} maxLength={30}
                placeholder="+58 412 000 0000" onChange={e => setField("whatsapp_comercial", e.target.value)} />
            </label>
            <label className="field">Pie de publicaciones
              <input value={form.pie_publicaciones} disabled={!editable} required maxLength={200}
                onChange={e => setField("pie_publicaciones", e.target.value)} />
            </label>
            {editable && <div className="span-two actions">
              <button className="button primary" type="submit" disabled={saving}>{saving ? "Guardando…" : "Guardar marca"}</button>
            </div>}
          </form>
        )}
      </section>
    </>
  );
}
