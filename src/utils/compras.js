export const IGV = 0.18;
export const round2 = (n) => Math.round(Number(n) * 100) / 100;

export const money = (valor, moneda = "PEN") =>
  `${moneda === "USD" ? "US$" : "S/"} ${Number(valor || 0).toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const nombreEmpresa = (e) => (!e ? "" : e.alias ? `${e.alias} — ${e.razonSocial}` : e.razonSocial);

// Los refs llegan como id suelto o como documento poblado según la ruta.
export const idDe = (x) => String(x?._id ?? x ?? "");

export function lineasDeSCs(scs, estado = "por_procesar") {
  return scs.flatMap((sc) => sc.items.filter((l) => l.estadoCompra === estado).map((l) => ({ ...l, sc })));
}

export function ordenarProveedores(proveedores, tipoArticuloIds) {
  const buscados = new Set(tipoArticuloIds.filter(Boolean).map(idDe));
  const conCoincidencias = proveedores.map((proveedor) => ({
    proveedor,
    coincidencias: (proveedor.tipoArticulos || []).filter((t) => buscados.has(idDe(t))).length,
  }));
  const porNombre = (a, b) => a.proveedor.razonSocial.localeCompare(b.proveedor.razonSocial, "es");
  return {
    sugeridos: conCoincidencias.filter((x) => x.coincidencias > 0).sort((a, b) => b.coincidencias - a.coincidencias || porNombre(a, b)),
    otros: conCoincidencias.filter((x) => x.coincidencias === 0).sort(porNombre),
    totalTipos: buscados.size,
  };
}

// Espejo de valorizarOCP del backend. Con preciosConIgv el total sale de los precios cotizados y la base se obtiene
// dividiendo, para que el total cuadre con la cotización.
export function totalesOCP(items, afectoIgv = true, preciosConIgv = false) {
  if (afectoIgv && preciosConIgv) {
    const total = round2(items.reduce((s, it) => s + round2(Number(it.cantidad || 0) * Number(it.precioUnitario || 0)), 0));
    const subtotal = round2(total / (1 + IGV));
    return { subtotal, igv: round2(total - subtotal), total };
  }
  const subtotal = round2(items.reduce((s, it) => s + Number(it.cantidad || 0) * Number(it.precioUnitario || 0), 0));
  const igv = afectoIgv ? round2(subtotal * IGV) : 0;
  return { subtotal, igv, total: round2(subtotal + igv) };
}

// USD se convierte a soles y lo cotizado con IGV se lleva a sin IGV SOLO para decidir cuál es más barato.
export function proveedorMasBarato(proveedores, itemId, tipoCambio) {
  let mejor = null;
  for (const p of proveedores) {
    const precio = p.precios?.find((x) => idDe(x.itemId) === idDe(itemId))?.precioUnitario;
    if (precio === undefined || precio === null || precio === "") continue;
    const sinIgv = p.preciosConIgv ? Number(precio) / (1 + IGV) : Number(precio);
    const enSoles = p.moneda === "USD" ? sinIgv * tipoCambio : sinIgv;
    if (!mejor || enSoles < mejor.enSoles) mejor = { id: idDe(p._id), enSoles };
  }
  return mejor?.id ?? null;
}

export const FILTROS_VACIOS = { codigo: "", proveedor: "", texto: "", tipoArticulo: "", centroCosto: "", desde: "", hasta: "", estado: "" };

const fechaLima = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" }).format(new Date(d));
const contiene = (valor, q) => String(valor || "").toLowerCase().includes(q.trim().toLowerCase());

function itemCumple(it, f) {
  if (f.texto && !contiene(it.descripcion, f.texto)) return false;
  if (f.tipoArticulo && idDe(it.tipoArticulo) !== f.tipoArticulo) return false;
  if (f.centroCosto && idDe(it.centroCosto) !== f.centroCosto) return false;
  return true;
}

export function filtrarOCPs(ocps, f) {
  const filtraItems = f.texto || f.tipoArticulo || f.centroCosto;
  return ocps.filter((o) => {
    if (f.codigo && !contiene(o.codigo, f.codigo)) return false;
    if (f.proveedor && idDe(o.proveedor) !== f.proveedor) return false;
    if (f.estado === "vigente" && o.anulada) return false;
    if (f.estado === "anulada" && !o.anulada) return false;
    if (f.desde && fechaLima(o.fecha) < f.desde) return false;
    if (f.hasta && fechaLima(o.fecha) > f.hasta) return false;
    if (filtraItems && !o.items.some((it) => itemCumple(it, f))) return false;
    return true;
  });
}

export function aplanarItemsOCP(ocps, f) {
  return filtrarOCPs(ocps, f).flatMap((ocp) => ocp.items.filter((it) => itemCumple(it, f)).map((it) => ({ ...it, ocp })));
}

// Fila de tareas por clave: los cambios seguidos a líneas de una misma SC esperan
// al anterior (cada uno toma y suelta el bloqueo de la SC; en paralelo chocarían
// consigo mismos). Una tarea que falla no detiene a las siguientes.
export function crearFila() {
  const colas = new Map();
  return (clave, tarea) => {
    const siguiente = (colas.get(clave) || Promise.resolve()).then(tarea);
    colas.set(clave, siguiente.catch(() => {}));
    return siguiente;
  };
}

// Prioridad de la SC (de la más a la menos urgente); la OC muestra la más urgente de sus ítems.
export const PRIORIDADES_SC = [
  { valor: "emergencia", label: "Emergencia", clase: "bg-red-600 text-white" },
  { valor: "urgente", label: "Urgente", clase: "bg-yellow-300 text-yellow-900" },
  { valor: "media", label: "Media", clase: "bg-gray-100 text-gray-600" },
  { valor: "baja", label: "Baja", clase: "bg-gray-50 text-gray-400" },
];
export const prioridadSC = (valor) => PRIORIDADES_SC.find((p) => p.valor === valor) || PRIORIDADES_SC[2];

// Con qué dinero se paga la OC a proveedor (Tesorería › Por pagar la separa en tablas).
export const MEDIOS_PAGO_OCP = [["deposito", "Depósito"], ["caja_chica", "Caja chica"], ["rendicion", "Rendición"]];
export const etiquetaMedioPago = (o) => {
  const medio = o?.medioPago || "deposito";
  const label = MEDIOS_PAGO_OCP.find(([v]) => v === medio)?.[1] || medio;
  return medio === "rendicion" && o.personaRendicion ? `${label} · ${o.personaRendicion}` : label;
};

// Un comprobante de compra puede cubrir varias OCP (repartoOCP); con una sola, ordenCompraProveedor.
export const ocpsDeComprobante = (f) => (f.repartoOCP?.length ? f.repartoOCP.map((p) => p.ordenCompraProveedor) : f.ordenCompraProveedor ? [f.ordenCompraProveedor] : []);
export const codigosOCP = (f) => ocpsDeComprobante(f).map((o) => o?.codigo).filter(Boolean).join(", ");
export const esDeOCP = (f, ocpId) => ocpsDeComprobante(f).some((o) => idDe(o) === String(ocpId));
