import { useState, useEffect, useCallback } from "react";
import { fetchAuth, uploadAuth, abrirArchivoProtegido } from "../../utils/fetchAuth";
import { conBloqueo } from "../../utils/bloqueoApi";
import { formatearFecha } from "../../utils/fecha";
import { money } from "../../utils/compras";
import { etiquetaImpuesto } from "../../utils/tesoreria";
import useConfirmar from "../../hooks/useConfirmar";

const ACCEPT = "application/pdf,image/*";
const fecha = (d) => formatearFecha(d, { day: "2-digit", month: "2-digit", year: "numeric" });

export function ListaArchivos({ archivos, onQuitar }) {
  if (!archivos?.length) return <p className="text-xs text-gray-400">Sin archivos</p>;
  return (
    <ul className="space-y-1">
      {archivos.map((a) => (
        <li key={a._id} className="flex items-center gap-2 text-sm">
          <button type="button" onClick={() => abrirArchivoProtegido(a.url)} className="text-purple-700 hover:underline truncate text-left" title={a.nombre}>
            📄 {a.nombre}
          </button>
          <span className="text-[11px] text-gray-400 whitespace-nowrap">{a.subidoPor} · {fecha(a.fecha)}</span>
          <button type="button" onClick={() => onQuitar(a)} className="ml-auto text-xs text-red-500 hover:text-red-700">Quitar</button>
        </li>
      ))}
    </ul>
  );
}

export function BotonSubir({ texto, subiendo, onArchivo }) {
  return (
    <label className={`inline-block text-xs font-medium text-purple-600 hover:text-purple-800 cursor-pointer ${subiendo ? "opacity-50 pointer-events-none" : ""}`}>
      {subiendo ? "Subiendo…" : texto}
      <input type="file" accept={ACCEPT} className="hidden" disabled={subiendo}
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onArchivo(f); }} />
    </label>
  );
}

// Comprobante del proveedor y vouchers/constancias de cada pago (neto o detracción/retención) de una factura de compra.
export default function ModalArchivosPago({ factura, onClose, onCambio }) {
  const [archivosFp, setArchivosFp] = useState(factura.archivos || []);
  const [pagos, setPagos] = useState(null);
  const [subiendo, setSubiendo] = useState("");
  const [error, setError] = useState("");
  const { confirmar, dialogo } = useConfirmar("Sí, quitar", { peligro: true });

  const cargarPagos = useCallback(() => fetchAuth(`/movimientos-tesoreria?documento=${factura._id}`).then(async (r) => {
    const d = await r.json().catch(() => null);
    if (r.ok && Array.isArray(d)) setPagos(d.filter((m) => !m.anulado && m.tipo !== "aplicacion"));
    else { setPagos([]); setError(d?.mensaje || "No se pudieron cargar los pagos."); }
  }), [factura._id]);
  useEffect(() => { cargarPagos(); }, [cargarPagos]);

  const ejecutar = async (clave, accion, aplicar) => {
    setSubiendo(clave);
    setError("");
    try {
      const r = await accion();
      const d = await r.json().catch(() => ({}));
      if (!r.ok) return setError(d.mensaje || "No se pudo completar la acción.");
      aplicar(d);
      onCambio?.();
    } catch {
      setError("Error de conexión con el servidor, intenta de nuevo.");
    } finally {
      setSubiendo("");
    }
  };
  const conArchivo = (archivo) => { const fd = new FormData(); fd.append("archivo", archivo); return fd; };

  const subirComprobante = (archivo) => ejecutar("fp",
    () => conBloqueo("facturaProveedor", factura._id, (h) => uploadAuth(`/facturas-proveedor/${factura._id}/archivos`, conArchivo(archivo), h)),
    (fp) => setArchivosFp(fp.archivos || []));
  const quitarComprobante = async (a) => {
    if (!(await confirmar(`¿Quitar «${a.nombre}» del comprobante?`))) return;
    ejecutar("fp",
      () => conBloqueo("facturaProveedor", factura._id, (h) => fetchAuth(`/facturas-proveedor/${factura._id}/archivos/${a._id}`, { method: "DELETE", headers: h })),
      (fp) => setArchivosFp(fp.archivos || []));
  };
  const actualizarPago = (mov) => setPagos((ps) => ps.map((p) => (p._id === mov._id ? mov : p)));
  const subirVoucher = (pago, archivo) => ejecutar(pago._id,
    () => uploadAuth(`/movimientos-tesoreria/${pago._id}/archivos`, conArchivo(archivo)), actualizarPago);
  const quitarVoucher = async (pago, a) => {
    if (!(await confirmar(`¿Quitar «${a.nombre}» del pago?`))) return;
    ejecutar(pago._id, () => fetchAuth(`/movimientos-tesoreria/${pago._id}/archivos/${a._id}`, { method: "DELETE" }), actualizarPago);
  };

  const conceptoDe = (m) => (m.concepto === "impuesto" ? etiquetaImpuesto(factura.impuesto) : "Neto");

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4" style={{ zIndex: 60 }}>
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl p-6 space-y-5 max-h-[90vh] overflow-y-auto">
        <div>
          <h3 className="text-lg font-bold text-gray-800">Archivos</h3>
          <p className="text-xs text-gray-400">{factura.codigo} · {factura.serie}-{factura.numero} · {factura.proveedorRazonSocial}</p>
        </div>

        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase text-gray-500">Comprobante del proveedor</p>
            <BotonSubir texto="+ Subir comprobante" subiendo={subiendo === "fp"} onArchivo={subirComprobante} />
          </div>
          <ListaArchivos archivos={archivosFp} onQuitar={quitarComprobante} />
        </section>

        <section className="space-y-2">
          <p className="text-xs font-semibold uppercase text-gray-500">Pagos</p>
          {pagos === null && <p className="text-xs text-gray-400">Cargando…</p>}
          {pagos?.length === 0 && <p className="text-xs text-gray-400">Sin pagos registrados</p>}
          {pagos?.map((p) => (
            <div key={p._id} className="border border-gray-100 rounded-lg p-3 space-y-2">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                <span className="font-medium text-gray-700">{conceptoDe(p)}</span>
                <span className="tabular-nums">{money(p.monto, p.moneda)}</span>
                <span className="text-gray-500">{fecha(p.fecha)}</span>
                {p.numeroOperacion && <span className="text-xs text-gray-500">N° {p.numeroOperacion}</span>}
                <span className="text-[11px] text-gray-400">{p.codigo}</span>
                <span className="ml-auto"><BotonSubir texto="+ Subir voucher" subiendo={subiendo === p._id} onArchivo={(f) => subirVoucher(p, f)} /></span>
              </div>
              <ListaArchivos archivos={p.archivos} onQuitar={(a) => quitarVoucher(p, a)} />
            </div>
          ))}
        </section>

        {error && <p className="text-xs text-red-600">{error}</p>}
        <div className="flex justify-end">
          <button onClick={onClose} className="px-4 py-2 text-sm text-gray-600 hover:text-gray-800">Cerrar</button>
        </div>
      </div>
      {dialogo}
    </div>
  );
}
