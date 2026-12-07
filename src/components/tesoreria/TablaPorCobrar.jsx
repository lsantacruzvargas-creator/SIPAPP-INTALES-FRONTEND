import { useState, useEffect, useCallback } from "react";
import { fetchAuth } from "../../utils/fetchAuth";
import { formatearFecha, fechaHoyLima } from "../../utils/fecha";
import { money, idDe } from "../../utils/compras";
import { FILTROS_TESORERIA, filtrarFacturas, semaforo, vencimientoDe, etiquetaImpuesto, subtotalesPorCobrar } from "../../utils/tesoreria";
import { sumarPorMoneda, textoMontos, exportarHoja, filasSubtotal } from "../../utils/exportarTabla";
import TablaScroll from "../TablaScroll";
import ModalMovimiento from "./ModalMovimiento";
import ModalImpuestoVenta from "./ModalImpuestoVenta";
import DetalleComprobante from "../DetalleComprobante";
import { puedeEditarFacturas, rolDeSesion } from "../../utils/roles";

const INP = "border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-purple-300";
const fecha = (d) => (d ? formatearFecha(d, { day: "2-digit", month: "2-digit", year: "numeric" }) : "—");
const COLOR_VENC = { vencida: "text-red-600 font-semibold", por_vencer: "text-amber-600", al_dia: "text-gray-600" };
// Guía citada en el CPE (cac:DespatchDocumentReference) y la guía de salida anotada a mano en la factura.
const guiasDe = (f) => {
  const g = f.comprobante?.guiaRelacionada;
  const delCpe = g?.serie && g.correlativo ? `${g.serie}-${String(g.correlativo).padStart(8, "0")}` : "";
  return [...new Set([delCpe, (f.numeroGuiaRemision || "").trim()].filter(Boolean))];
};
const Check = ({ ok, visible = true }) => (visible ? <span className={ok ? "text-emerald-600" : "text-gray-300"}>{ok ? "☑" : "☐"}</span> : <span className="text-gray-300">—</span>);

