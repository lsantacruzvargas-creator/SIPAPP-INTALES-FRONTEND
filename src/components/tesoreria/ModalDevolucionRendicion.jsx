import { useState, useEffect } from "react";
import { fetchAuth, uploadAuth } from "../../utils/fetchAuth";
import { fechaHoyLima } from "../../utils/fecha";
import { money } from "../../utils/compras";
import { textoCuenta, avisoMoneda } from "../../utils/tesoreria";
import { enviarConSobregiro } from "../../utils/sobregiro";
import useConfirmar from "../../hooks/useConfirmar";
import { ListaArchivos, BotonSubir } from "./ModalArchivosPago";

const INP = "border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-purple-300 w-full";
const MEDIOS = [
  { valor: "transferencia", label: "Transferencia" }, { valor: "deposito", label: "Depósito" },
  { valor: "efectivo", label: "Efectivo" }, { valor: "cheque", label: "Cheque" },
];
const conArchivo = (archivo) => { const fd = new FormData(); fd.append("archivo", archivo); return fd; };

// Devolución al trabajador que pagó una OC por rendición: siempre el total de la OC.
export default function ModalDevolucionRendicion({ ocp, onClose, onGuardado }) {
  const [cuentas, setCuentas] = useState([]);
  const [form, setForm] = useState({ fecha: fechaHoyLima(), cuenta: "", medio: "transferencia", numeroOperacion: "" });
  const [voucher, setVoucher] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const { confirmar, dialogo } = useConfirmar();

  useEffect(() => {
    fetchAuth("/cuentas-tesoreria").then(async (r) => {
      const d = await r.json().catch(() => null);
      if (r.ok && Array.isArray(d)) setCuentas(d);
      else setError(d?.mensaje || "No se pudieron cargar las cuentas.");
    });
  }, []);
  const origen = cuentas.filter((c) => c.activo && c.tipo !== "detracciones" && (c.moneda || "PEN") === ocp.moneda);
  const aviso = avisoMoneda(cuentas.find((c) => c._id === form.cuenta), ocp.moneda);
  const set = (campo) => (e) => setForm((f) => ({ ...f, [campo]: e.target.value }));

  const guardar = async () => {
    setGuardando(true);
    setError("");
    try {
      const r = await enviarConSobregiro((b) => fetchAuth(`/tesoreria/rendiciones/${ocp._id}/devolucion`, { method: "POST", body: JSON.stringify(b) }), form, confirmar);
      const data = await r.json().catch(() => ({}));
      if (!r.ok) return setError(data.mensaje || "No se pudo registrar la devolución.");
      let voucherFallido = false;
      if (voucher) voucherFallido = !(await uploadAuth(`/movimientos-tesoreria/${data._id}/archivos`, conArchivo(voucher))).ok;
      onGuardado(data, { voucherFallido });
    } catch {
      setError("Error de conexión con el servidor: la devolución no se registró, intenta de nuevo.");
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4" style={{ zIndex: 60 }}>
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg p-6 space-y-4">
        <div>
          <h3 className="text-lg font-bold text-gray-800">Registrar devolución</h3>
          <p className="text-xs text-gray-400">{ocp.codigo} · {ocp.proveedorRazonSocial}</p>
        </div>
        <div className="border border-purple-200 bg-purple-50 rounded-lg p-3">
          <p className="text-xs text-gray-500">Se devuelve a {ocp.personaRendicion}</p>
          <p className="font-semibold text-gray-800">{money(ocp.total, ocp.moneda)}</p>
          <p className="text-[11px] text-gray-400">Total de la OC</p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-xs text-gray-500">Fecha
            <input type="date" value={form.fecha} onChange={set("fecha")} className={INP} />
          </label>
          <label className="text-xs text-gray-500">Medio
            <select value={form.medio} onChange={set("medio")} className={INP}>
              {MEDIOS.map((m) => <option key={m.valor} value={m.valor}>{m.label}</option>)}
            </select>
          </label>
          <label className="text-xs text-gray-500 col-span-2">Cuenta
            <select value={form.cuenta} onChange={set("cuenta")} className={INP}>
              <option value="">Elegir…</option>
              {origen.map((c) => <option key={c._id} value={c._id}>{textoCuenta(c)}</option>)}
            </select>
          </label>
          <label className="text-xs text-gray-500 col-span-2">N° de operación
            <input value={form.numeroOperacion} onChange={set("numeroOperacion")} className={INP} />
          </label>
          <label className="text-xs text-gray-500 col-span-2">Voucher (opcional, PDF o imagen)
            <input type="file" accept="application/pdf,image/*" onChange={(e) => setVoucher(e.target.files?.[0] || null)} className="block mt-1 text-sm" />
          </label>
        </div>
        {aviso && <p className="text-xs text-amber-700 bg-amber-50 rounded-lg p-2">{aviso}</p>}
        {error && <p className="text-xs text-red-600">{error}</p>}
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 text-sm text-gray-600 hover:text-gray-800">Cancelar</button>
          <button onClick={guardar} disabled={guardando || !form.cuenta}
            className="bg-purple-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-purple-700 disabled:opacity-50">
            {guardando ? "Guardando…" : "Registrar devolución"}
          </button>
        </div>
      </div>
      {dialogo}
    </div>
  );
}

// Voucher de una devolución ya registrada: ver, subir y quitar.
export function ModalVoucherDevolucion({ ocp, onClose, onCambio }) {
  const dev = ocp.devolucion;
  const [archivos, setArchivos] = useState(dev.archivos || []);
  const [subiendo, setSubiendo] = useState(false);
  const [error, setError] = useState("");
  const { confirmar, dialogo } = useConfirmar("Sí, quitar", { peligro: true });

  const ejecutar = async (accion) => {
    setSubiendo(true);
    setError("");
    try {
      const r = await accion();
      const d = await r.json().catch(() => ({}));
      if (!r.ok) return setError(d.mensaje || "No se pudo completar la acción.");
      setArchivos(d.archivos || []);
      onCambio?.();
    } catch {
      setError("Error de conexión con el servidor, intenta de nuevo.");
    } finally {
      setSubiendo(false);
    }
  };
  const subir = (archivo) => ejecutar(() => uploadAuth(`/movimientos-tesoreria/${dev._id}/archivos`, conArchivo(archivo)));
  const quitar = async (a) => {
    if (!(await confirmar(`¿Quitar «${a.nombre}» de la devolución?`))) return;
    ejecutar(() => fetchAuth(`/movimientos-tesoreria/${dev._id}/archivos/${a._id}`, { method: "DELETE" }));
  };

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4" style={{ zIndex: 60 }}>
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold text-gray-800">Voucher de la devolución</h3>
            <p className="text-xs text-gray-400">{ocp.codigo} · {dev.codigo} · {ocp.personaRendicion} · {money(dev.monto, dev.moneda)}</p>
          </div>
          <BotonSubir texto="+ Subir voucher" subiendo={subiendo} onArchivo={subir} />
        </div>
        <ListaArchivos archivos={archivos} onQuitar={quitar} />
        {error && <p className="text-xs text-red-600">{error}</p>}
        <div className="flex justify-end">
          <button onClick={onClose} className="px-4 py-2 text-sm text-gray-600 hover:text-gray-800">Cerrar</button>
        </div>
      </div>
      {dialogo}
    </div>
  );
}
