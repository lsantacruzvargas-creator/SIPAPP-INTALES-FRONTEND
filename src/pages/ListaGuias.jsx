import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { fetchAuth } from "../utils/fetchAuth";
import { formatearFecha } from "../utils/fecha";
import TablaScroll from "../components/TablaScroll";
import ModalDetalleGuia from "../components/ModalDetalleGuia";
import {
  TIPO_GUIA,
  ESTADO_COMPROBANTE,
  estadoComprobanteClase,
  formatearGuiaRemision,
} from "../utils/catalogosSunat";
import { puedeEmitirCpe, rolDeSesion } from "../utils/roles";
import { idDe } from "../utils/cotizacionItems";

const FILTROS_VACIO = { tipoGuia: "", estado: "", desde: "", hasta: "", destinatario: "", q: "" };
const SELECT = "input-field w-auto";

// EN_PROCESO (SUNAT aún no responde) no está en ESTADO_COMPROBANTE del catálogo compartido.
const ESTADOS = ESTADO_COMPROBANTE.some((e) => e.valor === "EN_PROCESO")
  ? ESTADO_COMPROBANTE
  : [...ESTADO_COMPROBANTE, { valor: "EN_PROCESO", label: "En proceso", cls: "bg-yellow-100 text-yellow-800" }];
const estadoInfo = (v) => ESTADOS.find((e) => e.valor === v) ?? { label: v, cls: estadoComprobanteClase(v) };

