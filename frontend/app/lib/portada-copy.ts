// Portada y copy: extracción local de una ficha pegada y copy determinista.
// Todo ocurre en el navegador: sin IA externa, sin automatizar Flex y sin
// guardar el texto pegado. Lo dudoso queda en blanco y se avisa para revisar.

export interface DatosPortada {
  operacion: string; tipo: string; urbanizacion: string; zona: string;
  precio: string; moneda: "" | "USD" | "VES"; superficie: string;
  habitaciones: string; banos: string; mediosBanos: string;
  estacionamiento: string; referenciaMls: string; estado: string;
  descripcion: string; usuarioInstagram: string;
}
export const datosVacios: DatosPortada = {
  operacion: "", tipo: "", urbanizacion: "", zona: "", precio: "", moneda: "",
  superficie: "", habitaciones: "", banos: "", mediosBanos: "",
  estacionamiento: "", referenciaMls: "", estado: "", descripcion: "",
  usuarioInstagram: "",
};
export interface Extraccion { datos: DatosPortada; avisos: string[] }

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
function campo(texto: string, etiquetas: string[]): string {
  for (const e of etiquetas) {
    const m = texto.match(new RegExp(`(?:^|[\\n;|])\\s*${e}\\s*[:\\-]\\s*([^\\n;|]+)`, "i"));
    if (m) return m[1].trim();
  }
  return "";
}
function numero(raw: string): { valor: string; ambiguo: boolean } {
  const t = raw.replace(/[^\d.,]/g, "");
  if (/^\d{1,3}(\.\d{3})+,\d+$/.test(t)) return { valor: t.replace(/\./g, "").replace(",", "."), ambiguo: false };
  if (/^\d{1,3}(,\d{3})+\.\d+$/.test(t)) return { valor: t.replace(/,/g, ""), ambiguo: false };
  if (/^\d+[.,]\d{1,2}$/.test(t)) return { valor: t.replace(",", "."), ambiguo: false };
  if (/^\d{1,3}[.,]\d{3}$/.test(t)) return { valor: t, ambiguo: true };
  return { valor: t.replace(/[.,]/g, ""), ambiguo: false };
}

export function extraerFicha(textoPegado: string): Extraccion {
  const texto = textoPegado.slice(0, 20000);
  const plano = norm(texto);
  const datos = { ...datosVacios };
  const avisos: string[] = [];

  if (/\b(venta|en venta|for sale)\b/.test(plano)) datos.operacion = "venta";
  else if (/\b(alquiler|arrendamiento|for rent)\b/.test(plano)) datos.operacion = "alquiler";
  const tipos: [RegExp, string][] = [
    [/apartamento|apartment|condo/, "apartamento"], [/local comercial|local\b/, "local comercial"],
    [/oficina/, "oficina"], [/galpon/, "galpón"], [/terreno|lote/, "terreno"],
    [/townhouse/, "townhouse"], [/quinta/, "quinta"], [/\bcasa\b/, "casa"],
  ];
  for (const [re, nombre] of tipos) if (re.test(plano)) { datos.tipo = nombre; break; }

  datos.urbanizacion = campo(texto, ["urbanizaci[oó]n", "urb\\.?"]);
  datos.zona = campo(texto, ["zona", "sector", "municipio"]);
  datos.referenciaMls = campo(texto, ["mls\\s*(?:#|n[°º]|ref\\.?)?", "referencia mls"]);

  const precioRaw = campo(texto, ["precio referencial", "precio", "price"]) ||
    (texto.match(/(?:USD|VES|US\$|\$|Bs\.?)\s*[\d.,]+/i)?.[0] ?? "");
  if (precioRaw) {
    const n = numero(precioRaw);
    if (/\bUSD\b|US\$/i.test(precioRaw)) datos.moneda = "USD";
    else if (/\bVES\b|Bs\.?/i.test(precioRaw)) datos.moneda = "VES";
    else avisos.push("Precio sin moneda confirmada: se omite de la pieza hasta que elijas USD o VES.");
    if (n.ambiguo) avisos.push(`Precio «${precioRaw}» ambiguo: confirma el monto antes de compartir.`);
    else datos.precio = n.valor;
  }

  const sup = texto.match(/([\d.,]+)\s*(?:m2|m²|metros cuadrados)/i);
  if (sup) {
    const n = numero(sup[1]);
    if (n.ambiguo) avisos.push(`Superficie «${sup[1]}» ambigua: confírmala antes de compartir.`);
    else datos.superficie = n.valor;
  }
  const hab = plano.match(/(\d+)\s*(?:habitaciones|hab\.?|cuartos|bedrooms?)/);
  if (hab && datos.tipo !== "local comercial") datos.habitaciones = hab[1];
  const medios = plano.match(/(\d+)\s*medios?\s*banos?/);
  if (medios) datos.mediosBanos = medios[1];
  const banos = plano.match(/(\d+)\s*(?:banos?(?:\s*completos?)?|bathrooms?)/);
  if (banos && !medios) datos.banos = banos[1];
  else if (banos && medios && banos[1] !== medios[1]) datos.banos = banos[1];

  const estCant = plano.match(/(\d+)\s*(?:puestos?|estacionamientos?|parking)/);
  if (estCant) datos.estacionamiento = estCant[1];
  else if (/estacionamiento\s+(publico|descubierto|cubierto)/.test(plano))
    datos.estacionamiento = plano.match(/estacionamiento\s+(publico|descubierto|cubierto)/)![1];

  if (/\b(withdrawn|retirado)\b/.test(plano)) datos.estado = "retirado";
  else if (/\b(activo|active|disponible)\b/.test(plano)) datos.estado = "activo";
  else avisos.push("Estado no confirmado: la vista previa es solo para revisión.");

  datos.descripcion = campo(texto, ["descripci[oó]n", "description"]);
  // Datos internos (contactos, comisiones, coordenadas, visitas) nunca se extraen.
  return { datos, avisos };
}

