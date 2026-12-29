import assert from "node:assert/strict";
import test from "node:test";
import { extraerFicha, generarCopy, precioVisible, retirado } from "../app/lib/portada-copy";

// Fichas sintéticas: ningún dato ni foto real.
const activa = `Apartamento en venta
Urbanización: Sector DEMO
Zona: Municipio Ficticio
Precio: USD 85.000,00
Superficie: 88,50 m2
3 habitaciones, 2 baños, 1 puestos de estacionamiento
Estado: Activo
MLS #: DEMO-123
Comisión: dato interno que no debe salir
Contacto tercero: no debe salir`;

test("ficha activa sintética: extrae y el copy concuerda", () => {
  const { datos } = extraerFicha(activa);
  assert.equal(datos.tipo, "apartamento");
  assert.equal(datos.operacion, "venta");
  assert.equal(precioVisible(datos), "USD 85.000");
  assert.equal(datos.habitaciones, "3");
  const copy = generarCopy(datos);
  assert.match(copy.caption, /88,5 m²/);
  assert.doesNotMatch(copy.caption, /Comisión|Contacto tercero/);
});

test("local comercial: sin habitaciones, medios baños y estacionamiento público no es cantidad", () => {
  const { datos } = extraerFicha("Local comercial en alquiler\nPrecio: VES 10.000,00\n3 medios baños\nEstacionamiento público\nEstado: Activo");
  assert.equal(datos.habitaciones, "");
  assert.equal(datos.mediosBanos, "3");
  assert.equal(datos.estacionamiento, "publico");
  assert.match(generarCopy(datos).caption, /3 medios baños/);
});

test("retirada y precio sin moneda: se avisa y no se inventa", () => {
  const { datos, avisos } = extraerFicha("Casa en venta\nPrecio Referencial: 120000\nEstado: Withdrawn");
  assert.equal(retirado(datos), true);
  assert.equal(precioVisible(datos), "");
  assert.ok(avisos.some(a => a.includes("moneda")));
});
