import { UUID } from "../../lib/api";
import { formatMoney, type Inmueble, type Marca, type MediaAsset } from "../../types";

const photoTypes = ["image/jpeg", "image/png", "image/webp"];
const width = 1080;
const height = 1350;
const margin = 64;
const textWidth = width - 2 * margin;
const paper = "#F5F8FA";
const ink = "#102D3A";
const subdued = "#405A66";
const line = "#CBDDE1";
const sans = "Arial, sans-serif";
const serif = "Georgia, serif";
const mediaOrigin = parseMediaOrigin(process.env.NEXT_PUBLIC_MEDIA_ORIGIN ?? "http://localhost:9000");

export function firstPhoto(id: string, media: readonly MediaAsset[]): MediaAsset | undefined {
  return media.reduce<MediaAsset | undefined>((first, asset) => {
    if (asset.inmueble_id !== id || asset.tipo !== "foto" || !photoTypes.includes(asset.content_type)) return first;
    return !first || asset.orden < first.orden ? asset : first;
  }, undefined);
}

export function makeFichaSnapshot(inmueble: Inmueble, marca: Marca | null) {
  const brand = marca?.organizacion_id === inmueble.organizacion_id ? marca : null;
  const address = inmueble.direccion?.trim().toLocaleLowerCase("es-VE");
  const zones = [inmueble.urbanizacion, inmueble.municipio, inmueble.estado_ve]
    .map(value => value?.trim())
    .filter((value): value is string => Boolean(value && (!address || !value.toLocaleLowerCase("es-VE").includes(address))));
  const legacyZone = inmueble.zona.trim();
  const zone = [...new Set(zones)].join(" · ")
    || ((!address || !legacyZone.toLocaleLowerCase("es-VE").includes(address)) ? legacyZone : "")
    || "Ubicación no indicada";
  const kind = inmueble.tipo === "galpon" ? "Galpón" : inmueble.tipo[0].toUpperCase() + inmueble.tipo.slice(1);
  const operation = inmueble.operacion === "venta" ? "Venta" : "Alquiler";
  const area = inmueble.tipo === "terreno" ? inmueble.m2_parcela : inmueble.m2_construidos ?? inmueble.m2_parcela;
  const areaLabel = inmueble.tipo !== "terreno" && inmueble.m2_construidos != null ? "construidos" : "de parcela";
  const details = [
    area != null ? `${new Intl.NumberFormat("es-VE", { maximumFractionDigits: 2 }).format(Number(area))} m² ${areaLabel}` : "",
    inmueble.habitaciones ? `${inmueble.habitaciones} ${inmueble.habitaciones === 1 ? "habitación" : "habitaciones"}` : "",
    inmueble.banos ? `${inmueble.banos} ${inmueble.banos === 1 ? "baño" : "baños"}` : "",
  ].filter(Boolean).join("  ·  ");

  return {
    orgId: inmueble.organizacion_id,
    id: inmueble.id,
    title: inmueble.titulo.trim(),
    category: `${kind} / ${operation}`,
    zone,
    price: formatMoney(inmueble.precio, inmueble.moneda),
    details,
    brandName: brand?.nombre_publico.trim() || "",
    primary: brand?.color_primario || "#146B79",
    secondary: brand?.color_secundario || "#DCE7EA",
    footer: brand?.pie_publicaciones.trim() || "",
  };
}

type FichaSnapshot = ReturnType<typeof makeFichaSnapshot>;

export class PhotoExportError extends Error {}

function parseMediaOrigin(value: string): string | null {
  // Exigir un origen, antes de que URL normalice rutas o direcciones de loopback abreviadas.
  const originOnly = /^https?:\/\/(?:\[[0-9a-f:.]+\]|[^:/?#@\\\s]+)(?::[0-9]+)?\/?$/i;
  const loopbackHttp = /^http:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::[0-9]+)?\/?$/i;
  if (!originOnly.test(value)) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || loopbackHttp.test(value) ? url.origin : null;
  } catch {
    return null;
  }
}

function isMinioPhoto(url: URL, orgId: string, id: string): boolean {
  if (url.protocol !== "http:" && url.protocol !== "https:") return false;
  if (mediaOrigin === null || url.origin !== mediaOrigin || url.username || url.password || url.hash) return false;

  const path = url.pathname.split("/");
  const signatures = url.searchParams.getAll("X-Amz-Signature");
  // El backend autoriza la emisión y MinIO valida la firma; esto solo limita qué URL consume el navegador.
  return path.length === 8 && Boolean(path[1] && path[7])
    && UUID.test(orgId) && UUID.test(id)
    && path.slice(2, -1).join("/") === `organizaciones/${orgId}/inmuebles/${id}/originales`
    && signatures.length === 1 && /^[a-f0-9]{64}$/i.test(signatures[0]);
}

async function loadPhoto(source: string, { orgId, id }: FichaSnapshot, signal: AbortSignal) {
  try {
    const url = new URL(source);
    const localBlob = url.protocol === "blob:" && url.origin === window.location.origin;
    if (!localBlob && !isMinioPhoto(url, orgId, id)) throw new PhotoExportError();

    const response = await fetch(url, {
      signal,
      mode: "cors",
      credentials: "omit",
      cache: "no-store",
      redirect: "error",
      referrerPolicy: "no-referrer",
    });
    if (!response.ok) throw new PhotoExportError();
    const blob = await response.blob();
    if (!photoTypes.includes(blob.type) || blob.size > 12 * 1024 * 1024) throw new PhotoExportError();
    return await createImageBitmap(blob);
  } catch {
    throw new PhotoExportError();
  }
}