export const retirado = (d: DatosPortada) => norm(d.estado) === "retirado";
export const precioVisible = (d: DatosPortada) =>
  d.precio && d.moneda ? `${d.moneda} ${new Intl.NumberFormat("es-VE", { maximumFractionDigits: 2 }).format(Number(d.precio))}` : "";

export function atributos(d: DatosPortada): string[] {
  const out: string[] = [];
  if (d.superficie) out.push(`${new Intl.NumberFormat("es-VE", { maximumFractionDigits: 2 }).format(Number(d.superficie))} m²`);
  if (d.habitaciones && d.tipo !== "local comercial") out.push(`${d.habitaciones} hab.`);
  if (d.banos && d.banos !== "0") out.push(`${d.banos} baños`);
  if (d.mediosBanos && d.mediosBanos !== "0") out.push(`${d.mediosBanos} medios baños`);
  if (d.estacionamiento) out.push(/^\d+$/.test(d.estacionamiento) ? `${d.estacionamiento} puestos` : `Estac. ${d.estacionamiento}`);
  return out;
}

export function generarCopy(d: DatosPortada): { titulo: string; caption: string; hashtags: string[] } {
  const lugar = d.urbanizacion || d.zona;
  const titulo = [d.tipo && d.tipo[0].toUpperCase() + d.tipo.slice(1), d.operacion && `en ${d.operacion}`, lugar && `en ${lugar}`]
    .filter(Boolean).join(" ") || "Inmueble para revisar";
  const lineas = [titulo];
  const precio = precioVisible(d);
  if (precio) lineas.push(`Precio: ${precio}`);
  const attrs = atributos(d);
  if (attrs.length) lineas.push(attrs.join(" · "));
  if (d.descripcion) lineas.push(d.descripcion);
  lineas.push("Escríbeme para más información y coordinar una visita.");
  const tag = (s: string) => "#" + norm(s).replace(/[^a-z0-9 ]/g, "").split(/\s+/).filter(Boolean)
    .map(w => w[0].toUpperCase() + w.slice(1)).join("");
  const hashtags = [...new Set([d.tipo && tag(d.tipo), lugar && tag(lugar), "#InmueblesVenezuela"].filter(Boolean) as string[])].slice(0, 30);
  return { titulo: titulo.slice(0, 180), caption: lineas.join("\n\n").slice(0, 2200), hashtags };
}
