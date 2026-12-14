import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { fetchAuth } from "../utils/fetchAuth";
import { formatearFecha, anioLima, mesLima, aInputFecha, fechaHoyLima } from "../utils/fecha";
import DetalleDocumento from "../components/DetalleDocumento";
import ModalCrearFactura  from "../components/ModalCrearFactura";
import ModalImportarExcel, { COLS_FACTURAS } from "../components/ModalImportarExcel";
import { DotChip, badgePago, dotPago } from "../components/detalleShared";
import TablaScroll from "../components/TablaScroll";
import * as XLSX from "xlsx";
import { puedeEmitirCpe, rolDeSesion } from "../utils/roles";
import BarraFiltros, { ANCHO_FILTRO, ANCHO_FECHA } from "../components/BarraFiltros";

const MESES = [
  "Enero","Febrero","Marzo","Abril","Mayo","Junio",
  "Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre",
];

const FILTROS_VACIO = { empresa: "", planta: "", ano: "", mes: "", estadoPago: "", busqueda: "" };

const ESTADOS_PAGO = [
  { valor: "sin pago",     label: "Sin pago",     cls: "bg-red-50 text-red-700" },
  { valor: "pago parcial", label: "Pago parcial", cls: "bg-amber-50 text-amber-700" },
  { valor: "pagado",       label: "Pagado",       cls: "bg-green-50 text-green-700" },
];

function BadgeCancelacion({ fecha, pagado }) {
  if (!fecha) return <span className="text-gray-300 text-xs">—</span>;
  const str = formatearFecha(fecha);

  if (pagado) {
    return <span className="inline-flex flex-col items-center"><span className="text-xs font-medium text-gray-400 bg-gray-100 px-2 py-0.5 rounded-full line-through">Vencimiento</span><span className="text-xs text-gray-300 line-through">{str}</span></span>;
  }

  const dias  = (Date.parse(aInputFecha(fecha)) - Date.parse(fechaHoyLima())) / 86400000;
  if (dias < 0)  return <span className="inline-flex flex-col items-center"><span className="text-xs font-medium text-red-700 bg-red-50 px-2 py-0.5 rounded-full">Vencida</span><span className="text-xs text-red-400">{str}</span></span>;
  if (dias <= 7) return <span className="inline-flex flex-col items-center"><span className="text-xs font-medium text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full">Próx. a vencer</span><span className="text-xs text-amber-500">{str}</span></span>;
  return <span className="text-xs text-gray-500">{str}</span>;
}

const SELECT = "border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-300";
const TD_NUM = "px-3 py-3.5 text-right tabular-nums";
const TH     = "px-3 py-3 font-semibold text-gray-500 whitespace-nowrap";

const SORTS = [
  { valor: "fecha",             label: "Más reciente" },
  { valor: "numeroOT",          label: "N° OT" },
  { valor: "numeroCotizacion",  label: "N° Cotización" },
];

// Comparador descendente: numérico si ambos parsean como número, si no
// localeCompare; los valores vacíos van al final.
const compararTexto = (na, nb) => {
  if (!na && !nb) return 0;
  if (!na) return 1;
  if (!nb) return -1;
  const numA = Number(na), numB = Number(nb);
  if (!isNaN(numA) && !isNaN(numB)) return numB - numA;
  return String(nb).localeCompare(String(na));
};

const monedaDe = (f) => (f.moneda === "USD" ? "USD" : "PEN");
const SIMBOLO = { PEN: "S/", USD: "US$" };

function sumar(lista) {
  return {
    cantidad:    lista.length,
    subtotal:    lista.reduce((s, f) => s + (Number(f.subtotal ?? f.monto)    || 0), 0),
    igv:         lista.reduce((s, f) => s + (Number(f.igv)                   || 0), 0),
    total:       lista.reduce((s, f) => s + (Number(f.total)                 || 0), 0),
    // Misma cifra que la celda de cada fila: detracción o retención (impuesto.monto).
    detraccion:  lista.reduce((s, f) => s + (Number(f.impuesto?.monto ?? f.detraccion) || 0), 0),
    totalAPagar: lista.reduce((s, f) => s + (Number(f.totalAPagar)           || 0), 0),
    pagado:      lista.reduce((s, f) => s + (Number(f.montoPagado)           || 0), 0),
  };
}