export default function ListaGuias() {
  const navigate = useNavigate();
  const [guias, setGuias] = useState([]);
  const [filtros, setFiltros] = useState(FILTROS_VACIO);
  const [filtrosAplicados, setFiltrosAplicados] = useState(FILTROS_VACIO);
  const [pagina, setPagina] = useState(1);
  const [paginacion, setPaginacion] = useState({ total: 0, pages: 1 });
  const [seleccionada, setSeleccionada] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [errorCarga, setErrorCarga] = useState("");
  const [ocultarFallidas, setOcultarFallidas] = useState(true);
  // Orden «sin facturar primero»: lo resuelve el servidor porque la lista es paginada.
  const [sinFacturaPrimero, setSinFacturaPrimero] = useState(false);
  const [facturando, setFacturando] = useState("");
  const [errorFactura, setErrorFactura] = useState("");
  const puedeFacturar = puedeEmitirCpe(rolDeSesion());
  // Empresa = destinatario de la guía, por su RUC (o documento si es del exterior).
  const [empresas, setEmpresas] = useState([]);
  useEffect(() => {
    fetchAuth("/empresas")
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => setEmpresas((Array.isArray(d) ? d : [])
        .map((e) => ({ doc: e.ruc || e.docExtranjero?.numero, nombre: e.alias || e.razonSocial }))
        .filter((e) => e.doc)
        .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"))))
      .catch(() => {});
  }, []);

  const cargar = async () => {
    setCargando(true);
    setErrorCarga("");
    const params = new URLSearchParams();
    Object.entries(filtrosAplicados).forEach(([k, v]) => v && params.set(k, v));
    if (ocultarFallidas) params.set("ocultarFallidas", "true");
    if (sinFacturaPrimero) params.set("orden", "sinFactura");
    params.set("page", pagina);
    params.set("limit", 20);
    const res  = await fetchAuth(`/guias?${params.toString()}`);
    const data = await res.json().catch(() => ({}));
    if (data.ok) { setGuias(data.data); setPaginacion(data.pagination); }
    else setErrorCarga(data.mensaje || data.error || "No se pudieron cargar las guías.");
    setCargando(false);
  };

  useEffect(() => { cargar(); }, [filtrosAplicados, pagina, ocultarFallidas, sinFacturaPrimero]);

  // Misma navegación que «Facturar» en el detalle de la OC: las partidas sin facturar de las cotizaciones
  // de las OTs de la guía (OC sin partidas: la OC entera), y la factura cita la guía.
  const facturarGuia = async (g) => {
    const guiaRelacionada = formatearGuiaRemision(g);
    if (!g.ordenCompra) {
      navigate("/facturacion-electronica/emitir", { state: { guiaRelacionada, receptor: g.destinatario } });
      return;
    }
    setFacturando(g._id);
    setErrorFactura("");
    try {
      const [rOcs, rCots] = await Promise.all([fetchAuth("/ordenes-compra"), fetchAuth("/cotizaciones")]);
      if (!rOcs.ok || !rCots.ok) return setErrorFactura("No se pudo cargar la OC de la guía, intenta de nuevo.");
      const [ocs, cots] = await Promise.all([rOcs.json(), rCots.json()]);
      const oc = ocs.find((o) => o._id === idDe(g.ordenCompra));
      const ocTxt = g.ordenCompra.numeroOrden || g.ordenCompra.codigo;
      if (!oc || oc.anulado) return setErrorFactura(`La OC ${ocTxt} no existe o está anulada.`);
      const estado = oc.estadoFacturacion;
      if (estado?.bloqueada) return setErrorFactura(`La OC ${ocTxt} está bloqueada para facturar.`);
      let partidas = [];
      if (oc.partidas?.length) {
        const sinFacturar = oc.partidas.filter((p) => estado?.partidas?.find((e) => String(e._id) === String(p._id))?.estado === "sin facturar");
        const cotsGuia = new Set((g.ordenesTrabajo || []).map((o) => idDe(o.cotizacion)).filter(Boolean));
        const deLaGuia = sinFacturar.filter((p) => cotsGuia.has(idDe(p.cotizacion)));
        partidas = deLaGuia.length ? deLaGuia : sinFacturar;
        if (!partidas.length) return setErrorFactura(`La OC ${ocTxt} ya no tiene partidas por facturar.`);
      } else if (estado?.estado !== "sin facturar" || estado?.reservada) {
        return setErrorFactura(`La OC ${ocTxt} ya está facturada o tiene una factura en emisión.`);
      }
      const idsCot = new Set((partidas.length ? partidas.map((p) => idDe(p.cotizacion)) : [idDe(oc.cotizacion)]).filter(Boolean));
      navigate("/facturacion-electronica/emitir", {
        state: {
          prellenarDesdeOC: { oc, partidas, cotizaciones: cots.filter((c) => idsCot.has(c._id)) },
          guiaRelacionada,
        },
      });
    } catch {
      setErrorFactura("Error de conexión con el servidor, intenta de nuevo.");
    } finally {
      setFacturando("");
    }
  };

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

  return (
    <div className="p-6">
      <div className="flex justify-between items-center mb-5">
        <div>
          <h2 className="text-xl font-semibold text-gray-800">Guías de Remisión SUNAT</h2>
          <span className="text-sm text-gray-400">{paginacion.total} guía{paginacion.total !== 1 ? "s" : ""}</span>
        </div>
        <div className="flex items-center gap-3">
          <button onClick={() => navigate("/facturacion-electronica")}
            className="text-sm text-blue-600 hover:text-blue-800 underline">
            Ver Comprobantes
          </button>
          <button onClick={() => navigate("/facturacion-electronica/guias/emitir")} className="btn-primary">
            + Emitir Guía
          </button>
        </div>
      </div>

      {/* Filtros */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 mb-5 flex flex-wrap gap-3 items-center">
        <input name="q" value={filtros.q} onChange={handleFiltro} maxLength={60}
          onKeyDown={(e) => { if (e.key === "Enter") buscar(); }}
          placeholder="N° de guía, OT o descripción" className={`${SELECT} w-64`} />
        <select name="destinatario" value={filtros.destinatario} onChange={handleFiltro} className={`${SELECT} max-w-xs`}>
          <option value="">Todas las empresas</option>
          {empresas.map((e) => <option key={e.doc} value={e.doc}>{e.nombre}</option>)}
        </select>
        <select name="tipoGuia" value={filtros.tipoGuia} onChange={handleFiltro} className={SELECT}>
          <option value="">Todo tipo</option>
          {TIPO_GUIA.map((t) => (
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
        <button onClick={buscar} className="btn-primary">Buscar</button>
        <button onClick={limpiar} className="text-sm text-gray-400 hover:text-gray-800 transition">Limpiar</button>
        <label className="flex items-center gap-2 text-sm text-gray-600">
          <input type="checkbox" checked={ocultarFallidas} onChange={(e) => { setOcultarFallidas(e.target.checked); setPagina(1); }} />
          Ocultar rechazadas / con error
        </label>
        <button onClick={cargar} disabled={cargando}
          className="ml-auto border border-gray-300 text-gray-800 px-4 py-2 rounded-lg text-sm hover:bg-gray-50 transition disabled:opacity-50">
          {cargando ? "Actualizando…" : "↻ Actualizar"}
        </button>
      </div>

      {errorFactura && <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-3">{errorFactura}</p>}

      {/* Tabla */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        <TablaScroll className="overflow-x-auto">
        <table className="erp-table w-full text-sm min-w-[1150px]">
          <thead className="bg-gray-50 text-xs uppercase tracking-wide border-b-2 border-gray-100">
            <tr>
              <th className="px-4 py-3 text-left">Serie-Correlativo</th>
              <th className="px-4 py-3 text-left">N° OC</th>
              <th className="px-4 py-3 text-left">Destinatario</th>
              <th className="px-4 py-3 text-center">OT</th>
              <th className="px-4 py-3 text-left">Descripción</th>
              <th className="px-4 py-3 text-right">Cantidad</th>
              <th className="px-4 py-3 text-right">Peso bruto</th>
              <th className="px-4 py-3 text-center">Traslado</th>
              <th className="px-4 py-3 text-center">Estado</th>
              <th className="px-4 py-3 text-center" aria-sort={sinFacturaPrimero ? "ascending" : "none"}>
                <button type="button" onClick={() => { setSinFacturaPrimero((v) => !v); setPagina(1); }}
                  title={sinFacturaPrimero ? "Volver al orden por fecha" : "Ordenar: guías sin facturar primero"}
                  className={`inline-flex items-center gap-1 uppercase tracking-wide font-semibold hover:text-blue-700 ${sinFacturaPrimero ? "text-blue-700" : ""}`}>
                  Factura <span aria-hidden="true">{sinFacturaPrimero ? "▲" : "↕"}</span>
                </button>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {cargando ? (
              <tr><td colSpan={10} className="px-4 py-8 text-center text-gray-400">Cargando…</td></tr>
            ) : errorCarga ? (
              <tr><td colSpan={10} className="px-4 py-8 text-center text-red-600">
                {errorCarga}
                <button onClick={cargar} className="ml-2 underline hover:text-red-800">Reintentar</button>
              </td></tr>
            ) : guias.length === 0 ? (
              <tr><td colSpan={10} className="px-4 py-8 text-center text-gray-400">Sin guías para los filtros aplicados</td></tr>
            ) : (
              guias.map((g) => (
                <tr key={g._id} onClick={() => setSeleccionada(g)}
                  className={`cursor-pointer transition-colors ${g.listaParaFacturar ? "bg-amber-100/60 hover:bg-amber-100" : "hover:bg-gray-50"}`}>
                  <td className="px-4 py-3 font-mono text-xs">
                    {g.serie}-{String(g.correlativo).padStart(4, "0")}
                    {g.listaParaFacturar && (
                      <span className="block mt-0.5 font-sans text-[10px] font-semibold text-amber-700" title={`La OC ${g.ordenCompra?.numeroOrden || g.ordenCompra?.codigo || ""} ya tiene el HES/Acta que exige el cliente`}>
                        HES/Acta ✓ · por facturar
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 font-semibold text-gray-800">
                    {g.ordenCompra?.numeroOrden || g.ordenCompra?.codigo || <span className="font-normal text-gray-400">—</span>}
                  </td>
                  <td className="px-4 py-3 text-gray-800">{g.destinatario?.nombre || "—"}</td>
                  <td className="px-4 py-3 text-center font-mono text-xs text-gray-500">
                    {g.ordenesTrabajo?.length ? g.ordenesTrabajo.map((o) => o.numeroOT || o.codigo).join(", ") : "—"}
                  </td>
                  <td className="px-4 py-3 text-gray-600">
                    {g.items?.length ? g.items.map((it) => it.descripcion).join(", ") : "—"}
                  </td>
                  <td className="px-4 py-3 text-right text-gray-600">
                    {g.items?.length ? g.items.map((it) => `${it.cantidad} ${it.unidad || ""}`.trim()).join(", ") : "—"}
                  </td>
                  <td className="px-4 py-3 text-right font-medium">{g.pesoBrutoTotal != null ? `${g.pesoBrutoTotal} ${g.unidadPeso || "KGM"}` : "—"}</td>
                  <td className="px-4 py-3 text-center text-gray-500">{g.fechaTraslado ? formatearFecha(g.fechaTraslado) : "—"}</td>
                  <td className="px-4 py-3 text-center">
                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${estadoInfo(g.estado).cls}`}>
                      {estadoInfo(g.estado).label}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-center whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                    {g.facturas?.length ? (
                      g.facturas.map((f) => (
                        <span key={f._id} className={`inline-block px-2 py-0.5 rounded-full text-xs font-mono ${estadoInfo(f.estado).cls}`}>
                          {f.serie}-{f.correlativo}
                        </span>
                      ))
                    ) : puedeFacturar && g.estado === "ACEPTADO" ? (
                      <button onClick={() => facturarGuia(g)} disabled={!!facturando}
                        className="text-xs font-medium text-blue-600 hover:text-blue-800 underline disabled:opacity-40">
                        {facturando === g._id ? "Cargando…" : "+ Crear factura"}
                      </button>
                    ) : <span className="text-gray-400">—</span>}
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

      {seleccionada && (
        <ModalDetalleGuia guia={seleccionada} onClose={() => setSeleccionada(null)} onActualizada={cargar} />
      )}
    </div>
  );
}
