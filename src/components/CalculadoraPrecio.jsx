import { useState, useEffect } from "react";
import { fetchAuth } from "../utils/fetchAuth";
import {
  DENSIDADES, MATERIALES, TRATAMIENTOS, volumenMm3, pesoKg, desgloseCalculo, calculoValido, calculoVacio,
  calculoParaGuardar, necesitaTipoCambio,
} from "../utils/calculoPrecio";

const INP = "border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-300 w-full transition";
const LBL = "block text-xs font-medium text-gray-500 mb-1";
const SIMBOLO = { PEN: "S/", USD: "US$" };

const miles = (n, decimales) =>
  n.toLocaleString("es-PE", { minimumFractionDigits: decimales, maximumFractionDigits: decimales });

// Calculadora del precio de un ítem por material: PV = ρ × Cm × V, más los tratamientos térmicos
// elegidos (peso × tarifa por kilo) — hoja «COTI MATERIAL» del Excel del vendedor. El precio sale en
// la moneda de la cotización. Devuelve el cálculo completo para guardarlo con el ítem y reabrirlo.
export default function CalculadoraPrecio({ inicial, moneda = "PEN", onAceptar, onClose }) {
  const [descripcion, setDescripcion] = useState(inicial?.descripcion || "");
  const [calc, setCalc] = useState(() => ({ ...calculoVacio(), ...(inicial?.calculo || {}) }));
  const [verTratamientos, setVerTratamientos] = useState(() => (inicial?.calculo?.tratamientos?.length || 0) > 0);

  useEffect(() => {
    const alPulsar = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", alPulsar);
    return () => window.removeEventListener("keydown", alPulsar);
  }, [onClose]);

  // Un cálculo guardado conserva el tipo de cambio con que se hizo; uno nuevo toma el vigente de la app.
  useEffect(() => {
    if (inicial?.calculo?.tipoCambio) return;
    fetchAuth("/tipo-cambio")
      .then((r) => (r.ok ? r.json() : null))
      .then((tc) => { if (tc?.valor) setCalc((c) => (c.tipoCambio === "" ? { ...c, tipoCambio: tc.valor } : c)); })
      .catch(() => {});
  }, [inicial]);

  const handleChange = (e) => setCalc((c) => ({ ...c, [e.target.name]: e.target.value }));

  const elegirDensidad = (e) => {
    const d = DENSIDADES.find((x) => x.nombre === e.target.value);
    setCalc((c) => ({ ...c, densidadNombre: d?.nombre || "", densidad: d ? d.valor : c.densidad }));
  };

  const elegirMaterial = (e) => {
    const m = MATERIALES.find((x) => x.nombre === e.target.value);
    setCalc((c) => (m
      ? { ...c, material: m.nombre, costoKg: m.costo, monedaCosto: m.moneda }
      : { ...c, material: "" }));
  };

  const tratamientoElegido = (nombre) => calc.tratamientos.find((t) => t.nombre === nombre);

  const alternarTratamiento = (t) => setCalc((c) => ({
    ...c,
    tratamientos: c.tratamientos.some((x) => x.nombre === t.nombre)
      ? c.tratamientos.filter((x) => x.nombre !== t.nombre)
      : [...c.tratamientos, { nombre: t.nombre, costoKg: t.costo, moneda: t.moneda }],
  }));

  const cambiarTarifa = (nombre, valor) => setCalc((c) => ({
    ...c,
    tratamientos: c.tratamientos.map((x) => (x.nombre === nombre ? { ...x, costoKg: valor } : x)),
  }));

  const valido = calculoValido(calc, moneda);
  const desglose = desgloseCalculo(calc, moneda);
  const pideTC = necesitaTipoCambio(calc, moneda);
  const huecoInvalido = calc.forma === "tubo" && Number(calc.diametro) > 0 && Number(calc.diametroInterior) >= Number(calc.diametro);
  // Un tratamiento guardado que ya no está en la tabla se sigue mostrando para poder quitarlo.
  const filasTratamiento = [
    ...TRATAMIENTOS,
    ...calc.tratamientos.filter((t) => !TRATAMIENTOS.some((x) => x.nombre === t.nombre))
      .map((t) => ({ nombre: t.nombre, costo: t.costoKg, moneda: t.moneda })),
  ];

  const aceptar = () => {
    if (!valido) return;
    onAceptar({ descripcion: descripcion.trim().toUpperCase(), precio: desglose.total, calculo: calculoParaGuardar(calc, moneda) });
  };

  const medida = (name, label) => (
    <div>
      <label className={LBL}>{label}</label>
      <input type="number" min="0" step="any" name={name} value={calc[name]} onChange={handleChange} className={`${INP} text-right`} />
    </div>
  );

  return (
    <div className="fixed inset-0 z-[80] bg-black/40 flex items-center justify-center p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`bg-white w-full ${verTratamientos ? "max-w-5xl" : "max-w-xl"} rounded-2xl shadow-2xl max-h-full overflow-y-auto`}>
        <div className="px-6 pt-5 pb-4 border-b border-gray-100 flex items-start justify-between gap-3">
          <div>
            <h4 className="font-semibold text-gray-800">Calcular precio por material</h4>
            <p className="text-xs text-gray-500 mt-0.5">Precio = densidad × volumen × costo por kilo, más el tratamiento térmico</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Cerrar"
            className="text-gray-400 hover:text-gray-700 text-xl leading-none shrink-0">✕</button>
        </div>

        {/* El panel de tratamientos abre a la derecha: el formulario conserva su ancho (36rem = max-w-xl). */}
        <div className="md:flex">
        <div className="px-6 py-4 space-y-4 md:w-[36rem] md:max-w-full md:shrink-0">
          <div>
            <label className={LBL}>Descripción del ítem</label>
            <input autoFocus value={descripcion} onChange={(e) => setDescripcion(e.target.value.toUpperCase())}
              placeholder="Ej. PLANCHA DE ACERO A36" className={`${INP} uppercase`} />
          </div>

          <div>
            <span className={LBL}>Volumen (medidas en mm)</span>
            <div className="inline-flex rounded-lg border border-gray-200 overflow-hidden mb-3">
              {[["bloque", "Cuadrado"], ["redondo", "Redondo"], ["tubo", "Tubo / perforado"]].map(([valor, texto]) => (
                <button type="button" key={valor} onClick={() => setCalc((c) => ({ ...c, forma: valor }))}
                  className={`px-4 py-1.5 text-sm transition ${calc.forma === valor ? "bg-sky-600 text-white" : "bg-white text-gray-600 hover:bg-gray-50"}`}>
                  {texto}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-3 gap-3">
              {calc.forma === "tubo" ? (
                <>
                  {medida("diametro", "Diámetro mayor")}
                  {medida("diametroInterior", "Diámetro menor")}
                  {medida("altura", "Longitud")}
                </>
              ) : calc.forma === "redondo" ? (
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
          </div>

          {huecoInvalido && (
            <p className="text-xs text-red-500 -mt-2">El diámetro menor debe ser más pequeño que el diámetro mayor.</p>
          )}

          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label className={LBL}>Densidad (ρ)</label>
              <select value={DENSIDADES.some((d) => d.nombre === calc.densidadNombre) ? calc.densidadNombre : ""}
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
              <select value={MATERIALES.some((m) => m.nombre === calc.material) ? calc.material : ""}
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
                <select name="monedaCosto" value={calc.monedaCosto} onChange={handleChange}
                  className="border border-gray-200 rounded-lg px-1 text-sm focus:outline-none focus:ring-2 focus:ring-sky-300">
                  <option value="PEN">S/</option>
                  <option value="USD">US$</option>
                </select>
                <input type="number" min="0" step="any" name="costoKg" value={calc.costoKg} onChange={handleChange}
                  className={`${INP} text-right`} />
              </div>
            </div>
          </div>

          <button type="button" onClick={() => setVerTratamientos((v) => !v)} aria-expanded={verTratamientos}
            className={`w-full flex items-center justify-between gap-3 border rounded-xl px-4 py-2.5 text-sm transition ${verTratamientos ? "border-sky-300 bg-sky-50 text-sky-800" : "border-gray-200 text-gray-700 hover:bg-gray-50"}`}>
            <span>
              Tratamiento térmico <span className="text-gray-400">(opcional{calc.tratamientos.length > 0 ? ` — ${calc.tratamientos.length} elegido${calc.tratamientos.length !== 1 ? "s" : ""}` : ""})</span>
            </span>
            <svg className={`w-4 h-4 shrink-0 transition-transform ${verTratamientos ? "rotate-180" : ""}`}
              viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="m9 18 6-6-6-6" />
            </svg>
          </button>

          {pideTC && (
            <div className="flex items-center gap-3 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              <p className="flex-1 text-xs text-amber-700">
                Hay costos en {SIMBOLO[moneda === "USD" ? "PEN" : "USD"]} y la cotización está en {SIMBOLO[moneda]}: se convierten con este tipo de cambio.
              </p>
              <input type="number" min="0" step="any" name="tipoCambio" value={calc.tipoCambio} onChange={handleChange}
                aria-label="Tipo de cambio" className="w-24 border border-amber-300 rounded-lg px-2 py-1 text-sm text-right focus:outline-none focus:ring-2 focus:ring-amber-300" />
            </div>
          )}

          <div className="bg-gray-50 rounded-xl px-4 py-3 grid grid-cols-3 gap-3 text-center">
            <div>
              <p className="text-[11px] text-gray-400">Volumen</p>
              <p className="text-sm font-medium text-gray-700 tabular-nums">{miles(volumenMm3(calc) / 1000, 2)} cm³</p>
            </div>
            <div>
              <p className="text-[11px] text-gray-400">Peso</p>
              <p className="text-sm font-medium text-gray-700 tabular-nums">{miles(pesoKg(calc), 3)} kg</p>
            </div>
            <div>
              <p className="text-[11px] text-gray-400">Precio unitario</p>
              <p className="text-lg font-bold text-gray-900 tabular-nums">{SIMBOLO[moneda]} {miles(desglose.total, 2)}</p>
            </div>
            {calc.tratamientos.length > 0 && (
              <p className="col-span-3 text-[11px] text-gray-500 tabular-nums">
                Material {SIMBOLO[moneda]} {miles(desglose.material, 2)} + tratamiento {SIMBOLO[moneda]} {miles(desglose.tratamientos, 2)}
              </p>
            )}
          </div>
        </div>

        {verTratamientos && (
          <div className="flex-1 min-w-0 px-6 py-4 border-t md:border-t-0 md:border-l border-gray-100">
            <p className="text-sm font-medium text-gray-700">Tratamiento térmico</p>
            <p className="text-[11px] text-gray-400 mt-0.5 mb-3">Cada uno suma peso × tarifa por kilo al precio.</p>
            <div className="space-y-1.5">
              {filasTratamiento.map((t) => {
                const elegido = tratamientoElegido(t.nombre);
                return (
                  <div key={t.nombre} className="flex items-center gap-2">
                    <label className="flex-1 flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
                      <input type="checkbox" checked={!!elegido} onChange={() => alternarTratamiento(t)}
                        className="w-4 h-4 rounded border-gray-300 text-sky-600 focus:ring-sky-400" />
                      {t.nombre}
                    </label>
                    <span className="text-xs text-gray-400 w-12 text-right">{SIMBOLO[t.moneda]}/kg</span>
                    <input type="number" min="0" step="any" disabled={!elegido} aria-label={`Tarifa por kilo de ${t.nombre}`}
                      value={elegido ? elegido.costoKg : t.costo}
                      onChange={(e) => cambiarTarifa(t.nombre, e.target.value)}
                      className="w-20 border border-gray-200 rounded-lg px-2 py-1 text-sm text-right focus:outline-none focus:ring-2 focus:ring-sky-300 disabled:bg-gray-50 disabled:text-gray-400" />
                  </div>
                );
              })}
            </div>
          </div>
        )}
        </div>

        <div className="px-6 py-4 border-t border-gray-100 flex justify-end gap-3">
          <button type="button" onClick={onClose}
            className="border border-gray-300 text-gray-700 px-4 py-2 rounded-lg text-sm hover:bg-gray-50 transition">
            Cancelar
          </button>
          <button type="button" onClick={aceptar} disabled={!valido}
            title={valido ? "" : "Completa las medidas, la densidad, el costo por kilo y, si hay costos en otra moneda, el tipo de cambio"}
            className="bg-sky-600 text-white px-4 py-2 rounded-lg text-sm hover:bg-sky-700 transition font-medium disabled:opacity-50">
            Aceptar
          </button>
        </div>
      </div>
    </div>
  );
}
