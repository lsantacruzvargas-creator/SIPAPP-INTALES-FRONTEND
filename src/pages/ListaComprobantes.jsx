import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { fetchAuth } from "../utils/fetchAuth";
import { formatearFecha } from "../utils/fecha";
import TablaScroll from "../components/TablaScroll";
import {
  TIPO_DOC_CPE,
  ESTADO_COMPROBANTE,
  estadoComprobanteClase,
  DETRACCION_BIENES_SERVICIOS,
  OPERACIONES_EXPORTACION,
} from "../utils/catalogosSunat";
import { generarComprobantePdf } from "../utils/comprobantePdf";
import { generarFacturaPdf } from "../utils/facturaPdf";
import { noEnviado } from "../utils/facturacionOC";

const FILTROS_VACIO = { tipoDoc: "", estado: "", desde: "", hasta: "", receptorDoc: "" };
const SELECT = "input-field w-auto";

// EN_PROCESO (SUNAT aún no responde) no está en ESTADO_COMPROBANTE del catálogo compartido.
const ESTADOS = ESTADO_COMPROBANTE.some((e) => e.valor === "EN_PROCESO")
  ? ESTADO_COMPROBANTE
  : [...ESTADO_COMPROBANTE, { valor: "EN_PROCESO", label: "En proceso", cls: "bg-yellow-100 text-yellow-800" }];
const estadoInfo = (v) => ESTADOS.find((e) => e.valor === v) ?? { label: v, cls: estadoComprobanteClase(v) };

