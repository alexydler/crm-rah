import { test, expect } from "@playwright/test";

const caracas = "11111111-1111-4111-8111-111111111111";
const valencia = "22222222-2222-4222-8222-222222222222";
const selectionKey = "crm:organizacion:mock:usuario-ab";

test("cambia inmobiliaria, borra formulario/ficha anterior y persiste solo selección", async ({ page }) => {
  const apiCalls: string[] = [];
  page.on("request", request => { if (new URL(request.url()).pathname.startsWith("/api/v2/")) apiCalls.push(request.url()); });
  await page.goto("/");
  const selector = page.getByRole("combobox", { name: "Inmobiliaria", exact: true });
  await expect(selector).toHaveValue(caracas);
  await expect(page.getByText("DEMO - Apartamento ficticio en Caracas", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Nuevo inmueble", exact: true }).click();
  await page.getByLabel("Título", { exact: true }).fill("Dato sin guardar de Caracas");
  await page.getByRole("combobox", { name: "Filtrar", exact: true }).selectOption("casa");
  await selector.selectOption(valencia);
  await expect(page.getByText("DEMO - Apartamento ficticio en Valencia", { exact: true })).toBeVisible();
  await expect(page.getByText("DEMO - Apartamento ficticio en Caracas", { exact: true })).toHaveCount(0);
  await expect(page.getByLabel("Título", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: "Filtrar", exact: true })).toHaveValue("todos");
  await page.reload();
  await expect(selector).toHaveValue(valencia);
  await page.getByRole("button", { name: "Nuevo inmueble", exact: true }).click();
  await expect(page.getByLabel("Título", { exact: true })).toHaveValue("");
  const stored = await page.evaluate(() => ({ local: { ...localStorage }, session: { ...sessionStorage } }));
  expect(stored.local).toEqual({});
  expect(stored.session).toEqual({ [selectionKey]: valencia });
  expect(apiCalls).toEqual([]);
});
test("cambio de agencia limpia galería, errores y URLs emitidas; asesor no sube fotos", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link").filter({ hasText: "DEMO - Apartamento ficticio en Caracas" }).click();
  await page.getByLabel("Subir fotografía ficticia").setInputFiles({ name: "DEMO.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWQAAAABJRU5ErkJggg==", "base64") });
  const image = page.getByRole("img", { name: "Fotografía DEMO del inmueble" });
  await expect(image).toBeVisible();
  const previousUrl = await image.getAttribute("src");
  await page.getByLabel("Subir fotografía ficticia").setInputFiles({ name: "DEMO.svg", mimeType: "image/svg+xml", buffer: Buffer.from("fixture") });
  await expect(page.getByRole("alert").filter({ hasText: "Solo se admiten fotografías" })).toBeVisible();
  const selector = page.getByRole("combobox", { name: "Inmobiliaria", exact: true });
  await selector.selectOption(valencia);
  await expect(page.getByRole("alert").filter({ hasText: "Solo se admiten fotografías" })).toHaveCount(0);
  await page.getByRole("link").filter({ hasText: "DEMO - Apartamento ficticio en Valencia" }).click();
  await expect(page.getByRole("heading", { name: "DEMO - Apartamento ficticio en Valencia" })).toBeVisible();
  await expect(page.getByRole("img")).toHaveCount(0);
  await expect(page.getByLabel("Subir fotografía ficticia")).toHaveCount(0);
  expect(await page.evaluate(async url => { try { await fetch(url!); return false; } catch { return true; } }, previousUrl)).toBe(true);
  await selector.selectOption(caracas);
  await page.getByRole("link").filter({ hasText: "DEMO - Apartamento ficticio en Caracas" }).click();
  await expect(image).toBeVisible();
  expect(await image.getAttribute("src")).not.toBe(previousUrl);
});
test("crea borrador DEMO y muestra precio con moneda explícita", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Nuevo inmueble", exact: true }).click();
  await page.getByLabel("Título", { exact: true }).fill("Casa ficticia de prueba");
  await page.getByLabel("Precio", { exact: true }).fill("125000.50");
  await page.getByLabel("Zona", { exact: true }).fill("Caracas - sector ficticio");
  await page.getByLabel("Referencia interna", { exact: true }).fill("PRUEBA-001");
  await page.getByRole("button", { name: "Guardar inmueble", exact: true }).click();
  await page.getByRole("link").filter({ hasText: "DEMO - Casa ficticia de prueba" }).click();
  await expect(page.getByRole("heading", { name: "DEMO - Casa ficticia de prueba" })).toBeVisible();
  await expect(page.locator(".detail-price")).toContainText("USD");
  await expect(page.locator(".heading-row .status")).toHaveText("borrador");
  await expect(page.getByText("Superficie construida", { exact: true })).toHaveCount(0);
});
test("ficha ajena muestra 404 sin título, precio ni galería de Caracas", async ({ page }) => {
  await page.addInitScript(({ key, id }) => sessionStorage.setItem(key, id), { key: selectionKey, id: valencia });
  await page.goto("/inmuebles/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1");
  await expect(page.getByRole("heading", { name: "Recurso no disponible" })).toBeVisible();
  await expect(page.locator(".error-screen .eyebrow")).toHaveText("404");
  await expect(page.getByText("DEMO - Apartamento ficticio en Caracas", { exact: true })).toHaveCount(0);
  await expect(page.locator(".detail-price,.gallery")).toHaveCount(0);
});
test("galería acepta imagen ficticia, sin desbordamiento horizontal en móvil", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link").filter({ hasText: "DEMO - Apartamento ficticio en Caracas" }).click();
  await page.getByLabel("Subir fotografía ficticia").setInputFiles({
    name: "DEMO-pixel.png", mimeType: "image/png",
    buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWQAAAABJRU5ErkJggg==", "base64"),
  });
  await expect(page.getByRole("img", { name: "Fotografía DEMO del inmueble" })).toBeVisible();
  await expect(page.getByRole("img")).toHaveAttribute("src", /^blob:/);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow).toBe(false);
});
test("filtro vacío y login explican claramente que es simulación", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("combobox", { name: "Filtrar", exact: true }).selectOption("terreno");
  await expect(page.getByText("No hay inmuebles para este filtro.")).toBeVisible();
  await page.goto("/login?motivo=sesion");
  await expect(page.getByRole("alert").filter({ hasText: "Tu sesión terminó" })).toBeVisible();
  await expect(page.getByText(/Modo mock: la sesión se simula iniciada/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Entrar a la DEMO" })).toBeVisible();
});

test("gerente confirma devolución con comentario y aprobación por separado", async ({ page }) => {
  await page.goto("/inmuebles/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1");
  const panel = page.getByRole("region", { name: "Borradores de contenido" });
  const draft = panel.getByRole("button", { name: /Recorrido por el apartamento de Caracas/ });
  await draft.click();
  await expect(panel.getByRole("heading", { name: /Recorrido por el apartamento de Caracas/ })).toBeFocused();
  await expect(panel.getByRole("button", { name: "Guardar cambios" })).toHaveCount(0);
  await panel.getByRole("button", { name: "Aprobar", exact: true }).click();
  await expect(panel.getByRole("button", { name: "Confirmar aprobación" })).toBeVisible();
  await expect(panel.getByText("Borrador aprobado.", { exact: true })).toHaveCount(0);
  await panel.getByRole("button", { name: "Cancelar" }).click();
  await expect(panel.getByRole("button", { name: "Aprobar", exact: true })).toBeFocused();
  await panel.getByRole("button", { name: "Devolver con cambios" }).click();
  const confirmReturn = panel.getByRole("button", { name: "Confirmar devolución" });
  await expect(confirmReturn).toBeDisabled();
  await panel.getByLabel("Comentario (obligatorio)").fill("  ");
  await expect(confirmReturn).toBeDisabled();
  await panel.getByLabel("Comentario (obligatorio)").fill("Indicar que la terraza es ficticia.");
  await confirmReturn.click();
  await expect(panel.getByText("Borrador devuelto con cambios.")).toBeVisible();
  await expect(panel.getByText("Indicar que la terraza es ficticia.")).toBeVisible();
  await panel.getByLabel("Estado de los borradores").selectOption("aprobado");
  await expect(panel.getByText("No hay borradores con este estado.")).toBeVisible();
  await panel.getByLabel("Estado de los borradores").selectOption("requiere_cambios");
  await expect(draft).toBeVisible();
  // La simulación es volátil; una sesión nueva permite probar el otro desenlace.
  await page.reload();
  await draft.click();
  await panel.getByRole("button", { name: "Aprobar", exact: true }).click();
  await panel.getByRole("button", { name: "Confirmar aprobación" }).click();
  await expect(panel.getByText("Borrador aprobado.")).toBeVisible();
  await expect(panel.getByText("Aprobación", { exact: true })).toBeVisible();
  await expect(panel.getByRole("button", { name: "Aprobar", exact: true })).toHaveCount(0);
});

test("asesor guarda todos los campos y reenvía su borrador sin arrastrar datos a otra agencia", async ({ page }) => {
  await page.addInitScript(({ key, id }) => sessionStorage.setItem(key, id), { key: selectionKey, id: valencia });
  await page.goto("/inmuebles/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1");
  const panel = page.getByRole("region", { name: "Borradores de contenido" });
  await panel.getByRole("button", { name: /Historia del apartamento de Valencia/ }).click();
  await expect(panel.getByText("Aclara que el recorrido es ilustrativo.")).toBeVisible();
  await expect(panel.getByRole("button", { name: "Aprobar", exact: true })).toHaveCount(0);
  await panel.getByLabel("Título", { exact: true }).fill("DEMO · Recorrido editado");
  await panel.getByRole("combobox", { name: "Formato", exact: true }).selectOption("carrusel");
  await panel.getByRole("textbox", { name: "Texto para Instagram (caption)", exact: true }).fill("Texto ficticio actualizado");
  await panel.getByRole("textbox", { name: "Guion", exact: true }).fill("Guion ficticio actualizado");
  await panel.getByLabel("Hashtags").fill("#Prueba, Ficticio");
  await expect(panel.getByRole("button", { name: "Reenviar a revisión", exact: true })).toBeDisabled();
  await panel.getByRole("button", { name: "Guardar cambios", exact: true }).click();
  await expect(panel.getByText("Cambios guardados.")).toBeVisible();
  await expect(panel.getByLabel("Hashtags")).toHaveValue("#Prueba #Ficticio");
  await panel.getByRole("button", { name: "Reenviar a revisión", exact: true }).click();
  await panel.getByRole("button", { name: "Confirmar reenvío", exact: true }).click();
  await expect(panel.getByText("Borrador reenviado a revisión.")).toBeVisible();
  await expect(panel.getByText("Reenvío a revisión", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
  await page.getByRole("combobox", { name: "Inmobiliaria", exact: true }).selectOption(caracas);
  await page.getByRole("link").filter({ hasText: "DEMO - Apartamento ficticio en Caracas" }).click();
  await expect(panel.getByRole("button", { name: /Recorrido por el apartamento de Caracas/ })).toBeVisible();
  await expect(page.getByText("DEMO · Recorrido editado")).toHaveCount(0);
});
