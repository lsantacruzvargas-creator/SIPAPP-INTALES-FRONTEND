import { test } from "node:test";
import assert from "node:assert/strict";
import {
  volumenMm3, pesoKg, costosMaterial, totalesCalculo, calculoValido, materialValido, calculoParaGuardar, necesitaTipoCambio,
  normalizarCalculo, precioDeCalculo, desarrolloValido, totalDesarrollo, materialVacio,
  DENSIDADES, MATERIALES, TRATAMIENTOS, totalMaquinas,
} from "./calculoPrecio.js";

// Valores de la hoja «COTI MATERIAL» de COMO COTIZAR.xlsx.
const bloque = { forma: "bloque", largo: 650, ancho: 771, altura: 6.35, densidad: 7.85, costoKg: 6, monedaCosto: "PEN" };
const redondo = { forma: "redondo", diametro: 280, altura: 78, densidad: 7.85, costoKg: 6, monedaCosto: "PEN" };
// Tubo Ø280 con hueco Ø200 × 78 mm: 3.1416 × (140² − 100²) × 78 = 2 352 430.08 mm³.
const tubo = { forma: "tubo", diametro: 280, diametroInterior: 200, altura: 78, densidad: 7.85, costoKg: 6, monedaCosto: "PEN" };
const calc = (materiales, extra = {}) => ({ materiales, utilidad: 0, tipoCambio: "", ...extra });

test("bloque: volumen, peso y costo del Excel", () => {
  assert.equal(volumenMm3(bloque), 3182302.5);
  assert.ok(Math.abs(pesoKg(bloque) - 24.981074625) < 1e-9);
  assert.equal(costosMaterial(bloque, "PEN").material, 149.89);
});

test("redondo: usa 3.1416 como el Excel", () => {
  assert.ok(Math.abs(volumenMm3(redondo) - 4802878.08) < 1e-6);
  assert.equal(costosMaterial(redondo, "PEN").total, 226.22);
});

test("tubo o barra perforada: cilindro exterior menos el hueco", () => {
  assert.ok(Math.abs(volumenMm3(tubo) - 2352430.08) < 1e-6);
  assert.equal(costosMaterial(tubo, "PEN").total, 110.8);
  assert.equal(materialValido(tubo), true);
  assert.equal(materialValido({ ...tubo, diametroInterior: "" }), false);
  assert.equal(materialValido({ ...tubo, diametroInterior: 280 }), false);
});

test("acepta los campos como texto del formulario", () => {
  assert.equal(costosMaterial({ ...bloque, largo: "650", ancho: "771", altura: "6.35", densidad: "7.85", costoKg: "6" }, "PEN").total, 149.89);
});

test("sin medidas, densidad o costo el material no es válido", () => {
  assert.equal(materialValido(bloque), true);
  assert.equal(materialValido({ ...bloque, ancho: "" }), false);
  assert.equal(materialValido({ ...bloque, densidad: 0 }), false);
  assert.equal(materialValido({ ...redondo, diametro: -1 }), false);
});

// Filas 26-27 del Excel: temple (4 US$/kg) y sub cero (1 US$/kg) de cuchillas sobre 24.98 kg = 124.91 US$.
const conTT = {
  ...bloque,
  tratamientos: [{ nombre: "Temple cuchillas", costoKg: 4, moneda: "USD" }, { nombre: "Sub cero cuchillas", costoKg: 1, moneda: "USD" }],
};

test("tratamiento térmico: peso × tarifa, en la moneda de la cotización", () => {
  const pen = costosMaterial(conTT, "PEN", 3.4);
  assert.deepEqual([pen.material, pen.tratamientos, pen.total], [149.89, 424.68, 574.56]);
  const usd = costosMaterial(conTT, "USD", "3.4");
  assert.deepEqual([usd.material, usd.tratamientos, usd.total], [44.08, 124.91, 168.99]);
});

test("con costos en otra moneda exige tipo de cambio", () => {
  assert.equal(necesitaTipoCambio(calc([bloque]), "PEN"), false);
  assert.equal(necesitaTipoCambio(calc([bloque, conTT]), "PEN"), true);
  assert.equal(necesitaTipoCambio(calc([bloque]), "USD"), true);
  assert.equal(calculoValido(calc([conTT]), "PEN"), false);
  assert.equal(calculoValido(calc([conTT], { tipoCambio: 3.4 }), "PEN"), true);
});

