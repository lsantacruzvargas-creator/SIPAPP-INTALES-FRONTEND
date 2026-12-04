import { useState, useEffect, useMemo } from "react";
import { fetchAuth } from "../utils/fetchAuth";
import { formatearFecha, aInputFecha } from "../utils/fecha";
import { estadoItem } from "../utils/estadoItemRequerimiento";
import { exportarHoja } from "../utils/exportarTabla";
import TablaScroll from "../components/TablaScroll";

const FILTROS_VACIO = { empresa: "", ot: "", estatus: "", busqueda: "", fechaDesde: "", fechaHasta: "" };

const ESTATUS = [
  "Pendiente", "Por procesar", "En licitación", "Pendiente de pago", "Pago parcial",
  "Pagado", "Recepcionado", "Atendido", "Rechazado", "Anulado",
];

const ANULADO = { clase: "bg-red-100 text-red-600", label: "Anulado" };

const SELECT =
  "border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-gray-400";
const TH = "px-3 py-2.5 font-semibold text-gray-500";
const TD = "px-3 py-2.5 align-top";

function descripcionItem(it) {
  const mat = it.material || it.materialAsociado;
  if (mat) return mat.nombre;
  const campos = Object.entries(it.camposCompra || {}).filter(([, v]) => v !== "" && v != null);
  // "Otros" guarda solo { descripcion }: ahí se muestra el valor sin la clave.
  const texto = campos.length === 1 ? String(campos[0][1]) : campos.map(([k, v]) => `${k}: ${v}`).join(" · ");
  return [it.categoriaNombre, texto].filter(Boolean).join(" — ") || "—";
}

const nombreEmpresa = (e) => (e ? e.alias || e.razonSocial : "");

function aFilas(requerimientos) {
  return requerimientos.flatMap((r) => {
    const ot = r.ordenTrabajo;
    return (r.items || []).map((it) => ({
      id: it._id,
      rq: r.codigo,
      otId: ot?._id || "",
      ot: ot?.numeroOT || ot?.codigo || "—",
      otTitulo: ot?.titulo || "",
      empresaId: ot?.empresa?._id || "",
      empresa: nombreEmpresa(ot?.empresa),
      descripcion: descripcionItem(it),
      cantidad: it.cantidad,
      unidad: (it.material || it.materialAsociado)?.unidad || "",
      fecha: r.createdAt,
      dia: aInputFecha(r.createdAt),
      solicitadoPor: r.solicitadoPor,
      estado: r.anulado ? ANULADO : estadoItem(it),
    }));
  });
}