export default function TablaPorCobrar() {
  const [facturas, setFacturas] = useState([]);
  const [filtros, setFiltros] = useState(FILTROS_TESORERIA);
  const [cobrando, setCobrando] = useState(null);
  const [editandoImpuesto, setEditandoImpuesto] = useState(null);
  const [viendo, setViendo] = useState(null);
  const [error, setError] = useState("");
  const hoyIso = fechaHoyLima();
  const ver = async (f) => {
    setError("");
    const d = await fetchAuth(`/cpe/${idDe(f.comprobante)}`).then((r) => r.json()).catch(() => null);
    if (d?.ok) setViendo(d.data);
    else setError(d?.mensaje || d?.error || `No se pudo abrir el comprobante de ${f.numeroFactura || f.codigo}.`);
  };

  const [carga, setCarga] = useState({ cargando: true, error: "" });
  const cargar = useCallback(() => fetchAuth("/tesoreria/por-cobrar").then(async (r) => {
    const d = await r.json().catch(() => null);
    if (r.ok && d) {
      setFacturas(d);
      setCarga({ cargando: false, error: "" });
    } else setCarga({ cargando: false, error: d?.mensaje || "No se pudieron cargar las facturas por cobrar." });
  }), []);
  useEffect(() => { cargar(); }, [cargar]);
  const reintentar = () => { setCarga({ cargando: true, error: "" }); cargar(); };
  // Tras un cobro, la tabla aún trae los saldos viejos hasta que termina la recarga: mientras tanto no se
  // puede volver a registrar (con red lenta invitaba a pagar dos veces).
  const [recargando, setRecargando] = useState(false);
  const recargar = async () => {
    setRecargando(true);
    try { await cargar(); } finally { setRecargando(false); }
  };

  const set = (campo) => (e) => setFiltros((f) => ({ ...f, [campo]: e.target.value }));
  const filtradas = filtrarFacturas(facturas, filtros, { lado: "venta", hoyIso });

  const hayImp = (f) => f.impuesto?.tipo && f.impuesto.tipo !== "ninguno";
  const sub = subtotalesPorCobrar(filtradas);
  const exportarExcel = () => exportarHoja("por-cobrar.xlsx", "Por cobrar", filtradas.map((f) => ({
    FACTURA: f.numeroFactura || f.codigo, "GUÍA": guiasDe(f).join(", "), CLIENTE: f.empresa?.razonSocial || "", "EMISIÓN": fecha(f.fechaEmision),
    VENCE: fecha(vencimientoDe(f, "venta")), TOTAL: f.total, IMPUESTO: hayImp(f) ? f.impuesto.monto : 0,
    NETO: f.totalAPagar, "SALDO NETO": f.saldoNeto, "SALDO IMPUESTO": f.saldoImpuesto,
  })), filasSubtotal("FACTURA", { TOTAL: sub.total, IMPUESTO: sub.impuesto, NETO: sub.neto, "SALDO NETO": sumarPorMoneda(filtradas, (f) => f.saldoNeto, (f) => f.moneda || "PEN"), "SALDO IMPUESTO": sumarPorMoneda(filtradas, (f) => f.saldoImpuesto) }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3 items-center">
        <input value={filtros.tercero} onChange={set("tercero")} placeholder="Cliente o RUC" className={INP} />
        <select value={filtros.estado} onChange={set("estado")} className={INP}>
          <option value="">Todo estado</option><option value="pendiente">Sin cobro</option><option value="parcial">Parcial</option><option value="pagada">Cobrada</option>
        </select>
        <select value={filtros.vencimiento} onChange={set("vencimiento")} className={INP}>
          <option value="">Todo vencimiento</option><option value="vencida">Vencidas</option><option value="por_vencer">Por vencer (≤ 7 días)</option>
        </select>
        <input type="date" value={filtros.desde} onChange={set("desde")} className={INP} />
        <input type="date" value={filtros.hasta} onChange={set("hasta")} className={INP} />
        <button onClick={exportarExcel} className="border border-gray-300 text-gray-600 px-4 py-2 rounded-lg text-sm hover:bg-gray-50" style={{ marginLeft: "auto" }}>Exportar Excel</button>
      </div>
      {error && <p className="text-xs text-red-600">{error}</p>}
      {carga.error && (
        <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
          {carga.error} <button onClick={reintentar} className="ml-2 underline font-medium">Reintentar</button>
        </p>
      )}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        <TablaScroll className="overflow-x-auto">
          <table className="w-full text-sm" style={{ minWidth: "1200px" }}>
            <thead className="bg-gray-50 text-xs uppercase text-gray-500">
              <tr>{["Factura", "Guía", "Cliente", "Emisión", "Vence", "Cuotas", "Total", "Impuesto", "☐ Imp.", "Neto", "☐ Neto", "Saldo", ""].map((h) => <th key={h} className="px-3 py-2 text-left whitespace-nowrap">{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filtradas.length === 0 && <tr><td colSpan={13} className="px-3 py-8 text-center text-gray-400">{carga.cargando ? "Cargando…" : carga.error ? "No se pudieron cargar los datos." : "Sin facturas"}</td></tr>}
              {filtradas.map((f) => {
                const pendiente = f.saldoNeto > 0.009 || f.saldoImpuesto > 0.009;
                const venc = vencimientoDe(f, "venta");
                const sem = semaforo(venc, pendiente, hoyIso);
                const hayImpuesto = f.impuesto?.tipo && f.impuesto.tipo !== "ninguno";
                const sinCobros = (f.pagadoNeto || 0) + (f.pagadoImpuesto || 0) === 0;
                return (
                  <tr key={f._id}>
                    <td className="px-3 py-2 font-medium whitespace-nowrap">{f.numeroFactura || f.codigo}</td>
                    <td className="px-3 py-2 text-xs whitespace-nowrap">{guiasDe(f).map((g) => <span key={g} className="block">{g}</span>)}{guiasDe(f).length === 0 && "—"}</td>
                    <td className="px-3 py-2 min-w-60">{f.empresa?.razonSocial || "—"}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{fecha(f.fechaEmision)}</td>
                    <td className={`px-3 py-2 whitespace-nowrap ${COLOR_VENC[sem] || "text-gray-400"}`}>{fecha(venc)}</td>
                    <td className="px-3 py-2 text-xs whitespace-nowrap">{f.cuotas?.length ? `${f.cuotas.filter((c) => c.pagado).length}/${f.cuotas.length}` : "—"}</td>
                    <td className="px-3 py-2 tabular-nums whitespace-nowrap">{money(f.total, f.moneda)}{f.moneda === "USD" ? <span className="block text-[11px] text-gray-400">TC {Number(f.tipoCambio).toFixed(3)}</span> : null}
                      {f.aplicadoNC > 0 && <span className="block text-[11px] text-red-600" title={(f.notasCredito || []).map((n) => n.serieNumero).join(", ")}>NC aplicadas −{money(f.aplicadoNC, f.moneda)}</span>}</td>
                    <td className="px-3 py-2 text-xs min-w-32">{hayImpuesto ? `${etiquetaImpuesto(f.impuesto)} ${money(f.impuesto.monto)}${f.impuesto.quienDeposita === "nosotros" ? " (nosotros)" : ""}` : "—"}</td>
                    <td className="px-3 py-2 text-center"><Check ok={f.saldoImpuesto <= 0.009} visible={hayImpuesto} /></td>
                    <td className="px-3 py-2 tabular-nums whitespace-nowrap">{money(f.totalAPagar, f.moneda)}</td>
                    <td className="px-3 py-2 text-center"><Check ok={f.saldoNeto <= 0.009} /></td>
                    <td className="px-3 py-2 tabular-nums whitespace-nowrap">{money(f.saldoNeto, f.moneda)}{f.saldoImpuesto > 0.009 && <span className="block text-xs text-gray-500">+ {money(f.saldoImpuesto)} imp.</span>}</td>
                    <td className="px-3 py-2 text-right whitespace-nowrap space-x-2">
                      {f.comprobante && <button onClick={() => ver(f)} className="text-xs text-gray-600 hover:text-gray-800">Ver</button>}
                      {pendiente && <button onClick={() => setCobrando(f)} disabled={recargando} className="text-xs text-purple-600 hover:text-purple-800 disabled:opacity-40">Registrar cobro</button>}
                      {sinCobros && puedeEditarFacturas(rolDeSesion()) && <button onClick={() => setEditandoImpuesto(f)} className="text-xs text-gray-500 hover:text-gray-700">Impuesto</button>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            {filtradas.length > 0 && (
              <tfoot className="bg-gray-50 font-semibold text-gray-700">
                <tr>
                  <td colSpan={6} className="px-3 py-2">Subtotal ({filtradas.length} facturas)</td>
                  <td className="px-3 py-2 tabular-nums">{textoMontos(sub.total)}</td>
                  <td className="px-3 py-2 text-xs tabular-nums">{textoMontos(sub.impuesto)}</td>
                  <td />
                  <td className="px-3 py-2 tabular-nums">{textoMontos(sub.neto)}</td>
                  <td />
                  <td className="px-3 py-2 tabular-nums">{textoMontos(sub.saldo)}</td>
                  <td />
                </tr>
              </tfoot>
            )}
          </table>
        </TablaScroll>
      </div>
      {cobrando && <ModalMovimiento lado="venta" documento={cobrando} onClose={() => setCobrando(null)} onGuardado={() => { setCobrando(null); recargar(); }} />}
      {viendo && <DetalleComprobante comprobante={viendo} onClose={() => setViendo(null)} />}
      {editandoImpuesto && <ModalImpuestoVenta factura={editandoImpuesto} onClose={() => setEditandoImpuesto(null)} onGuardada={() => { setEditandoImpuesto(null); cargar(); }} />}
    </div>
  );
}
