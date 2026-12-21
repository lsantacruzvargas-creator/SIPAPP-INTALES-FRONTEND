import { useState, useEffect } from "react";
import { fetchAuth, uploadAuth } from "../../utils/fetchAuth";
import { fechaHoyLima, aInputFecha } from "../../utils/fecha";
import { money, round2, nombreEmpresa, idDe } from "../../utils/compras";
import { calcularImpuesto, partes, sugerirImpuesto, diasCredito, sumarDias, diasEntre, CODIGOS_DETRACCION, estadoTcComprobante, tcValido, fechaConsultableTc, TIPOS_COMPROBANTE_COMPRA, creditoFiscalDe, cuentasPara, avisoMoneda, vistaPreviaNota, origenesPosibles, etiquetaComprobante, precargaDesdeSire, admiteRetencionIgv, textoCuenta, serieNumeroDe } from "../../utils/tesoreria";
import { conBloqueo } from "../../utils/bloqueoApi";
import { enviarConSobregiro } from "../../utils/sobregiro";
import useConfirmar from "../../hooks/useConfirmar";
import SelectorEmpresas from "../SelectorEmpresas";
import { mayusculasAlEscribir, mayusculasAlComponer } from "../../utils/catalogosSunat";

const INP = "border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-purple-300 w-full";
const MEDIOS_PAGO = [["transferencia", "Transferencia"], ["deposito", "Depósito"], ["efectivo", "Efectivo"], ["cheque", "Cheque"]];

function desdeOCP(o, fechaEmision) {
  const dias = diasCredito(o.formaPago);
  return {
    modo: "oc", ordenCompraProveedor: o._id, proveedor: String(o.proveedor), moneda: o.moneda,
    subtotal: String(o.saldoPorFacturar), hayServicios: !!o.hayServicios,
    condicion: dias > 0 ? "credito" : "contado", fechaVencimiento: dias > 0 ? sumarDias(fechaEmision, dias) : "",
    plazoDias: dias > 0 ? dias : null,
    // Con un comprobante ya registrado, lo anotado en la recepción es de ese y no del que falta.
    ...(o.montoFacturado > 0 ? {} : serieNumeroDe(o.facturaRecepcion)),
  };
}

function desdeFactura(f) {
  return {
    modo: f.esFleteDe ? "flete" : f.ordenCompraProveedor ? "oc" : "sinOc",
    ordenCompraProveedor: idDe(f.ordenCompraProveedor), esFleteDe: idDe(f.esFleteDe), proveedor: idDe(f.proveedor),
    tipoComprobante: f.tipoComprobante, serie: f.serie, numero: f.numero, fechaEmision: aInputFecha(f.fechaEmision),
    moneda: f.moneda, tipoCambio: String(f.tipoCambio || ""), subtotal: String(f.subtotal), conIgv: f.igv > 0, flete: String(f.flete || 0),
    condicion: f.condicion, fechaVencimiento: f.fechaVencimiento ? aInputFecha(f.fechaVencimiento) : "", centroCosto: idDe(f.centroCosto),
    quienDeposita: f.impuesto?.quienDeposita || "nosotros", ticketConRuc: !!f.ticketConRuc, retener4ta: f.impuesto?.tipo === "retencion4ta",
    documentoOrigen: idDe(f.documentoOrigen),
    reparto: (f.repartoOCP || []).map((p) => ({ ocp: idDe(p.ordenCompraProveedor), codigo: p.ordenCompraProveedor?.codigo || "", subtotal: String(p.subtotal), flete: String(p.flete || 0) })),
  };
}

const medioDe = (o) => o?.medioPago || "deposito";

