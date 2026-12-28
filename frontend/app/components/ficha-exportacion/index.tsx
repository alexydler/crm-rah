"use client";

import { useId, useLayoutEffect, useRef, useState } from "react";
import type { Inmueble, Marca, MediaAsset } from "../../types";
import { createFichaPng, firstPhoto, makeFichaSnapshot, PhotoExportError } from "./png";

type DownloadState = "idle" | "working" | "started" | "photo-error" | "error" | "cancelled";

export function FichaExportacion({ inmueble, marca, media, signal }: {
  inmueble: Inmueble;
  marca: Marca | null;
  media: readonly MediaAsset[];
  signal?: AbortSignal;
}) {
  const headingId = useId();
  const descriptionId = useId();
  const activeDownload = useRef<AbortController | null>(null);
  const [state, setState] = useState<DownloadState>("idle");
  const photo = firstPhoto(inmueble.id, media);

  useLayoutEffect(() => {
    const cancel = () => {
      activeDownload.current?.abort();
      activeDownload.current = null;
    };
    const cancelContext = () => {
      cancel();
      setState("cancelled");
    };

    setState(signal?.aborted ? "cancelled" : "idle");
    signal?.addEventListener("abort", cancelContext, { once: true });
    return () => {
      signal?.removeEventListener("abort", cancelContext);
      cancel();
    };
  }, [inmueble, marca, photo?.id, photo?.url_temporal, signal]);

  async function download(withPhoto: boolean) {
    if (signal?.aborted || activeDownload.current) return;
    const controller = new AbortController();
    activeDownload.current = controller;
    setState("working");

    try {
      const snapshot = makeFichaSnapshot(inmueble, marca);
      const png = await createFichaPng(snapshot, withPhoto ? photo?.url_temporal : undefined, controller.signal);
      if (controller.signal.aborted || signal?.aborted) return;

      const url = URL.createObjectURL(png);
      const link = document.createElement("a");
      link.href = url;
      link.download = "ficha-inmueble.png";
      document.body.append(link);
      try {
        link.click();
      } finally {
        link.remove();
        // Dejar que el navegador abra el blob antes de liberar su URL.
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      setState("started");
    } catch (error) {
      if (!controller.signal.aborted && !signal?.aborted) {
        setState(error instanceof PhotoExportError ? "photo-error" : "error");
      }
    } finally {
      if (activeDownload.current === controller) activeDownload.current = null;
    }
  }

  const working = state === "working";
  const disabled = working || state === "cancelled" || signal?.aborted;

  return (
    <section className="panel" aria-labelledby={headingId}>
      <h2 id={headingId}>Descargar ficha comercial</h2>
      <p className="muted" id={descriptionId}>
        {photo
          ? "PNG vertical con la primera foto de la galería, la ficha y la marca."
          : "No hay fotos en la galería. Puedes descargar la ficha con la marca, sin foto."}
      </p>
      <div className="button-row">
        <button type="button" className="button primary" disabled={disabled}
          aria-describedby={descriptionId} onClick={() => void download(Boolean(photo))}>
          {working ? "Preparando PNG…" : photo ? "Descargar PNG" : "Descargar PNG sin foto"}
        </button>
        {state === "photo-error" && (
          <button type="button" className="button" disabled={disabled} onClick={() => void download(false)}>
            Descargar PNG sin foto
          </button>
        )}
      </div>
      <div role="status" className="muted small">
        {working && <p>Generando la ficha en este dispositivo…</p>}
        {state === "started" && <p>Descarga iniciada.</p>}
        {state === "cancelled" && <p>Esta ficha ya no está activa.</p>}
      </div>
      {state === "photo-error" && (
        <p role="alert" className="error">
          No se pudo usar la foto. Actualiza los enlaces de la galería y vuelve a intentar, o descarga la ficha sin foto.
        </p>
      )}
      {state === "error" && <p role="alert" className="error">No se pudo generar el PNG. Inténtalo de nuevo.</p>}
    </section>
  );
}
