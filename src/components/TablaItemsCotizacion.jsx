import { useState } from "react";
import { comprimirFoto } from "../utils/comprimirFoto";
import SelectorCatalogoServicios from "./SelectorCatalogoServicios";
import CalculadoraPrecio from "./CalculadoraPrecio";
import { precioDeCalculo } from "../utils/calculoPrecio";
import ConfirmacionAccion from "./ConfirmacionAccion";
import TablaScroll from "./TablaScroll";
import ImagenProtegida from "./ImagenProtegida";
import { CeldaOCItem, BotonGenerarOC } from "./detalleShared";
import { uploadAuth } from "../utils/fetchAuth";
import {
  calcSubtotal, montoDescuentoItem, itemVacioServicio, UNIDADES, itemConOC,
  descripcionInvalida, cantidadInvalida, precioInvalido, itemInvalido,
} from "../utils/cotizacionItems";

const INP = "border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sky-300 w-full transition";

// Tabla de Ítems de una Cotización — usada tanto en el modal de detalle
// (DetalleCotizacion.jsx) como en el de creación standalone
// (ModalNuevaCotizacion.jsx). Misma tabla para tipo "venta" y "servicio":
// descripción editable + sub-ítems anidados + catálogo de servicios, y
// (opcionalmente) selección múltiple para "Generar OT".
export default function TablaItemsCotizacion({
  items, onItemsChange,
  tipo, puedeEditar, disabled, intentoGuardar, totalesMostrados, descuentoGlobal = 0,
  seleccionables = false, seleccionados = new Set(), onToggleSeleccion, onGenerarOT, generando = false, onVerOT, onQuitarOT,
  seleccionablesOC = false, seleccionadosOC = new Set(), onToggleSeleccionOC, onGenerarOC, generandoOC = false, onVerOC,
  puedeVerPrecios = true, esTomado = () => false, infoPartida = () => null, sinAgregar = false, moneda = "PEN",
}) {
  const [catalogoOpen, setCatalogoOpen] = useState(false);
  const [errorImagen, setErrorImagen] = useState("");
  const [catalogoTarget, setCatalogoTarget] = useState(null); // null = "+ Agregar ítem de plantilla" (fusiona/crea fila); _key = agregar descripción a esa fila puntual
  const [confirmandoQuitarOT, setConfirmandoQuitarOT] = useState(null);
  const [calculadora, setCalculadora] = useState(null); // { key }: null = fila nueva; _key = recalcula esa fila

  // `puedeEditar` es el permiso de rol (admin/asistente); `disabled` es un
  // bloqueo por estado del documento (anulado) que aplica incluso a quien
  // sí tiene el rol. Los campos/acciones de cada fila deben respetar ambos.
  const editable = puedeEditar && !disabled;
  const puedeAgregar = editable && !sinAgregar;
  // Ítem de una partida facturada o en emisión: descripción, cantidad, precio y unidad fijos (P9).
  const editableItem = (item) => editable && !esTomado(item);

  const handleItem = (key, campo, valor) =>
    onItemsChange(items.map(i => (i._key === key ? { ...i, [campo]: valor } : i)));

  const eliminarItem = (key) => onItemsChange(items.filter(i => i._key !== key));

  // Una sola imagen por ítem (confirmado con el usuario) — aplica sin
  // importar el tipo, formato único de Intales. El backend solo recibe un
  // multipart `imagen`; la URL resultante vive en `item.imagenes[0]`.
  const subirImagenItem = async (key, files) => {
    const archivo = files?.[0];
    if (!archivo) return;
    const fd = new FormData();
    fd.append("imagen", await comprimirFoto(archivo));
    setErrorImagen("");
    const res = await uploadAuth("/cotizaciones/subir-imagen", fd).catch(() => null);
    if (!res?.ok) {
      setErrorImagen((res && (await res.json().catch(() => ({}))).mensaje) || "No se pudo subir la imagen.");
      return;
    }
    const { url } = await res.json();
    handleItem(key, "imagenes", [url]);
  };

  const eliminarImagenItem = (key) => handleItem(key, "imagenes", []);

  const agregarSubItem = (key) =>
    onItemsChange(items.map(i =>
      i._key === key
        ? { ...i, subItems: [...(i.subItems || []), { _subKey: Date.now() + Math.random(), texto: "" }] }
        : i
    ));

  const eliminarSubItem = (key, subKey) =>
    onItemsChange(items.map(i =>
      i._key === key
        ? { ...i, subItems: i.subItems.filter(s => s._subKey !== subKey) }
        : i
    ));

  const handleSubItem = (key, subKey, valor) =>
    onItemsChange(items.map(i =>
      i._key === key
        ? { ...i, subItems: i.subItems.map(s => (s._subKey === subKey ? { ...s, texto: valor } : s)) }
        : i
    ));

  // Si hay una fila puntual como destino (catalogoTarget), el ítem elegido se
  // agrega como descripción de esa fila sin importar su grupo. Si no, se
  // fusiona con la última fila cuando comparte grupo padre, o crea fila nueva.
  const agregarDesdeCatalogo = (grupo, texto) => agregarTextosDesdeCatalogo(grupo, [texto]);

  // Click en el título del grupo (no en un ítem puntual): carga la fila con
  // TODOS los sub-ítems del grupo de una vez, en vez de tener que clickear
  // uno por uno. Misma lógica de fusión/fila nueva/fila destino que un ítem
  // individual — "+ agregar sub ítem" sigue disponible después para sumar
  // más manualmente.
  const agregarGrupoCompleto = (grupo, textos) => agregarTextosDesdeCatalogo(grupo, textos);

  const agregarTextosDesdeCatalogo = (grupo, textos) => {
    const nuevosSubItems = textos.map((texto) => ({ _subKey: Date.now() + Math.random(), texto }));
    if (catalogoTarget) {
      onItemsChange(items.map(it =>
        it._key === catalogoTarget
          ? { ...it, subItems: [...(it.subItems || []), ...nuevosSubItems] }
          : it
      ));
      return;
    }
    const ultimo = items[items.length - 1];
    if (ultimo && ultimo.descripcion === grupo) {
      onItemsChange(items.map((it, i) => (
        i === items.length - 1
          ? { ...it, subItems: [...(it.subItems || []), ...nuevosSubItems] }
          : it
      )));
      return;
    }
    onItemsChange([...items, { ...itemVacioServicio(), descripcion: grupo, subItems: nuevosSubItems }]);
  };

  const abrirCatalogo = (targetKey = null) => {
    setCatalogoTarget(targetKey);
    setCatalogoOpen(true);
  };

  const cerrarCatalogo = () => {
    setCatalogoOpen(false);
    setCatalogoTarget(null);
  };

  // El unitario calculado es el del lote entre su cantidad: se copian los dos para que el total cuadre.
  const usarPrecioCalculado = (item) => onItemsChange(items.map(i => (i._key === item._key
    ? { ...i, precio: precioDeCalculo(item.calculo, moneda), cantidad: item.calculo.cantidad || i.cantidad }
    : i)));
  const calculoAplicado = (item) => precioDeCalculo(item.calculo, moneda) === Number(item.precio)
    && (!item.calculo.cantidad || item.calculo.cantidad === Number(item.cantidad));

  const agregarItemManual = () => onItemsChange([...items, itemVacioServicio()]);

  // El cálculo queda como borrador en el ítem: su precio no cambia hasta «usar precio».
  const aplicarCalculo = ({ descripcion, calculo }) => {
    onItemsChange(calculadora.key == null
      ? [...items, { ...itemVacioServicio(), descripcion, cantidad: calculo.cantidad, calculo }]
      : items.map(i => (i._key === calculadora.key ? { ...i, descripcion, calculo } : i)));
    setCalculadora(null);
  };

  // El tfoot (Subtotal/IGV/Total) solo se renderiza cuando puedeVerPrecios es
  // true (ver más abajo), así que aquí siempre hay 3 columnas de precio
  // (Precio unitario, Dsct, Precio total) + las 6 columnas fijas (Item,
  // Código, Descripción, Unidad, Cantidad, Días entrega) + OT si aplica. La
  // columna "Quitar" (puedeEditar) NO se suma acá: tiene su propia celda
  // vacía en cada fila del tfoot, así que colsIzquierda debe quedar fijo
  // para que la celda de valor caiga siempre bajo "Precio total".
  const colsIzquierda = 8 + (seleccionables ? 1 : 0) + (seleccionablesOC ? 1 : 0);

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
      {errorImagen && <p className="px-6 pt-3 text-xs text-red-500">{errorImagen}</p>}
      <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
        <div className="flex items-center gap-2">
          <span className="w-1.5 h-5 rounded-full bg-sky-500" />
          <h2 className="text-sm font-bold text-gray-700 uppercase tracking-wide">
            {tipo === "servicio" ? "Ítems / Servicios" : "Ítems"}
          </h2>
        </div>
        <div className="flex items-center gap-2">
          {seleccionablesOC && <BotonGenerarOC cantidad={seleccionadosOC.size} onClick={onGenerarOC} disabled={generandoOC} />}
          {seleccionables && seleccionados.size > 0 && (
            <button type="button" onClick={onGenerarOT} disabled={generando}
              className="bg-emerald-600 text-white text-sm px-4 py-2 rounded-lg hover:bg-emerald-700 disabled:opacity-60 transition font-medium">
              {generando ? "Generando…" : `Generar OT de ${seleccionados.size} ítem${seleccionados.size !== 1 ? "s" : ""}`}
            </button>
          )}
          {puedeAgregar && (
            <button type="button" onClick={agregarItemManual}
              className="border border-sky-200 text-sky-700 text-sm px-4 py-2 rounded-lg hover:bg-sky-50 transition font-medium">
              + Agregar ítem manual
            </button>
          )}
          {puedeAgregar && puedeVerPrecios && (
            <button type="button" onClick={() => setCalculadora({ key: null })}
              className="border border-sky-200 text-sky-700 text-sm px-4 py-2 rounded-lg hover:bg-sky-50 transition font-medium">
              + Calcular precio
            </button>
          )}
          {puedeAgregar && tipo === "servicio" && (
            <button type="button" onClick={() => abrirCatalogo()}
              className="bg-sky-600 text-white text-sm px-4 py-2 rounded-lg hover:bg-sky-700 transition font-medium">
              + Agregar ítem de plantilla
            </button>
          )}
        </div>
      </div>

      {intentoGuardar && items.some(itemInvalido) && (
        <p className="px-6 pt-3 text-xs text-red-500">
          Hay ítems con campos obligatorios sin completar (descripción, cantidad o precio). Corrígelos antes de guardar — resaltados en rojo.
        </p>
      )}

      <TablaScroll className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-gray-500 text-xs uppercase">
            <tr>
              {seleccionables && <th className="px-3 py-3 w-12 text-center">OT</th>}
              {seleccionablesOC && <th className="px-3 py-3 w-12 text-center">OC</th>}
              <th className="px-3 py-3 text-center w-12">Item</th>
              <th className="px-3 py-3 text-left w-px">Código</th>
              <th className="px-3 py-3 text-left">Descripción *</th>
              <th className="px-3 py-3 text-center w-24">Unidad</th>
              <th className="px-3 py-3 text-center w-24">Cantidad *</th>
              <th className="px-3 py-3 text-center w-24">Días entrega</th>
              {puedeVerPrecios && <th className="px-3 py-3 text-right w-32">Precio unitario *</th>}
              {puedeVerPrecios && <th className="px-3 py-3 text-right w-24">Dsct</th>}
              {puedeVerPrecios && <th className="px-3 py-3 text-right w-32">Precio total</th>}
              {puedeEditar && <th className="px-3 py-3 w-10"><span className="sr-only">Quitar</span></th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {items.length === 0 ? (
              <tr>
                <td colSpan={6 + (seleccionables ? 1 : 0) + (seleccionablesOC ? 1 : 0) + (puedeVerPrecios ? 3 : 0) + (puedeEditar ? 1 : 0)} className="px-4 py-8 text-center text-gray-400">
                  Sin ítems agregados{puedeAgregar
                    ? (tipo === "servicio"
                      ? " — usa “+ Agregar ítem manual” para escribir uno o “+ Agregar ítem de plantilla” para elegir del catálogo de servicios."
                      : " — usa “+ Agregar ítem manual” para escribir uno.")
                    : "."}
                </td>
              </tr>
            ) : (
              items.map((item, idx) => (
                <tr key={item._key} className="align-top">
                  {seleccionables && (
                    <td className="px-3 py-3 text-center">
                      {item.otGenerada ? (
                        <div className="flex items-center justify-center gap-1">
                          <button type="button" onClick={() => onVerOT?.(item.otGenerada)}
                            className="text-[11px] font-mono font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-2 py-0.5 hover:bg-emerald-100 transition whitespace-nowrap">
                            {item.otGenerada.numeroOT || item.otGenerada.codigo}
                          </button>
                          {editable && onQuitarOT && (
                            <button type="button" title="Quitar OT (no se anula, queda sin cotización)"
                              onClick={() => setConfirmandoQuitarOT(idx)}
                              className="text-gray-300 hover:text-red-500 text-sm leading-none transition">
                              ✕
                            </button>
                          )}
                        </div>
                      ) : (
                        <input type="checkbox" checked={seleccionados.has(idx)}
                          onChange={() => onToggleSeleccion?.(idx)} disabled={generando}
                          className="w-4 h-4 rounded border-gray-300 text-sky-600 focus:ring-sky-400" />
                      )}
                    </td>
                  )}
                  {seleccionablesOC && (
                    <CeldaOCItem item={item} idx={idx} seleccionados={seleccionadosOC} info={infoPartida(item)}
                      onToggle={onToggleSeleccionOC} onVerOC={onVerOC} deshabilitado={generandoOC} />
                  )}
                  <td className="px-3 py-3 text-center text-gray-400">{idx + 1}</td>
                  <td className="px-3 py-3">
                    {/* Textarea de 2 filas x ~10 caracteres: un código de 20
                        dígitos se ve completo sin ensanchar la columna a costa
                        de Descripción. break-all porque un número sin guiones
                        no tiene dónde partirse. */}
                    <textarea value={item.codigo || ""} disabled={!editable} rows={2}
                      onChange={(e) => handleItem(item._key, "codigo", e.target.value.replace(/\n/g, ""))}
                      placeholder="—"
                      className={`${editable ? INP : "bg-transparent border-transparent text-sm px-2 py-1"} w-[calc(10ch+1.75rem)]! resize-none break-all leading-snug`} />
                  </td>
                  <td className="px-3 py-3">
                    {/* La clase `uppercase` de abajo solo transforma la
                        VISUAL — el valor guardado seguía con el case real
                        tipeado, y el PDF (sin esa clase CSS) lo mostraba tal
                        cual, distinto de lo que se veía en pantalla. Forzar
                        el valor a mayúsculas acá es lo que realmente lo deja
                        en mayúsculas también en el PDF. */}
                    {editableItem(item) ? (
                      <textarea value={item.descripcion} rows={4}
                        onChange={(e) => handleItem(item._key, "descripcion", e.target.value.toUpperCase())}
                        placeholder="Descripción del ítem"
                        className={`w-full resize-y font-semibold text-gray-800 text-xs uppercase tracking-wide border border-transparent rounded px-1.5 py-1 focus:outline-none focus:ring-1 focus:ring-sky-300 focus:border-sky-300 ${intentoGuardar && descripcionInvalida(item) ? "border-red-400 ring-1 ring-red-300" : ""}`} />
                    ) : (
                      <p className="font-semibold text-gray-800 text-xs uppercase tracking-wide whitespace-pre-line">
                        {item.descripcion}
                        {esTomado(item) && (
                          <span title="Ítem de una partida facturada o en emisión: su descripción, cantidad, precio y unidad no se pueden cambiar"
                            className="ml-2 text-[10px] font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-full px-1.5 py-0.5 normal-case tracking-normal">
                            {infoPartida(item)?.estado === "reservada" ? "En emisión" : "Facturado"}
                          </span>
                        )}
                      </p>
                    )}
                    {item.subItems?.length > 0 && (
                      <ul className="mt-1.5 space-y-1">
                        {item.subItems.map(sub => (
                          <li key={sub._subKey} className="flex items-start gap-1.5 text-xs text-gray-600">
                            <span className="text-sky-400 shrink-0">•</span>
                            {editable ? (
                              <>
                                <input value={sub.texto}
                                  onChange={(e) => handleSubItem(item._key, sub._subKey, e.target.value)}
                                  className="flex-1 border border-gray-200 rounded px-2 py-0.5 text-xs focus:outline-none focus:ring-1 focus:ring-sky-300" />
                                <button type="button" onClick={() => eliminarSubItem(item._key, sub._subKey)}
                                  className="text-gray-300 hover:text-red-500 shrink-0">✕</button>
                              </>
                            ) : (
                              <span className="flex-1">{sub.texto}</span>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                    {editable && (
                      <div className="mt-1.5 flex items-center gap-3">
                        <button type="button" onClick={() => agregarSubItem(item._key)}
                          className="text-xs text-gray-400 hover:text-sky-600 transition">
                          + agregar sub ítem
                        </button>
                        {tipo === "servicio" && (
                          <button type="button" onClick={() => abrirCatalogo(item._key)}
                            className="text-xs text-gray-400 hover:text-sky-600 transition">
                            + elegir del catálogo
                          </button>
                        )}
                      </div>
                    )}
                    <div className="mt-1.5">
                      {item.imagenes?.[0] ? (
                        <div className="relative inline-block">
                          <ImagenProtegida src={item.imagenes[0]} alt=""
                            className="w-16 h-16 object-cover rounded border border-gray-200" />
                          {editable && (
                            <button type="button" onClick={() => eliminarImagenItem(item._key)}
                              className="absolute -top-2 -right-2 bg-white border border-gray-200 text-red-400 hover:text-red-600 rounded-full w-5 h-5 text-xs leading-none">
                              ✕
                            </button>
                          )}
                        </div>
                      ) : editable ? (
                        <label className="text-xs text-gray-400 hover:text-sky-600 transition cursor-pointer">
                          + agregar imagen
                          <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden"
                            onChange={(e) => { subirImagenItem(item._key, e.target.files); e.target.value = ""; }} />
                        </label>
                      ) : null}
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    <select value={item.unidad || "und"} disabled={!editableItem(item)}
                      onChange={(e) => handleItem(item._key, "unidad", e.target.value)}
                      className={`w-full text-center ${editableItem(item) ? INP : "bg-transparent border-transparent text-sm px-2 py-1"}`}>
                      {UNIDADES.map((u) => <option key={u} value={u}>{u}</option>)}
                    </select>
                  </td>
                  <td className="px-3 py-3">
                    <input type="number" min="0" step="1" value={item.cantidad} disabled={!editableItem(item)}
                      onChange={(e) => handleItem(item._key, "cantidad", parseFloat(e.target.value) || 0)}
                      onWheel={(e) => e.target.blur()}
                      className={`w-full text-center ${editableItem(item) ? INP : "bg-transparent border-transparent text-sm px-2 py-1"} ${intentoGuardar && cantidadInvalida(item) ? "border-red-400 ring-1 ring-red-300" : ""}`} />
                  </td>
                  <td className="px-3 py-3">
                    <input type="number" min="0" step="1" value={item.diasEntrega ?? ""} disabled={!editable}
                      onChange={(e) => handleItem(item._key, "diasEntrega", e.target.value === "" ? "" : parseFloat(e.target.value) || 0)}
                      onWheel={(e) => e.target.blur()}
                      placeholder="Días"
                      className={`w-full text-center ${editable ? INP : "bg-transparent border-transparent text-sm px-2 py-1"}`} />
                  </td>
                  {puedeVerPrecios && (
                    <td className="px-3 py-3">
                      <input type="number" min="0" step="0.01" value={item.precio} disabled={!editableItem(item)}
                        onChange={(e) => handleItem(item._key, "precio", parseFloat(e.target.value) || 0)}
                        onWheel={(e) => e.target.blur()}
                        className={`w-full text-right ${editableItem(item) ? INP : "bg-transparent border-transparent text-sm px-2 py-1"} ${intentoGuardar && precioInvalido(item) ? "border-red-400 ring-1 ring-red-300" : ""}`} />
                      {item.calculo && (
                        <p className="mt-1 text-right text-xs text-gray-500 tabular-nums whitespace-nowrap">
                          Calculado: {precioDeCalculo(item.calculo, moneda).toFixed(2)}{item.calculo.cantidad > 1 ? ` × ${item.calculo.cantidad}` : ""}
                        </p>
                      )}
                      {editableItem(item) && (
                        <div className="mt-0.5 flex justify-end gap-2 text-xs whitespace-nowrap">
                          {item.calculo && !calculoAplicado(item) && (
                            <button type="button" onClick={() => usarPrecioCalculado(item)}
                              title="Copia el precio unitario calculado y su cantidad a la fila"
                              className="font-medium text-sky-700 hover:text-sky-900 transition">
                              usar precio
                            </button>
                          )}
                          <button type="button" onClick={() => setCalculadora({ key: item._key })}
                            className="text-gray-400 hover:text-sky-600 transition">
                            {item.calculo ? "editar cálculo" : "calcular"}
                          </button>
                        </div>
                      )}
                    </td>
                  )}
                  {puedeVerPrecios && (
                    <td className="px-3 py-3 text-right font-medium text-gray-700 tabular-nums">
                      {montoDescuentoItem(item, descuentoGlobal).toFixed(2)}
                    </td>
                  )}
                  {puedeVerPrecios && (
                    <td className="px-3 py-3 text-right font-medium text-gray-700 tabular-nums">
                      {calcSubtotal(item, descuentoGlobal).toFixed(2)}
                    </td>
                  )}
                  {puedeEditar && (
                    <td className="px-3 py-3 text-center">
                      {editable && (esTomado(item) ? (
                        <span title="Ítem facturado o en emisión: no se puede quitar" className="text-gray-300 cursor-not-allowed">🔒</span>
                      ) : item.otGenerada || itemConOC(item) ? (
                        <span title="Tiene OT u OC generada: desvincúlala (o anula la OC) antes de quitar el ítem"
                          className="text-gray-300 cursor-not-allowed">🔒</span>
                      ) : (
                        <button type="button" onClick={() => eliminarItem(item._key)} aria-label="Quitar ítem"
                          className="text-red-400 hover:text-red-600">✕</button>
                      ))}
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
          {items.length > 0 && puedeVerPrecios && (
            <tfoot className="border-t-2 border-gray-200 bg-gray-50">
              <tr>
                <td colSpan={colsIzquierda} className="px-4 py-2 text-right text-xs text-gray-500">Subtotal</td>
                <td className="px-3 py-2 text-right font-medium tabular-nums">{totalesMostrados.subtotal.toFixed(2)}</td>
                {puedeEditar && <td />}
              </tr>
              <tr>
                <td colSpan={colsIzquierda} className="px-4 py-2 text-right text-xs text-gray-500">{totalesMostrados.afectoIgv === false ? "IGV (no afecto)" : "IGV 18%"}</td>
                <td className="px-3 py-2 text-right font-medium tabular-nums">{totalesMostrados.igv.toFixed(2)}</td>
                {puedeEditar && <td />}
              </tr>
              <tr>
                <td colSpan={colsIzquierda} className="px-4 py-2 text-right text-sm font-semibold text-gray-800">Total</td>
                <td className="px-3 py-2 text-right font-bold text-gray-900 text-base tabular-nums">{totalesMostrados.total.toFixed(2)}</td>
                {puedeEditar && <td />}
              </tr>
            </tfoot>
          )}
        </table>
      </TablaScroll>

      {catalogoOpen && (
        <SelectorCatalogoServicios
          onSeleccionar={agregarDesdeCatalogo}
          onSeleccionarGrupo={agregarGrupoCompleto}
          onClose={cerrarCatalogo}
        />
      )}

      {calculadora && (
        <CalculadoraPrecio
          inicial={items.find(i => i._key === calculadora.key)}
          moneda={moneda}
          onAceptar={aplicarCalculo}
          onClose={() => setCalculadora(null)}
        />
      )}

      {confirmandoQuitarOT != null && (
        <ConfirmacionAccion
          mensaje="¿Quitar el vínculo con esta OT? La OT no se anula, solo queda sin cotización asociada."
          onCancelar={() => setConfirmandoQuitarOT(null)}
          onConfirmar={() => { onQuitarOT(confirmandoQuitarOT); setConfirmandoQuitarOT(null); }}
          textoConfirmar="Quitar vínculo"
        />
      )}
    </div>
  );
}