function contrastOn(color: string): string {
  const channels = [1, 3, 5].map(offset => {
    const srgb = parseInt(color.slice(offset, offset + 2), 16) / 255;
    return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  });
  const luminance = channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
  return luminance > 0.179 ? "#000000" : "#FFFFFF";
}

function drawLines(ctx: CanvasRenderingContext2D, text: string, y: number, step: number, limit: number) {
  const lines: string[] = [];
  let current = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= textWidth) {
      current = candidate;
      continue;
    }
    if (current) lines.push(current);
    current = "";
    for (const character of word) {
      if (ctx.measureText(current + character).width > textWidth) {
        lines.push(current);
        current = "";
      }
      current += character;
    }
  }
  if (current) lines.push(current);

  if (lines.length > limit) {
    const visible = Array.from(lines[limit - 1]);
    while (ctx.measureText(`${visible.join("")}…`).width > textWidth) visible.pop();
    lines[limit - 1] = `${visible.join("").trimEnd()}…`;
  }
  const visibleLines = lines.slice(0, limit);
  visibleLines.forEach((value, index) => ctx.fillText(value, margin, y + index * step));
  return y + visibleLines.length * step;
}

function drawFicha(ctx: CanvasRenderingContext2D, ficha: FichaSnapshot, bitmap: ImageBitmap | undefined) {
  const heroY = 144;
  const heroHeight = 520;
  ctx.textBaseline = "top";
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = ficha.primary;
  ctx.fillRect(0, 0, width, heroY);
  ctx.fillStyle = ficha.secondary;
  ctx.fillRect(0, 0, 16, heroY);
  ctx.fillStyle = contrastOn(ficha.primary);
  ctx.font = `bold 23px ${sans}`;
  ctx.fillText("FICHA INMOBILIARIA / DEMO", margin, 23);
  if (ficha.brandName) {
    ctx.font = `bold 35px ${sans}`;
    drawLines(ctx, ficha.brandName, 56, 38, 2);
  }

  ctx.fillStyle = ficha.secondary;
  ctx.fillRect(0, heroY, width, heroHeight);
  if (bitmap) {
    const scale = Math.max(width / bitmap.width, heroHeight / bitmap.height);
    const cropWidth = width / scale;
    const cropHeight = heroHeight / scale;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, (bitmap.width - cropWidth) / 2, (bitmap.height - cropHeight) / 2,
      cropWidth, cropHeight, 0, heroY, width, heroHeight);
  } else {
    // Un marco de contacto conserva el espacio editorial sin inventar fotografías del inmueble.
    ctx.strokeStyle = contrastOn(ficha.secondary);
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 2;
    ctx.strokeRect(margin, heroY + 60, textWidth, heroHeight - 120);
    ctx.globalAlpha = 1;
    ctx.fillStyle = contrastOn(ficha.secondary);
    ctx.font = `italic 46px ${serif}`;
    ctx.textAlign = "center";
    ctx.fillText("Ficha sin fotografía", width / 2, heroY + 230);
    ctx.textAlign = "left";
  }

  // La cartela cruza el borde de la foto y conecta la portada con los datos.
  const category = ficha.category.toLocaleUpperCase("es-VE");
  ctx.font = `bold 27px ${sans}`;
  ctx.fillStyle = ficha.primary;
  ctx.fillRect(margin, 633, ctx.measureText(category).width + 52, 62);
  ctx.fillStyle = contrastOn(ficha.primary);
  ctx.fillText(category, margin + 26, 650);

  ctx.fillStyle = ink;
  ctx.font = `bold 52px ${serif}`;
  const afterTitle = drawLines(ctx, ficha.title, 717, 57, 3);
  ctx.fillStyle = subdued;
  ctx.font = `30px ${sans}`;
  drawLines(ctx, ficha.zone, afterTitle + 10, 35, 2);

  ctx.fillStyle = ink;
  ctx.font = `bold 58px ${sans}`;
  ctx.fillText(ficha.price, margin, Math.max(920, afterTitle + 90));

  if (ficha.details) {
    ctx.fillStyle = line;
    ctx.fillRect(margin, 1070, textWidth, 2);
    ctx.fillStyle = subdued;
    ctx.font = `bold 27px ${sans}`;
    drawLines(ctx, ficha.details, 1093, 33, 2);
  }
  if (ficha.footer) {
    ctx.fillStyle = ficha.primary;
    ctx.fillRect(0, 1200, width, height - 1200);
    ctx.fillStyle = ficha.secondary;
    ctx.fillRect(0, 1200, 16, height - 1200);
    ctx.fillStyle = contrastOn(ficha.primary);
    ctx.font = `27px ${sans}`;
    drawLines(ctx, ficha.footer, 1230, 31, 3);
  }
}

export async function createFichaPng(ficha: FichaSnapshot, photoUrl: string | undefined, signal: AbortSignal): Promise<Blob> {
  signal.throwIfAborted();
  const bitmap = photoUrl ? await loadPhoto(photoUrl, ficha, signal) : undefined;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  try {
    signal.throwIfAborted();
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas no disponible");
    drawFicha(ctx, ficha, bitmap);
  } finally {
    bitmap?.close();
  }
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (signal.aborted) reject(signal.reason);
      else if (blob) resolve(blob);
      else reject(new Error("No se pudo codificar la ficha"));
    }, "image/png");
  });
}
