import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import { createSession, getSession, SESSION_COOKIE } from "../app/lib/server/session";

test("BFF real: bearer solo servidor, CSRF, rutas permitidas y 401 tardío", async t => {
  const previous = process.env.NEXT_PUBLIC_USE_MOCKS;
  process.env.NEXT_PUBLIC_USE_MOCKS = "false";
  t.after(() => { if (previous === undefined) delete process.env.NEXT_PUBLIC_USE_MOCKS; else process.env.NEXT_PUBLIC_USE_MOCKS = previous; });
  const { GET, POST } = await import("../app/api/v2/[...path]/route");
  const session = createSession("DEMO-token-servidor", 60);
  const newerSession = createSession("DEMO-token-nuevo", 60);
  const org = "11111111-1111-4111-8111-111111111111";
  const path = `/api/v2/organizaciones/${org}/inmuebles`;
  let status = 200;
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (url: URL, options: RequestInit) => {
    calls++;
    assert.equal(url.pathname, path);
    assert.equal(new Headers(options.headers).get("authorization"), "Bearer DEMO-token-servidor");
    assert.equal(new Headers(options.headers).get("x-organization-id"), null);
    return Response.json(status === 200 ? [] : { detail: "error ficticio privado" }, { status });
  });
  const headers = { cookie: `${SESSION_COOKIE}=${session}`, authorization: "Bearer NO-CONFIAR-CLIENTE" };
  assert.equal((await GET(new NextRequest(`http://localhost:3000${path}`, { headers }))).status, 200);
  assert.equal((await POST(new NextRequest(`http://localhost:3000${path}`, { method: "POST", headers: { ...headers, origin: "https://ajeno.invalid", "content-type": "application/json" }, body: "{}" }))).status, 403);
  assert.equal(calls, 1);
  assert.equal((await GET(new NextRequest("http://localhost:3000/api/v2/miembros", { headers }))).status, 404);
  status = 503;
  const unavailable = await GET(new NextRequest(`http://localhost:3000${path}`, { headers }));
  assert.equal(unavailable.status, 503);
  assert.equal(unavailable.headers.get("set-cookie"), null);
  assert.ok(getSession(session), "un 503 no cierra la sesión BFF");
  status = 401;
  const expired = await GET(new NextRequest(`http://localhost:3000${path}`, { headers }));
  assert.equal(expired.status, 401);
  assert.equal(expired.headers.get("set-cookie"), null);
  assert.equal(getSession(session), undefined);
  assert.ok(getSession(newerSession), "un 401 de la sesión antigua no revoca la nueva");
  assert.ok(!(await expired.text()).includes("privado"));
});

test("BFF borradores: allowlist por método y filtros de colección, sesión y errores opacos", async t => {
  const previous = { mocks: process.env.NEXT_PUBLIC_USE_MOCKS, appUrl: process.env.APP_URL };
  const origin = "http://localhost:3179";
  process.env.NEXT_PUBLIC_USE_MOCKS = "false";
  process.env.APP_URL = origin;
  t.after(() => {
    if (previous.mocks === undefined) delete process.env.NEXT_PUBLIC_USE_MOCKS; else process.env.NEXT_PUBLIC_USE_MOCKS = previous.mocks;
    if (previous.appUrl === undefined) delete process.env.APP_URL; else process.env.APP_URL = previous.appUrl;
  });
  const { GET, PATCH, POST } = await import("../app/api/v2/[...path]/route");
  const session = createSession("DEMO-token-borradores", 60);
  const org = "11111111-1111-4111-8111-111111111111";
  const inmueble = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
  const collection = `/api/v2/organizaciones/${org}/borradores-contenido`;
  const detail = `${collection}/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2`;
  const revisions = `${detail}/revisiones`;
  const calls: { path: string; method?: string; body?: string }[] = [];
  let status = 200;
  t.mock.method(globalThis, "fetch", async (url: URL, init: RequestInit) => {
    assert.equal(new Headers(init.headers).get("Authorization"), "Bearer DEMO-token-borradores");
    calls.push({ path: url.pathname + url.search, method: init.method, body: init.body?.toString() });
    return Response.json(status === 200 ? [] : { detail: "Texto privado de la API" }, { status });
  });
  const request = (path: string, method = "GET", options: { cookie?: boolean; origin?: string } = {}) => new NextRequest(origin + path, {
    method, headers: {
      ...(options.cookie === false ? {} : { cookie: `${SESSION_COOKIE}=${session}` }),
      origin: options.origin ?? origin,
      "content-type": "application/json",
    }, ...(method === "GET" ? {} : { body: '{"version":1}' }),
  });

  const query = `${collection}?inmueble_id=${inmueble}&estado=aprobado`;
  assert.equal((await GET(request(query, "GET", { cookie: false }))).status, 401);
  assert.equal((await POST(request(collection, "POST"))).status, 200); // crear borrador post (portada y copy)
  assert.equal((await POST(request(detail, "POST"))).status, 404);
  assert.equal((await PATCH(request(revisions, "PATCH"))).status, 404);
  assert.equal((await GET(request(`${detail}/atributos`))).status, 404);
  assert.equal((await GET(request(`${collection}/invalido`))).status, 404);
  for (const path of [
    collection, `${collection}?inmueble_id=no`, `${query}&tipo=casa`, `${query}&inmueble_id=${inmueble}`,
    `${query}&estado=requiere_cambios`, `${collection}?inmueble_id=${inmueble}&estado=borrador`,
    `${detail}?inmueble_id=${inmueble}`, `${revisions}?estado=aprobado`,
    `/api/v2/organizaciones/${org}/inmuebles?inmueble_id=${inmueble}`,
  ]) assert.equal((await GET(request(path))).status, 422, path);
  assert.equal((await POST(request(revisions, "POST", { origin: "https://ajeno.invalid" }))).status, 403);
  assert.equal((await PATCH(request(detail, "PATCH", { origin: "https://ajeno.invalid" }))).status, 403);
  assert.equal(calls.length, 1);
  assert.equal((await GET(request(query))).status, 200);
  assert.equal((await GET(request(detail))).status, 200);
  assert.equal((await GET(request(revisions))).status, 200);
  assert.equal((await PATCH(request(detail, "PATCH"))).status, 200);
  assert.equal((await POST(request(revisions, "POST"))).status, 200);
  assert.deepEqual(calls.map(({ path, method }) => [method, path]), [
    ["POST", collection], ["GET", query], ["GET", detail], ["GET", revisions], ["PATCH", detail], ["POST", revisions],
  ]);
  assert.equal(calls[4].body, '{"version":1}');
  assert.equal(calls[5].body, '{"version":1}');
  for (status of [403, 404, 409, 422]) {
    const response = await PATCH(request(detail, "PATCH"));
    assert.equal(response.status, status);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.ok(!(await response.text()).includes("privado"));
  }
  assert.ok(getSession(session));
});