function TablaFacturas({ titulo, acento, facturas, onSelect, vacioMsg }) {
  // Las anuladas siguen visibles en la tabla, pero no cuentan en los totales; soles y dólares no se suman entre sí.
  const noAnuladas = facturas.filter(f => !f.anulado);
  const monedas = ["PEN", "USD"].filter(m => noAnuladas.some(f => monedaDe(f) === m));
  const totalesPorMoneda = (monedas.length ? monedas : ["PEN"])
    .map(m => ({ moneda: m, ...sumar(noAnuladas.filter(f => monedaDe(f) === m)) }));

  return (
    <div className="mb-6">
      <div className="flex items-center gap-2 mb-3">
        <span className={`w-1.5 h-5 rounded-full ${acento}`} />
        <h3 className="text-sm font-bold text-gray-700 uppercase tracking-wide">{titulo}</h3>
        <span className="text-xs text-gray-400">({facturas.length})</span>
      </div>
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        <TablaScroll className="overflow-x-auto">
          <table className="w-full text-sm" style={{ minWidth: "1000px" }}>
            <thead className="bg-gray-50 text-xs uppercase tracking-wide border-b-2 border-gray-200">
              <tr>
                <th className={`${TH} text-left`}>N° OT</th>
                <th className={`${TH} text-left`}>N° Factura</th>
                <th className={`${TH} text-center`}>Fecha emisión</th>
                <th className={`${TH} text-center`}>Fecha cancelación</th>
                <th className={`${TH} text-left`}>Orden de Compra</th>
                <th className={`${TH} text-left`}>Empresa</th>
                <th className={`${TH} text-center`}>Moneda</th>
                <th className={`${TH} text-right`}>Subtotal</th>
                <th className={`${TH} text-right`}>IGV 18%</th>
                <th className={`${TH} text-right`}>Total</th>
                <th className={`${TH} text-right`}>Detracción / Retención</th>
                <th className={`${TH} text-right`}>Total a pagar</th>
                <th className={`${TH} text-center`}>Estado pago</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {facturas.length === 0 ? (
                <tr>
                  <td colSpan={13} className="px-4 py-8 text-center text-gray-400">{vacioMsg}</td>
                </tr>
              ) : (
                <>
                {facturas.flatMap(f => {
                  const tieneCuotas = f.cuotas?.length > 0;
                  const filaPrincipal = (
                    <tr key={f._id}
                      className={`hover:bg-gray-50 cursor-pointer transition-colors ${f.anulado ? "opacity-50" : ""}`}
                      onClick={() => onSelect(f)}>
                      <td className="px-3 py-3.5 text-gray-600 whitespace-nowrap">
                        {f._numeroOT || <span className="text-gray-300">—</span>}
                      </td>
                      <td className="px-3 py-3.5 font-semibold text-gray-800 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          {f.numeroFactura || <span className="text-gray-300">—</span>}
                          {f.anulado && (
                            <span title={f.motivoAnulacion} className="text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-red-100 text-red-600 uppercase">
                              Anulada
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-3.5 text-center text-gray-500 whitespace-nowrap">
                        {formatearFecha(f.fechaEmision)}
                      </td>
                      <td className="px-3 py-3.5 text-center">
                        {tieneCuotas ? (
                          <span className="text-xs text-gray-400">{f.cuotas.length} cuota{f.cuotas.length !== 1 ? "s" : ""} (ver abajo)</span>
                        ) : (
                          <BadgeCancelacion fecha={f.fechaCancelacion} pagado={f.estadoPago === "pagado"} />
                        )}
                      </td>
                      <td className="px-3 py-3.5 text-gray-600 whitespace-nowrap">
                        {f.ordenCompra?.numeroOrden || f.numeroOrdenCompra || <span className="text-gray-300">—</span>}
                      </td>
                      <td className="px-3 py-3.5 text-gray-700">
                        {f.empresa?.razonSocial || <span className="text-gray-300">—</span>}
                      </td>
                      <td className="px-3 py-3.5 text-center whitespace-nowrap">
                        <span className={`text-xs font-medium ${monedaDe(f) === "USD" ? "text-blue-700" : "text-gray-500"}`}>{SIMBOLO[monedaDe(f)]}</span>
                      </td>
                      <td className={`${TD_NUM} text-gray-400`}>
                        {Number(f.subtotal ?? f.monto ?? 0).toLocaleString("es-PE", { minimumFractionDigits: 2 })}
                      </td>
                      <td className={`${TD_NUM} text-gray-400`}>
                        {Number(f.igv ?? 0).toLocaleString("es-PE", { minimumFractionDigits: 2 })}
                      </td>
                      <td className={`${TD_NUM} text-gray-600`}>
                        {Number(f.total ?? 0).toLocaleString("es-PE", { minimumFractionDigits: 2 })}
                        {f.aplicadoNC > 0 && (
                          <span className="block text-[11px] text-red-600" title={(f.notasCredito || []).map((n) => n.serieNumero).join(", ")}>
                            NC −{Number(f.aplicadoNC).toLocaleString("es-PE", { minimumFractionDigits: 2 })}
                          </span>
                        )}
                      </td>
                      <td className={`${TD_NUM} text-gray-400`}>
                        <div className="flex flex-col items-end gap-0.5">
                          <span>{Number(f.impuesto?.monto ?? f.detraccion ?? 0).toLocaleString("es-PE", { minimumFractionDigits: 2 })}</span>
                          {f.impuesto?.tipo && f.impuesto.tipo !== "ninguno" && (
                            <span className={`text-[11px] ${f.saldoImpuesto > 0.009 ? "text-gray-400" : "text-emerald-600"}`}>
                              {f.impuesto.tipo === "retencion" ? "Retención" : "Detracción"} {f.saldoImpuesto > 0.009 ? "pendiente" : "✓"}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className={`${TD_NUM} font-bold text-gray-900`}>
                        {Number(f.totalAPagar ?? 0).toLocaleString("es-PE", { minimumFractionDigits: 2 })}
                      </td>
                      <td className="px-3 py-2 text-center">
                        <div className="flex flex-col items-center gap-1 min-w-[110px]">
                          <DotChip chip={badgePago(f.estadoPago)} dot={dotPago(f.estadoPago)}>
                            {f.estadoPago}
                          </DotChip>
                          <span className="text-[11px] text-gray-400 tabular-nums">
                            Cobrado {Number(f.montoPagado ?? 0).toLocaleString("es-PE", { minimumFractionDigits: 2 })}
                          </span>
                        </div>
                      </td>
                    </tr>
                  );

                  const filasCuotas = (f.cuotas || []).map((c, idx) => {
                    return (
                      <tr key={c._id} className="bg-indigo-50/20">
                        <td className="px-3 py-2"></td>
                        <td className="px-3 py-2 text-indigo-700 font-medium whitespace-nowrap pl-6">
                          ↳ Cuota {String(idx + 1).padStart(3, "0")}
                        </td>
                        <td className="px-3 py-2"></td>
                        <td className="px-3 py-2 text-center">
                          <BadgeCancelacion fecha={c.fechaVencimiento} pagado={c.pagado} />
                        </td>
                        <td className="px-3 py-2"></td>
                        <td className="px-3 py-2"></td>
                        <td className="px-3 py-2"></td>
                        <td className={`${TD_NUM} text-gray-300`}></td>
                        <td className={`${TD_NUM} text-gray-300`}></td>
                        <td className={`${TD_NUM} text-gray-300`}></td>
                        <td className={`${TD_NUM} text-gray-300`}></td>
                        <td className={`${TD_NUM} font-semibold text-gray-700`}>
                          {Number(c.monto).toLocaleString("es-PE", { minimumFractionDigits: 2 })}
                        </td>
                        <td className="px-3 py-2 text-center text-xs tabular-nums text-gray-500">
                          {Number(c.montoPagado ?? 0).toLocaleString("es-PE", { minimumFractionDigits: 2 })}
                        </td>
                      </tr>
                    );
                  });

                  return [filaPrincipal, ...filasCuotas];
                })}
                {/* Una fila de totales por moneda */}
                {totalesPorMoneda.map((totales, i) => (
                <tr key={totales.moneda} className={`bg-gray-50 font-semibold text-sm ${i === 0 ? "border-t-2 border-gray-200" : ""}`}>
                  <td colSpan={6} className="px-3 py-3.5 text-right text-xs uppercase tracking-wide text-gray-400">
                    Totales {totalesPorMoneda.length > 1 ? `en ${SIMBOLO[totales.moneda]} ` : ""}({totales.cantidad})
                  </td>
                  <td className={`px-3 py-3.5 text-center text-xs ${totales.moneda === "USD" ? "text-blue-700" : "text-gray-500"}`}>{SIMBOLO[totales.moneda]}</td>
                  <td className={`${TD_NUM} text-gray-500`}>{totales.subtotal.toLocaleString("es-PE", { minimumFractionDigits: 2 })}</td>
                  <td className={`${TD_NUM} text-gray-500`}>{totales.igv.toLocaleString("es-PE", { minimumFractionDigits: 2 })}</td>
                  <td className={`${TD_NUM} text-gray-700`}>{totales.total.toLocaleString("es-PE", { minimumFractionDigits: 2 })}</td>
                  <td className={`${TD_NUM} text-gray-500`}>{totales.detraccion.toLocaleString("es-PE", { minimumFractionDigits: 2 })}</td>
                  <td className={`${TD_NUM} font-bold text-gray-900`}>{totales.totalAPagar.toLocaleString("es-PE", { minimumFractionDigits: 2 })}</td>
                  <td className="px-3 py-3.5 text-center">
                    <div className="flex flex-col items-center">
                      <span className="text-[10px] uppercase tracking-wide text-gray-400">Cobrado</span>
                      <span className="tabular-nums text-emerald-700 font-bold">{totales.pagado.toLocaleString("es-PE", { minimumFractionDigits: 2 })}</span>
                    </div>
                  </td>
                </tr>
                ))}
                </>
              )}
            </tbody>
          </table>
        </TablaScroll>
      </div>
    </div>
  );
}

export default function ListaFacturas() {
  const [facturas, setFacturas]       = useState([]);
  const [filtros, setFiltros]         = useState(FILTROS_VACIO);
  const [seleccionada, setSeleccionada] = useState(null);
  const [crearOpen, setCrearOpen]     = useState(false);
  const [importarOpen, setImportarOpen] = useState(false);
  const [sortBy, setSortBy]           = useState("fecha");
  const [vista, setVista]             = useState("todas");
  const [cargando, setCargando]       = useState(true);
  const [errorCarga, setErrorCarga]   = useState("");

  const cargar = () =>
    Promise.all([
      fetchAuth("/facturas").then(async r => (r.ok ? r.json() : { error: (await r.json().catch(() => ({}))).mensaje || "No se pudieron cargar las facturas." })),
      fetchAuth("/cotizaciones").then(r => r.ok ? r.json() : []),
      fetchAuth("/ordenes-trabajo").then(r => r.ok ? r.json() : []),
    ]).then(([facts, cots, ots]) => {
      setCargando(false);
      if (!Array.isArray(facts)) { setErrorCarga(facts.error); return; }
      setErrorCarga("");
      // La Factura no siempre trae su propia cotizacion/OT pobladas (p.ej.
      // creada por la cadena vía OC) — se resuelven por numeroDocumento
      // compartido, igual que en DetalleFactura.jsx.
      const cotPorNumDoc = new Map(cots.filter(c => c.numeroDocumento != null).map(c => [c.numeroDocumento, c.numeroCotizacion || c.codigo]));
      const otPorNumDoc  = new Map(ots.filter(o => o.numeroDocumento != null).map(o => [o.numeroDocumento, o.numeroOT]));
      const enriquecidas = facts.map(f => ({
        ...f,
        _numeroCotizacion: cotPorNumDoc.get(f.numeroDocumento) || "",
        _numeroOT: otPorNumDoc.get(f.numeroDocumento) || "",
      }));
      setFacturas(enriquecidas);
    });

  useEffect(() => { cargar(); }, []);

  const reintentar = () => { setCargando(true); setErrorCarga(""); cargar(); };

  const empresasLista = [
    ...new Map(
      facturas.filter(f => f.empresa?._id).map(f => [f.empresa._id, f.empresa])
    ).values(),
  ].sort((a, b) => a.razonSocial.localeCompare(b.razonSocial));

  const plantasLista = [...new Set(
    (filtros.empresa ? facturas.filter(f => f.empresa?._id === filtros.empresa) : facturas)
      .map(f => f.planta)
      .filter(Boolean)
  )].sort();

  const anos = [...new Set(
    facturas.map(f => anioLima(f.fechaEmision))
  )].sort((a, b) => b - a);

  const handleFiltro = e => setFiltros({ ...filtros, [e.target.name]: e.target.value });
  const handleEmpresa = e => setFiltros({ ...filtros, empresa: e.target.value, planta: "" });

  const filtradas = facturas.filter(f => {
    const q     = filtros.busqueda.toLowerCase();
    return (
      (!filtros.empresa    || f.empresa?._id === filtros.empresa) &&
      (!filtros.planta     || f.planta === filtros.planta) &&
      (!filtros.ano        || anioLima(f.fechaEmision) === parseInt(filtros.ano)) &&
      (!filtros.mes        || mesLima(f.fechaEmision) === parseInt(filtros.mes)) &&
      (!filtros.estadoPago || f.estadoPago === filtros.estadoPago) &&
      (!q ||
        f.numeroFactura?.toLowerCase().includes(q) ||
        (f.ordenCompra?.numeroOrden || f.numeroOrdenCompra || "").toLowerCase().includes(q) ||
        f._numeroOT?.toLowerCase().includes(q) ||
        f._numeroCotizacion?.toLowerCase().includes(q) ||
        f.descripcion?.toLowerCase().includes(q) ||
        f.empresa?.razonSocial?.toLowerCase().includes(q) ||
        f.empresa?.ruc?.includes(q) ||
        f.encargado?.toLowerCase().includes(q) ||
        f.planta?.toLowerCase().includes(q))
    );
  });

  filtradas.sort((a, b) => {
    if (sortBy === "numeroOT") return compararTexto(a._numeroOT, b._numeroOT);
    if (sortBy === "numeroCotizacion") return compararTexto(a._numeroCotizacion, b._numeroCotizacion);
    return new Date(b.fechaEmision) - new Date(a.fechaEmision);
  });

  const pagadas = filtradas.filter(f => f.estadoPago === "pagado");
  const porCobrar = filtradas.filter(f => f.estadoPago !== "pagado");
  const hayFiltro = Object.values(filtros).some(Boolean);
  const mensajeVacio = (sinFiltro) => {
    if (cargando) return "Cargando facturas…";
    if (errorCarga) return (
      <span className="text-red-600">
        {errorCarga}
        <button onClick={reintentar} className="ml-2 underline hover:text-red-800">Reintentar</button>
      </span>
    );
    return hayFiltro ? "Sin resultados para los filtros aplicados" : sinFiltro;
  };

  // Mismas columnas que TablaFacturas, agregando Monto pagado (hoy solo visible
  // en el chip de estado de pago).
  const filaFactura = (f) => ({
    "N° OT":             f._numeroOT || "—",
    "N° Factura":        f.numeroFactura || "—",
    "Fecha emisión":     formatearFecha(f.fechaEmision),
    "Fecha cancelación": f.fechaCancelacion ? formatearFecha(f.fechaCancelacion) : "—",
    "Orden de Compra":   f.ordenCompra?.numeroOrden || f.numeroOrdenCompra || "—",
    "Empresa":           f.empresa?.razonSocial || "—",
    "Moneda":            monedaDe(f),
    "Subtotal":          Number(f.subtotal ?? f.monto ?? 0).toFixed(2),
    "IGV 18%":           Number(f.igv ?? 0).toFixed(2),
    "Total":             Number(f.total ?? 0).toFixed(2),
    "Detracción / Retención": Number(f.impuesto?.monto ?? f.detraccion ?? 0).toFixed(2),
    "Total a pagar":     Number(f.totalAPagar ?? 0).toFixed(2),
    "Estado pago":       f.estadoPago,
    "Monto pagado":      Number(f.montoPagado ?? 0).toFixed(2),
  });

  const exportarExcel = () => {
    const wb = XLSX.utils.book_new();
    [
      ["Por cobrar", porCobrar],
      ["Pagadas", pagadas],
    ].forEach(([nombre, lista]) => {
      const ws = XLSX.utils.json_to_sheet(lista.map(filaFactura));
      XLSX.utils.book_append_sheet(wb, ws, nombre);
    });
    XLSX.writeFile(wb, "facturas.xlsx");
  };

  return (
    <>
    <div className="p-6">
      <div className="flex justify-between items-center mb-6">
        <div>
          <h2 className="text-xl font-semibold text-gray-800">Facturas</h2>
          <p className="text-xs text-gray-400 mt-0.5">{filtradas.length} registro{filtradas.length !== 1 ? "s" : ""}</p>
          <p className="text-xs text-gray-400 mt-0.5">Los cobros se registran en <Link to="/tesoreria" className="text-purple-600 hover:underline">Tesorería</Link>.</p>
        </div>
        <div className="flex gap-2">
          <button onClick={exportarExcel}
            className="border border-gray-300 text-gray-600 px-4 py-2 rounded-lg text-sm hover:bg-gray-50 transition">
            Exportar Excel
          </button>
          {puedeEmitirCpe(rolDeSesion()) && (
            <button onClick={() => setCrearOpen(true)}
              className="bg-blue-700 text-white px-4 py-2 rounded-lg text-sm hover:bg-blue-800 transition font-medium">
              + Nueva Factura
            </button>
          )}
        </div>
      </div>

      {/* Filtros */}
      <BarraFiltros
        busqueda={
          <input name="busqueda" value={filtros.busqueda} onChange={handleFiltro}
            placeholder="Buscar por N° OT, cotización, OC, factura, título, empresa o RUC…"
            className={`${SELECT} w-full`} />
        }
        acciones={<>
          <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} className={`${SELECT} ${ANCHO_FILTRO}`}>
            {SORTS.map(({ valor, label }) => (
              <option key={valor} value={valor}>Ordenar: {label}</option>
            ))}
          </select>
          <button onClick={() => { setFiltros(FILTROS_VACIO); setVista("todas"); }}
            className="text-sm text-gray-400 hover:text-gray-700 transition">Limpiar</button>
        </>}
      >
        <select name="empresa" value={filtros.empresa} onChange={handleEmpresa} className={`${SELECT} ${ANCHO_FILTRO}`}>
          <option value="">Toda empresa</option>
          {empresasLista.map((e) => (
            <option key={e._id} value={e._id}>
              {e.alias ? `${e.alias} — ` : ""}{e.razonSocial}
            </option>
          ))}
        </select>
        <select name="planta" value={filtros.planta} onChange={handleFiltro} disabled={!plantasLista.length}
          className={`${SELECT} ${ANCHO_FILTRO} disabled:opacity-50`}>
          <option value="">Toda planta</option>
          {plantasLista.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
        <select name="ano" value={filtros.ano} onChange={handleFiltro} className={`${SELECT} ${ANCHO_FECHA}`}>
          <option value="">Todo año</option>
          {anos.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        <select name="mes" value={filtros.mes} onChange={handleFiltro} className={`${SELECT} ${ANCHO_FECHA}`}>
          <option value="">Todo mes</option>
          {MESES.map((m, i) => <option key={i + 1} value={i + 1}>{m}</option>)}
        </select>
        <select name="estadoPago" value={filtros.estadoPago} onChange={handleFiltro} className={`${SELECT} ${ANCHO_FILTRO}`}>
          <option value="">Todo estado de pago</option>
          {ESTADOS_PAGO.map(({ valor, label }) => (
            <option key={valor} value={valor}>{label}</option>
          ))}
        </select>
        <select value={vista} onChange={(e) => setVista(e.target.value)} className={`${SELECT} ${ANCHO_FILTRO}`}>
          <option value="todas">Todas las facturas</option>
          <option value="porCobrar">Facturas por cobrar</option>
          <option value="pagadas">Facturas pagadas</option>
        </select>
      </BarraFiltros>

      {errorCarga && facturas.length > 0 && (
        <div role="alert" className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-4 py-3 mb-5 flex items-center justify-between gap-4">
          <span>{errorCarga}</span>
          <button onClick={reintentar} className="shrink-0 underline hover:text-red-900">Reintentar</button>
        </div>
      )}

      {vista === "todas" && (
        <TablaFacturas
          titulo="Todas las facturas"
          acento="bg-blue-500"
          facturas={filtradas}
          onSelect={setSeleccionada}
          vacioMsg={mensajeVacio("Sin facturas registradas")}
        />
      )}

      {vista === "porCobrar" && (
        <TablaFacturas
          titulo="Facturas por cobrar"
          acento="bg-emerald-500"
          facturas={porCobrar}
          onSelect={setSeleccionada}
          vacioMsg={mensajeVacio("Sin facturas por cobrar")}
        />
      )}

      {vista === "pagadas" && (
        <TablaFacturas
          titulo="Facturas pagadas"
          acento="bg-gray-500"
          facturas={pagadas}
          onSelect={setSeleccionada}
          vacioMsg={mensajeVacio("Sin facturas pagadas")}
        />
      )}
    </div>

    {crearOpen && (
      <ModalCrearFactura
        onClose={() => setCrearOpen(false)}
        onCreada={(nueva) => { setFacturas(prev => [nueva, ...prev]); setCrearOpen(false); }}
      />
    )}

    {importarOpen && (
      <ModalImportarExcel
        tipo="Facturas"
        columnas={COLS_FACTURAS}
        endpoint="/facturas/importar"
        color="emerald"
        onClose={() => setImportarOpen(false)}
        onImportado={cargar}
      />
    )}

    {seleccionada && (
      <DetalleDocumento
        tipo="factura"
        data={seleccionada}
        onClose={() => { setSeleccionada(null); cargar(); }}
        onGuardadaFactura={(actualizada) => {
          setFacturas(prev => prev.map(f => f._id === actualizada._id ? actualizada : f));
        }}
      />
    )}

    </>
  );
}
