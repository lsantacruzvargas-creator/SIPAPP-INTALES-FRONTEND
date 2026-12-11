import { useState, useEffect, useCallback } from "react";
import { fetchAuth } from "../../utils/fetchAuth";
import { formatearFecha, fechaHoyLima } from "../../utils/fecha";
import { money, etiquetaMedioPago, codigosOCP, esDeOCP } from "../../utils/compras";
import { FILTROS_TESORERIA, filtrarFacturas, semaforo, etiquetaImpuesto, etiquetaComprobante, creditoFiscalDe } from "../../utils/tesoreria";
import { sumarPorMoneda, textoMontos, exportarHoja, filasSubtotal } from "../../utils/exportarTabla";
import TablaScroll from "../TablaScroll";
import PromptAccion from "../PromptAccion";
import ModalMovimiento from "./ModalMovimiento";
import ModalAplicarNota from "./ModalAplicarNota";
import ModalArchivosPago from "./ModalArchivosPago";
import ModalDevolucionRendicion, { ModalVoucherDevolucion } from "./ModalDevolucionRendicion";
import DetalleOCP from "../compras/DetalleOCP";
import { conBloqueo } from "../../utils/bloqueoApi";

const INP = "border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-purple-300";
const fecha = (d) => (d ? formatearFecha(d, { day: "2-digit", month: "2-digit", year: "numeric" }) : "—");
const COLOR_VENC = { vencida: "text-red-600 font-semibold", por_vencer: "text-amber-600", al_dia: "text-gray-600" };
// Tablas por medio de pago de la OC; un comprobante sin OC (o de flete) se paga por depósito.
// «Rendición» está oculta a pedido del usuario (2026-12-11): su tabla y la devolución siguen más abajo; para volver a
// mostrarla, agregar ["rendicion", "Rendición"] aquí.
const MEDIOS = [["todo", "Todo"], ["deposito", "Depósito"], ["caja_chica", "Caja chica"]];
const medioOcp = (o) => o?.medioPago || "deposito";
const Check = ({ ok, visible = true }) => (visible ? <span className={ok ? "text-emerald-600" : "text-gray-300"}>{ok ? "☑" : "☐"}</span> : <span className="text-gray-300">—</span>);

// El tipo puede partirse en líneas; la serie-número no.
const Comprobante = ({ texto }) => {
  const i = texto.lastIndexOf(" ");
  return i < 0 ? texto : <>{texto.slice(0, i)} <span className="whitespace-nowrap">{texto.slice(i + 1)}</span></>;
};