test("horas hombre, horas máquina y costos por desarrollo se suman como monto", () => {
  const m = { ...bloque, horasHombre: "120", horasMaquina: 80.5, desarrollo: [{ descripcion: "Electrodos", precio: "35" }, { descripcion: "Pernos", precio: 14.5 }] };
  assert.deepEqual(costosMaterial(m, "PEN"), {
    material: 149.89, tratamientos: 0, horasHombre: 120, horasMaquina: 80.5, desarrollo: 49.5, total: 399.89,
  });
  assert.equal(totalDesarrollo(m.desarrollo), 49.5);
});

test("desarrollo: una fila necesita texto y precio; la vacía se ignora", () => {
  assert.equal(desarrolloValido([{ descripcion: "", precio: "" }, { descripcion: "Pernos", precio: 5 }]), true);
  assert.equal(desarrolloValido([{ descripcion: "Pernos", precio: "" }]), false);
  assert.equal(desarrolloValido([{ descripcion: " ", precio: 5 }]), false);
  assert.equal(materialValido({ ...bloque, desarrollo: [{ descripcion: "Pernos", precio: 0 }] }), false);
});

test("varios materiales: se suman y la utilidad va una sola vez sobre el costo", () => {
  const t = totalesCalculo(calc([bloque, redondo], { utilidad: 25 }), "PEN");
  assert.deepEqual(t.materiales.map((m) => m.total), [149.89, 226.22]);
  assert.deepEqual([t.costo, t.utilidad, t.precio], [376.11, 94.03, 470.14]);
  assert.equal(calculoValido(calc([bloque, { ...redondo, altura: "" }]), "PEN"), false);
  assert.equal(calculoValido(calc([]), "PEN"), false);
});

test("calculoParaGuardar: materiales limpios, utilidad y precio calculado", () => {
  const guardado = calculoParaGuardar(calc([
    { ...materialVacio(), ...redondo, largo: "5", densidadNombre: "Acero", material: "Acero A36", horasHombre: "10",
      desarrollo: [{ descripcion: " Pernos ", precio: "5" }, { descripcion: "", precio: "" }] },
  ], { utilidad: "20", tipoCambio: "3.4" }), "PEN");
  assert.deepEqual(guardado, {
    materiales: [{
      cantidad: 1, forma: "redondo", diametro: 280, altura: 78, densidad: 7.85, densidadNombre: "Acero", material: "Acero A36",
      costoKg: 6, monedaCosto: "PEN", horasHombre: 10, horasMaquina: 0, desarrollo: [{ descripcion: "Pernos", precio: 5 }],
    }],
    utilidad: 20,
    precio: 289.46,
  });
  const conTC = calculoParaGuardar(calc([conTT], { tipoCambio: "3.4" }), "PEN");
  assert.equal(conTC.tipoCambio, 3.4);
  assert.deepEqual(conTC.materiales[0].tratamientos, conTT.tratamientos);
});

test("el primer formato (un material suelto, sin utilidad) se lee como un material", () => {
  const viejo = { ...conTT, tipoCambio: 3.4 };
  const n = normalizarCalculo(viejo);
  assert.equal(n.materiales.length, 1);
  assert.equal(n.utilidad, 0);
  assert.equal(n.tipoCambio, 3.4);
  assert.equal(totalesCalculo(n, "PEN").precio, 574.56);
  assert.equal(precioDeCalculo(viejo, "PEN"), 574.56);
  assert.equal(precioDeCalculo({ materiales: [bloque], utilidad: 20, precio: 179.87 }, "PEN"), 179.87);
  assert.equal(normalizarCalculo(null).materiales.length, 1);
});

test("las tablas no repiten nombres", () => {
  for (const tabla of [DENSIDADES, MATERIALES, TRATAMIENTOS]) {
    assert.equal(new Set(tabla.map((x) => x.nombre)).size, tabla.length);
  }
});