function ChipEstado({ c }) {
  if (noEnviado(c)) {
    return (
      <span title={c.sunat?.mensaje || undefined}
        className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-orange-50 text-orange-700 border border-orange-200">
        No enviado
      </span>
    );
  }
  return (
    <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${estadoInfo(c.estado).cls}`}>
      {estadoInfo(c.estado).label}
    </span>
  );
}

const TIPO_DOC_CLASE = {
  "01": "bg-blue-100 text-blue-700",
  "03": "bg-purple-100 text-purple-700",
  "07": "bg-amber-100 text-amber-700",
  "08": "bg-rose-100 text-rose-700",
};

const tipoDocTexto = (v) => TIPO_DOC_CPE.find((t) => t.valor === v)?.label.split(" — ")[1] ?? v;
const simboloMoneda = (m) => (m === "USD" ? "US$" : !m || m === "PEN" ? "S/" : m);
const nombreMoneda = (m) => (m === "USD" ? "Dólares (USD)" : !m || m === "PEN" ? "Soles (PEN)" : m);

const leerBase64 = (archivo) => !archivo ? Promise.resolve(undefined) : new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result).split(",")[1]);
  r.onerror = reject;
  r.readAsDataURL(archivo);
});

// Cuando la emisión se cortó y se resolvió con "Reintentar" en el panel de SmartPSE, el XML firmado y el CDR solo
// se pueden bajar de ahí (la consulta del hub resuelve tickets, no devuelve archivos). Port de comprabasico.
function ModalAdjuntarSunat({ comprobante, onClose, onAdjuntado }) {
  const [archivos, setArchivos] = useState({ xml: null, cdr: null });
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const numero = `${comprobante.serie}-${String(comprobante.correlativo).padStart(8, "0")}`;

  useEffect(() => {
    const alPulsar = (e) => { if (e.key === "Escape" && !guardando) onClose(); };
    window.addEventListener("keydown", alPulsar);
    return () => window.removeEventListener("keydown", alPulsar);
  }, [onClose, guardando]);

  const handleArchivo = (e) => setArchivos({ ...archivos, [e.target.name]: e.target.files[0] || null });

  const guardar = async () => {
    if (!archivos.xml && !archivos.cdr) return setError("Selecciona el XML firmado, el CDR o ambos.");
    setGuardando(true);
    setError("");
    try {
      const [xmlBase64, cdrBase64] = await Promise.all([leerBase64(archivos.xml), leerBase64(archivos.cdr)]);
      const res  = await fetchAuth(`/cpe/${comprobante._id}/adjuntar-sunat`, {
        method: "POST",
        body: JSON.stringify({ xmlBase64, cdrBase64 }),
      });
      const data = await res.json().catch(() => ({}));
      if (!data.ok) { setError(data.error || data.mensaje || "No se pudieron adjuntar los archivos."); return; }
      onAdjuntado(data);
    } catch {
      setError("No se pudo leer el archivo seleccionado.");
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[60] p-4">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-md p-6">
        <h3 className="font-semibold text-gray-800 mb-1">Adjuntar XML/CDR de SmartPSE</h3>
        <p className="text-sm text-gray-500 mb-4">
          Descarga del panel de SmartPSE el XML firmado y el CDR de <span className="font-mono">{numero}</span> y súbelos aquí
          (.xml o .zip). El estado del comprobante se toma del CDR.
        </p>
        <label className="block text-xs font-medium text-gray-500 mb-1">XML firmado</label>
        <input type="file" name="xml" accept=".xml,.zip" onChange={handleArchivo} className="w-full text-sm mb-4" />
        <label className="block text-xs font-medium text-gray-500 mb-1">CDR (constancia de SUNAT)</label>
        <input type="file" name="cdr" accept=".xml,.zip" onChange={handleArchivo} className="w-full text-sm mb-5" />
        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-4 py-2 mb-4">{error}</div>
        )}
        <div className="flex justify-end gap-3">
          <button onClick={onClose} disabled={guardando}
            className="border border-gray-300 text-gray-800 px-4 py-2 rounded-lg text-sm hover:bg-gray-50 transition disabled:opacity-50">
            Cancelar
          </button>
          <button onClick={guardar} disabled={guardando}
            className="bg-gray-900 text-white px-4 py-2 rounded-lg text-sm hover:bg-gray-700 transition disabled:opacity-50">
            {guardando ? "Adjuntando…" : "Adjuntar"}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function ListaComprobantes() {
  // Tesorero y contador solo ven y descargan: emitir es de admin, facturación y jefatura.
  const puedeEmitir = ["admin", "facturacion", "jefatura"].includes(JSON.parse(sessionStorage.getItem("usuario") || "{}")?.rol);
  const navigate = useNavigate();
  const [comprobantes, setComprobantes] = useState([]);
  const [filtros, setFiltros] = useState(FILTROS_VACIO);
  const [filtrosAplicados, setFiltrosAplicados] = useState(FILTROS_VACIO);
  const [pagina, setPagina] = useState(1);
  const [paginacion, setPaginacion] = useState({ total: 0, pages: 1 });
  const [seleccionado, setSeleccionado] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [errorCarga, setErrorCarga] = useState("");
  const [errorDescarga, setErrorDescarga] = useState("");
  const [consultando, setConsultando] = useState(false);
  const [adjuntando, setAdjuntando] = useState(false);

  const cargar = async () => {
    setCargando(true);
    setErrorCarga("");
    const params = new URLSearchParams();
    Object.entries(filtrosAplicados).forEach(([k, v]) => v && params.set(k, v));
    params.set("page", pagina);
    params.set("limit", 20);
    const res  = await fetchAuth(`/cpe?${params.toString()}`);
    const data = await res.json().catch(() => ({}));
    if (data.ok) { setComprobantes(data.data); setPaginacion(data.pagination); }
    else setErrorCarga(data.mensaje || data.error || "No se pudieron cargar los comprobantes.");
    setCargando(false);
  };

  useEffect(() => { cargar(); }, [filtrosAplicados, pagina]);

  const handleFiltro = (e) => setFiltros({ ...filtros, [e.target.name]: e.target.value });

  const buscar = () => {
    setFiltrosAplicados(filtros);
    setPagina(1);
  };

  const limpiar = () => {
    setFiltros(FILTROS_VACIO);
    setFiltrosAplicados(FILTROS_VACIO);
    setPagina(1);
  };

  const descargarPdf = async () => {
    if (seleccionado.tipoDoc !== "01") return generarComprobantePdf(seleccionado);
    setErrorDescarga("");
    try {
      const empresas = await fetchAuth("/empresas").then((r) => (r.ok ? r.json() : []));
      await generarFacturaPdf({
        comprobante: seleccionado,
        empresa: empresas.find((e) => (e.ruc || e.docExtranjero?.numero) === seleccionado.receptor?.numDoc),
      });
    } catch {
      setErrorDescarga("No se pudo generar el PDF.");
    }
  };

  const descargar = async (tipo) => {
    setErrorDescarga("");
    const res = await fetchAuth(`/cpe/${seleccionado._id}/${tipo}`);
    if (!res.ok) { setErrorDescarga(`${tipo.toUpperCase()} no disponible para este comprobante.`); return; }
    const blob = await res.blob();
    const url  = URL.createObjectURL(blob);
    // El nombre y la extensión real (.xml o .zip) los decide el backend según el contenido —
    // SmartPSE no siempre envuelve el XML firmado en un ZIP.
    const cd     = res.headers.get("Content-Disposition") || "";
    const nombre = cd.match(/filename="([^"]+)"/)?.[1] || seleccionado.nombreArchivo;
    const a = document.createElement("a");
    a.href = url;
    a.download = nombre;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  // Reconsulta el resultado en el hub SUNAT — necesario porque un "Reintentar" hecho
  // directamente en el panel del hub (SmartPSE) no le avisa a este ERP; sin este botón
  // el estado guardado acá se queda pegado en RECHAZADO/EN_PROCESO/ERROR para siempre.
  // Port del fix aplicado en SIPAPP-HUAQUIAN, mismo patrón que forzarActualizacion() en
  // ModalDetalleGuia.jsx.
  // Tras consultar/adjuntar: tieneXml/tieneCdr pueden haber cambiado.
  const refrescarSeleccionado = async (id) => {
    const data = await fetchAuth(`/cpe/${id}`).then((r) => r.json()).catch(() => null);
    if (data?.ok) setSeleccionado((prev) => (prev?._id === id ? { ...prev, ...data.data } : prev));
  };

  const consultarEstado = async () => {
    setConsultando(true);
    setErrorDescarga("");
    try {
      const res  = await fetchAuth(`/cpe/${seleccionado._id}/consultar`, { method: "POST" });
      const data = await res.json();
      if (!data.ok) { setErrorDescarga(data.error || "No se pudo consultar el estado en SUNAT."); return; }
      setSeleccionado((prev) => ({ ...prev, estado: data.estado, sunat: { ...prev.sunat, mensaje: data.mensaje } }));
      // Aceptado, pero con algo por resolver a mano (p. ej. su factura interna no se pudo crear).
      if (data.aviso) setErrorDescarga(data.aviso);
      await Promise.all([cargar(), refrescarSeleccionado(seleccionado._id)]);
    } catch {
      setErrorDescarga("Error de conexión al consultar SUNAT.");
    } finally {
      setConsultando(false);
    }
  };

  return (
    <div className="p-6">
      <div className="flex justify-between items-center mb-5">
        <div>
          <h2 className="text-xl font-semibold text-gray-800">Comprobantes SUNAT</h2>
          <span className="text-sm text-gray-400">{paginacion.total} comprobante{paginacion.total !== 1 ? "s" : ""}</span>
        </div>
        <div className="flex items-center gap-3">
          <button onClick={() => navigate("/facturacion-electronica/guias")}
            className="text-sm text-blue-600 hover:text-blue-800 underline">
            Ver Guías de Remisión
          </button>
          {puedeEmitir && (
            <button onClick={() => navigate("/facturacion-electronica/emitir")} className="btn-primary">
              + Emitir comprobante
            </button>
          )}
        </div>
      </div>

      {/* Filtros */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 mb-5 flex flex-wrap gap-3 items-center">
        <select name="tipoDoc" value={filtros.tipoDoc} onChange={handleFiltro} className={SELECT}>
          <option value="">Todo tipo</option>
          {TIPO_DOC_CPE.map((t) => (
            <option key={t.valor} value={t.valor}>{t.label}</option>
          ))}
        </select>
        <select name="estado" value={filtros.estado} onChange={handleFiltro} className={SELECT}>
          <option value="">Todo estado</option>
          {ESTADOS.map((e) => (
            <option key={e.valor} value={e.valor}>{e.label}</option>
          ))}
        </select>
        <input type="date" name="desde" value={filtros.desde} onChange={handleFiltro} className={SELECT} />
        <input type="date" name="hasta" value={filtros.hasta} onChange={handleFiltro} className={SELECT} />
        <input
          name="receptorDoc"
          value={filtros.receptorDoc}
          onChange={handleFiltro}
          placeholder="Doc. del receptor…"
          className={`${SELECT} flex-1 min-w-40`}
        />
        <button onClick={buscar} className="btn-primary">Buscar</button>
        <button onClick={limpiar} className="text-sm text-gray-400 hover:text-gray-800 transition">Limpiar</button>
      </div>

      {/* Tabla */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        <TablaScroll className="overflow-x-auto">
        <table className="erp-table w-full text-sm min-w-[700px]">
          <thead className="bg-gray-50 text-xs uppercase tracking-wide border-b-2 border-gray-100">
            <tr>
              <th className="px-4 py-3 text-left">Serie-Correlativo</th>
              <th className="px-4 py-3 text-center">Tipo</th>
              <th className="px-4 py-3 text-left">Receptor</th>
              <th className="px-4 py-3 text-right">Total S/</th>
              <th className="px-4 py-3 text-right">Total US$</th>
              <th className="px-4 py-3 text-center">Emisión</th>
              <th className="px-4 py-3 text-center">Estado</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {cargando ? (
              <tr><td colSpan={7} className="px-4 py-8 text-center text-gray-400">Cargando…</td></tr>
            ) : errorCarga ? (
              <tr><td colSpan={7} className="px-4 py-8 text-center text-red-600">
                {errorCarga}
                <button onClick={cargar} className="ml-2 underline hover:text-red-800">Reintentar</button>
              </td></tr>
            ) : comprobantes.length === 0 ? (
              <tr><td colSpan={7} className="px-4 py-8 text-center text-gray-400">Sin comprobantes para los filtros aplicados</td></tr>
            ) : (
              comprobantes.map((c) => (
                <tr key={c._id} className="hover:bg-gray-50 cursor-pointer transition-colors" onClick={() => setSeleccionado(c)}>
                  <td className="px-4 py-3 font-mono text-xs">{c.serie}-{String(c.correlativo).padStart(4, "0")}</td>
                  <td className="px-4 py-3 text-center">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${TIPO_DOC_CLASE[c.tipoDoc] ?? "bg-gray-100 text-gray-700"}`}>
                      {tipoDocTexto(c.tipoDoc)}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-gray-800">{c.receptor?.nombre || "—"}</td>
                  <td className="px-4 py-3 text-right font-medium">
                    {c.totales?.moneda !== "USD" ? (c.totales?.totalPagar?.toFixed(2) ?? "—") : <span className="text-gray-300">—</span>}
                  </td>
                  <td className="px-4 py-3 text-right font-medium text-blue-700">
                    {c.totales?.moneda === "USD" ? (c.totales?.totalPagar?.toFixed(2) ?? "—") : <span className="text-gray-300">—</span>}
                  </td>
                  <td className="px-4 py-3 text-center text-gray-500">{formatearFecha(c.fechaEmision)}</td>
                  <td className="px-4 py-3 text-center">
                    <ChipEstado c={c} />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
        </TablaScroll>
        {paginacion.pages > 1 && (
          <div className="flex justify-between items-center px-4 py-3 border-t border-gray-100 text-sm">
            <button
              onClick={() => setPagina((p) => Math.max(1, p - 1))}
              disabled={pagina <= 1}
              className="text-gray-500 hover:text-gray-800 disabled:opacity-30 disabled:cursor-not-allowed transition"
            >
              ← Anterior
            </button>
            <span className="text-gray-400">Página {pagina} de {paginacion.pages}</span>
            <button
              onClick={() => setPagina((p) => Math.min(paginacion.pages, p + 1))}
              disabled={pagina >= paginacion.pages}
              className="text-gray-500 hover:text-gray-800 disabled:opacity-30 disabled:cursor-not-allowed transition"
            >
              Siguiente →
            </button>
          </div>
        )}
      </div>

      {seleccionado && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6">
            <div className="flex justify-between items-start mb-4">
              <div>
                <h3 className="font-semibold text-gray-800">
                  {tipoDocTexto(seleccionado.tipoDoc)} {seleccionado.serie}-{String(seleccionado.correlativo).padStart(4, "0")}
                  <span className={`ml-2 align-middle px-2 py-0.5 rounded-full text-xs font-medium ${seleccionado.totales?.moneda === "USD" ? "bg-blue-50 text-blue-700 border border-blue-200" : "bg-gray-100 text-gray-700 border border-gray-200"}`}>
                    {nombreMoneda(seleccionado.totales?.moneda)}
                  </span>
                </h3>
                <span className="font-mono text-xs text-gray-400">{seleccionado.nombreArchivo}</span>
              </div>
              <ChipEstado c={seleccionado} />
            </div>

            {noEnviado(seleccionado) && (
              <div className="bg-orange-50 border border-orange-200 text-orange-800 text-sm rounded-lg px-4 py-3 mb-4">
                <p className="font-medium">No enviado a SUNAT.</p>
                {seleccionado.sunat?.mensaje && <p className="mt-1">{seleccionado.sunat.mensaje.replace(/^No enviado:?\s*/i, "")}</p>}
                <p className="mt-1 text-xs">
                  El correlativo se consumió, pero el comprobante nunca se envió: no existe en SUNAT ni reserva partidas de la orden de compra.
                </p>
              </div>
            )}

            {/* ERROR = SUNAT no respondió (el correlativo ya se consumió): no es un rechazo. */}
            {seleccionado.estado === "ERROR" || (seleccionado.estado === "RECHAZADO" && /^\[HTTP\]/i.test(seleccionado.sunat?.mensaje || "")) ? (
              <div className="bg-amber-50 border border-amber-200 text-amber-800 text-sm rounded-lg px-4 py-3 mb-4">
                <p className="font-medium">{seleccionado.sunat?.mensaje ? `${seleccionado.sunat.mensaje} — ` : ""}SUNAT no respondió; no es un rechazo.</p>
                <p className="mt-1">
                  No emitas otro comprobante por lo mismo. Usa «Consultar estado en SUNAT»; si no se resuelve, revisa este
                  número en el panel de SmartPSE: si aparece con «Reintentar», reinténtalo ahí y luego usa «Adjuntar XML/CDR»
                  con los archivos que descargues.
                </p>
              </div>
            ) : seleccionado.estado === "RECHAZADO" && seleccionado.sunat?.mensaje && (
              <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-4 py-3 mb-4 whitespace-pre-wrap">
                {seleccionado.sunat.mensaje}
              </div>
            )}
            {errorDescarga && (
              <div className="bg-amber-50 border border-amber-200 text-amber-700 text-sm rounded-lg px-4 py-2 mb-4">
                {errorDescarga}
              </div>
            )}

            <div className="grid grid-cols-2 gap-4 mb-4">
              <div>
                <p className="text-xs font-medium text-gray-400 mb-1">Emisor</p>
                <p className="text-sm text-gray-800">{seleccionado.emisor?.nombre}</p>
                <p className="text-xs text-gray-400">{seleccionado.emisor?.numDoc}</p>
              </div>
              <div>
                <p className="text-xs font-medium text-gray-400 mb-1">Receptor</p>
                <p className="text-sm text-gray-800">{seleccionado.receptor?.nombre}</p>
                <p className="text-xs text-gray-400">{seleccionado.receptor?.numDoc}</p>
              </div>
            </div>

            {(seleccionado.tipoDoc === "07" || seleccionado.tipoDoc === "08") && seleccionado.referencia && (
              <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 mb-4">
                <p className="text-xs font-medium text-amber-700 mb-1">Documento afectado</p>
                <p className="text-sm text-gray-800">{seleccionado.referencia.docId}</p>
                <p className="text-xs text-gray-400 mt-1">
                  Motivo {seleccionado.referencia.motivoCodigo}: {seleccionado.referencia.motivoDesc}
                </p>
              </div>
            )}

            <table className="erp-table w-full text-sm mb-4">
              <thead className="bg-gray-50 text-xs uppercase tracking-wide border-b-2 border-gray-100">
                <tr>
                  <th className="px-3 py-2 text-left">Descripción</th>
                  <th className="px-3 py-2 text-right">Cant.</th>
                  <th className="px-3 py-2 text-right">P. Unit. ({simboloMoneda(seleccionado.totales?.moneda)})</th>
                  <th className="px-3 py-2 text-right">Total ({simboloMoneda(seleccionado.totales?.moneda)})</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {seleccionado.items?.map((it, idx) => (
                  <tr key={idx}>
                    <td className="px-3 py-2">{it.descripcion}</td>
                    <td className="px-3 py-2 text-right">{it.cantidad} {it.unidad}</td>
                    <td className="px-3 py-2 text-right">{Number(it.precioUnitario).toFixed(2)}</td>
                    <td className="px-3 py-2 text-right font-medium">{Number(it.total).toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t-2 border-gray-100 bg-gray-50">
                <tr>
                  <td colSpan={3} className="px-3 py-2 text-right text-xs text-gray-500">Base imponible</td>
                  <td className="px-3 py-2 text-right font-medium">{simboloMoneda(seleccionado.totales?.moneda)} {seleccionado.totales?.baseImponible?.toFixed(2)}</td>
                </tr>
                <tr>
                  <td colSpan={3} className="px-3 py-2 text-right text-xs text-gray-500">IGV</td>
                  <td className="px-3 py-2 text-right font-medium">{simboloMoneda(seleccionado.totales?.moneda)} {seleccionado.totales?.totalIGV?.toFixed(2)}</td>
                </tr>
                {Number(seleccionado.totales?.otrosCargos) > 0 && (
                  <tr>
                    <td colSpan={3} className="px-3 py-2 text-right text-xs text-gray-500">
                      Otros cargos{seleccionado.otrosCargosDescripcion ? ` (${seleccionado.otrosCargosDescripcion})` : ""}
                    </td>
                    <td className="px-3 py-2 text-right font-medium">{simboloMoneda(seleccionado.totales?.moneda)} {Number(seleccionado.totales.otrosCargos).toFixed(2)}</td>
                  </tr>
                )}
                <tr>
                  <td colSpan={3} className="px-3 py-2 text-right text-sm font-semibold text-gray-800">Total</td>
                  <td className="px-3 py-2 text-right font-bold text-gray-800">{simboloMoneda(seleccionado.totales?.moneda)} {seleccionado.totales?.totalPagar?.toFixed(2)}</td>
                </tr>
              </tfoot>
            </table>

            <DetallePagoCpe c={seleccionado} />

            <div className="flex justify-end gap-3 pt-2">
              {(seleccionado.estado === "RECHAZADO" || seleccionado.estado === "ERROR" || seleccionado.estado === "EN_PROCESO") && (
                <button
                  onClick={consultarEstado}
                  disabled={consultando}
                  className="border border-blue-300 text-blue-700 px-4 py-2 rounded-lg text-sm hover:bg-blue-50 transition disabled:opacity-50"
                >
                  {consultando ? "Consultando…" : "Consultar estado en SUNAT"}
                </button>
              )}
              {puedeEmitir && seleccionado.estado === "ACEPTADO" && (seleccionado.tipoDoc === "01" || seleccionado.tipoDoc === "03") && (
                <button
                  onClick={() => navigate("/facturacion-electronica/emitir", { state: { comprobante: seleccionado } })}
                  className="border border-amber-300 text-amber-700 px-4 py-2 rounded-lg text-sm hover:bg-amber-50 transition"
                >
                  Emitir Nota de Crédito/Débito
                </button>
              )}
              {puedeEmitir && (seleccionado.tipoDoc === "01" || seleccionado.tipoDoc === "03") && seleccionado.estado !== "ANULADO" && (
                <button onClick={() => setAdjuntando(true)} className="border border-gray-300 text-gray-800 px-4 py-2 rounded-lg text-sm hover:bg-gray-50 transition">
                  Adjuntar XML/CDR
                </button>
              )}
              <button onClick={() => descargar("cdr")} disabled={!seleccionado.tieneCdr}
                title={seleccionado.tieneCdr ? undefined : "Este comprobante no tiene CDR guardado"}
                className="border border-gray-300 text-gray-800 px-4 py-2 rounded-lg text-sm hover:bg-gray-50 transition disabled:opacity-40 disabled:cursor-not-allowed">
                Descargar CDR
              </button>
              <button onClick={() => descargar("xml")} disabled={!seleccionado.tieneXml}
                title={seleccionado.tieneXml ? undefined : "Este comprobante no tiene XML firmado guardado"}
                className="border border-gray-300 text-gray-800 px-4 py-2 rounded-lg text-sm hover:bg-gray-50 transition disabled:opacity-40 disabled:cursor-not-allowed">
                Descargar XML
              </button>
              <button onClick={descargarPdf} className="border border-gray-300 text-gray-800 px-4 py-2 rounded-lg text-sm hover:bg-gray-50 transition">
                Descargar PDF
              </button>
              <button onClick={() => { setSeleccionado(null); setErrorDescarga(""); }} className="bg-gray-900 text-white px-4 py-2 rounded-lg text-sm hover:bg-gray-700 transition">
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {seleccionado && adjuntando && (
        <ModalAdjuntarSunat
          comprobante={seleccionado}
          onClose={() => setAdjuntando(false)}
          onAdjuntado={(data) => {
            setSeleccionado((prev) => ({ ...prev, estado: data.estado, sunat: data.sunat, facturaInterna: data.facturaInterna }));
            // Aceptado, pero su factura interna no se pudo crear (sin TC del día o mes cerrado).
            setErrorDescarga(data.aviso || "");
            setAdjuntando(false);
            cargar();
            refrescarSeleccionado(seleccionado._id);
          }}
        />
      )}
    </div>
  );
}

// Lo que el comprobante lleva además de los ítems: forma de pago y cuotas, detracción (en dólares, también el depósito
// en soles que va al XML), retención, exportación y observaciones.
function DetallePagoCpe({ c }) {
  if (!["01", "03"].includes(c.tipoDoc)) return null;
  const sim = simboloMoneda(c.totales?.moneda);
  const n2 = (v) => Number(v || 0).toFixed(2);
  const det = c.detraccion?.aplica ? c.detraccion : null;
  const ret = c.retencion?.aplica ? c.retencion : null;
  const bien = det && DETRACCION_BIENES_SERVICIOS.find((b) => b.codigo === det.codigoBien);
  const exportacion = c.exportacion?.tipoOperacion && OPERACIONES_EXPORTACION.find((o) => o.valor === c.exportacion.tipoOperacion);
  const credito = c.formaPago === "Credito";
  const netoPendiente = Number(c.totales?.totalPagar || 0) - Number(det?.montoNeto || 0) - Number(ret?.monto || 0);
  const dato = (etq, valor) => (
    <div><p className="text-xs font-medium text-gray-400">{etq}</p><p className="text-sm text-gray-800">{valor || "—"}</p></div>
  );
  return (
    <div className="space-y-3 mb-4">
      <div className="grid grid-cols-3 gap-4">
        {dato("Forma de pago", credito ? "Crédito" : "Contado")}
        {credito && dato("Monto neto pendiente", `${sim} ${n2(netoPendiente)}`)}
        {c.fechaVencimiento && dato("Vencimiento", formatearFecha(c.fechaVencimiento))}
      </div>
      {credito && c.cuotas?.length > 0 && (
        <table className="w-full text-sm border border-gray-100 rounded-lg overflow-hidden">
          <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
            <tr><th className="px-3 py-1.5 text-left">Cuota</th><th className="px-3 py-1.5 text-right">Monto ({sim})</th><th className="px-3 py-1.5 text-left">Vencimiento</th></tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {c.cuotas.map((q, i) => (
              <tr key={i}>
                <td className="px-3 py-1.5 text-gray-500">Cuota{String(q.numero ?? i + 1).padStart(3, "0")}</td>
                <td className="px-3 py-1.5 text-right">{n2(q.monto)}</td>
                <td className="px-3 py-1.5">{q.fechaVencimiento ? formatearFecha(q.fechaVencimiento) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {det && (
        <div className="border border-amber-200 bg-amber-50 rounded-lg px-4 py-3 grid grid-cols-2 gap-x-4 gap-y-2">
          <p className="col-span-2 text-xs font-semibold text-amber-800">Operación sujeta a detracción</p>
          {dato("Bien o servicio", `${det.codigoBien}${bien ? ` — ${bien.descripcion}` : ""}`)}
          {dato("Porcentaje", det.porcentaje != null ? `${det.porcentaje} %` : "")}
          {dato("Monto detraído", c.totales?.moneda !== "PEN" && det.montoPen > 0
            ? `S/ ${n2(det.montoPen)} (${sim} ${n2(det.montoNeto)})` : `${sim} ${n2(det.montoNeto)}`)}
          {dato("Cuenta Banco de la Nación", det.cuentaBancaria)}
        </div>
      )}
      {ret && (
        <div className="border border-sky-200 bg-sky-50 rounded-lg px-4 py-3 grid grid-cols-2 gap-x-4 gap-y-2">
          <p className="col-span-2 text-xs font-semibold text-sky-800">Retención del IGV</p>
          {dato("Porcentaje", `${ret.porcentaje} %`)}
          {dato("Monto retenido", `${sim} ${n2(ret.monto)}${ret.montoSoles > 0 ? ` (S/ ${n2(ret.montoSoles)} referencial)` : ""}`)}
        </div>
      )}
      {exportacion && (
        <div className="border border-sky-200 bg-sky-50 rounded-lg px-4 py-3 space-y-2">
          <p className="text-xs font-semibold text-sky-800">Exportación — {exportacion.label} ({exportacion.valor})</p>
          {c.exportacion.nota && <p className="text-sm text-gray-800">{c.exportacion.nota}</p>}
        </div>
      )}
      {c.observaciones && dato("Observaciones", c.observaciones)}
    </div>
  );
}