test("BFF de incorporación: bandera, sesión y Origin propio en los tres POST", async t => {
  const anterior = process.env.APP_URL;
  process.env.APP_URL = "http://localhost:3000";
  t.after(() => { if (anterior === undefined) delete process.env.APP_URL; else process.env.APP_URL = anterior; });
  const { GET, POST } = await import("../app/api/v2/[...path]/route");
  const activo = process.env.NEXT_PUBLIC_ENABLE_ONBOARDING_DEMO === "true";
  const base = "/api/v2/organizaciones";
  const aceptar = "/api/v2/me/invitaciones/aceptar";
  const origen = "http://localhost:3000";
  const sesion = createSession("DEMO-bearer-BFF", 60);
  const codigo = "codigo-ficticio-en-el-cuerpo";
  const casos = [
    [base, { slug: "demo", nombre_comercial: "DEMO" }, 201],
    [`${base}/11111111-1111-4111-8111-111111111111/invitaciones`, { rol: "consulta" }, 201],
    [aceptar, { codigo }, 200],
  ] as const;
  const upstream = t.mock.method(globalThis, "fetch", async (url: URL, options: RequestInit) => {
    const esperado = casos.find(([ruta]) => ruta === url.pathname);
    assert.ok(esperado);
    assert.equal(url.search, "");
    assert.equal(options.method, "POST");
    assert.equal(new Headers(options.headers).get("authorization"), "Bearer DEMO-bearer-BFF");
    assert.deepEqual(JSON.parse(String(options.body)), esperado[1]);
    return Response.json({ resultado: "DEMO" }, { status: esperado[2] });
  });
  for (const [ruta, datos, resultado] of casos) {
    const req = (origin?: string, cookie?: string, path: string = ruta) => new NextRequest(`${origen}${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(origin && { origin }),
        ...(cookie && { cookie: `${SESSION_COOKIE}=${cookie}` }),
      },
      body: JSON.stringify(datos),
    });
    const llamadas = upstream.mock.callCount();
    assert.equal((await GET(new NextRequest(`${origen}${ruta}`, {
      headers: { cookie: `${SESSION_COOKIE}=${sesion}` },
    }))).status, 404);
    assert.equal((await POST(req(origen))).status, activo ? 401 : 404);
    assert.equal((await POST(req(undefined, sesion))).status, activo ? 403 : 404);
    assert.equal((await POST(req("https://ajeno.invalid", sesion))).status, activo ? 403 : 404);
    assert.equal((await POST(req(origen, sesion, `${ruta}?extra=demo`))).status, activo ? 422 : 404);
    assert.equal(upstream.mock.callCount(), llamadas);
    const respuesta = await POST(req(origen, sesion));
    assert.equal(respuesta.status, activo ? resultado : 404);
    assert.equal(respuesta.headers.get("cache-control"), "no-store");
    assert.equal(respuesta.headers.get("set-cookie"), null);
    assert.equal(upstream.mock.callCount(), llamadas + Number(activo));
  }
});