export default function TablaPorPagar({ recarga, onRegistrarFactura }) {
  const [datos, setDatos] = useState({ ocps: [], facturas: [] });
  const [vista, setVista] = useState("oc");
  const [medio, setMedio] = useState("todo");
  const [estadoDev, setEstadoDev] = useState("pendiente");
  const [devolviendo, setDevolviendo] = useState(null);
  const [voucherDe, setVoucherDe] = useState(null);
  const [viendoOcp, setViendoOcp] = useState(null);
  const [voucherCambio, setVoucherCambio] = useState(false);
  const [filtros, setFiltros] = useState(FILTROS_TESORERIA);
  const [pagando, setPagando] = useState(null);
  const [aplicando, setAplicando] = useState(null);
  const [anulando, setAnulando] = useState(null);
  const [archivosDe, setArchivosDe] = useState(null);
  const [archivosCambiaron, setArchivosCambiaron] = useState(false);
  const [procesando, setProcesando] = useState(false);
  const [error, setError] = useState("");
  const hoyIso = fechaHoyLima();

  const [carga, setCarga] = useState({ cargando: true, error: "" });
  const cargar = useCallback(() => fetchAuth("/tesoreria/por-pagar").then(async (r) => {
    const d = await r.json().catch(() => null);
    if (r.ok && d) {
      setDatos(d);
      setCarga({ cargando: false, error: "" });
    } else setCarga({ cargando: false, error: d?.mensaje || "No se pudieron cargar las cuentas por pagar." });
  }), []);
  useEffect(() => { cargar(); }, [cargar, recarga]);
  const reintentar = () => { setCarga({ cargando: true, error: "" }); cargar(); };
  // Tras un pago o cobro, la tabla aún trae los saldos viejos hasta que termina la recarga: mientras tanto no se
  // puede volver a registrar (con red lenta invitaba a pagar dos veces).
  const [recargando, setRecargando] = useState(false);
  const recargar = async () => {
    setRecargando(true);
    try { await cargar(); } finally { setRecargando(false); }
  };

  const set = (campo) => (e) => setFiltros((f) => ({ ...f, [campo]: e.target.value }));
  const delMedio = (m) => medio === "todo" || m === medio;
  const facturas = filtrarFacturas(datos.facturas, filtros, { lado: "compra", hoyIso }).filter((f) => delMedio(medioOcp(f.ordenCompraProveedor)));
  const busca = (texto) => !filtros.tercero || texto.toLowerCase().includes(filtros.tercero.toLowerCase());
  const ocps = datos.ocps.filter((o) => delMedio(medioOcp(o)) && busca(`${o.proveedorRazonSocial} ${o.proveedorRuc} ${o.personaRendicion || ""}`));
  const rendiciones = medio !== "rendicion" ? [] : ocps.filter((o) => !estadoDev || (estadoDev === "pendiente" ? !o.devolucion : !!o.devolucion));
  const comprobantesDe = (o) => datos.facturas.filter((f) => esDeOCP(f, o._id));
  const pendienteDev = sumarPorMoneda(rendiciones.filter((o) => !o.devolucion), (o) => o.total, (o) => o.moneda);

  const monedaOc = (o) => o.moneda;
  const subOc = {
    total: sumarPorMoneda(ocps, (o) => o.total, monedaOc),
    facturado: sumarPorMoneda(ocps, (o) => o.montoFacturado, monedaOc),
    porFacturar: sumarPorMoneda(ocps, (o) => o.saldoPorFacturar, monedaOc),
    saldoNeto: sumarPorMoneda(ocps, (o) => o.saldoNeto, monedaOc),
    saldoImpuesto: sumarPorMoneda(ocps, (o) => o.saldoImpuesto),
  };
  const monedaFp = (f) => f.moneda;
  const hayImpFp = (f) => f.impuesto?.tipo !== "ninguno";
  // Las notas de crédito no son deuda: no suman a los subtotales.
  const deudas = facturas.filter((f) => f.tipoComprobante !== "07");
  const subFp = {
    total: sumarPorMoneda(deudas, (f) => f.total, monedaFp),
    impuesto: sumarPorMoneda(deudas.filter(hayImpFp), (f) => f.impuesto.monto),
    neto: sumarPorMoneda(deudas, (f) => f.netoAPagar, monedaFp),
    saldoNeto: sumarPorMoneda(deudas, (f) => f.saldoNeto, monedaFp),
    saldoImpuesto: sumarPorMoneda(facturas, (f) => f.saldoImpuesto),
  };
  const exportarExcel = () => (medio === "rendicion"
    ? exportarHoja("por-pagar-rendiciones.xlsx", "Rendición", rendiciones.map((o) => ({
      OC: o.codigo, FECHA: fecha(o.fecha), PROVEEDOR: o.proveedorRazonSocial, "SE DEVUELVE A": o.personaRendicion, MONEDA: o.moneda, TOTAL: o.total,
      COMPROBANTES: comprobantesDe(o).map((f) => `${f.serie}-${f.numero}`).join(", "),
      ESTADO: o.devolucion ? "Devuelto" : "Pendiente devolución", "FECHA DEVOLUCIÓN": o.devolucion ? fecha(o.devolucion.fecha) : "",
      MOVIMIENTO: o.devolucion?.codigo || "", "N° OPERACIÓN": o.devolucion?.numeroOperacion || "",
    })), filasSubtotal("OC", { TOTAL: sumarPorMoneda(rendiciones, (o) => o.total, (o) => o.moneda) }))
    : vista === "oc"
    ? exportarHoja("por-pagar-oc.xlsx", "Por OC", ocps.map((o) => ({
      OC: o.codigo, FECHA: fecha(o.fecha), PROVEEDOR: o.proveedorRazonSocial, MONEDA: o.moneda, TOTAL: o.total,
      FACTURADO: o.montoFacturado || 0, "POR FACTURAR": o.saldoPorFacturar, "SALDO NETO": o.saldoNeto,
      "SALDO IMPUESTO": o.saldoImpuesto, "PRÓX. VENCIMIENTO": fecha(o.proximoVencimiento),
    })), filasSubtotal("OC", { TOTAL: subOc.total, FACTURADO: subOc.facturado, "POR FACTURAR": subOc.porFacturar, "SALDO NETO": subOc.saldoNeto, "SALDO IMPUESTO": subOc.saldoImpuesto }))
    : exportarHoja("por-pagar-facturas.xlsx", "Por factura", facturas.map((f) => ({
      FP: f.codigo, COMPROBANTE: etiquetaComprobante(f), "CRÉDITO FISCAL": creditoFiscalDe(f) ? "Sí" : "No", PROVEEDOR: f.proveedorRazonSocial,
      OC: codigosOCP(f), "EMISIÓN": fecha(f.fechaEmision), VENCE: fecha(f.fechaVencimiento),
      MONEDA: f.moneda, TOTAL: f.total, IMPUESTO: hayImpFp(f) ? f.impuesto.monto : 0, NETO: f.netoAPagar,
      "SALDO NETO": f.saldoNeto, "SALDO IMPUESTO": f.saldoImpuesto,
    })), filasSubtotal("FP", { TOTAL: subFp.total, IMPUESTO: subFp.impuesto, NETO: subFp.neto, "SALDO NETO": subFp.saldoNeto, "SALDO IMPUESTO": subFp.saldoImpuesto })));

  const anular = async (motivo) => {
    setProcesando(true);
    setError("");
    try {
      const r = await conBloqueo("facturaProveedor", anulando._id, (h) => fetchAuth(`/facturas-proveedor/${anulando._id}/anular`, { headers: h, method: "PATCH", body: JSON.stringify({ motivo }) }));
      if (r.ok) await cargar();
      else setError((await r.json().catch(() => ({}))).mensaje || "No se pudo anular la factura.");
    } catch {
      setError("Error de conexión con el servidor, intenta de nuevo.");
    } finally {
      setProcesando(false);
      setAnulando(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex gap-1 border-b border-gray-200">
        {MEDIOS.map(([v, l]) => (
          <button key={v} onClick={() => setMedio(v)}
            className={`px-4 py-2 text-sm -mb-px border-b-2 ${medio === v ? "border-purple-600 text-purple-700 font-medium" : "border-transparent text-gray-500 hover:text-gray-700"}`}>
            {l}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-3 items-center">
        {medio !== "rendicion" && (
          <div className="flex rounded-lg border border-gray-200 overflow-hidden text-sm">
            {[["oc", "Por OC"], ["factura", "Por factura"]].map(([v, l]) => (
              <button key={v} onClick={() => setVista(v)} className={`px-3 py-2 ${vista === v ? "bg-purple-600 text-white" : "text-gray-600"}`}>{l}</button>
            ))}
          </div>
        )}
        <input value={filtros.tercero} onChange={set("tercero")} placeholder={medio === "rendicion" ? "Proveedor, RUC o trabajador" : "Proveedor o RUC"} className={INP} />
        {medio === "rendicion" && (
          <select value={estadoDev} onChange={(e) => setEstadoDev(e.target.value)} className={INP}>
            <option value="pendiente">Pendiente devolución</option><option value="devuelto">Devuelto</option><option value="">Todas</option>
          </select>
        )}
        {medio !== "rendicion" && vista === "factura" && (
          <>
            <select value={filtros.estado} onChange={set("estado")} className={INP}>
              <option value="">Todo estado</option><option value="pendiente">Pendiente</option><option value="parcial">Parcial</option><option value="pagada">Pagada</option>
            </select>
            <select value={filtros.vencimiento} onChange={set("vencimiento")} className={INP}>
              <option value="">Todo vencimiento</option><option value="vencida">Vencidas</option><option value="por_vencer">Por vencer (≤ 7 días)</option>
            </select>
            <input type="date" value={filtros.desde} onChange={set("desde")} className={INP} />
            <input type="date" value={filtros.hasta} onChange={set("hasta")} className={INP} />
          </>
        )}
        <button onClick={exportarExcel} className="border border-gray-300 text-gray-600 px-4 py-2 rounded-lg text-sm hover:bg-gray-50" style={{ marginLeft: "auto" }}>Exportar Excel</button>
        <button onClick={() => onRegistrarFactura({})} className="bg-purple-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-purple-700">+ Comprobante sin OC</button>
      </div>
      {error && <p className="text-xs text-red-600">{error}</p>}
      {carga.error && (
        <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
          {carga.error} <button onClick={reintentar} className="ml-2 underline font-medium">Reintentar</button>
        </p>
      )}

      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        <TablaScroll className="overflow-x-auto">
          {medio === "rendicion" ? (
            <table className="w-full text-sm" style={{ minWidth: "1100px" }}>
              <thead className="bg-gray-50 text-xs uppercase text-gray-500">
                <tr>{["OC", "Fecha", "Proveedor", "Se devuelve a", "Total", "Comprobante", "Estado", ""].map((h) => <th key={h} className="px-3 py-2 text-left whitespace-nowrap">{h}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {rendiciones.length === 0 && <tr><td colSpan={8} className="px-3 py-8 text-center text-gray-400">{carga.cargando ? "Cargando…" : carga.error ? "No se pudieron cargar los datos." : "Sin compras por rendición"}</td></tr>}
                {rendiciones.map((o) => {
                  const comps = comprobantesDe(o);
                  return (
                    <tr key={o._id}>
                      <td className="px-3 py-2 font-medium whitespace-nowrap">{o.codigo}</td>
                      <td className="px-3 py-2 whitespace-nowrap">{fecha(o.fecha)}</td>
                      <td className="px-3 py-2 min-w-48">{o.proveedorRazonSocial}</td>
                      <td className="px-3 py-2 min-w-40">{o.personaRendicion || "—"}</td>
                      <td className="px-3 py-2 tabular-nums whitespace-nowrap">{money(o.total, o.moneda)}</td>
                      <td className="px-3 py-2">
                        <div className="flex flex-wrap gap-1 items-center">
                          {comps.map((f) => (
                            <button key={f._id} onClick={() => setArchivosDe(f)} title="Ver archivos del comprobante"
                              className="text-xs bg-gray-100 hover:bg-gray-200 rounded px-1.5 py-0.5 whitespace-nowrap">{f.serie}-{f.numero}</button>
                          ))}
                          <button onClick={() => setViendoOcp(o._id)} className="text-xs text-gray-600 hover:text-gray-800">Ver</button>
                          {o.saldoPorFacturar > 0.1 && <button onClick={() => onRegistrarFactura({ ocpId: o._id })} className="text-xs text-purple-600 hover:text-purple-800 whitespace-nowrap">+ Registrar comprobante</button>}
                        </div>
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        {o.devolucion
                          ? <span className="text-xs text-emerald-700 bg-emerald-50 rounded px-2 py-0.5">Devuelto {fecha(o.devolucion.fecha)} · {o.devolucion.codigo}</span>
                          : <span className="text-xs text-amber-700 bg-amber-50 rounded px-2 py-0.5">Pendiente devolución</span>}
                      </td>
                      <td className="px-3 py-2 text-right whitespace-nowrap">
                        {o.devolucion
                          ? <button onClick={() => setVoucherDe(o)} className="text-xs text-gray-600 hover:text-gray-800">Voucher{o.devolucion.archivos?.length ? ` (${o.devolucion.archivos.length})` : ""}</button>
                          : <button onClick={() => setDevolviendo(o)} disabled={recargando} className="text-xs text-purple-600 hover:text-purple-800 disabled:opacity-40">Registrar devolución</button>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              {rendiciones.length > 0 && (
                <tfoot className="bg-gray-50 font-semibold text-gray-700">
                  <tr>
                    <td colSpan={4} className="px-3 py-2">Subtotal ({rendiciones.length} OC)</td>
                    <td className="px-3 py-2 tabular-nums">{textoMontos(sumarPorMoneda(rendiciones, (o) => o.total, (o) => o.moneda))}</td>
                    <td colSpan={3} className="px-3 py-2 text-xs font-normal text-gray-500">{Object.keys(pendienteDev).length ? `Pendiente de devolver: ${textoMontos(pendienteDev)}` : ""}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          ) : vista === "oc" ? (
            <table className="w-full text-sm" style={{ minWidth: "1000px" }}>
              <thead className="bg-gray-50 text-xs uppercase text-gray-500">
                <tr>{["OC", "Fecha", "Proveedor", "Total", "Facturado", "Por facturar", "Saldo neto", "Saldo impuesto", "Próx. vencimiento", ""].map((h) => <th key={h} className="px-3 py-2 text-left">{h}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {ocps.length === 0 && <tr><td colSpan={10} className="px-3 py-8 text-center text-gray-400">{carga.cargando ? "Cargando…" : carga.error ? "No se pudieron cargar los datos." : "Sin órdenes de compra vigentes"}</td></tr>}
                {ocps.map((o) => {
                  const sem = semaforo(o.proximoVencimiento, o.saldoNeto + o.saldoImpuesto > 0.009, hoyIso);
                  return (
                    <tr key={o._id}>
                      <td className="px-3 py-2 font-medium">
                        {o.codigo}
                        {medio === "todo" && <span className="block text-[11px] font-normal text-purple-700 whitespace-nowrap">{etiquetaMedioPago(o)}</span>}
                      </td>
                      <td className="px-3 py-2">{fecha(o.fecha)}</td>
                      <td className="px-3 py-2">{o.proveedorRazonSocial}</td>
                      <td className="px-3 py-2 tabular-nums">{money(o.total, o.moneda)}</td>
                      <td className="px-3 py-2 tabular-nums">{money(o.montoFacturado || 0, o.moneda)}</td>
                      <td className="px-3 py-2 tabular-nums">{money(o.saldoPorFacturar, o.moneda)}</td>
                      <td className="px-3 py-2 tabular-nums">{money(o.saldoNeto, o.moneda)}</td>
                      <td className="px-3 py-2 tabular-nums">{money(o.saldoImpuesto)}</td>
                      <td className={`px-3 py-2 ${COLOR_VENC[sem] || "text-gray-400"}`}>{fecha(o.proximoVencimiento)}</td>
                      <td className="px-3 py-2 text-right whitespace-nowrap space-x-2">
                        <button onClick={() => setViendoOcp(o._id)} className="text-xs text-gray-600 hover:text-gray-800">Ver</button>
                        {o.saldoPorFacturar > 0.1 && <button onClick={() => onRegistrarFactura({ ocpId: o._id })} className="text-xs text-purple-600 hover:text-purple-800">+ Registrar comprobante</button>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              {ocps.length > 0 && (
                <tfoot className="bg-gray-50 font-semibold text-gray-700">
                  <tr>
                    <td colSpan={3} className="px-3 py-2">Subtotal ({ocps.length} OC)</td>
                    <td className="px-3 py-2 tabular-nums">{textoMontos(subOc.total)}</td>
                    <td className="px-3 py-2 tabular-nums">{textoMontos(subOc.facturado)}</td>
                    <td className="px-3 py-2 tabular-nums">{textoMontos(subOc.porFacturar)}</td>
                    <td className="px-3 py-2 tabular-nums">{textoMontos(subOc.saldoNeto)}</td>
                    <td className="px-3 py-2 tabular-nums">{textoMontos(subOc.saldoImpuesto)}</td>
                    <td colSpan={2} />
                  </tr>
                </tfoot>
              )}
            </table>
          ) : (
            <table className="w-full text-sm" style={{ minWidth: "1200px" }}>
              <thead className="bg-gray-50 text-xs uppercase text-gray-500">
                <tr>{["FP", "Comprobante", "Proveedor", "OC", "Emisión", "Vence", "Total", "Impuesto", "☐ Imp.", "Neto", "☐ Neto", "Saldo", ""].map((h) => <th key={h} className="px-3 py-2 text-left whitespace-nowrap">{h}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {facturas.length === 0 && <tr><td colSpan={13} className="px-3 py-8 text-center text-gray-400">{carga.cargando ? "Cargando…" : carga.error ? "No se pudieron cargar los datos." : "Sin comprobantes"}</td></tr>}
                {facturas.map((f) => {
                  const pendiente = f.saldoNeto > 0.009 || f.saldoImpuesto > 0.009;
                  const sem = semaforo(f.fechaVencimiento, pendiente, hoyIso);
                  const hayImpuesto = f.impuesto?.tipo !== "ninguno" && f.impuesto?.quienDeposita !== "proveedor";
                  return (
                    <tr key={f._id}>
                      <td className="px-3 py-2 font-medium whitespace-nowrap">{f.codigo}</td>
                      <td className="px-3 py-2 min-w-40"><Comprobante texto={etiquetaComprobante(f)} /></td>
                      <td className="px-3 py-2 min-w-60">{f.proveedorRazonSocial}</td>
                      <td className="px-3 py-2 whitespace-nowrap">{codigosOCP(f) || (f.esFleteDe ? `Flete ${f.esFleteDe.codigo || ""}` : "—")}</td>
                      <td className="px-3 py-2 whitespace-nowrap">{fecha(f.fechaEmision)}</td>
                      <td className={`px-3 py-2 whitespace-nowrap ${COLOR_VENC[sem] || "text-gray-400"}`}>{fecha(f.fechaVencimiento)}</td>
                      <td className="px-3 py-2 tabular-nums whitespace-nowrap">{money(f.total, f.moneda)}</td>
                      <td className="px-3 py-2 text-xs min-w-32">{f.impuesto?.tipo === "ninguno" ? "—" : `${etiquetaImpuesto(f.impuesto)} ${money(f.impuesto.monto)}${f.impuesto.quienDeposita === "proveedor" ? " (proveedor)" : ""}`}</td>
                      <td className="px-3 py-2 text-center"><Check ok={f.saldoImpuesto <= 0.009} visible={hayImpuesto} /></td>
                      <td className="px-3 py-2 tabular-nums whitespace-nowrap">{money(f.netoAPagar, f.moneda)}</td>
                      <td className="px-3 py-2 text-center"><Check ok={f.saldoNeto <= 0.009} /></td>
                      <td className="px-3 py-2 tabular-nums whitespace-nowrap">
                        {f.tipoComprobante === "07"
                          ? <span className="text-green-700">A favor {money(f.saldoAFavor, f.moneda)}</span>
                          : <>{money(f.saldoNeto, f.moneda)}{f.saldoImpuesto > 0.009 && <span className="block text-xs text-gray-500">+ {money(f.saldoImpuesto)} imp.</span>}</>}
                        {f.aplicadoNC > 0.009 && <span className="block text-[11px] text-gray-400">NC aplicadas {money(f.aplicadoNC, f.moneda)}</span>}
                      </td>
                      <td className="px-3 py-2 text-right whitespace-nowrap space-x-2">
                        <button onClick={() => onRegistrarFactura({ ver: f })} className="text-xs text-gray-600 hover:text-gray-800">Ver</button>
                        <button onClick={() => setArchivosDe(f)} className="text-xs text-gray-600 hover:text-gray-800">Archivos{f.archivos?.length ? ` (${f.archivos.length})` : ""}</button>
                        {pendiente && <button onClick={() => setPagando(f)} disabled={recargando} className="text-xs text-purple-600 hover:text-purple-800 disabled:opacity-40">Registrar pago</button>}
                        {f.tipoComprobante === "07" && f.saldoAFavor > 0.009 && <button onClick={() => setAplicando(f)} className="text-xs text-green-700 hover:text-green-900">Aplicar a…</button>}
                        {f.pagadoNeto + f.pagadoImpuesto === 0 && <button onClick={() => setAnulando(f)} disabled={recargando} className="text-xs text-red-500 hover:text-red-700 disabled:opacity-40">Anular</button>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              {facturas.length > 0 && (
                <tfoot className="bg-gray-50 font-semibold text-gray-700">
                  <tr>
                    <td colSpan={6} className="px-3 py-2">Subtotal ({facturas.length} comprobantes)</td>
                    <td className="px-3 py-2 tabular-nums">{textoMontos(subFp.total)}</td>
                    <td className="px-3 py-2 text-xs tabular-nums">{textoMontos(subFp.impuesto)}</td>
                    <td />
                    <td className="px-3 py-2 tabular-nums">{textoMontos(subFp.neto)}</td>
                    <td />
                    <td className="px-3 py-2 tabular-nums">{textoMontos(sumarPorMoneda(facturas, (f) => (f.saldoNeto || 0), monedaFp))}{subFp.saldoImpuesto.PEN ? ` + ${textoMontos(subFp.saldoImpuesto)}` : ""}</td>
                    <td />
                  </tr>
                </tfoot>
              )}
            </table>
          )}
        </TablaScroll>
      </div>

      {aplicando && <ModalAplicarNota nota={aplicando} facturas={datos.facturas} onClose={() => setAplicando(null)} onAplicada={() => { setAplicando(null); cargar(); }} />}
      {pagando && <ModalMovimiento lado="compra" documento={pagando} onClose={() => setPagando(null)}
        onGuardado={(_, { voucherFallido } = {}) => {
          setPagando(null);
          if (voucherFallido) setError("El pago se registró, pero el voucher no se subió: súbelo desde «Archivos».");
          recargar();
        }} />}
      {devolviendo && <ModalDevolucionRendicion ocp={devolviendo} onClose={() => setDevolviendo(null)}
        onGuardado={(_, { voucherFallido } = {}) => {
          setDevolviendo(null);
          if (voucherFallido) setError("La devolución se registró, pero el voucher no se subió: súbelo desde «Voucher».");
          recargar();
        }} />}
      {voucherDe && (
        <ModalVoucherDevolucion ocp={voucherDe} onCambio={() => setVoucherCambio(true)}
          onClose={() => { setVoucherDe(null); if (voucherCambio) { setVoucherCambio(false); recargar(); } }} />
      )}
      {viendoOcp && <DetalleOCP ocpId={viendoOcp} onClose={() => setViendoOcp(null)} onCambio={recargar} />}
      {archivosDe && (
        <ModalArchivosPago factura={archivosDe} onCambio={() => setArchivosCambiaron(true)}
          onClose={() => { setArchivosDe(null); if (archivosCambiaron) { setArchivosCambiaron(false); recargar(); } }} />
      )}
      {anulando && (
        <PromptAccion titulo={`Anular ${anulando.codigo}`} placeholder="Motivo de la anulación"
          onCancelar={() => setAnulando(null)} onConfirmar={anular} procesando={procesando} textoConfirmar="Anular" />
      )}
    </div>
  );
}
