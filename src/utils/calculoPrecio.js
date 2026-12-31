import { r2 } from "./redondeo.js";

// Tablas de la hoja «COTI MATERIAL» de COMO COTIZAR.xlsx (el Excel del vendedor).
// Densidad en g/cm³; costo por kilo en la moneda indicada.
export const DENSIDADES = [
  { nombre: "Acero", valor: 7.85 },
  { nombre: "Aluminio", valor: 2.75 },
  { nombre: "Duraluminio", valor: 2.81 },
  { nombre: "Acero inoxidable", valor: 8 },
  { nombre: "Fierro fundido", valor: 7.8 },
  { nombre: "Cobre / Bronce", valor: 8.75 },
  { nombre: "Silicona", valor: 1.8 },
];

export const MATERIALES = [
  { nombre: "Acero A36", costo: 6, moneda: "PEN" },
  { nombre: "Acero 1045", costo: 2.5, moneda: "USD" },
  { nombre: "Acero 1045 (Bohler)", costo: 4.5, moneda: "USD" },
  { nombre: "Acero 4140 (VCL)", costo: 3.2, moneda: "USD" },
  { nombre: "Acero 4140 (VCL) (Bohler)", costo: 2.5, moneda: "USD" },
  { nombre: "Acero 4340 (VCN)", costo: 4, moneda: "USD" },
  { nombre: "Acero 4340 (VCN) (Bohler)", costo: 3.75, moneda: "USD" },
  { nombre: "ECN", costo: 4.5, moneda: "USD" },
  { nombre: "ECN (Bohler)", costo: 8.5, moneda: "USD" },
  { nombre: "P20", costo: 3.85, moneda: "USD" },
  { nombre: "P20 (Bohler)", costo: 5.1, moneda: "USD" },
  { nombre: "P20 + Ni", costo: 5.2, moneda: "USD" },
  { nombre: "Aluminio", costo: 16, moneda: "USD" },
  { nombre: "Duraluminio", costo: 22, moneda: "USD" },
  { nombre: "Bronce - Cu SAE 65", costo: 72, moneda: "PEN" },
  { nombre: "Bronce SAE 430", costo: 76, moneda: "PEN" },
  { nombre: "Inoxidable 304 / 1.4306", costo: 35, moneda: "PEN" },
  { nombre: "Inoxidable 306", costo: 40, moneda: "PEN" },
  { nombre: "Antinit 316 / 316 L / 1.4404", costo: 12, moneda: "USD" },
  { nombre: "KWB", costo: 10, moneda: "USD" },
  { nombre: "KWB (Bohler)", costo: 7.9, moneda: "USD" },
  { nombre: "KNB", costo: 6.9, moneda: "USD" },
  { nombre: "2344 ESR / H13", costo: 16, moneda: "USD" },
  { nombre: "Fundición nodular", costo: 3.3, moneda: "USD" },
  { nombre: "Fundición gris", costo: 3, moneda: "USD" },
  { nombre: "Nylon reforzado", costo: 6, moneda: "PEN" },
  { nombre: "D2", costo: 12, moneda: "USD" },
  { nombre: "Ferrocel", costo: 16, moneda: "USD" },
  { nombre: "Fierro fundido", costo: 16, moneda: "PEN" },
];

// Tarifa por kilo de pieza. Las de Bohler y el Chronit están en soles en el Excel; el acabado oscuro
// también va en soles (corrección del usuario, 2026-12-31).
export const TRATAMIENTOS = [
  { nombre: "Temple cuchillas", costo: 4, moneda: "USD" },
  { nombre: "Sub cero cuchillas", costo: 1, moneda: "USD" },
  { nombre: "Temple general", costo: 5.5, moneda: "USD" },
  { nombre: "Sub cero general", costo: 1.65, moneda: "USD" },
  { nombre: "Temple en H13", costo: 8.7, moneda: "USD" },
  { nombre: "Sub cero en H13", costo: 1.7, moneda: "USD" },
  { nombre: "Nitrurado", costo: 5.8, moneda: "USD" },
  { nombre: "2do nitrurado", costo: 8.7, moneda: "USD" },
  { nombre: "3er nitrurado", costo: 11.6, moneda: "USD" },
  { nombre: "Cementado 0.9-1 mm profundidad", costo: 5.6, moneda: "USD" },
  { nombre: "Cementado 1-2 mm profundidad", costo: 6.5, moneda: "USD" },
  { nombre: "Acabado oscuro", costo: 12, moneda: "PEN" },
  { nombre: "Temple y revenido (Bohler)", costo: 18.2, moneda: "PEN" },
  { nombre: "Sub cero (Bohler)", costo: 6.1, moneda: "PEN" },
  { nombre: "Templado de Chronit", costo: 12.3, moneda: "PEN" },
];

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

export const FORMAS = ["bloque", "redondo", "tubo"];

// 3.1416 y no Math.PI: es el valor del Excel, y el vendedor compara contra él.
const PI_EXCEL = 3.1416;

