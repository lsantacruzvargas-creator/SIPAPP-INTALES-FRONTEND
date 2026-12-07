import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { fetchAuth } from "../utils/fetchAuth";
import { formatearFecha } from "../utils/fecha";
import TablaScroll from "../components/TablaScroll";
import DetalleComprobante, { ChipEstado } from "../components/DetalleComprobante";
import { TIPO_DOC_CPE, ESTADO_COMPROBANTE } from "../utils/catalogosSunat";

const FILTROS_VACIO = { tipoDoc: "", estado: "", desde: "", hasta: "", receptorDoc: "" };
const SELECT = "input-field w-auto";

// EN_PROCESO (SUNAT aún no responde) no está en ESTADO_COMPROBANTE del catálogo compartido.
const ESTADOS = ESTADO_COMPROBANTE.some((e) => e.valor === "EN_PROCESO")
  ? ESTADO_COMPROBANTE
  : [...ESTADO_COMPROBANTE, { valor: "EN_PROCESO", label: "En proceso", cls: "bg-yellow-100 text-yellow-800" }];

const TIPO_DOC_CLASE = {
  "01": "bg-blue-100 text-blue-700",
  "03": "bg-purple-100 text-purple-700",
  "07": "bg-amber-100 text-amber-700",
  "08": "bg-rose-100 text-rose-700",
};

const tipoDocTexto = (v) => TIPO_DOC_CPE.find((t) => t.valor === v)?.label.split(" — ")[1] ?? v;

export default function ListaComprobantes() {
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

      {seleccionado && <DetalleComprobante key={seleccionado._id} comprobante={seleccionado} onClose={() => setSeleccionado(null)} onCambio={cargar} />}
    </div>
  );
}
