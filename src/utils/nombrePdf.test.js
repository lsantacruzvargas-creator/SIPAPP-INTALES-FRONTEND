import test from "node:test";
import assert from "node:assert/strict";
import { nombrePdf } from "./nombrePdf.js";

test("nombrePdf termina con la razón social del destinatario", () => {
  assert.equal(nombrePdf("Factura F001-25", "MINERA ÑANDÚ S.A.C."), "Factura F001-25 - MINERA ÑANDÚ S.A.C.pdf");
  assert.equal(nombrePdf("Cotización N° 12-2026-INT/LS", "ACME  S.A."), "Cotización N° 12-2026-INT-LS - ACME S.A.pdf");
  assert.equal(nombrePdf("OC-0001", 'A/B "C"'), "OC-0001 - A-B -C-.pdf");
});

test("nombrePdf sin razón social deja solo la base", () => {
  assert.equal(nombrePdf("OT N° 15", ""), "OT N° 15.pdf");
  assert.equal(nombrePdf("OT N° 15", undefined), "OT N° 15.pdf");
});