// Medidas en mm → mm³.
export function volumenMm3(c) {
  // Tubo o barra perforada: el cilindro de fuera menos el hueco. Un hueco igual o mayor que el
  // diámetro exterior no es una pieza: volumen 0, y el cálculo no es válido.
  if (c.forma === "tubo") {
    const fuera = num(c.diametro) / 2;
    const dentro = num(c.diametroInterior) / 2;
    return dentro > 0 && dentro < fuera ? PI_EXCEL * (fuera * fuera - dentro * dentro) * num(c.altura) : 0;
  }
  if (c.forma === "redondo") {
    const radio = num(c.diametro) / 2;
    return PI_EXCEL * radio * radio * num(c.altura);
  }
  return num(c.largo) * num(c.ancho) * num(c.altura);
}

// g/cm³ × mm³ / 1.000.000 = kg.
export const pesoKg = (c) => num(c.densidad) * volumenMm3(c) / 1e6;

const monedaDe = (m) => (m === "USD" ? "USD" : "PEN");

// Pasa un monto a la moneda de la cotización con el tipo de cambio del cálculo (soles por dólar).
function aMoneda(monto, de, a, tc) {
  if (monedaDe(de) === monedaDe(a)) return monto;
  if (!(tc > 0)) return 0;
  return monedaDe(a) === "PEN" ? monto * tc : monto / tc;
}

export const UTILIDADES = [20, 25, 30, 35];

export const materialVacio = () => ({
  cantidad: 1, forma: "bloque", largo: "", ancho: "", altura: "", diametro: "", diametroInterior: "",
  densidad: "", densidadNombre: "", material: "", costoKg: "", monedaCosto: "PEN",
  tratamientos: [], horasHombre: "", horasMaquina: "", maquinas: [], desarrollo: [],
});

export const calculoVacio = () => ({ materiales: [materialVacio()], utilidad: UTILIDADES[0], tipoCambio: "" });

// Un ítem puede llevar varios materiales (un sujetador con acero y bronce). El primer formato
// guardado (2026-12-30) era un solo material con sus campos sueltos y sin utilidad: se lee como tal.
export function normalizarCalculo(c) {
  if (!c) return calculoVacio();
  const material = (m) => ({ ...materialVacio(), ...m, tratamientos: m.tratamientos || [], maquinas: m.maquinas || [], desarrollo: m.desarrollo || [] });
  if (!Array.isArray(c.materiales) || !c.materiales.length) {
    const { tipoCambio, ...suelto } = c;
    return { materiales: [material(suelto)], utilidad: 0, tipoCambio: tipoCambio ?? "" };
  }
  // Por unas horas (2026-12-30) la cantidad fue una sola por ítem: pasa a cada material que no traiga la suya.
  const materiales = c.materiales.map((m) => material({ ...m, cantidad: m.cantidad ?? c.cantidad ?? 1 }));
  return { materiales, utilidad: num(c.utilidad), tipoCambio: c.tipoCambio ?? "" };
}

const cantidadDe = (m) => (m.cantidad === undefined ? 1 : num(m.cantidad));

// Horas máquina: las máquinas del módulo Máquinas que usa el material, cada una tarifa por hora ×
// horas. La tarifa del módulo está en soles; se guarda la del momento junto con el cálculo.
const costoMaquinas = (maquinas, moneda, tc) =>
  (maquinas || []).reduce((s, q) => s + num(q.horas) * aMoneda(num(q.tarifaHora), "PEN", moneda, num(tc)), 0);
export const totalMaquinas = (maquinas, moneda, tc) => r2(costoMaquinas(maquinas, moneda, tc));

// Un cálculo anterior a la lista de máquinas (2026-12-31) trae las horas máquina como monto suelto.
const horasMaquinaDe = (m, moneda, tc) =>
  ((m.maquinas || []).length ? costoMaquinas(m.maquinas, moneda, tc) : num(m.horasMaquina));

// Costo de un material del ítem, en `moneda`. Cada material lleva su cantidad (un ítem usa distintas
// cantidades de cada uno): el material (PV = ρ × Cm × V) y sus tratamientos térmicos (peso × tarifa)
// van por pieza y se multiplican por ella; horas hombre y costos por desarrollo se escriben como
// monto, ya en la moneda de la cotización, y junto con las horas máquina entran una sola vez
// (decisión del usuario, 2026-12-30).
export function costosMaterial(m, moneda, tipoCambio) {
  const peso = pesoKg(m) * cantidadDe(m);
  const tc = num(tipoCambio);
  const monto = (x) => peso * aMoneda(num(x.costoKg), x.moneda, moneda, tc);
  const material = monto({ costoKg: m.costoKg, moneda: m.monedaCosto });
  const tratamientos = (m.tratamientos || []).reduce((s, t) => s + monto(t), 0);
  const horasHombre = num(m.horasHombre);
  const horasMaquina = horasMaquinaDe(m, moneda, tc);
  const desarrollo = totalDesarrollo(m.desarrollo);
  return {
    material: r2(material), tratamientos: r2(tratamientos), horasHombre: r2(horasHombre), horasMaquina: r2(horasMaquina),
    desarrollo, total: r2(material + tratamientos + horasHombre + horasMaquina + desarrollo),
  };
}