// `ver` = comprobante ya registrado: el mismo formulario en solo lectura, con quién registró sus pagos.
export default function ModalFacturaProveedor({ ocpId, precarga, ver, catalogos, onClose, onGuardada }) {
  const hoy = fechaHoyLima();
  const [ocps, setOcps] = useState([]);
  const [comprobantes, setComprobantes] = useState([]);
  const [archivo, setArchivo] = useState(null);
  const [form, setForm] = useState(() => ({
    modo: "sinOc", ordenCompraProveedor: "", esFleteDe: "", proveedor: "", tipoComprobante: "01", serie: "", numero: "",
    fechaEmision: hoy, moneda: "PEN", tipoCambio: String(catalogos.tipoCambio || ""), subtotal: "", conIgv: true, flete: "0",
    condicion: "contado", fechaVencimiento: "", centroCosto: "", hayServicios: false,
    impuestoManual: false, impuestoTipo: "ninguno", codigoSunat: "", quienDeposita: "nosotros", noAplicaRetencion: false,
    ticketConRuc: false, retener4ta: false, yaPagado: false, pagoCuenta: "", pagoMedio: "transferencia", pagoOperacion: "",
    documentoOrigen: "",
    // Factura que cubre varias OC del proveedor: una fila por OC con su monto. Vacío = una sola OC.
    reparto: [],
    ...(precarga ? precargaDesdeSire(precarga, catalogos.proveedores) : {}),
    ...(ver ? desdeFactura(ver) : {}),
  }));
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  // Factura ya registrada cuyo PDF no se pudo subir: el modal pasa a "reintentar PDF".
  const [registrada, setRegistrada] = useState(null);
  const [cuentas, setCuentas] = useState([]);
  const { confirmar, dialogo } = useConfirmar();
  const confDescartar = useConfirmar("Sí, descartar", { peligro: true });
  // Se marca con cualquier cambio del usuario; lo que rellenan solos la OC o el TC SUNAT no cuenta.
  const [tocado, setTocado] = useState(false);
  const cancelar = async () => {
    if (!tocado || await confDescartar.confirmar(<p>El comprobante tiene datos sin registrar. ¿Descartar los cambios?</p>)) onClose();
  };
  const [empresasOpen, setEmpresasOpen] = useState(false);
  const [empresasNuevas, setEmpresasNuevas] = useState([]);
  const proveedores = [...catalogos.proveedores.filter((p) => !empresasNuevas.some((n) => n._id === p._id)), ...empresasNuevas];
  const [pagadores, setPagadores] = useState(null);
  useEffect(() => {
    if (!ver) return;
    fetchAuth(`/movimientos-tesoreria?documento=${ver._id}`).then(async (r) => {
      const d = await r.json().catch(() => null);
      if (r.ok && Array.isArray(d)) setPagadores([...new Set(d.filter((m) => !m.anulado && m.tipo !== "aplicacion" && m.registradoPor).map((m) => m.registradoPor))]);
    });
  }, [ver]);
  useEffect(() => {
    if (ver) return;
    fetchAuth("/cuentas-tesoreria").then(async (r) => {
      const d = await r.json().catch(() => null);
      if (r.ok && d) setCuentas(d);
      else setError(d?.mensaje || "No se pudieron cargar las cuentas de tesorería (para «Ya se pagó»).");
    });
  }, [ver]);
  // TC de un comprobante en USD: el venta SUNAT de la fecha de emisión, pedido al cambiar
  // la fecha o la moneda (solo lectura salvo que la consulta falle).
  const [tcConsulta, setTcConsulta] = useState(null);
  // Las notas (07/08) van al TC de su comprobante: no se consulta SUNAT.
  const notaConTcDeOrigen = form.tipoComprobante === "07" || form.tipoComprobante === "08";
  const claveTc = !ver && form.moneda === "USD" && !notaConTcDeOrigen && fechaConsultableTc(form.fechaEmision) ? form.fechaEmision : null;
  const consultandoTc = claveTc != null && tcConsulta?.clave !== claveTc;

  useEffect(() => {
    if (!claveTc) return undefined;
    let vigente = true;
    fetchAuth(`/sunat/tipo-cambio?fecha=${claveTc}`)
      .then(async (r) => {
        const datos = await r.json().catch(() => ({}));
        return r.ok ? { ok: true, datos } : { ok: false, mensaje: datos.mensaje };
      })
      .catch(() => ({ ok: false }))
      .then((consulta) => {
        if (!vigente) return;
        const estado = estadoTcComprobante(consulta);
        setTcConsulta({ clave: claveTc, ...estado });
        setForm((f) => ({ ...f, tipoCambio: estado.tc }));
      });
    return () => { vigente = false; };
  }, [claveTc]);
  const tcSoloLectura = !consultandoTc && tcConsulta?.clave === claveTc && tcConsulta.soloLectura;

  useEffect(() => {
    fetchAuth("/tesoreria/por-pagar").then(async (r) => {
      const d = await r.json().catch(() => null);
      if (!r.ok || !d) return setError(d?.mensaje || "No se pudieron cargar las órdenes de compra y comprobantes del proveedor.");
      setOcps(d.ocps);
      setComprobantes(d.facturas || []);
      const o = ocpId && d.ocps.find((x) => x._id === ocpId);
      if (o) setForm((f) => ({ ...f, ...desdeOCP(o, f.fechaEmision) }));
    });
  }, [ocpId]);

  const set = (campo) => (e) => {
    const v = e.target.type === "checkbox" ? e.target.checked : e.target.value;
    setForm((f) => ({ ...f, [campo]: v }));
  };
  const elegirOCP = (e) => {
    const o = ocps.find((x) => x._id === e.target.value);
    setForm((f) => (o ? { ...f, ...desdeOCP(o, f.fechaEmision) } : { ...f, ordenCompraProveedor: "" }));
  };
  const multi = form.modo === "oc" && form.reparto.length > 1;
  const agregarOcp = () => setForm((f) => ({
    ...f,
    reparto: [...(f.reparto.length ? f.reparto : [{ ocp: f.ordenCompraProveedor, subtotal: f.subtotal, flete: f.flete }]), { ocp: "", subtotal: "", flete: "0" }],
  }));
  const cambiarFila = (i, campo) => (e) => {
    const v = e.target.value;
    setForm((f) => ({
      ...f,
      reparto: f.reparto.map((p, k) => (k !== i ? p
        : campo === "ocp" ? { ...p, ocp: v, subtotal: String(ocps.find((o) => o._id === v)?.saldoPorFacturar ?? "") } : { ...p, [campo]: v })),
    }));
  };
  // Al quedar una sola fila la factura vuelve a ser de una OC, con el monto de esa fila.
  const quitarFila = (i) => () => {
    setTocado(true);
    setForm((f) => {
      const reparto = f.reparto.filter((_, k) => k !== i);
      return reparto.length > 1 ? { ...f, reparto } : { ...f, reparto: [], subtotal: reparto[0].subtotal, flete: reparto[0].flete };
    });
  };
  // El plazo de crédito se conserva: mover la emisión mueve el vencimiento.
  const cambiarEmision = (e) => {
    const fechaEmision = e.target.value;
    setForm((f) => ({
      ...f, fechaEmision,
      fechaVencimiento: f.condicion === "credito" && f.plazoDias != null && fechaEmision ? sumarDias(fechaEmision, f.plazoDias) : f.fechaVencimiento,
    }));
  };
  const cambiarVencimiento = (e) => {
    const fechaVencimiento = e.target.value;
    setForm((f) => ({ ...f, fechaVencimiento, plazoDias: diasEntre(f.fechaEmision, fechaVencimiento) }));
  };
  const elegirImpuesto = (campo) => (e) => setForm((f) => ({ ...f, impuestoManual: true, [campo]: e.target.value }));

  const subtotal = multi ? round2(form.reparto.reduce((s, p) => s + (Number(p.subtotal) || 0), 0)) : round2(form.subtotal || 0);
  const fleteTotal = multi ? round2(form.reparto.reduce((s, p) => s + (Number(p.flete) || 0), 0)) : Number(form.flete) || 0;
  const repartoIncompleto = multi && form.reparto.some((p) => !p.ocp || !(Number(p.subtotal) > 0));
  const igv = ver ? ver.igv : form.tipoComprobante === "02" || !form.conIgv ? 0 : round2(subtotal * 0.18);
  const total = ver ? ver.total : round2(subtotal + igv);
  const tipoCambio = form.moneda === "USD" ? Number(form.tipoCambio) : 1;
  // Notas (07/08): se ligan a un comprobante vigente del proveedor, del que toman la moneda.
  const esNota = form.tipoComprobante === "07" || form.tipoComprobante === "08";
  const esNC = form.tipoComprobante === "07";
  // Se listan los de ambas monedas: al elegir el origen, la nota toma su moneda.
  const origenesNota = ver ? comprobantes.filter((c) => c._id === form.documentoOrigen) : esNota && form.proveedor
    ? ["PEN", "USD"].flatMap((moneda) => origenesPosibles(comprobantes, { proveedor: form.proveedor, moneda }))
    : [];
  const origen = esNota ? comprobantes.find((c) => c._id === form.documentoOrigen) || null : null;
  const elegirOrigen = (e) => {
    const o = comprobantes.find((c) => c._id === e.target.value);
    setForm((f) => ({ ...f, documentoOrigen: e.target.value, ...(o ? { moneda: o.moneda, tipoCambio: String(o.tipoCambio || f.tipoCambio) } : {}) }));
  };
  const ticketConRuc = form.tipoComprobante === "12" && form.ticketConRuc;
  const conCreditoFiscal = creditoFiscalDe({ tipoComprobante: form.tipoComprobante, igv, ticketConRuc, origen });
  const admiteRetencion = admiteRetencionIgv({ tipoComprobante: form.tipoComprobante, igv, ticketConRuc, origen });
  const hayServicios = form.hayServicios || (multi && form.reparto.some((p) => ocps.find((o) => o._id === p.ocp)?.hayServicios));
  const sugerido = sugerirImpuesto({ total, moneda: form.moneda, tipoCambio, hayServicios, esAgenteRetencion: catalogos.esAgenteRetencion, noAplicaRetencion: form.noAplicaRetencion, conCreditoFiscal: admiteRetencion });
  // Recibo por honorarios: solo la retención de 4ta, y solo si se marca (decisión del usuario: manual).
  const esRH = form.tipoComprobante === "02";
  const imp = ver ? { tipo: ver.impuesto?.tipo || "ninguno", codigoSunat: ver.impuesto?.codigoSunat || "" } : esNC ? { tipo: "ninguno", codigoSunat: "" } : esRH
    ? { tipo: form.retener4ta && total * tipoCambio > 1500 ? "retencion4ta" : "ninguno", codigoSunat: "" }
    : form.impuestoManual ? { tipo: form.impuestoTipo, codigoSunat: form.codigoSunat } : sugerido;
  const ocpElegida = form.ordenCompraProveedor ? ocps.find((o) => o._id === form.ordenCompraProveedor) : null;
  // Por rendición el neto ya lo pagó el trabajador: el comprobante nace pagado y se le devuelve desde la tabla Rendición.
  const porRendicion = ocpElegida?.medioPago === "rendicion";
  const puedeYaPagado = !ver && form.condicion === "contado" && !esNC && !porRendicion;
  const previaNota = !ver && esNC && origen ? vistaPreviaNota({ totalNota: total, saldoOrigen: origen.saldoNeto }) : null;
  const cuentasPago = cuentasPara({ cuentas, lado: "compra", concepto: "neto", impuesto: { tipo: imp.tipo }, moneda: form.moneda }).origen
    .filter((c) => ocpElegida?.medioPago !== "caja_chica" || c.cajaChica?.activa);
  const avisoCuentaPago = form.yaPagado ? avisoMoneda(cuentas.find((c) => c._id === form.pagoCuenta), form.moneda) : null;
  const { tasa, monto } = ver ? { tasa: ver.impuesto?.tasa || 0, monto: ver.impuesto?.monto || 0 } : calcularImpuesto({ ...imp, total, moneda: form.moneda, tipoCambio });
  const quienDeposita = imp.tipo === "detraccion" ? form.quienDeposita : "nosotros";
  const resumen = partes({ lado: "compra", total, moneda: form.moneda, tipoCambio, impuesto: { tipo: imp.tipo, monto, quienDeposita } });
  const ocpsConSaldo = ocps.filter((o) => o.saldoPorFacturar > 0.1);
  // Otras OC que pueden ir en la misma factura: mismo proveedor, moneda y medio de pago que la primera.
  const candidatas = (fila) => (!ocpElegida ? [] : ocpsConSaldo.filter((o) => String(o.proveedor) === String(ocpElegida.proveedor)
    && o.moneda === ocpElegida.moneda && medioDe(o) === medioDe(ocpElegida)
    && o._id !== ocpElegida._id && !form.reparto.some((p) => p !== fila && p.ocp === o._id)));
  const opcionesFila = (fila, i) => (ver ? [{ _id: fila.ocp, codigo: fila.codigo }] : i === 0 ? [ocpElegida].filter(Boolean) : candidatas(fila));

  const subirPdf = async (fp) => {
    try {
      const fd = new FormData();
      fd.append("archivo", archivo);
      const ra = await conBloqueo("facturaProveedor", fp._id, (h) => uploadAuth(`/facturas-proveedor/${fp._id}/archivos`, fd, h));
      if (ra.ok) return onGuardada(await ra.json());
      const d = await ra.json().catch(() => ({}));
      setError(d.mensaje || "Formato o tamaño no permitido (PDF o imagen, máx. 20 MB).");
    } catch {
      setError("Error de conexión al subir el PDF.");
    }
    setRegistrada(fp);
  };

  const guardar = async () => {
    setGuardando(true);
    setError("");
    try {
      if (registrada) return await subirPdf(registrada);
      const body = {
        tipoComprobante: form.tipoComprobante, serie: form.serie, numero: form.numero, fechaEmision: form.fechaEmision,
        moneda: form.moneda, tipoCambio, subtotal, igv, flete: fleteTotal,
        condicion: form.condicion, fechaVencimiento: form.fechaVencimiento,
        impuesto: { tipo: imp.tipo, codigoSunat: imp.codigoSunat, quienDeposita },
        ticketConRuc,
      };
      if (esNota) body.documentoOrigen = form.documentoOrigen;
      if (puedeYaPagado && form.yaPagado) body.pago = { cuenta: form.pagoCuenta, medio: form.pagoMedio, numeroOperacion: form.pagoOperacion };
      if (form.modo === "oc") body.ordenCompraProveedor = form.ordenCompraProveedor;
      else body.proveedor = form.proveedor;
      if (multi) body.ordenesCompra = form.reparto.map((p) => ({ ordenCompraProveedor: p.ocp, subtotal: round2(p.subtotal), flete: round2(p.flete || 0) }));
      if (form.modo === "flete") body.esFleteDe = form.esFleteDe;
      if (form.modo === "sinOc") body.centroCosto = form.centroCosto;
      // "Ya se pagó" desde un banco sin saldo: el reintento confirma el sobregiro en la raíz del body.
      const r = await enviarConSobregiro((b) => fetchAuth("/facturas-proveedor", { method: "POST", body: JSON.stringify(b) }), body, confirmar);
      const fp = await r.json().catch(() => ({}));
      if (!r.ok) return setError(fp.mensaje || "No se pudo registrar el comprobante.");
      if (archivo) await subirPdf(fp);
      else onGuardada(fp);
    } catch {
      setError("Error de conexión con el servidor: verifica en Por pagar si la factura quedó registrada antes de reintentar.");
    } finally {
      setGuardando(false);
    }
  };


  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4" style={{ zIndex: 50 }}>
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-3xl max-h-[92vh] overflow-y-auto p-6 space-y-4" onChangeCapture={(e) => { mayusculasAlEscribir(e); setTocado(true); }} onCompositionEndCapture={mayusculasAlComponer}>
        <div className="flex items-start justify-between gap-4">
          <h3 className="text-lg font-bold text-gray-800">{ver ? `Comprobante de compra ${ver.codigo}` : "Registrar comprobante de compra"}</h3>
          {ver && (
            <p className="text-xs text-gray-500 text-right">
              {pagadores?.length ? <>Pagado por: <span className="font-semibold text-gray-700">{pagadores.join(", ")}</span></>
                : ver.pagadoPorRendicion ? <>Pagado por rendición: <span className="font-semibold text-gray-700">{ver.ordenCompraProveedor?.personaRendicion || "trabajador"}</span></>
                : pagadores ? "Sin pagos registrados" : ""}
            </p>
          )}
        </div>
        <fieldset disabled={!!registrada || !!ver} className={`space-y-4 ${registrada ? "opacity-60" : ""}`}>
        <div className="flex gap-4 text-sm">
          {[["oc", "De una OC"], ["sinOc", "Sin OC"], ["flete", "Flete de transportista"]].map(([valor, label]) => (
            <label key={valor} className="flex items-center gap-1.5">
              <input type="radio" checked={form.modo === valor} onChange={() => setForm((f) => ({ ...f, modo: valor, reparto: valor === "oc" ? f.reparto : [], hayServicios: valor === "oc" && f.hayServicios }))} />{label}
            </label>
          ))}
        </div>
        {precarga && !form.proveedor && (
          <p className="text-xs text-amber-700 bg-amber-50 rounded-lg p-2">El RUC {precarga.rucContraparte} no está registrado en Empresas: regístralo como proveedor primero.</p>
        )}
        <div className="grid grid-cols-3 gap-3">
          {form.modo === "oc" && !multi && (
            <label className="text-xs text-gray-500 col-span-3">Orden de compra
              <select value={form.ordenCompraProveedor} onChange={elegirOCP} className={INP}>
                <option value="">Elegir…</option>
                {ver
                  ? <option value={form.ordenCompraProveedor}>{ver.ordenCompraProveedor?.codigo} — {ver.proveedorRazonSocial}</option>
                  : ocpsConSaldo.map((o) => <option key={o._id} value={o._id}>{o.codigo} — {o.proveedorRazonSocial} — por facturar {money(o.saldoPorFacturar, o.moneda)}</option>)}
              </select>
            </label>
          )}
          {form.modo === "oc" && multi && (
            <div className="col-span-3 space-y-2">
              <p className="text-xs text-gray-500">Órdenes de compra de esta factura{ver ? "" : ` — ${ocpElegida?.proveedorRazonSocial || ""}`}</p>
              {form.reparto.map((p, i) => (
                <div key={i} className="grid grid-cols-12 gap-2 items-end">
                  <label className="text-xs text-gray-500 col-span-5">{i === 0 && "Orden de compra"}
                    <select value={p.ocp} disabled={i === 0} onChange={cambiarFila(i, "ocp")} className={INP}>
                      <option value="">Elegir…</option>
                      {opcionesFila(p, i).map((o) => (
                        <option key={o._id} value={o._id}>{o.codigo}{o.saldoPorFacturar != null ? ` — por facturar ${money(o.saldoPorFacturar, o.moneda)}` : ""}</option>
                      ))}
                    </select>
                  </label>
                  <label className="text-xs text-gray-500 col-span-3">{i === 0 && "Monto (sin IGV)"}
                    <input type="number" step="0.01" min="0" value={p.subtotal} onChange={cambiarFila(i, "subtotal")} className={INP} />
                  </label>
                  <label className="text-xs text-gray-500 col-span-3">{i === 0 && "Flete incluido (sin IGV)"}
                    <input type="number" step="0.01" min="0" value={p.flete} onChange={cambiarFila(i, "flete")} className={INP} />
                  </label>
                  {!ver && i > 0 && <button type="button" onClick={quitarFila(i)} className="col-span-1 text-xs text-red-500 hover:text-red-700 pb-2.5">Quitar</button>}
                </div>
              ))}
            </div>
          )}
          {form.modo === "oc" && !ver && ocpElegida && !form.reparto.some((p) => !p.ocp) && candidatas(null).length > 0 && (
            <button type="button" onClick={agregarOcp} className="col-span-3 text-xs text-purple-600 hover:underline text-left">
              + Agregar otra orden de compra de este proveedor a la misma factura
            </button>
          )}
          {form.modo === "flete" && (
            <label className="text-xs text-gray-500 col-span-3">Flete de la OC
              <select value={form.esFleteDe} onChange={set("esFleteDe")} className={INP}>
                <option value="">Elegir…</option>
                {ocps.map((o) => <option key={o._id} value={o._id}>{o.codigo} — {o.proveedorRazonSocial}</option>)}
              </select>
            </label>
          )}
          {form.modo !== "oc" && (
            <label className="text-xs text-gray-500 col-span-2">{form.modo === "flete" ? "Transportista" : "Proveedor"}
              <div className="flex gap-2">
                <select value={form.proveedor} onChange={set("proveedor")} className={INP}>
                  <option value="">Elegir…</option>
                  {proveedores.map((p) => <option key={p._id} value={p._id}>{nombreEmpresa(p)}</option>)}
                </select>
                <button type="button" onClick={() => setEmpresasOpen(true)} className="shrink-0 text-xs border border-gray-300 px-3 rounded-lg hover:bg-gray-50 transition">Empresas</button>
              </div>
            </label>
          )}
          {form.modo === "sinOc" && (
            <label className="text-xs text-gray-500">Centro de costo
              <select value={form.centroCosto} onChange={set("centroCosto")} className={INP}>
                <option value="">Elegir…</option>
                {catalogos.centrosCosto.map((c) => <option key={c._id} value={c._id}>{c.nombre}</option>)}
              </select>
            </label>
          )}
          <label className="text-xs text-gray-500">Comprobante
            <select value={form.tipoComprobante} onChange={(e) => {
              const v = e.target.value;
              setForm((f) => ({ ...f, tipoComprobante: v, documentoOrigen: "", ...(v === "07" || v === "08" ? { modo: "sinOc" } : {}) }));
            }} className={INP}>
              {TIPOS_COMPROBANTE_COMPRA.map((t) => <option key={t.valor} value={t.valor}>{t.label}</option>)}
            </select>
          </label>
          {esNota && (
            <label className="text-xs text-gray-500 col-span-3">Comprobante que modifica
              <select value={form.documentoOrigen} onChange={elegirOrigen} className={INP} disabled={!form.proveedor}>
                <option value="">{form.proveedor ? "Elegir…" : "Primero elige el proveedor"}</option>
                {origenesNota.map((c) => <option key={c._id} value={c._id}>{etiquetaComprobante(c)} — saldo {money(c.saldoNeto, c.moneda)}</option>)}
              </select>
            </label>
          )}
          {previaNota && (
            <p className="col-span-3 text-xs text-gray-600 bg-green-50 rounded-lg p-2">
              Se aplicará {money(previaNota.aplicar, form.moneda)} al comprobante{previaNota.aFavor > 0.009 ? `; quedará ${money(previaNota.aFavor, form.moneda)} a favor del proveedor` : ""}.
              {origen?.impuesto?.tipo === "detraccion" && <span className="block text-amber-700">Si su detracción aún no se deposita, se recalcula sobre el importe que queda.</span>}
            </p>
          )}
          {form.tipoComprobante === "12" && (
            <label className="text-xs text-gray-500 col-span-3 flex items-center gap-1.5" title="Sin RUC de INTALES e IGV desglosado el ticket no da crédito fiscal">
              <input type="checkbox" checked={form.ticketConRuc} onChange={set("ticketConRuc")} />Trae RUC de INTALES e IGV desglosado
            </label>
          )}
          <label className="text-xs text-gray-500">Serie<input value={form.serie} onChange={set("serie")} className={INP} /></label>
          <label className="text-xs text-gray-500">Número<input value={form.numero} onChange={set("numero")} className={INP} /></label>
          <label className="text-xs text-gray-500">Emisión<input type="date" value={form.fechaEmision} onChange={cambiarEmision} className={INP} /></label>
          <label className="text-xs text-gray-500">Moneda
            <select value={form.moneda} onChange={set("moneda")} disabled={form.modo === "oc"} className={INP}>
              <option value="PEN">PEN</option><option value="USD">USD</option>
            </select>
          </label>
          {form.moneda === "USD" && (
            <label className="text-xs text-gray-500">Tipo de cambio
              <input type="number" step="0.001" min="2" max="6" value={consultandoTc ? "" : form.tipoCambio} onChange={set("tipoCambio")}
                readOnly={tcSoloLectura || consultandoTc || notaConTcDeOrigen} placeholder={consultandoTc ? "Consultando SUNAT…" : ""}
                className={`${INP} ${tcSoloLectura || notaConTcDeOrigen ? "bg-gray-50 text-gray-600" : ""}`} />
              {notaConTcDeOrigen && <span className="block mt-1 text-[11px] text-gray-400">TC del comprobante que modifica</span>}
              {!consultandoTc && tcConsulta?.clave === claveTc && (
                <span className={`block mt-1 text-[11px] ${tcConsulta.alerta ? "text-amber-600" : "text-gray-400"}`}>{tcConsulta.aviso}</span>
              )}
              {!consultandoTc && form.tipoCambio !== "" && !tcValido(form.tipoCambio) && (
                <span className="block mt-1 text-[11px] text-red-600">Debe estar entre 2 y 6</span>
              )}
            </label>
          )}
          <label className="text-xs text-gray-500">Subtotal (sin IGV)
            <input type="number" step="0.01" min="0" value={multi ? subtotal : form.subtotal} onChange={set("subtotal")} readOnly={multi} className={`${INP} ${multi ? "bg-gray-50 text-gray-600" : ""}`} />
            {multi && <span className="block mt-1 text-[11px] text-gray-400">Suma de las órdenes de compra</span>}
          </label>
          {form.modo !== "flete" && !multi && (
            <label className="text-xs text-gray-500">Flete incluido (sin IGV)<input type="number" step="0.01" min="0" value={form.flete} onChange={set("flete")} className={INP} /></label>
          )}
          <label className="text-xs text-gray-500 flex items-end gap-1.5 pb-2">
            <input type="checkbox" checked={form.conIgv} disabled={form.tipoComprobante === "02"} onChange={set("conIgv")} />IGV 18 % ({money(igv, form.moneda)})
          </label>
          <label className="text-xs text-gray-500">Condición
            <select value={form.condicion} onChange={set("condicion")} className={INP}>
              <option value="contado">Contado</option><option value="credito">Crédito</option>
            </select>
          </label>
          {form.condicion === "credito" && (
            <label className="text-xs text-gray-500">Vencimiento<input type="date" value={form.fechaVencimiento} onChange={cambiarVencimiento} className={INP} /></label>
          )}
          <p className="text-xs text-gray-500 col-span-3">
            Crédito fiscal de IGV: <span className={conCreditoFiscal ? "font-semibold text-green-700" : "font-semibold text-gray-600"}>{conCreditoFiscal ? "Sí" : "No"}</span>
          </p>
        </div>

        <div className="rounded-xl bg-gray-50 border border-gray-100 p-4 space-y-3">
          {esRH && (total * tipoCambio > 1500 ? (
            <label className="text-xs text-gray-600 flex items-center gap-1.5">
              <input type="checkbox" checked={form.retener4ta} onChange={set("retener4ta")} />Retener 4ta categoría (8 %)
            </label>
          ) : (
            <p className="text-xs text-gray-500">La retención de 4ta (8 %) solo va en recibos mayores a S/ 1,500.</p>
          ))}
          <div className={`grid grid-cols-3 gap-3 ${esRH || esNC ? "hidden" : ""}`}>
            <label className="text-xs text-gray-500">Impuesto
              <select value={imp.tipo} onChange={elegirImpuesto("impuestoTipo")} className={INP}>
                <option value="ninguno">Ninguno</option><option value="detraccion">Detracción</option>
                {catalogos.esAgenteRetencion && admiteRetencion && <option value="retencion">Retención 3 %</option>}
              </select>
            </label>
            {imp.tipo === "detraccion" && (
              <>
                <label className="text-xs text-gray-500">Bien o servicio
                  <select value={imp.codigoSunat} onChange={elegirImpuesto("codigoSunat")} className={INP}>
                    <option value="">Elegir…</option>
                    {CODIGOS_DETRACCION.map((c) => <option key={c.codigo} value={c.codigo}>{c.codigo} — {c.descripcion} ({c.porcentaje}%)</option>)}
                  </select>
                </label>
                <label className="text-xs text-gray-500">Deposita
                  <select value={form.quienDeposita} onChange={set("quienDeposita")} className={INP}>
                    <option value="nosotros">INTALES (se descuenta al proveedor)</option>
                    <option value="proveedor">El proveedor (autodetracción)</option>
                  </select>
                </label>
              </>
            )}
            {catalogos.esAgenteRetencion && imp.tipo !== "detraccion" && (
              <label className="text-xs text-gray-500 col-span-2 flex items-end gap-1.5 pb-2">
                <input type="checkbox" checked={form.noAplicaRetencion} onChange={set("noAplicaRetencion")} />Buen contribuyente / agente de retención → no aplica
              </label>
            )}
          </div>
          {!ver && !esRH && !form.impuestoManual && sugerido.tipo !== "ninguno" && <p className="text-[11px] text-gray-400">Sugerido según el total y el tipo de compra.</p>}
          <div className="flex justify-between text-sm pt-2 border-t border-gray-200">
            <span>Total {money(total, form.moneda)}</span>
            <span>Impuesto {money(monto)} ({Math.round(tasa * 100)} %)</span>
            <span className="font-bold text-purple-700">Neto a pagar {money(ver ? ver.netoAPagar : resumen.neto, form.moneda)}</span>
          </div>
        </div>

        {porRendicion && (
          <p className="text-xs text-purple-700 bg-purple-50 rounded-lg p-3">
            {ocpElegida.codigo} es por rendición: el neto lo pagó {ocpElegida.personaRendicion || "el trabajador"}, así que el comprobante queda pagado. La devolución se registra en Por pagar › Rendición.
          </p>
        )}
        {puedeYaPagado && (
          <div className="rounded-xl border border-gray-100 p-4 space-y-3">
            <label className="text-xs text-gray-600 flex items-center gap-1.5">
              <input type="checkbox" checked={form.yaPagado} onChange={set("yaPagado")} />Ya se pagó (registra también el pago del neto)
            </label>
            {form.yaPagado && (
              <div className="grid grid-cols-3 gap-3">
                <label className="text-xs text-gray-500">Cuenta
                  <select value={form.pagoCuenta} onChange={set("pagoCuenta")} className={INP}>
                    <option value="">Elegir…</option>
                    {cuentasPago.map((c) => <option key={c._id} value={c._id}>{textoCuenta(c)}</option>)}
                  </select>
                </label>
                <label className="text-xs text-gray-500">Medio
                  <select value={form.pagoMedio} onChange={set("pagoMedio")} className={INP}>
                    {MEDIOS_PAGO.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                </label>
                <label className="text-xs text-gray-500">N° de operación<input value={form.pagoOperacion} onChange={set("pagoOperacion")} className={INP} /></label>
                {avisoCuentaPago && <p className="col-span-3 text-[11px] text-amber-700">{avisoCuentaPago}</p>}
                {resumen.impuesto > 0 && <p className="col-span-3 text-[11px] text-gray-500">El impuesto ({money(resumen.impuesto)}) queda pendiente de pago.</p>}
              </div>
            )}
          </div>
        )}

        </fieldset>

        {registrada && (
          <p className="text-xs text-amber-800 bg-amber-50 rounded-lg p-2">
            La factura {registrada.codigo} ({registrada.serie}-{registrada.numero}) quedó registrada, pero el PDF no se subió. Elige de nuevo el archivo y reintenta, o termina sin PDF.
          </p>
        )}
        {!ver && (
          <label className="text-xs text-gray-500 block">PDF de la factura (opcional)
            <input type="file" accept="application/pdf,image/*" onChange={(e) => setArchivo(e.target.files?.[0] || null)} className="block mt-1 text-sm" />
          </label>
        )}
        {error && <p className="text-xs text-red-600">{error}</p>}
        <div className="flex justify-end gap-2">
          {ver
            ? <button onClick={onClose} className="px-4 py-2 text-sm text-gray-600 hover:text-gray-800">Cerrar</button>
            : registrada
            ? <button onClick={() => onGuardada(registrada)} disabled={guardando} className="px-4 py-2 text-sm text-gray-600 hover:text-gray-800">Terminar sin PDF</button>
            : <button onClick={cancelar} disabled={guardando} className="px-4 py-2 text-sm text-gray-600 hover:text-gray-800">Cancelar</button>}
          {!ver && <button onClick={guardar} disabled={guardando || !(subtotal > 0) || (!registrada && repartoIncompleto) || (registrada && !archivo) || (!registrada && form.moneda === "USD" && (consultandoTc || !tcValido(form.tipoCambio))) || (!registrada && puedeYaPagado && form.yaPagado && !form.pagoCuenta) || (!registrada && esNota && !form.documentoOrigen)}
            className="bg-purple-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-purple-700 disabled:opacity-50">
            {guardando ? "Guardando…" : registrada ? "Reintentar subir PDF" : "Registrar comprobante"}
          </button>}
        </div>
      </div>
      {dialogo}
      {confDescartar.dialogo}
      {empresasOpen && (
        <SelectorEmpresas
          empresas={proveedores}
          tipoInicial="proveedor"
          onClose={() => setEmpresasOpen(false)}
          onSeleccionar={(e) => { setForm((f) => ({ ...f, proveedor: e._id })); setTocado(true); setEmpresasOpen(false); }}
          onCambio={(guardada, { esNueva }) => {
            if (guardada.tipo === "cliente") return;
            setEmpresasNuevas((l) => [...l.filter((x) => x._id !== guardada._id), guardada]);
            if (esNueva) setForm((f) => ({ ...f, proveedor: guardada._id }));
          }}
        />
      )}
    </div>
  );
}
