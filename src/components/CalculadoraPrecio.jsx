import { useState, useEffect } from "react";
import { fetchAuth } from "../utils/fetchAuth";
import {
  DENSIDADES, MATERIALES, TRATAMIENTOS, UTILIDADES, volumenMm3, pesoKg, totalesCalculo, calculoValido, materialValido,
  materialVacio, normalizarCalculo, calculoParaGuardar, necesitaTipoCambio, desarrolloValido, totalDesarrollo, totalMaquinas,
} from "../utils/calculoPrecio";

const INP = "border border-gray-200 rounded-lg px-3 py-1.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-sky-300 w-full transition";
const INP_RO = "border border-gray-200 rounded-lg px-3 py-1.5 text-sm w-full text-right bg-gray-50 text-gray-500 tabular-nums";
const LBL = "block text-xs font-medium text-gray-500 mb-1";
const SIMBOLO = { PEN: "S/", USD: "US$" };

const miles = (n, decimales) =>
  n.toLocaleString("es-PE", { minimumFractionDigits: decimales, maximumFractionDigits: decimales });

const CARD = "bg-white border border-gray-200 rounded-xl p-4 space-y-3";
const TITULO = "text-sm font-semibold text-gray-800";

const Fila = ({ label, children }) => (
  <div className="flex items-center gap-3">
    <span className="flex-1 text-sm text-gray-600">{label}</span>
    <div className="w-40 shrink-0">{children}</div>
  </div>
);

const Linea = ({ label, valor }) => (
  <div className="flex items-baseline gap-2">
    <span className="flex-1 text-sm text-gray-600">{label}</span>
    <span className="text-sm text-gray-700 tabular-nums">{valor}</span>
  </div>
);

// Ventana para listar los costos por desarrollo de un material: texto libre y precio por fila.
function ModalDesarrollo({ filas, moneda, onAceptar, onClose }) {
  const nueva = () => ({ _k: Date.now() + Math.random(), descripcion: "", precio: "" });
  const [lista, setLista] = useState(() => (filas.length ? filas.map((d) => ({ ...nueva(), ...d })) : [nueva()]));

  useEffect(() => {
    const alPulsar = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", alPulsar);
    return () => window.removeEventListener("keydown", alPulsar);
  }, [onClose]);

  const cambiar = (k, campo, valor) => setLista((l) => l.map((d) => (d._k === k ? { ...d, [campo]: valor } : d)));
  const valido = desarrolloValido(lista);

  return (
    <div className="fixed inset-0 z-[90] bg-black/40 flex items-center justify-center p-4">
      <div className="bg-white w-full max-w-lg rounded-2xl shadow-2xl max-h-full flex flex-col">
        <div className="px-6 pt-5 pb-4 border-b border-gray-100">
          <h4 className="font-semibold text-gray-800">Costos por desarrollo</h4>
          <p className="text-xs text-gray-500 mt-0.5">Materiales u otros costos de este material, con su precio en {SIMBOLO[moneda]}. Se suman al cálculo.</p>
        </div>
        <div className="px-6 py-4 space-y-2 overflow-y-auto">
          {lista.map((d, i) => (
            <div key={d._k} className="flex items-center gap-2">
              <input autoFocus={i === lista.length - 1} value={d.descripcion} maxLength={200}
                onChange={(e) => cambiar(d._k, "descripcion", e.target.value)}
                placeholder="Descripción" aria-label="Descripción del costo" className={INP} />
              <input type="number" min="0" step="any" value={d.precio}
                onChange={(e) => cambiar(d._k, "precio", e.target.value)}
                placeholder="0.00" aria-label="Precio" className={`${INP} w-28! text-right`} />
              <button type="button" onClick={() => setLista((l) => l.filter((x) => x._k !== d._k))} aria-label="Quitar fila"
                className="text-gray-300 hover:text-red-500 shrink-0">✕</button>
            </div>
          ))}
          <button type="button" onClick={() => setLista((l) => [...l, nueva()])}
            className="text-xs text-sky-700 hover:text-sky-900 transition">+ Agregar fila</button>
          {!valido && <p className="text-xs text-red-500">Cada fila necesita su descripción y un precio mayor que 0.</p>}
        </div>
        <div className="px-6 py-4 border-t border-gray-100 flex items-center justify-between gap-3">
          <p className="text-sm text-gray-600">Total <span className="font-bold text-gray-900 tabular-nums">{SIMBOLO[moneda]} {miles(totalDesarrollo(lista), 2)}</span></p>
          <div className="flex gap-3">
            <button type="button" onClick={onClose}
              className="border border-gray-300 text-gray-700 px-4 py-2 rounded-lg text-sm hover:bg-gray-50 transition">Cancelar</button>
            <button type="button" disabled={!valido}
              onClick={() => onAceptar(lista.filter((d) => d.descripcion.trim() || Number(d.precio) > 0).map(({ descripcion, precio }) => ({ descripcion, precio })))}
              className="bg-sky-600 text-white px-4 py-2 rounded-lg text-sm hover:bg-sky-700 transition font-medium disabled:opacity-50">Aceptar</button>
          </div>
        </div>
      </div>
    </div>
  );
}

