import assert from "node:assert/strict";
import test from "node:test";
import { allowedOnboardingPath } from "../lib/onboarding";

test("la lista de incorporación permite solo los tres POST exactos", () => {
  const base = "/api/v2/organizaciones";
  const id = "11111111-1111-4111-8111-111111111111";
  const aceptar = "/api/v2/me/invitaciones/aceptar";
  const emitir = `${base}/${id}/invitaciones`;
  for (const ruta of [base, aceptar, emitir]) {
    assert.equal(allowedOnboardingPath(ruta, "POST"), true);
    for (const otro of ["GET", "PATCH", "PUT", "DELETE", "OPTIONS", "post"]) {
      assert.equal(allowedOnboardingPath(ruta, otro), false);
    }
  }
  for (const ruta of [
    `${base}/`, `${base}/malformado/invitaciones`, `${base}/${id}/inmuebles`,
    `${emitir}/`, `${emitir}\n`, `${emitir}/otro`, `${emitir}?rol=gerente`,
    `${aceptar}/`, `${aceptar}?codigo=DEMO`, "/api/v2/me/organizaciones",
  ]) {
    assert.equal(allowedOnboardingPath(ruta, "POST"), false, ruta);
  }
});