test("cantidad por material: multiplica su material y su tratamiento; horas y desarrollo entran una vez", () => {
  const m = { ...conTT, cantidad: "10", horasHombre: 120, horasMaquina: 80, desarrollo: [{ descripcion: "Pernos", precio: 50 }] };
  assert.deepEqual(costosMaterial(m, "PEN", 3.4),
    { material: 1498.86, tratamientos: 4246.78, horasHombre: 120, horasMaquina: 80, desarrollo: 50, total: 5995.65 });
  // Cada material con su cantidad: 10 del primero y 2 del redondo (226.22 c/u).
  const t = totalesCalculo(calc([m, { ...redondo, cantidad: 2 }], { utilidad: 20, tipoCambio: 3.4 }), "PEN");
  assert.deepEqual(t.materiales.map((x) => x.total), [5995.65, 452.43]);
  assert.deepEqual([t.costo, t.utilidad, t.precio], [6448.08, 1289.62, 7737.7]);
});

test("cantidad por material: obligatoria y mayor que 0; se guarda en el material", () => {
  assert.equal(materialValido({ ...bloque, cantidad: "" }), false);
  assert.equal(materialValido({ ...bloque, cantidad: 0 }), false);
  assert.equal(materialValido({ ...bloque, cantidad: 3 }), true);
  const g = calculoParaGuardar(calc([{ ...bloque, cantidad: "3" }]), "PEN");
  assert.deepEqual([g.materiales[0].cantidad, g.precio, "cantidad" in g], [3, 449.66, false]);
  assert.equal(normalizarCalculo(g).materiales[0].cantidad, 3);
  assert.equal(normalizarCalculo({ materiales: [bloque] }).materiales[0].cantidad, 1);
});

test("la cantidad que fue por ítem pasa a los materiales que no traen la suya", () => {
  const n = normalizarCalculo({ cantidad: 10, materiales: [bloque, { ...redondo, cantidad: 2 }], utilidad: 20 });
  assert.deepEqual(n.materiales.map((m) => m.cantidad), [10, 2]);
  assert.equal("cantidad" in n, false);
});

test("horas máquina: suma de tarifa × horas de cada máquina, una sola vez por material", () => {
  const maquinas = [{ maquina: "a", nombre: "Torno CNC", tarifaHora: 60, horas: "2.5" }, { maquina: "b", nombre: "Fresadora", tarifaHora: 45, horas: 4 }];
  // Con máquinas, el monto suelto anterior ya no cuenta.
  const m = { ...bloque, cantidad: 10, horasMaquina: 999, maquinas };
  assert.equal(costosMaterial(m, "PEN").horasMaquina, 330);
  assert.equal(costosMaterial(m, "PEN").total, 1828.86);
  // La tarifa del módulo está en soles: una cotización en dólares la convierte.
  assert.equal(totalMaquinas(maquinas, "USD", 3.3), 100);
  const soloMaquinas = { ...bloque, monedaCosto: "USD", maquinas };
  assert.equal(necesitaTipoCambio(calc([soloMaquinas]), "USD"), true);
  assert.equal(necesitaTipoCambio(calc([{ ...soloMaquinas, maquinas: [] }]), "USD"), false);
  const guardado = calculoParaGuardar(calc([{ ...bloque, maquinas: [...maquinas, { maquina: "c", nombre: "Sierra", tarifaHora: 20, horas: "" }] }]), "PEN");
  assert.equal(guardado.materiales[0].horasMaquina, 330);
  assert.deepEqual(guardado.materiales[0].maquinas, [
    { maquina: "a", nombre: "Torno CNC", tarifaHora: 60, horas: 2.5 }, { maquina: "b", nombre: "Fresadora", tarifaHora: 45, horas: 4 },
  ]);
});

test("un cálculo anterior a la lista de máquinas conserva su monto de horas máquina", () => {
  const n = normalizarCalculo({ materiales: [{ ...bloque, horasMaquina: 80 }], utilidad: 0 });
  assert.deepEqual(n.materiales[0].maquinas, []);
  assert.equal(costosMaterial(n.materiales[0], "PEN").horasMaquina, 80);
  assert.equal(calculoParaGuardar(n, "PEN").materiales[0].horasMaquina, 80);
});

test("el acabado oscuro va en soles", () => {
  assert.deepEqual(TRATAMIENTOS.find((t) => t.nombre === "Acabado oscuro"), { nombre: "Acabado oscuro", costo: 12, moneda: "PEN" });
});