export default function EstatusCompras() {
  const [filas, setFilas] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [filtros, setFiltros] = useState(FILTROS_VACIO);

  useEffect(() => {
    fetchAuth("/requerimientos")
      .then(async (r) => {
        if (!r.ok) throw new Error();
        setFilas(aFilas(await r.json()));
      })
      .catch(() => setError("No se pudieron cargar los requerimientos."))
      .finally(() => setCargando(false));
  }, []);

  const handleFiltro = (e) => setFiltros((f) => ({ ...f, [e.target.name]: e.target.value }));
  // La lista de OT depende de la empresa elegida: al cambiarla, la OT elegida puede quedar fuera.
  const handleEmpresa = (e) => setFiltros((f) => ({ ...f, empresa: e.target.value, ot: "" }));

  const empresas = useMemo(() => {
    const m = new Map();
    filas.forEach((f) => f.empresaId && m.set(f.empresaId, f.empresa));
    return [...m].sort((a, b) => a[1].localeCompare(b[1]));
  }, [filas]);

  const ots = useMemo(() => {
    const m = new Map();
    filas
      .filter((f) => !filtros.empresa || f.empresaId === filtros.empresa)
      .forEach((f) => f.otId && m.set(f.otId, f.ot));
    return [...m].sort((a, b) => String(b[1]).localeCompare(String(a[1]), "es", { numeric: true }));
  }, [filas, filtros.empresa]);

  const filtradas = useMemo(() => {
    const q = filtros.busqueda.trim().toLowerCase();
    return filas.filter((f) =>
      (!filtros.empresa || f.empresaId === filtros.empresa) &&
      (!filtros.ot || f.otId === filtros.ot) &&
      (!filtros.estatus || f.estado.label === filtros.estatus) &&
      (!filtros.fechaDesde || f.dia >= filtros.fechaDesde) &&
      (!filtros.fechaHasta || f.dia <= filtros.fechaHasta) &&
      (!q || f.descripcion.toLowerCase().includes(q))
    );
  }, [filas, filtros]);

  const hayFiltros = Object.values(filtros).some(Boolean);

  const exportarExcel = () =>
    exportarHoja("estatus-de-compras.xlsx", "Estatus", filtradas.map((f) => ({
      "Requerimiento": f.rq,
      "OT": f.ot,
      "Empresa": f.empresa,
      "Descripción OT": f.otTitulo,
      "Descripción": f.descripcion,
      "Cantidad": f.cantidad,
      "Unidad": f.unidad,
      "Fecha solicitada": formatearFecha(f.fecha),
      "Solicitado por": f.solicitadoPor,
      "Estatus": f.estado.label,
      "Documentos": f.estado.detalle || "",
    })));

  return (
    <div className="p-6">
      <div className="flex justify-between items-center mb-6">
        <div>
          <h2 className="text-xl font-semibold text-gray-800">Estatus de Compras</h2>
          <span className="text-sm text-gray-400">{filtradas.length} ítem{filtradas.length !== 1 ? "s" : ""}</span>
        </div>
        <button
          onClick={exportarExcel}
          disabled={filtradas.length === 0}
          className="border border-gray-300 text-gray-600 px-4 py-2 rounded-lg text-sm hover:bg-gray-50 transition disabled:opacity-50"
        >
          Exportar Excel
        </button>
      </div>

      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 mb-5 flex flex-wrap gap-3 items-center">
        <select name="empresa" value={filtros.empresa} onChange={handleEmpresa} className={SELECT}>
          <option value="">Toda empresa</option>
          {empresas.map(([id, nombre]) => <option key={id} value={id}>{nombre}</option>)}
        </select>

        <select name="ot" value={filtros.ot} onChange={handleFiltro} className={SELECT}>
          <option value="">Toda OT</option>
          {ots.map(([id, numero]) => <option key={id} value={id}>{numero}</option>)}
        </select>

        <select name="estatus" value={filtros.estatus} onChange={handleFiltro} className={SELECT}>
          <option value="">Todo estatus</option>
          {ESTATUS.map((e) => <option key={e} value={e}>{e}</option>)}
        </select>

        <div className="flex items-center gap-1.5">
          <input type="date" name="fechaDesde" value={filtros.fechaDesde} onChange={handleFiltro}
            className={SELECT} title="Fecha solicitada desde" />
          <span className="text-gray-400 text-xs">a</span>
          <input type="date" name="fechaHasta" value={filtros.fechaHasta} onChange={handleFiltro}
            className={SELECT} title="Fecha solicitada hasta" />
        </div>

        <input
          name="busqueda"
          value={filtros.busqueda}
          onChange={handleFiltro}
          placeholder="Buscar por descripción…"
          className={`${SELECT} flex-1 min-w-52`}
        />

        {hayFiltros && (
          <button type="button" onClick={() => setFiltros(FILTROS_VACIO)}
            className="text-sm text-gray-500 hover:text-gray-800 underline">
            Limpiar
          </button>
        )}
      </div>

      {error && <div className="bg-red-50 text-red-700 text-sm rounded-lg px-4 py-3 mb-4">{error}</div>}

      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        <TablaScroll className="overflow-x-auto">
          <table className="w-full text-sm" style={{ minWidth: "1100px" }}>
            <thead className="bg-gray-50 text-xs uppercase tracking-wide border-b-2 border-gray-200">
              <tr>
                <th className={`${TH} text-left w-px`}>RQ</th>
                <th className={`${TH} text-left w-px`}>OT</th>
                <th className={`${TH} text-left`}>Empresa</th>
                <th className={`${TH} text-left min-w-[200px]`}>Descripción OT</th>
                <th className={`${TH} text-left min-w-[280px]`}>Descripción</th>
                <th className={`${TH} text-right w-px`}>Cantidad</th>
                <th className={`${TH} text-center w-px whitespace-nowrap`}>Fecha solicitada</th>
                <th className={`${TH} text-left`}>Solicitado por</th>
                <th className={`${TH} text-left w-px`}>Estatus</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filtradas.map((f) => (
                <tr key={f.id} className="hover:bg-gray-50">
                  <td className={`${TD} font-mono text-xs whitespace-nowrap text-gray-600`}>{f.rq}</td>
                  <td className={`${TD} whitespace-nowrap font-medium text-gray-800`}>{f.ot}</td>
                  <td className={`${TD} text-gray-600`}>{f.empresa || "—"}</td>
                  <td className={`${TD} text-gray-600`}>{f.otTitulo || "—"}</td>
                  <td className={`${TD} text-gray-800`}>{f.descripcion}</td>
                  <td className={`${TD} text-right whitespace-nowrap`}>{f.cantidad} <span className="text-gray-400 text-xs">{f.unidad}</span></td>
                  <td className={`${TD} text-center whitespace-nowrap text-gray-600`}>{formatearFecha(f.fecha)}</td>
                  <td className={`${TD} text-gray-600`}>{f.solicitadoPor}</td>
                  <td className={`${TD} whitespace-nowrap`}>
                    <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${f.estado.clase}`}>{f.estado.label}</span>
                    {f.estado.detalle && <div className="text-[11px] text-gray-400 mt-1">{f.estado.detalle}</div>}
                  </td>
                </tr>
              ))}
              {filtradas.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-3 py-10 text-center text-gray-400">
                    {cargando ? "Cargando…" : hayFiltros ? "Ningún ítem coincide con los filtros." : "No hay requerimientos."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </TablaScroll>
      </div>
    </div>
  );
}
