import { useState, useEffect } from "react";
import { fetchAuth, getUsuario } from "../../utils/fetchAuth";
import { formatearFecha } from "../../utils/fecha";
import { money, idDe, totalesOCP, etiquetaMedioPago, MEDIOS_PAGO_OCP } from "../../utils/compras";
import { exportarOrdenCompraProveedorPdf } from "../../utils/compraPdf";
import ArchivosProveedor from "./ArchivosProveedor";
import SelectFormaPago from "../SelectFormaPago";
import { conBloqueo } from "../../utils/bloqueoApi";
import { mayusculasAlEscribir, mayusculasAlComponer } from "../../utils/catalogosSunat";

export default function DetalleOCP({ ocpId, onClose, onCambio }) {
  const [ocp, setOcp] = useState(null);
  // null = sin editar; string = texto en edición.
  const [obs, setObs] = useState(null);
  // null = sin cambios; { medioPago, personaRendicion } = cambio sin guardar.
  const [pago, setPago] = useState(null);
  const [errorPago, setErrorPago] = useState("");
  // null = sin cambios; string = forma de pago sin guardar.
  const [forma, setForma] = useState(null);
  const [errorForma, setErrorForma] = useState("");
  // null = sin editar; { [itemId]: texto } = precios unitarios en edición (solo admin).
  const [precios, setPrecios] = useState(null);
  const [errorPrecios, setErrorPrecios] = useState("");
  // null = sin cambios; "PEN" | "USD" = moneda sin guardar (solo admin).
  const [moneda, setMoneda] = useState(null);
  const [errorMoneda, setErrorMoneda] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const esAdmin = getUsuario()?.rol === "admin";

  useEffect(() => {
    fetchAuth(`/ordenes-compra-proveedor/${ocpId}`).then(async (r) => { if (r.ok) setOcp(await r.json()); });
  }, [ocpId]);

  if (!ocp) {
    return (
      <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40">
        <p className="bg-white rounded-xl px-6 py-4 text-sm text-gray-500">Cargando orden de compra…</p>
      </div>
    );
  }

  const guardarObservaciones = async () => {
    setGuardando(true);
    setError("");
    try {
      const r = await conBloqueo("ordenCompraProveedor", ocp._id, (h) => fetchAuth(`/ordenes-compra-proveedor/${ocp._id}/observaciones`, {
        headers: h, method: "PATCH", body: JSON.stringify({ observaciones: obs }),
      }));
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(d.mensaje || "No se pudieron guardar las observaciones."); return; }
      setOcp(d);
      setObs(null);
      onCambio?.();
    } finally {
      setGuardando(false);
    }
  };

  const guardarPago = async () => {
    if (pago.medioPago === "rendicion" && !pago.personaRendicion.trim()) return setErrorPago("Indica quién compra por rendición.");
    setGuardando(true);
    setErrorPago("");
    try {
      const r = await conBloqueo("ordenCompraProveedor", ocp._id, (h) => fetchAuth(`/ordenes-compra-proveedor/${ocp._id}/medio-pago`, {
        headers: h, method: "PATCH", body: JSON.stringify(pago),
      }));
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErrorPago(d.mensaje || "No se pudo cambiar el medio de pago."); return; }
      setOcp(d);
      setPago(null);
      onCambio?.();
    } finally {
      setGuardando(false);
    }
  };

  const guardarForma = async () => {
    if (!forma.trim()) return setErrorForma("Indica la forma de pago.");
    setGuardando(true);
    setErrorForma("");
    try {
      const r = await conBloqueo("ordenCompraProveedor", ocp._id, (h) => fetchAuth(`/ordenes-compra-proveedor/${ocp._id}/forma-pago`, {
        headers: h, method: "PATCH", body: JSON.stringify({ formaPago: forma }),
      }));
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErrorForma(d.mensaje || "No se pudo cambiar la forma de pago."); return; }
      setOcp(d);
      setForma(null);
      onCambio?.();
    } finally {
      setGuardando(false);
    }
  };

  const guardarMoneda = async () => {
    setGuardando(true);
    setErrorMoneda("");
    try {
      const r = await conBloqueo("ordenCompraProveedor", ocp._id, (h) => fetchAuth(`/ordenes-compra-proveedor/${ocp._id}/moneda`, {
        headers: h, method: "PATCH", body: JSON.stringify({ moneda }),
      }));
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErrorMoneda(d.mensaje || "No se pudo cambiar la moneda."); return; }
      setOcp(d);
      setMoneda(null);
      onCambio?.();
    } finally {
      setGuardando(false);
    }
  };

  // Los precios se muestran y se corrigen como se cotizaron: con IGV si la OC se emitió así.
  const conIgv = ocp.afectoIgv && ocp.preciosConIgv;
  const precioDe = (it) => (conIgv ? it.precioCotizado : it.precioUnitario);

  const guardarPrecios = async () => {
    const items = ocp.items.map((it) => ({ itemId: it._id, precioUnitario: Number(precios[it._id]) }));
    if (ocp.items.some((it) => String(precios[it._id]).trim() === "") || items.some((i) => !Number.isFinite(i.precioUnitario) || i.precioUnitario < 0)) {
      return setErrorPrecios("Indica un precio unitario válido en cada ítem.");
    }
    const cambiados = items.filter((i, k) => i.precioUnitario !== precioDe(ocp.items[k]));
    if (!cambiados.length) return setPrecios(null);
    setGuardando(true);
    setErrorPrecios("");
    try {
      const r = await conBloqueo("ordenCompraProveedor", ocp._id, (h) => fetchAuth(`/ordenes-compra-proveedor/${ocp._id}/precios`, {
        headers: h, method: "PATCH", body: JSON.stringify({ items: cambiados }),
      }));
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErrorPrecios(d.mensaje || "No se pudieron cambiar los precios."); return; }
      setOcp(d);
      setPrecios(null);
      onCambio?.();
    } finally {
      setGuardando(false);
    }
  };

  const m = (v) => money(v, ocp.moneda);
  const r2 = (n) => Math.round(n * 100) / 100;
  const subtotalDe = (it) => (precios ? r2(it.cantidad * (Number(precios[it._id]) || 0)) : conIgv ? r2(it.cantidad * it.precioCotizado) : it.subtotal);
  const { subtotal: subtotalVista, igv: igvVista, total: totalVista } = precios
    ? totalesOCP(ocp.items.map((it) => ({ cantidad: it.cantidad, precioUnitario: precios[it._id] })), ocp.afectoIgv, ocp.preciosConIgv)
    : ocp;
  const esGanador = (p) => idDe(p.empresa) === idDe(ocp.proveedor);
  // POST de archivos devuelve la licitación entera; acá solo interesan sus proveedores.
  const actualizarLicitacion = (lic) => setOcp((o) => ({ ...o, licitacion: { ...o.licitacion, proveedores: lic.proveedores } }));
  const dato = (label, valor) => (
    <div><dt className="text-[11px] uppercase text-gray-400">{label}</dt><dd className="text-sm text-gray-800">{valor || "—"}</dd></div>
  );

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl flex flex-col max-h-[92vh]" onChangeCapture={mayusculasAlEscribir} onCompositionEndCapture={mayusculasAlComponer}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 shrink-0">
          <div className="flex items-center gap-2">
            <h3 className="font-semibold text-gray-800">Orden de compra {ocp.codigo}</h3>
            {ocp.anulada && <span className="text-[11px] font-semibold bg-red-50 text-red-600 rounded-full px-2 py-0.5">Anulada</span>}
          </div>
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => exportarOrdenCompraProveedorPdf(ocp)} className="text-sm text-purple-600 hover:underline">Descargar PDF</button>
            <button type="button" onClick={onClose} className="text-gray-400 hover:text-gray-700 text-xl leading-none">✕</button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          <dl className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {dato("Proveedor", ocp.proveedorRazonSocial)}
            {dato("RUC", ocp.proveedorRuc)}
            {dato("Fecha", formatearFecha(ocp.fecha))}
            {dato("Licitación", ocp.licitacion?.codigo)}
            {ocp.anulada ? dato("Forma de pago", ocp.formaPago) : (
              <div>
                <dt className="text-[11px] uppercase text-gray-400">Forma de pago</dt>
                <dd className="space-y-1">
                  <SelectFormaPago name="formaPago" value={forma ?? (ocp.formaPago || "")}
                    onChange={(e) => { setErrorForma(""); setForma(e.target.value); }}
                    className="w-full border border-gray-300 rounded-lg px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-purple-300" />
                  {forma !== null && (
                    <div className="flex gap-2">
                      <button type="button" onClick={guardarForma} disabled={guardando} className="text-xs bg-purple-600 text-white px-3 py-1 rounded-lg hover:bg-purple-700 disabled:opacity-50">Guardar</button>
                      <button type="button" onClick={() => { setForma(null); setErrorForma(""); }} disabled={guardando} className="text-xs border border-gray-300 px-3 py-1 rounded-lg hover:bg-gray-50 disabled:opacity-50">Cancelar</button>
                    </div>
                  )}
                  {errorForma && <p className="text-xs text-red-500">{errorForma}</p>}
                </dd>
              </div>
            )}
            {ocp.anulada ? dato("Pago por", etiquetaMedioPago(ocp)) : (
              <div>
                <dt className="text-[11px] uppercase text-gray-400">Pago por</dt>
                <dd className="space-y-1">
                  <select value={pago?.medioPago ?? (ocp.medioPago || "deposito")} disabled={guardando}
                    onChange={(e) => { setErrorPago(""); setPago({ medioPago: e.target.value, personaRendicion: pago?.personaRendicion ?? (ocp.personaRendicion || "") }); }}
                    className="w-full border border-gray-300 rounded-lg px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-purple-300">
                    {MEDIOS_PAGO_OCP.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                  {pago?.medioPago === "rendicion" ? (
                    <input value={pago.personaRendicion} maxLength={120} placeholder="Quién compra (se le devuelve)" disabled={guardando}
                      onChange={(e) => setPago({ ...pago, personaRendicion: e.target.value })}
                      className="w-full border border-gray-300 rounded-lg px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-purple-300" />
                  ) : !pago && ocp.medioPago === "rendicion" && (
                    <button type="button" onClick={() => setPago({ medioPago: "rendicion", personaRendicion: ocp.personaRendicion || "" })}
                      className="text-xs text-gray-600 hover:underline text-left">{ocp.personaRendicion} · <span className="text-purple-600">cambiar</span></button>
                  )}
                  {pago && (
                    <div className="flex gap-2">
                      <button type="button" onClick={guardarPago} disabled={guardando} className="text-xs bg-purple-600 text-white px-3 py-1 rounded-lg hover:bg-purple-700 disabled:opacity-50">Guardar</button>
                      <button type="button" onClick={() => { setPago(null); setErrorPago(""); }} disabled={guardando} className="text-xs border border-gray-300 px-3 py-1 rounded-lg hover:bg-gray-50 disabled:opacity-50">Cancelar</button>
                    </div>
                  )}
                  {errorPago && <p className="text-xs text-red-500">{errorPago}</p>}
                </dd>
              </div>
            )}
            {ocp.anulada || !esAdmin ? dato("Moneda", ocp.moneda) : (
              <div>
                <dt className="text-[11px] uppercase text-gray-400">Moneda</dt>
                <dd className="space-y-1">
                  <select value={moneda ?? ocp.moneda} disabled={guardando}
                    onChange={(e) => { setErrorMoneda(""); setMoneda(e.target.value === ocp.moneda ? null : e.target.value); }}
                    className="w-full border border-gray-300 rounded-lg px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-purple-300">
                    <option value="PEN">PEN (soles)</option><option value="USD">USD (dólares)</option>
                  </select>
                  {moneda !== null && (
                    <>
                      <p className="text-[11px] text-amber-700">Los importes no se convierten: el total pasará a ser {money(ocp.total, moneda)}.</p>
                      <div className="flex gap-2">
                        <button type="button" onClick={guardarMoneda} disabled={guardando} className="text-xs bg-purple-600 text-white px-3 py-1 rounded-lg hover:bg-purple-700 disabled:opacity-50">Guardar</button>
                        <button type="button" onClick={() => { setMoneda(null); setErrorMoneda(""); }} disabled={guardando} className="text-xs border border-gray-300 px-3 py-1 rounded-lg hover:bg-gray-50 disabled:opacity-50">Cancelar</button>
                      </div>
                    </>
                  )}
                  {errorMoneda && <p className="text-xs text-red-500">{errorMoneda}</p>}
                </dd>
              </div>
            )}
            {dato("Lugar de entrega", ocp.lugarEntrega)}
            {dato("Fecha de entrega", ocp.fechaEntrega ? formatearFecha(ocp.fechaEntrega) : "")}
            {dato("Emitida por", ocp.emitidaPor)}
          </dl>
          {ocp.anulada && (
            <p className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">Anulada por {ocp.anuladoPor}: {ocp.motivoAnulacion}</p>
          )}

          <table className="w-full text-sm">
            <thead className="text-[11px] uppercase text-gray-400 border-b">
              <tr>
                <th className="text-left py-1">Descripción</th>
                <th className="text-left py-1">Tipo de artículo</th>
                <th className="text-left py-1">Centro de costo</th>
                <th className="text-left py-1">OT / SC</th>
                <th className="text-right py-1">Cant.</th>
                <th className="text-right py-1">{conIgv ? "P. unit. con IGV" : "P. unit."}</th>
                <th className="text-right py-1">{conIgv ? "Importe con IGV" : "Subtotal"}</th>
              </tr>
            </thead>
            <tbody>
              {ocp.items.map((it) => (
                <tr key={it._id} className="border-b border-gray-50">
                  <td className="py-1.5 pr-2">{it.descripcion}</td>
                  <td className="py-1.5 text-xs text-gray-500">{it.tipoArticulo?.nombre || "—"}</td>
                  <td className="py-1.5 text-xs text-gray-500">{it.centroCosto?.nombre || "—"}</td>
                  <td className="py-1.5 text-xs font-mono text-gray-500">{it.ordenTrabajo?.numeroOT || it.ordenTrabajo?.codigo || "Manual"} · {it.scCodigo}</td>
                  <td className="py-1.5 text-right">{it.cantidad} {it.unidad}</td>
                  <td className="py-1.5 text-right">
                    {precios ? (
                      <input type="number" min="0" step="any" value={precios[it._id]} disabled={guardando}
                        onChange={(e) => { setErrorPrecios(""); setPrecios({ ...precios, [it._id]: e.target.value }); }}
                        className="w-28 border border-gray-300 rounded-lg px-2 py-0.5 text-sm text-right focus:outline-none focus:ring-2 focus:ring-purple-300" />
                    ) : m(precioDe(it))}
                  </td>
                  <td className="py-1.5 text-right">{m(subtotalDe(it))}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex justify-between items-start gap-4">
            <div className="space-y-1">
              {esAdmin && !ocp.anulada && (precios ? (
                <div className="flex items-center gap-2">
                  <button type="button" onClick={guardarPrecios} disabled={guardando} className="text-xs bg-purple-600 text-white px-3 py-1 rounded-lg hover:bg-purple-700 disabled:opacity-50">{guardando ? "Guardando…" : "Guardar precios"}</button>
                  <button type="button" onClick={() => { setPrecios(null); setErrorPrecios(""); }} disabled={guardando} className="text-xs border border-gray-300 px-3 py-1 rounded-lg hover:bg-gray-50 disabled:opacity-50">Cancelar</button>
                </div>
              ) : (
                <button type="button" onClick={() => setPrecios(Object.fromEntries(ocp.items.map((it) => [it._id, String(precioDe(it))])))}
                  className="text-xs text-purple-600 hover:underline">Editar precios</button>
              ))}
              {errorPrecios && <p className="text-xs text-red-500">{errorPrecios}</p>}
            </div>
            <dl className="text-sm grid grid-cols-2 gap-x-6 gap-y-0.5">
              <dt className="text-gray-500">Subtotal</dt><dd className="text-right">{m(subtotalVista)}</dd>
              <dt className="text-gray-500">{ocp.afectoIgv ? "IGV 18%" : "No afecto"}</dt><dd className="text-right">{m(igvVista)}</dd>
              <dt className="font-semibold">Total</dt><dd className="text-right font-semibold">{m(totalVista)}</dd>
            </dl>
          </div>
          {(ocp.cambiosPrecio || []).length > 0 && (
            <div className="text-xs text-amber-800 bg-amber-50 rounded-lg px-3 py-2 space-y-1">
              {ocp.cambiosPrecio.map((c, i) => (
                <div key={i}>
                  <p className="font-semibold">Precios cambiados el {formatearFecha(c.fecha)} por {c.usuario}</p>
                  {c.items.map((x, k) => <p key={k}>{x.descripcion}: {m(x.anterior)} → {m(x.nuevo)}</p>)}
                </div>
              ))}
            </div>
          )}
          {obs === null ? (
            <div className="flex items-start gap-3 text-sm text-gray-600">
              <p className="flex-1 whitespace-pre-line"><span className="font-semibold">Observaciones:</span> {ocp.observaciones || <span className="text-gray-400">—</span>}</p>
              {!ocp.anulada && (
                <button type="button" onClick={() => { setObs(ocp.observaciones || ""); setError(""); }} className="text-xs text-purple-600 hover:underline shrink-0">Editar</button>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              <label className="text-xs font-semibold text-gray-600 block">Observaciones (salen en el PDF)
                <textarea rows={3} maxLength={2000} value={obs} onChange={(e) => setObs(e.target.value)} autoFocus
                  className="mt-1 w-full border border-gray-300 rounded-lg px-3 py-2 text-sm font-normal focus:outline-none focus:ring-2 focus:ring-purple-300" />
              </label>
              {error && <p className="text-xs text-red-500">{error}</p>}
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => { setObs(null); setError(""); }} disabled={guardando}
                  className="text-sm border border-gray-300 px-3 py-1.5 rounded-lg hover:bg-gray-50 disabled:opacity-50">Cancelar</button>
                <button type="button" onClick={guardarObservaciones} disabled={guardando}
                  className="text-sm bg-purple-600 text-white px-4 py-1.5 rounded-lg hover:bg-purple-700 disabled:opacity-50 font-medium">
                  {guardando ? "Guardando…" : "Guardar"}
                </button>
              </div>
            </div>
          )}
          {ocp.recepcionado && (
            <p className="text-sm text-sky-700 bg-sky-50 rounded-lg px-3 py-2">
              Recepcionado el {formatearFecha(ocp.fechaRecepcion)} por {ocp.receptor}
              {ocp.guiaRecepcion ? ` · Guía ${ocp.guiaRecepcion}` : ""}
              {ocp.facturaRecepcion ? ` · Factura ${ocp.facturaRecepcion}` : ""}
              {ocp.recepcionadoPor ? ` (registró ${ocp.recepcionadoPor})` : ""}
            </p>
          )}

          <div className="border border-gray-100 rounded-xl p-4 space-y-3">
            <h4 className="text-sm font-bold text-gray-700 uppercase tracking-wide">Cotizaciones recibidas</h4>
            {(ocp.licitacion?.proveedores || []).map((p) => (
              <div key={p._id} className="flex flex-wrap items-start gap-3 border-b border-gray-50 pb-2">
                <div className="w-64">
                  <p className="text-sm text-gray-800">{p.razonSocial}</p>
                  {esGanador(p) && <span className="text-[10px] font-semibold bg-green-50 text-green-700 rounded-full px-2 py-0.5">Ganador</span>}
                </div>
                <ArchivosProveedor licitacionId={ocp.licitacion._id} proveedor={p}
                  puedeSubir={esGanador(p) && !ocp.anulada} puedeBorrar={false} onCambio={actualizarLicitacion} />
                {(p.archivos || []).length === 0 && !(esGanador(p) && !ocp.anulada) && <p className="text-xs text-gray-400">Sin archivos</p>}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
