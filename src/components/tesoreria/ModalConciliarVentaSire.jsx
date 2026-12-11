import { useState, useEffect } from "react";
import { fetchAuth } from "../../utils/fetchAuth";
import { money, round2, idDe } from "../../utils/compras";
import { fechaIsoTexto } from "../../utils/tesoreria";
import { ocLegadoLibre, estadoDePartida } from "../../utils/facturacionOC";

const INP = "border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-purple-300 w-full";
// Misma tolerancia que el servidor (POST /facturas/desde-sire).
const TOLERANCIA = 0.1;

const partidasLibres = (oc) => (oc.partidas || []).filter((p) => estadoDePartida(oc, p)?.estado === "sin facturar");

// Factura que el RVIE muestra «Solo en SIRE» (se emitió fuera del sistema): se anexa a una OC del cliente. Los datos
// son los de SUNAT y no se editan; aquí solo se elige la OC, sus partidas y la condición de pago.
export default function ModalConciliarVentaSire({ fila, periodo, onClose, onConciliada }) {
  const sire = fila.sire;
  const moneda = sire.moneda === "USD" ? "USD" : "PEN";
  const total = round2(Math.abs(Number(sire.total) || 0));
  const igv = round2(Math.abs(Number(sire.igv) || 0));
  const base = round2(Math.abs(Number(sire.baseImponible)) || total - igv);

  const [ocs, setOcs] = useState(null);
  const [ocId, setOcId] = useState("");
  const [partidas, setPartidas] = useState([]);
  const [condicion, setCondicion] = useState("contado");
  const [vencimiento, setVencimiento] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetchAuth("/ordenes-compra").then(async (r) => {
      const d = await r.json().catch(() => null);
      if (!r.ok || !Array.isArray(d)) { setOcs([]); setError(d?.mensaje || "No se pudieron cargar las órdenes de compra."); return; }
      // Solo las del cliente de la factura, en su moneda y con algo por facturar.
      setOcs(d.filter((o) => !o.anulado && String(o.empresa?.ruc || o.empresa?.docExtranjero?.numero || "") === String(sire.rucContraparte || "").trim().toUpperCase()
        && (o.moneda || "PEN") === moneda && (ocLegadoLibre(o) || partidasLibres(o).length > 0)));
    }).catch(() => { setOcs([]); setError("Error de conexión con el servidor, intenta de nuevo."); });
  }, [sire.rucContraparte, moneda]);

  const oc = ocs?.find((o) => o._id === ocId) || null;
  const libres = oc ? partidasLibres(oc) : [];
  const conPartidas = !!oc && (oc.partidas || []).length > 0;
  const baseOC = !oc ? 0 : conPartidas
    ? round2(libres.filter((p) => partidas.includes(idDe(p._id))).reduce((s, p) => s + (Number(p.subtotal) || 0), 0))
    : round2(Number(oc.subtotal ?? oc.monto) || 0);
  const diferencia = round2(base - baseOC);
  const coincide = !!oc && (!conPartidas || partidas.length > 0) && Math.abs(diferencia) <= TOLERANCIA;

  const elegirOC = (e) => {
    const nueva = ocs.find((o) => o._id === e.target.value);
    setOcId(e.target.value);
    setError("");
    // Si una sola partida libre tiene justo la base de la factura, se marca sola.
    const exactas = nueva ? partidasLibres(nueva).filter((p) => Math.abs((Number(p.subtotal) || 0) - base) <= TOLERANCIA) : [];
    setPartidas(exactas.length === 1 ? [idDe(exactas[0]._id)] : []);
  };
  const alternar = (id) => setPartidas((ps) => (ps.includes(id) ? ps.filter((x) => x !== id) : [...ps, id]));

  const guardar = async () => {
    setGuardando(true);
    setError("");
    try {
      const body = { periodo, clave: fila.clave, ordenCompra: ocId, partidasOC: conPartidas ? partidas : [] };
      if (condicion === "credito") body.cuotas = [{ monto: total, fechaVencimiento: vencimiento }];
      const r = await fetchAuth("/facturas/desde-sire", { method: "POST", body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) return setError(d.mensaje || "No se pudo conciliar la venta.");
      onConciliada(d);
    } catch {
      setError("Error de conexión con el servidor: revisa la conciliación antes de reintentar.");
    } finally {
      setGuardando(false);
    }
  };

  const dato = (label, valor) => (
    <div><dt className="text-[11px] uppercase text-gray-400">{label}</dt><dd className="text-sm text-gray-800">{valor || "—"}</dd></div>
  );

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4" style={{ zIndex: 60 }}>
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl max-h-[92vh] overflow-y-auto p-6 space-y-4">
        <div>
          <h3 className="text-lg font-bold text-gray-800">Conciliar venta {sire.serie}-{sire.numero} con una orden de compra</h3>
          <p className="text-xs text-gray-500">Factura emitida fuera del sistema. Se registra con los datos de SUNAT, entra a la cadena de la OC y a Por cobrar.</p>
        </div>
        <dl className="grid grid-cols-2 md:grid-cols-3 gap-3 rounded-xl bg-gray-50 border border-gray-100 p-4">
          {dato("Cliente", `${sire.razonSocial || ""} · ${sire.rucContraparte}`)}
          {dato("Emisión", fechaIsoTexto(sire.fechaEmision))}
          {dato("Moneda", moneda)}
          {dato("Base (sin IGV)", money(base, moneda))}
          {dato("IGV", money(igv, moneda))}
          {dato("Total", money(total, moneda))}
        </dl>

        <label className="text-xs text-gray-500 block">Orden de compra del cliente
          <select value={ocId} onChange={elegirOC} disabled={!ocs || guardando} className={INP}>
            <option value="">{!ocs ? "Cargando…" : ocs.length ? "Elegir…" : "Este cliente no tiene órdenes de compra por facturar en esta moneda"}</option>
            {(ocs || []).map((o) => <option key={o._id} value={o._id}>{o.numeroOrden || o.codigo} — {o.titulo || "sin título"}</option>)}
          </select>
        </label>

        {oc && conPartidas && (
          <div className="space-y-1">
            <p className="text-xs text-gray-500">Partidas que cubre la factura (sin facturar)</p>
            {libres.map((p) => (
              <label key={p._id} className="flex items-center gap-2 text-sm border border-gray-100 rounded-lg px-3 py-2 hover:bg-gray-50">
                <input type="checkbox" checked={partidas.includes(idDe(p._id))} onChange={() => alternar(idDe(p._id))} disabled={guardando} />
                <span className="flex-1">{p.titulo || p.cotizacion?.titulo || "Partida"}</span>
                <span className="tabular-nums text-gray-700">{money(p.subtotal, moneda)}</span>
              </label>
            ))}
          </div>
        )}
        {oc && (
          <div className={`text-sm rounded-lg px-3 py-2 ${coincide ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"}`}>
            <p>{conPartidas ? "Partidas elegidas" : "Base de la orden de compra"}: <span className="font-semibold tabular-nums">{money(baseOC, moneda)}</span> · Base de la factura: <span className="font-semibold tabular-nums">{money(base, moneda)}</span></p>
            {!coincide && (
              <p className="text-xs mt-1">
                {conPartidas && !partidas.length ? "Marca las partidas que cubre la factura. " : `Diferencia de ${money(Math.abs(diferencia), moneda)}: la base debe coincidir. `}
                Si se facturó solo una parte de una partida, divídela antes por unidades desde el detalle de la orden de compra.
              </p>
            )}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <label className="text-xs text-gray-500">Condición
            <select value={condicion} onChange={(e) => setCondicion(e.target.value)} disabled={guardando} className={INP}>
              <option value="contado">Contado</option><option value="credito">Crédito</option>
            </select>
          </label>
          {condicion === "credito" && (
            <label className="text-xs text-gray-500">Vencimiento
              <input type="date" value={vencimiento} onChange={(e) => setVencimiento(e.target.value)} disabled={guardando} className={INP} />
            </label>
          )}
        </div>
        <p className="text-[11px] text-gray-400">La detracción o retención nace con la regla por defecto y se ajusta después desde Por cobrar.</p>

        {error && <p className="text-xs text-red-600">{error}</p>}
        <div className="flex justify-end gap-2">
          <button onClick={onClose} disabled={guardando} className="px-4 py-2 text-sm text-gray-600 hover:text-gray-800">Cancelar</button>
          <button onClick={guardar} disabled={guardando || !coincide || (condicion === "credito" && !vencimiento)}
            className="bg-purple-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-purple-700 disabled:opacity-50">
            {guardando ? "Registrando…" : "Conciliar y registrar"}
          </button>
        </div>
      </div>
    </div>
  );
}