// Ventana de horas máquina de un material: las máquinas del módulo Máquinas con su tarifa por hora
// (solo lectura); el vendedor escribe las horas de las que usa y se suma tarifa × horas.
function ModalMaquinas({ elegidas, moneda, tipoCambio, onAceptar, onClose }) {
  const [lista, setLista] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const alPulsar = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", alPulsar);
    return () => window.removeEventListener("keydown", alPulsar);
  }, [onClose]);

  useEffect(() => {
    fetchAuth("/maquinas")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((maquinas) => {
        const usada = (id) => elegidas.find((q) => String(q.maquina) === String(id));
        // Una máquina ya elegida conserva la tarifa con que se calculó, y sigue en la lista aunque
        // hoy esté inactiva o ya no exista, para poder quitarla.
        setLista([
          ...maquinas.filter((q) => q.activo !== false || usada(q._id))
            .map((q) => ({ maquina: q._id, nombre: q.nombre, tarifaHora: usada(q._id)?.tarifaHora ?? q.tarifaHora, horas: usada(q._id)?.horas ?? "" })),
          ...elegidas.filter((q) => !maquinas.some((x) => String(x._id) === String(q.maquina))),
        ]);
      })
      .catch(() => { setError("No se pudo cargar la lista de máquinas."); setLista([]); });
  }, [elegidas]);

  const usadas = (lista || []).filter((q) => Number(q.horas) > 0);
  const enSoles = totalMaquinas(usadas, "PEN");

  return (
    <div className="fixed inset-0 z-[90] bg-black/40 flex items-center justify-center p-4">
      <div className="bg-white w-full max-w-xl rounded-2xl shadow-2xl max-h-full flex flex-col">
        <div className="px-6 pt-5 pb-4 border-b border-gray-100">
          <h4 className="font-semibold text-gray-800">Horas máquina</h4>
          <p className="text-xs text-gray-500 mt-0.5">Escribe las horas de cada máquina que use este material. La tarifa viene del módulo Máquinas.</p>
        </div>
        <div className="px-6 py-4 overflow-y-auto">
          {lista === null ? (
            <p className="text-sm text-gray-400">Cargando máquinas…</p>
          ) : error ? (
            <p className="text-sm text-red-500">{error}</p>
          ) : lista.length === 0 ? (
            <p className="text-sm text-gray-500">No hay máquinas registradas. Se crean en el módulo Máquinas.</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs text-gray-500 border-b border-gray-100">
                  <th className="text-left font-medium py-1.5">Máquina</th>
                  <th className="text-right font-medium py-1.5 w-24">Tarifa (S/ por hora)</th>
                  <th className="text-right font-medium py-1.5 w-24">Horas</th>
                  <th className="text-right font-medium py-1.5 w-28">Costo (S/)</th>
                </tr>
              </thead>
              <tbody>
                {lista.map((q) => (
                  <tr key={q.maquina} className="border-b border-gray-50">
                    <td className="py-1.5 pr-2 text-gray-700">{q.nombre}</td>
                    <td className="py-1.5 text-right text-gray-500 tabular-nums">{miles(Number(q.tarifaHora) || 0, 2)}</td>
                    <td className="py-1.5 pl-2">
                      <input type="number" min="0" step="any" value={q.horas} placeholder="0" aria-label={`Horas de ${q.nombre}`}
                        onChange={(e) => setLista((l) => l.map((x) => (x.maquina === q.maquina ? { ...x, horas: e.target.value } : x)))}
                        className={`${INP} text-right py-1!`} />
                    </td>
                    <td className="py-1.5 text-right text-gray-700 tabular-nums">{miles(totalMaquinas([q], "PEN"), 2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <div className="px-6 py-4 border-t border-gray-100 flex items-center justify-between gap-3">
          <div>
            <p className="text-sm text-gray-600">Total <span className="font-bold text-gray-900 tabular-nums">S/ {miles(enSoles, 2)}</span></p>
            {moneda === "USD" && (
              <p className="text-xs text-amber-700">
                {Number(tipoCambio) > 0
                  ? `En la cotización: US$ ${miles(totalMaquinas(usadas, "USD", tipoCambio), 2)} (tipo de cambio ${tipoCambio})`
                  : "Se pasa a dólares con el tipo de cambio del cálculo."}
              </p>
            )}
          </div>
          <div className="flex gap-3">
            <button type="button" onClick={onClose}
              className="border border-gray-300 text-gray-700 px-4 py-2 rounded-lg text-sm hover:bg-gray-50 transition">Cancelar</button>
            <button type="button" disabled={lista === null || !!error} onClick={() => onAceptar(usadas)}
              className="bg-sky-600 text-white px-4 py-2 rounded-lg text-sm hover:bg-sky-700 transition font-medium disabled:opacity-50">Aceptar</button>
          </div>
        </div>
      </div>
    </div>
  );
}

// Calculadora del costo de un ítem por sus materiales — hoja «COTI MATERIAL» del Excel del vendedor.
// Cada material: PV = ρ × Cm × V, tratamientos térmicos (peso × tarifa), horas hombre, horas máquina
// (máquinas del módulo × horas) y costos por desarrollo. Sobre la suma va la utilidad. Devuelve el cálculo para guardarlo con el
// ítem como borrador: el precio de la fila no cambia hasta que el vendedor lo copia.
export default function CalculadoraPrecio({ inicial, moneda = "PEN", onAceptar, onClose }) {
  const [descripcion, setDescripcion] = useState(inicial?.descripcion || "");
  const [calc, setCalc] = useState(() => normalizarCalculo(inicial?.calculo));
  const [activo, setActivo] = useState(0);
  const [verTratamientos, setVerTratamientos] = useState(() => (inicial?.calculo?.materiales?.[0]?.tratamientos?.length || inicial?.calculo?.tratamientos?.length || 0) > 0);
  const [desarrolloAbierto, setDesarrolloAbierto] = useState(false);
  const [maquinasAbierto, setMaquinasAbierto] = useState(false);

  useEffect(() => {
    // Con una ventana secundaria encima, Escape la cierra a ella (tiene su propio listener).
    const alPulsar = (e) => { if (e.key === "Escape" && !desarrolloAbierto && !maquinasAbierto) onClose(); };
    window.addEventListener("keydown", alPulsar);
    return () => window.removeEventListener("keydown", alPulsar);
  }, [onClose, desarrolloAbierto, maquinasAbierto]);

  // Un cálculo guardado conserva el tipo de cambio con que se hizo; uno nuevo toma el vigente de la app.
  useEffect(() => {
    if (inicial?.calculo?.tipoCambio) return;
    fetchAuth("/tipo-cambio")
      .then((r) => (r.ok ? r.json() : null))
      .then((tc) => { if (tc?.valor) setCalc((c) => (c.tipoCambio === "" ? { ...c, tipoCambio: tc.valor } : c)); })
      .catch(() => {});
  }, [inicial]);

  const mat = calc.materiales[activo];
  const cambiarMaterial = (cambio) => setCalc((c) => ({
    ...c,
    materiales: c.materiales.map((m, i) => (i === activo ? { ...m, ...(typeof cambio === "function" ? cambio(m) : cambio) } : m)),
  }));
  const handleChange = (e) => cambiarMaterial({ [e.target.name]: e.target.value });

  const agregarMaterial = () => {
    setCalc((c) => ({ ...c, materiales: [...c.materiales, materialVacio()] }));
    setActivo(calc.materiales.length);
  };
  const quitarMaterial = () => {
    setCalc((c) => ({ ...c, materiales: c.materiales.filter((_, i) => i !== activo) }));
    setActivo((a) => Math.max(0, a - 1));
  };

  const elegirDensidad = (e) => {
    const d = DENSIDADES.find((x) => x.nombre === e.target.value);
    cambiarMaterial((m) => ({ densidadNombre: d?.nombre || "", densidad: d ? d.valor : m.densidad }));
  };

  const elegirMaterial = (e) => {
    const x = MATERIALES.find((y) => y.nombre === e.target.value);
    cambiarMaterial(x ? { material: x.nombre, costoKg: x.costo, monedaCosto: x.moneda } : { material: "" });
  };

  const tratamientoElegido = (nombre) => mat.tratamientos.find((t) => t.nombre === nombre);

  const alternarTratamiento = (t) => cambiarMaterial((m) => ({
    tratamientos: m.tratamientos.some((x) => x.nombre === t.nombre)
      ? m.tratamientos.filter((x) => x.nombre !== t.nombre)
      : [...m.tratamientos, { nombre: t.nombre, costoKg: t.costo, moneda: t.moneda }],
  }));

  const cambiarTarifa = (nombre, valor) => cambiarMaterial((m) => ({
    tratamientos: m.tratamientos.map((x) => (x.nombre === nombre ? { ...x, costoKg: valor } : x)),
  }));

  const valido = calculoValido(calc, moneda);
  const totales = totalesCalculo(calc, moneda);
  const costos = totales.materiales[activo];
  const pideTC = necesitaTipoCambio(calc, moneda);
  const huecoInvalido = mat.forma === "tubo" && Number(mat.diametro) > 0 && Number(mat.diametroInterior) >= Number(mat.diametro);
  const simbolo = SIMBOLO[moneda];
  const cantidad = Number(mat.cantidad) || 0;
  const porCantidad = cantidad > 1 ? ` (× ${cantidad})` : "";
  // Un tratamiento guardado que ya no está en la tabla se sigue mostrando para poder quitarlo.
  const filasTratamiento = [
    ...TRATAMIENTOS,
    ...mat.tratamientos.filter((t) => !TRATAMIENTOS.some((x) => x.nombre === t.nombre))
      .map((t) => ({ nombre: t.nombre, costo: t.costoKg, moneda: t.moneda })),
  ];

  const aceptar = () => {
    if (!valido) return;
    onAceptar({ descripcion: descripcion.trim().toUpperCase(), calculo: calculoParaGuardar(calc, moneda) });
  };

  const medida = (name, label) => (
    <div>
      <label className={LBL}>{label}</label>
      <input type="number" min="0" step="any" name={name} value={mat[name]} onChange={handleChange} className={`${INP} text-right`} />
    </div>
  );

  const monto = (name, label) => (
    <Fila label={`${label} (${simbolo})`}>
      <input type="number" min="0" step="any" name={name} value={mat[name]} onChange={handleChange}
        placeholder="0.00" aria-label={label} className={`${INP} text-right`} />
    </Fila>
  );

  return (
    <div className="fixed inset-0 z-[80] bg-black/40 flex items-center justify-center p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`bg-white w-full ${verTratamientos ? "max-w-7xl" : "max-w-4xl"} rounded-2xl shadow-2xl max-h-full flex flex-col`}>
        <div className="px-6 py-3 border-b border-gray-100 flex items-start justify-between gap-3 shrink-0">
          <div>
            <h4 className="font-semibold text-gray-800">Calcular precio por material</h4>
            <p className="text-xs text-gray-500 mt-0.5">Suma de materiales (con tratamiento, horas y desarrollo) más la utilidad</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Cerrar"
            className="text-gray-400 hover:text-gray-700 text-xl leading-none shrink-0">✕</button>
        </div>

        {/* Tres columnas: ítem y resumen | materiales | tratamientos (se despliega a la derecha). */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 flex flex-col lg:flex-row lg:items-start gap-4 bg-gray-50/60">
          <div className="lg:w-72 lg:shrink-0 space-y-4">
            <div className={CARD}>
              <p className={TITULO}>Detalles del ítem</p>
              <div>
                <label className={LBL}>Descripción del ítem</label>
                <textarea autoFocus rows={4} value={descripcion} onChange={(e) => setDescripcion(e.target.value.toUpperCase())}
                  placeholder="Ej. SUJETADOR DE TOPE" className={`${INP} uppercase resize-none`} />
              </div>
            </div>

            <div className={CARD}>
              <p className={TITULO}>Resumen</p>
              <ul className="space-y-1">
                {calc.materiales.map((m, i) => (
                  <li key={i} className="flex items-baseline gap-2 text-xs text-gray-600">
                    <span className="flex-1 truncate">{i + 1}. {m.material || "Material"}{Number(m.cantidad) > 1 ? ` × ${Number(m.cantidad)}` : ""}</span>
                    <span className="tabular-nums">{simbolo} {miles(totales.materiales[i].total, 2)}</span>
                  </li>
                ))}
              </ul>
              {pideTC && (
                <div className="bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 space-y-1.5">
                  <p className="text-xs text-amber-700">
                    Hay costos en {SIMBOLO[moneda === "USD" ? "PEN" : "USD"]} y la cotización está en {simbolo}: se convierten con este tipo de cambio.
                  </p>
                  <input type="number" min="0" step="any" value={calc.tipoCambio}
                    onChange={(e) => setCalc((c) => ({ ...c, tipoCambio: e.target.value }))}
                    aria-label="Tipo de cambio" className="w-full border border-amber-300 rounded-lg px-2 py-1 text-sm text-right bg-white focus:outline-none focus:ring-2 focus:ring-amber-300" />
                </div>
              )}
              <div className="space-y-2 pt-2 border-t border-gray-100">
                <Linea label={calc.materiales.length > 1 ? `Suma de los ${calc.materiales.length} materiales` : "Costo total"}
                  valor={`${simbolo} ${miles(totales.costo, 2)}`} />
                <div className="flex items-center gap-2">
                  <span className="text-sm text-gray-600">Utilidad</span>
                  <select value={calc.utilidad} aria-label="Porcentaje de utilidad"
                    onChange={(e) => setCalc((c) => ({ ...c, utilidad: Number(e.target.value) }))}
                    className="border border-gray-200 rounded-lg px-1.5 py-1 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-sky-300">
                    {!UTILIDADES.includes(Number(calc.utilidad)) && <option value={calc.utilidad}>{Number(calc.utilidad)} %</option>}
                    {UTILIDADES.map((u) => <option key={u} value={u}>{u} %</option>)}
                  </select>
                  <span className="flex-1 text-right text-sm text-gray-700 tabular-nums">{simbolo} {miles(totales.utilidad, 2)}</span>
                </div>
              </div>
              <div className="pt-2 border-t border-gray-200">
                <p className="text-xs font-semibold text-gray-700">Precio unitario calculado</p>
                <p className="text-2xl font-bold text-gray-900 tabular-nums">{simbolo} {miles(totales.precio, 2)}</p>
              </div>
            </div>
          </div>

          <div className={`${CARD} lg:flex-1 lg:min-w-0`}>
            <div className="flex flex-wrap items-center gap-2">
              <p className={`${TITULO} mr-1`}>Materiales del ítem</p>
              {calc.materiales.map((m, i) => (
                <button type="button" key={i} onClick={() => setActivo(i)}
                  title={materialValido(m) ? "" : "Material incompleto"}
                  className={`px-2.5 py-1 rounded-lg text-xs border transition ${i === activo ? "bg-sky-600 border-sky-600 text-white" : "bg-white border-gray-200 text-gray-600 hover:bg-gray-50"}`}>
                  {i + 1}. {m.material || "Material"}
                  {!materialValido(m) && <span className={i === activo ? "text-sky-100" : "text-red-400"}> •</span>}
                </button>
              ))}
              <button type="button" onClick={agregarMaterial}
                className="px-2.5 py-1 rounded-lg text-xs border border-dashed border-sky-300 text-sky-700 hover:bg-sky-50 transition">
                + Agregar material
              </button>
              {calc.materiales.length > 1 && (
                <button type="button" onClick={quitarMaterial} className="ml-auto text-xs text-gray-400 hover:text-red-500 transition">
                  Quitar material {activo + 1}
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-end gap-3">
              <div>
                <span className={LBL}>Volumen (medidas en mm)</span>
                <div className="inline-flex rounded-lg border border-gray-200 overflow-hidden">
                  {[["bloque", "Cuadrado"], ["redondo", "Redondo"], ["tubo", "Tubo / perforado"]].map(([valor, texto]) => (
                    <button type="button" key={valor} onClick={() => cambiarMaterial({ forma: valor })}
                      className={`px-3 py-1.5 text-sm transition ${mat.forma === valor ? "bg-sky-600 text-white" : "bg-white text-gray-600 hover:bg-gray-50"}`}>
                      {texto}
                    </button>
                  ))}
                </div>
              </div>
              <div className="w-24 ml-auto">
                <label className={LBL}>Cantidad</label>
                <input type="number" min="1" step="1" name="cantidad" value={mat.cantidad} onChange={handleChange}
                  aria-label="Cantidad del material"
                  className={`${INP} text-right ${cantidad > 0 ? "" : "border-red-400 ring-1 ring-red-300"}`} />
              </div>
            </div>
            <div>
              <div className="grid grid-cols-3 gap-3">
                {mat.forma === "tubo" ? (
                  <>
                    {medida("diametro", "Diámetro mayor")}
                    {medida("diametroInterior", "Diámetro menor")}
                    {medida("altura", "Longitud")}
                  </>
                ) : mat.forma === "redondo" ? (
                  <>
                    {medida("diametro", "Diámetro")}
                    {medida("altura", "Altura")}
                  </>
                ) : (
                  <>
                    {medida("largo", "Largo")}
                    {medida("ancho", "Ancho")}
                    {medida("altura", "Altura")}
                  </>
                )}
              </div>
              {huecoInvalido && (
                <p className="text-xs text-red-500 mt-1">El diámetro menor debe ser más pequeño que el diámetro mayor.</p>
              )}
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <label className={LBL}>Densidad (ρ)</label>
                <select value={DENSIDADES.some((d) => d.nombre === mat.densidadNombre) ? mat.densidadNombre : ""}
                  onChange={elegirDensidad} className={INP}>
                  <option value="">— Elegir de la tabla —</option>
                  {DENSIDADES.map((d) => <option key={d.nombre} value={d.nombre}>{d.nombre} — {d.valor}</option>)}
                </select>
              </div>
              {medida("densidad", "g/cm³")}
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <label className={LBL}>Costo de material (Cm)</label>
                <select value={MATERIALES.some((m) => m.nombre === mat.material) ? mat.material : ""}
                  onChange={elegirMaterial} className={INP}>
                  <option value="">— Elegir de la tabla —</option>
                  {MATERIALES.map((m) => (
                    <option key={m.nombre} value={m.nombre}>{m.nombre} — {SIMBOLO[m.moneda]} {m.costo}/kg</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={LBL}>Costo por kg</label>
                <div className="flex gap-1">
                  <select name="monedaCosto" value={mat.monedaCosto} onChange={handleChange}
                    className="border border-gray-200 rounded-lg px-1 text-sm focus:outline-none focus:ring-2 focus:ring-sky-300">
                    <option value="PEN">S/</option>
                    <option value="USD">US$</option>
                  </select>
                  <input type="number" min="0" step="any" name="costoKg" value={mat.costoKg} onChange={handleChange}
                    className={`${INP} text-right`} />
                </div>
              </div>
            </div>

            <div className="space-y-1.5 pt-1">
              <Fila label="Volumen">
                <input disabled aria-label="Volumen" value={`${miles(volumenMm3(mat) / 1000, 2)} cm³`} className={INP_RO} />
              </Fila>
              <Fila label="Peso">
                <input disabled aria-label="Peso" value={`${miles(pesoKg(mat), 3)} kg`} className={INP_RO} />
              </Fila>
              <Fila label={`Costo del material${porCantidad}`}>
                <input disabled aria-label="Costo del material" value={`${simbolo} ${miles(costos.material, 2)}`} className={INP_RO} />
              </Fila>
              <Fila label={(
                <button type="button" onClick={() => setVerTratamientos((v) => !v)} aria-expanded={verTratamientos}
                  className="inline-flex items-center gap-1 text-sky-700 hover:text-sky-900 transition">
                  Tratamiento térmico{porCantidad}
                  <span className="text-gray-400">({mat.tratamientos.length > 0 ? `${mat.tratamientos.length} elegido${mat.tratamientos.length !== 1 ? "s" : ""}` : "opcional"})</span>
                  <svg className={`w-3.5 h-3.5 shrink-0 transition-transform ${verTratamientos ? "rotate-180" : ""}`}
                    viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="m9 18 6-6-6-6" />
                  </svg>
                </button>
              )}>
                <input disabled aria-label="Tratamiento térmico" value={`${simbolo} ${miles(costos.tratamientos, 2)}`} className={INP_RO} />
              </Fila>
              {monto("horasHombre", "Horas hombre")}
              <Fila label={(
                <button type="button" onClick={() => setMaquinasAbierto(true)}
                  className="border border-sky-200 text-sky-700 text-xs px-3 py-1.5 rounded-lg hover:bg-sky-50 transition font-medium">
                  {mat.maquinas.length > 0 ? `Editar horas máquina (${mat.maquinas.length})` : "Agregar horas máquina"}
                </button>
              )}>
                <input disabled aria-label="Horas máquina" value={`${simbolo} ${miles(costos.horasMaquina, 2)}`} className={INP_RO} />
              </Fila>
              <Fila label={(
                <button type="button" onClick={() => setDesarrolloAbierto(true)}
                  className="border border-sky-200 text-sky-700 text-xs px-3 py-1.5 rounded-lg hover:bg-sky-50 transition font-medium">
                  {mat.desarrollo.length > 0 ? `Editar costos por desarrollo (${mat.desarrollo.length})` : "Agregar costos por desarrollo"}
                </button>
              )}>
                <input disabled aria-label="Costos por desarrollo" value={`${simbolo} ${miles(costos.desarrollo, 2)}`} className={INP_RO} />
              </Fila>
              <div className="flex items-center gap-3 pt-2 border-t border-gray-100">
                <span className="flex-1 text-sm font-medium text-gray-700">Total del material {activo + 1}</span>
                <span className="text-sm font-bold text-gray-900 tabular-nums">{simbolo} {miles(costos.total, 2)}</span>
              </div>
            </div>
          </div>

          {verTratamientos && (
            <div className={`${CARD} lg:w-80 lg:shrink-0`}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className={TITULO}>Tratamiento térmico — material {activo + 1}</p>
                  <p className="text-[11px] text-gray-400 mt-0.5">Cada uno suma peso × tarifa por kilo al costo de este material.</p>
                </div>
                <button type="button" onClick={() => setVerTratamientos(false)} aria-label="Ocultar tratamientos"
                  className="text-gray-400 hover:text-gray-700 leading-none shrink-0">✕</button>
              </div>
              <div className="space-y-1">
                {filasTratamiento.map((t) => {
                  const elegido = tratamientoElegido(t.nombre);
                  return (
                    <div key={t.nombre} className="flex items-center gap-2">
                      <label className="flex-1 min-w-0 flex items-center gap-2 text-xs text-gray-700 cursor-pointer">
                        <input type="checkbox" checked={!!elegido} onChange={() => alternarTratamiento(t)}
                          className="w-4 h-4 shrink-0 rounded border-gray-300 text-sky-600 focus:ring-sky-400" />
                        <span className="truncate" title={t.nombre}>{t.nombre}</span>
                      </label>
                      <span className="text-[11px] text-gray-400 w-10 text-right shrink-0">{SIMBOLO[t.moneda]}/kg</span>
                      <input type="number" min="0" step="any" disabled={!elegido} aria-label={`Tarifa por kilo de ${t.nombre}`}
                        value={elegido ? elegido.costoKg : t.costo}
                        onChange={(e) => cambiarTarifa(t.nombre, e.target.value)}
                        className="w-16 shrink-0 border border-gray-200 rounded-lg px-2 py-0.5 text-xs text-right focus:outline-none focus:ring-2 focus:ring-sky-300 disabled:bg-gray-50 disabled:text-gray-400" />
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="px-6 py-3 border-t border-gray-100 flex items-center justify-end gap-3 shrink-0">
          <p className="flex-1 text-xs text-gray-400">Se guarda como borrador en el ítem: el precio de la fila no cambia hasta que elijas «usar precio».</p>
          <button type="button" onClick={onClose}
            className="border border-gray-300 text-gray-700 px-4 py-2 rounded-lg text-sm hover:bg-gray-50 transition">
            Cancelar
          </button>
          <button type="button" onClick={aceptar} disabled={!valido}
            title={valido ? "" : "Completa en cada material la cantidad, las medidas, la densidad y el costo por kilo y, si hay costos en otra moneda, el tipo de cambio"}
            className="bg-sky-600 text-white px-4 py-2 rounded-lg text-sm hover:bg-sky-700 transition font-medium disabled:opacity-50 whitespace-nowrap">
            Guardar cálculo
          </button>
        </div>
      </div>

      {maquinasAbierto && (
        <ModalMaquinas
          elegidas={mat.maquinas}
          moneda={moneda}
          tipoCambio={calc.tipoCambio}
          onAceptar={(maquinas) => { cambiarMaterial({ maquinas, horasMaquina: "" }); setMaquinasAbierto(false); }}
          onClose={() => setMaquinasAbierto(false)}
        />
      )}

      {desarrolloAbierto && (
        <ModalDesarrollo
          filas={mat.desarrollo}
          moneda={moneda}
          onAceptar={(desarrollo) => { cambiarMaterial({ desarrollo }); setDesarrolloAbierto(false); }}
          onClose={() => setDesarrolloAbierto(false)}
        />
      )}
    </div>
  );
}