export const totalDesarrollo = (filas) => r2((filas || []).reduce((s, d) => s + num(d.precio), 0));

// Una fila de desarrollo vale con texto y precio; una vacía se descarta al guardar.
const filaVacia = (d) => !String(d.descripcion || "").trim() && !num(d.precio);
export const desarrolloValido = (filas) =>
  (filas || []).every((d) => filaVacia(d) || (String(d.descripcion || "").trim() && num(d.precio) > 0));

const necesitaTC = (m, moneda) =>
  [{ costoKg: m.costoKg, moneda: m.monedaCosto }, ...(m.tratamientos || [])]
    .some((x) => num(x.costoKg) > 0 && monedaDe(x.moneda) !== monedaDe(moneda))
  || (monedaDe(moneda) !== "PEN" && (m.maquinas || []).some((q) => num(q.horas) > 0 && num(q.tarifaHora) > 0));

// Algún costo por kilo, o la tarifa de una máquina, está en otra moneda que la cotización.
export const necesitaTipoCambio = (calc, moneda) => calc.materiales.some((m) => necesitaTC(m, moneda));

export const materialValido = (m) =>
  cantidadDe(m) > 0 && volumenMm3(m) > 0 && num(m.densidad) > 0 && num(m.costoKg) > 0
  && (m.tratamientos || []).every((t) => num(t.costoKg) > 0)
  && desarrolloValido(m.desarrollo);

// Costo = suma de los materiales, que es lo que cuesta una unidad del ítem; la utilidad es un
// porcentaje de ese costo, una sola por ítem. `precio` es el unitario que va a la fila.
export function totalesCalculo(calc, moneda) {
  const materiales = calc.materiales.map((m) => costosMaterial(m, moneda, calc.tipoCambio));
  const costo = r2(materiales.reduce((s, m) => s + m.total, 0));
  const utilidad = r2(costo * num(calc.utilidad) / 100);
  return { materiales, costo, utilidad, precio: r2(costo + utilidad) };
}

export const calculoValido = (calc, moneda) =>
  calc.materiales.length > 0 && calc.materiales.every(materialValido)
  && (!necesitaTipoCambio(calc, moneda) || num(calc.tipoCambio) > 0);

// Precio del cálculo guardado en un ítem (los del primer formato no lo traen: se recalcula).
export const precioDeCalculo = (calculo, moneda) =>
  (calculo?.precio != null ? num(calculo.precio) : totalesCalculo(normalizarCalculo(calculo), moneda).precio);

function materialParaGuardar(m, moneda, tipoCambio) {
  const forma = FORMAS.includes(m.forma) ? m.forma : "bloque";
  const medidas = forma === "tubo"
    ? { diametro: num(m.diametro), diametroInterior: num(m.diametroInterior), altura: num(m.altura) }
    : forma === "redondo"
      ? { diametro: num(m.diametro), altura: num(m.altura) }
      : { largo: num(m.largo), ancho: num(m.ancho), altura: num(m.altura) };
  const tratamientos = (m.tratamientos || []).map((t) => ({ nombre: t.nombre, costoKg: num(t.costoKg), moneda: monedaDe(t.moneda) }));
  const desarrollo = (m.desarrollo || []).filter((d) => !filaVacia(d))
    .map((d) => ({ descripcion: String(d.descripcion).trim(), precio: num(d.precio) }));
  const maquinas = (m.maquinas || []).filter((q) => num(q.horas) > 0)
    .map((q) => ({ maquina: q.maquina, nombre: q.nombre, tarifaHora: num(q.tarifaHora), horas: num(q.horas) }));
  return {
    cantidad: cantidadDe(m),
    forma,
    ...medidas,
    densidad: num(m.densidad),
    densidadNombre: m.densidadNombre || "",
    material: m.material || "",
    costoKg: num(m.costoKg),
    monedaCosto: monedaDe(m.monedaCosto),
    ...(tratamientos.length ? { tratamientos } : {}),
    horasHombre: num(m.horasHombre),
    // Monto total, en la moneda de la cotización: es lo que se segrega por centro de costo.
    horasMaquina: r2(horasMaquinaDe({ ...m, maquinas }, moneda, tipoCambio)),
    ...(maquinas.length ? { maquinas } : {}),
    ...(desarrollo.length ? { desarrollo } : {}),
  };
}

// `precio` es el unitario calculado: queda como borrador en el ítem, no reemplaza su precio.
export function calculoParaGuardar(calc, moneda) {
  return {
    materiales: calc.materiales.map((m) => materialParaGuardar(m, moneda, calc.tipoCambio)),
    utilidad: num(calc.utilidad),
    ...(necesitaTipoCambio(calc, moneda) ? { tipoCambio: num(calc.tipoCambio) } : {}),
    precio: totalesCalculo(calc, moneda).precio,
  };
}
