import { test } from "node:test";
import assert from "node:assert/strict";
import {
  volumenMm3, pesoKg, precioCalculado, calculoValido, calculoParaGuardar, desgloseCalculo, necesitaTipoCambio,
  DENSIDADES, MATERIALES, TRATAMIENTOS,
} from "./calculoPrecio.js";

// Valores de la hoja «COTI MATERIAL» de COMO COTIZAR.xlsx.
const bloque = { forma: "bloque", largo: 650, ancho: 771, altura: 6.35, densidad: 7.85, costoKg: 6 };
const redondo = { forma: "redondo", diametro: 280, altura: 78, densidad: 7.85, costoKg: 6 };

test("bloque: volumen, peso y precio del Excel", () => {
  assert.equal(volumenMm3(bloque), 3182302.5);
  assert.ok(Math.abs(pesoKg(bloque) - 24.981074625) < 1e-9);
  assert.equal(precioCalculado(bloque), 149.89);
});

test("redondo: usa 3.1416 como el Excel", () => {
  assert.ok(Math.abs(volumenMm3(redondo) - 4802878.08) < 1e-6);
  assert.equal(precioCalculado(redondo), 226.22);
});

test("acepta los campos como texto del formulario", () => {
  assert.equal(precioCalculado({ ...bloque, largo: "650", ancho: "771", altura: "6.35", densidad: "7.85", costoKg: "6" }), 149.89);
});

test("sin medidas, densidad o costo el cálculo no es válido y da 0", () => {
  assert.equal(calculoValido(bloque), true);
  assert.equal(calculoValido({ ...bloque, ancho: "" }), false);
  assert.equal(calculoValido({ ...bloque, densidad: 0 }), false);
  assert.equal(calculoValido({ ...redondo, diametro: -1 }), false);
  assert.equal(precioCalculado({ ...bloque, ancho: "" }), 0);
});

test("calculoParaGuardar deja solo las medidas de la forma, en número", () => {
  assert.deepEqual(
    calculoParaGuardar({ ...redondo, diametro: "280", largo: "5", ancho: "5", densidadNombre: "Acero", material: "Acero A36", monedaCosto: "PEN" }),
    { forma: "redondo", diametro: 280, altura: 78, densidad: 7.85, densidadNombre: "Acero", material: "Acero A36", costoKg: 6, monedaCosto: "PEN" },
  );
});

test("las tablas no repiten nombres", () => {
  for (const tabla of [DENSIDADES, MATERIALES, TRATAMIENTOS]) {
    assert.equal(new Set(tabla.map((x) => x.nombre)).size, tabla.length);
  }
});

// Filas 26-27 del Excel: temple (4 US$/kg) y sub cero (1 US$/kg) de cuchillas sobre 24.98 kg = 124.91 US$.
const conTT = {
  ...bloque, monedaCosto: "PEN",
  tratamientos: [{ nombre: "Temple cuchillas", costoKg: 4, moneda: "USD" }, { nombre: "Sub cero cuchillas", costoKg: 1, moneda: "USD" }],
};

test("tratamiento térmico: peso × tarifa, sumado al material en la moneda de la cotización", () => {
  assert.deepEqual(desgloseCalculo({ ...conTT, tipoCambio: 3.4 }, "PEN"), { material: 149.89, tratamientos: 424.68, total: 574.56 });
  assert.deepEqual(desgloseCalculo({ ...conTT, tipoCambio: 3.4 }, "USD"), { material: 44.08, tratamientos: 124.91, total: 168.99 });
  assert.equal(precioCalculado({ ...conTT, tipoCambio: "3.4" }, "PEN"), 574.56);
});

test("con costos en otra moneda exige tipo de cambio", () => {
  assert.equal(necesitaTipoCambio(bloque, "PEN"), false);
  assert.equal(necesitaTipoCambio(conTT, "PEN"), true);
  assert.equal(necesitaTipoCambio({ ...bloque, monedaCosto: "PEN" }, "USD"), true);
  assert.equal(calculoValido(conTT, "PEN"), false);
  assert.equal(calculoValido({ ...conTT, tipoCambio: 3.4 }, "PEN"), true);
  assert.equal(calculoValido({ ...conTT, tipoCambio: 3.4, tratamientos: [{ nombre: "X", costoKg: "", moneda: "USD" }] }, "PEN"), false);
});

test("calculoParaGuardar lleva tratamientos y tipo de cambio solo si se usan", () => {
  const guardado = calculoParaGuardar({ ...conTT, tipoCambio: "3.4" }, "PEN");
  assert.deepEqual(guardado.tratamientos, conTT.tratamientos);
  assert.equal(guardado.tipoCambio, 3.4);
  const simple = calculoParaGuardar({ ...bloque, monedaCosto: "PEN", tratamientos: [], tipoCambio: "3.4" }, "PEN");
  assert.equal("tratamientos" in simple, false);
  assert.equal("tipoCambio" in simple, false);
});

// Tubo Ø280 con hueco Ø200 × 78 mm: 3.1416 × (140² − 100²) × 78 = 2 352 430.08 mm³.
const tubo = { forma: "tubo", diametro: 280, diametroInterior: 200, altura: 78, densidad: 7.85, costoKg: 6 };

test("tubo o barra perforada: cilindro exterior menos el hueco", () => {
  assert.ok(Math.abs(volumenMm3(tubo) - 2352430.08) < 1e-6);
  assert.ok(Math.abs(volumenMm3(tubo) - (volumenMm3(redondo) - volumenMm3({ ...redondo, diametro: 200 }))) < 1e-6);
  assert.equal(precioCalculado(tubo), 110.8);
});

test("tubo: sin hueco o con hueco igual o mayor al diámetro exterior no es válido", () => {
  assert.equal(calculoValido(tubo), true);
  assert.equal(calculoValido({ ...tubo, diametroInterior: "" }), false);
  assert.equal(calculoValido({ ...tubo, diametroInterior: 280 }), false);
  assert.equal(calculoValido({ ...tubo, diametroInterior: 300 }), false);
});

test("calculoParaGuardar del tubo lleva los dos diámetros y la longitud", () => {
  assert.deepEqual(
    calculoParaGuardar({ ...tubo, largo: "5", monedaCosto: "PEN" }),
    { forma: "tubo", diametro: 280, diametroInterior: 200, altura: 78, densidad: 7.85, densidadNombre: "", material: "", costoKg: 6, monedaCosto: "PEN" },
  );
});
