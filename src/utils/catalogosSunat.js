import { r2 } from "./redondeo.js";

// Espejo en frontend de Backend/src/utils/catalogos.js — solo lo necesario para selects.
// Afectación: SOLO los 4 códigos base. Los subcódigos extendidos (11-17, 21, 31-36) están
// documentados en la Guía SUNAT pero confirmados RECHAZADOS por SUNAT en demo (error 2040) —
// ver Backend/src/utils/catalogos.js y el skill sunat-cpe-ubl21.
export const AFECTACION_IGV = [
  { valor: "10", label: "10 — Gravado — Operación Onerosa (18% IGV)" },
  { valor: "20", label: "20 — Exonerado" },
  { valor: "30", label: "30 — Inafecto" },
  { valor: "40", label: "40 — Exportación" },
];

// Catálogo 03 — Unidades de medida más usadas en el giro de negocio. GLL/YRD/YDK/QQM agregadas 2026-07-13
// (visibles en el modal "Editar Bien" del Facturador SUNAT oficial, usadas en Guía de Remisión).
export const UNIDADES_MEDIDA = [
  { valor: "NIU", label: "NIU — Unidad" },
  { valor: "ZZ",  label: "ZZ — Servicio" },
  { valor: "KGM", label: "KGM — Kilogramo" },
  { valor: "MTR", label: "MTR — Metro" },
  { valor: "SET", label: "SET — Juego/Set" },
  { valor: "HUR", label: "HUR — Hora" },
  { valor: "GLL", label: "GLL — Galón (US)" },
  { valor: "YRD", label: "YRD — Yarda" },
  { valor: "YDK", label: "YDK — Yarda cuadrada" },
  { valor: "QQM", label: "QQM — Quintal" },
];

// NO es un catálogo SUNAT — es solo un selector de conveniencia en el formulario para que el
// usuario no se equivoque de unidad: un ítem "Servicio" solo puede usar ZZ (Catálogo 03); un
// ítem "Bien" usa cualquier unidad física. Lo único que SUNAT valida en el XML es el unitCode.
export const TIPO_ITEM = [
  { valor: "bien",     label: "Bien" },
  { valor: "servicio", label: "Servicio" },
];

export function unidadesPorTipoItem(tipo) {
  return tipo === "servicio"
    ? UNIDADES_MEDIDA.filter((u) => u.valor === "ZZ")
    : UNIDADES_MEDIDA.filter((u) => u.valor !== "ZZ");
}

export const TIPO_DOC_RECEPTOR = [
  { valor: "6", label: "6 — RUC" },
  { valor: "1", label: "1 — DNI" },
  { valor: "4", label: "4 — Carné de Extranjería" },
  { valor: "7", label: "7 — Pasaporte" },
  // Boleta de hasta S/ 700 sin identificar al cliente: tipo y número "-" (aceptado por SUNAT). No "0" (no domiciliado
  // sin RUC), que el RVIE no acepta para una boleta menor a S/ 700.
  { valor: "-", label: "Clientes varios (boletas hasta S/ 700)" },
];

// Factura de exportación (catálogo 51), las mismas que acepta el backend (utils/exportacionCpe.js).
export const OPERACIONES_EXPORTACION = [
  { valor: "0200", label: "Exportación de bienes", tipoItem: "bien" },
  { valor: "0201", label: "Exportación de servicios – prestados íntegramente en el país", tipoItem: "servicio" },
  { valor: "0208", label: "Exportación de servicios – prestados parcialmente en el extranjero", tipoItem: "servicio" },
];
// Cliente no domiciliado (sin RUC), catálogo 06 — como en el SEE-SOL de SUNAT.
export const TIPO_DOC_NO_DOMICILIADO = [
  { valor: "0", label: "0 — Doc. tributario no domiciliado sin RUC" },
  { valor: "B", label: "B — Doc. identidad país de residencia (no domiciliado)" },
  { valor: "7", label: "7 — Pasaporte" },
];
export const docExtranjeroValido = (numDoc) => /^[A-Za-z0-9-]{1,15}$/.test((numDoc || "").trim());

export const ESTADO_COMPROBANTE = [
  { valor: "PENDIENTE", label: "Pendiente", cls: "bg-gray-100 text-gray-500" },
  { valor: "EN_PROCESO", label: "En proceso", cls: "bg-amber-50 text-amber-700" },
  { valor: "ACEPTADO",  label: "Aceptado",  cls: "bg-green-100 text-green-700" },
  { valor: "RECHAZADO", label: "Rechazado", cls: "bg-red-100 text-red-700" },
  { valor: "ANULADO",   label: "Anulado",   cls: "bg-amber-100 text-amber-700" },
  { valor: "ERROR",     label: "Error",     cls: "bg-rose-100 text-rose-700" },
];

export function estadoComprobanteClase(v) {
  return ESTADO_COMPROBANTE.find((e) => e.valor === v)?.cls ?? "bg-gray-100 text-gray-500";
}

export const TIPO_DOC_CPE = [
  { valor: "01", label: "01 — Factura" },
  { valor: "03", label: "03 — Boleta" },
  { valor: "07", label: "07 — Nota de Crédito" },
  { valor: "08", label: "08 — Nota de Débito" },
];

// Catálogo 09 — Tipo de nota de crédito.
export const MOTIVO_NC = [
  { valor: "01", label: "01 — Anulación de la operación" },
  { valor: "02", label: "02 — Anulación por error en el RUC" },
  { valor: "03", label: "03 — Corrección por error en la descripción" },
  { valor: "04", label: "04 — Descuento global" },
  { valor: "05", label: "05 — Descuento por ítem" },
  { valor: "06", label: "06 — Devolución total" },
  { valor: "07", label: "07 — Devolución por ítem" },
  { valor: "08", label: "08 — Bonificación" },
  { valor: "09", label: "09 — Disminución en el valor" },
  { valor: "10", label: "10 — Otros conceptos" },
  { valor: "11", label: "11 — Ajustes de operaciones de exportación" },
  { valor: "12", label: "12 — Ajustes afectos al IVAP" },
];

// Catálogo 10 — Tipo de nota de débito.
export const MOTIVO_ND = [
  { valor: "01", label: "01 — Intereses por mora" },
  { valor: "02", label: "02 — Aumento en el valor" },
  { valor: "03", label: "03 — Penalidades/otros conceptos" },
  { valor: "11", label: "11 — Ajustes de operaciones de exportación" },
  { valor: "12", label: "12 — Ajustes afectos al IVAP" },
];

export function itemVacioComprobante() {
  return {
    _key: Date.now() + Math.random(),
    descripcion: "",
    cantidad: 1,
    unidad: "NIU",
    valorUnitario: "",
    precioUnitario: "",
    afectacion: "10",
    descuentoPorcentaje: 0,
  };
}

// valorUnitario (sin IGV, el precio que siempre se cotiza/ofrece) → precioUnitario
// (con IGV), solo para afectación gravada (18%). Exonerado/Inafecto/Exportación:
// precioUnitario = valorUnitario (no hay IGV que sumar).
export function precioUnitarioDesdeValor(valorUnitario, afectacion) {
  const valor = Number(valorUnitario) || 0;
  if (afectacion !== "10") return valor;
  return r2(valor * 1.18);
}

export const TIPO_GUIA = [
  { valor: "REMITENTE",     label: "Remitente" },
  { valor: "TRANSPORTISTA", label: "Transportista" },
];

export const MODALIDAD_TRASLADO = [
  { valor: "01", label: "01 — Transporte público" },
  { valor: "02", label: "02 — Transporte privado" },
];

// Catálogo 20 — Motivo de traslado. Completo y confirmado contra el Anexo N°8 vigente de SUNAT
// (Resolución N° 000240-2024/SUNAT, verificado 2026-07-13) — 14 códigos. El código 19 se etiquetaba
// "Traslado a zona primaria" (versión 2017); el Anexo N°8 vigente lo redefine como "Traslado de
// mercancía extranjera".
export const MOTIVO_TRASLADO = [
  { valor: "01", label: "01 — Venta" },
  { valor: "02", label: "02 — Compra" },
  { valor: "03", label: "03 — Venta con entrega a terceros" },
  { valor: "04", label: "04 — Traslado entre establecimientos" },
  { valor: "05", label: "05 — Consignación" },
  { valor: "06", label: "06 — Devolución" },
  { valor: "07", label: "07 — Recojo de bienes transformados" },
  { valor: "08", label: "08 — Importación" },
  { valor: "09", label: "09 — Exportación" },
  { valor: "13", label: "13 — Otros" },
  { valor: "14", label: "14 — Venta sujeta a confirmación del comprador" },
  { valor: "17", label: "17 — Traslado de bienes para transformación" },
  { valor: "18", label: "18 — Traslado emisor itinerante" },
  { valor: "19", label: "19 — Traslado de mercancía extranjera" },
];

// Catálogo 61 — Documentos relacionados aplicables a las GRE (versión 2.0). Confirmado contra el
// mismo Anexo N°8 vigente y contra una GRE real firmada por SUNAT (2026-07-13).
export const DOCUMENTO_RELACIONADO_GRE = [
  { valor: "01", label: "01 — Factura" },
  { valor: "03", label: "03 — Boleta de Venta" },
  { valor: "04", label: "04 — Liquidación de Compra" },
  { valor: "09", label: "09 — Guía de Remisión Remitente" },
  { valor: "12", label: "12 — Ticket o cinta de máquina registradora" },
  { valor: "31", label: "31 — Guía de Remisión Transportista" },
  { valor: "48", label: "48 — Comprobante de Operaciones - Ley N° 29972" },
  { valor: "49", label: "49 — Constancia de Depósito - IVAP" },
  { valor: "50", label: "50 — Declaración Aduanera de Mercancías (DAM)" },
  { valor: "52", label: "52 — Declaración Simplificada (DS)" },
  { valor: "80", label: "80 — Constancia de Depósito - Detracción" },
  { valor: "81", label: "81 — Código de autorización emitida por el SCOP" },
  { valor: "82", label: "82 — Declaración jurada de mudanza" },
  { valor: "91", label: "91 — Manifiesto de Carga (MC)" },
];

export const UNIDAD_PESO = [
  { valor: "KGM", label: "KGM — Kilogramo" },
  { valor: "TNE", label: "TNE — Tonelada" },
];

export function itemVacioGuia() {
  return {
    _key: Date.now() + Math.random(),
    descripcion: "",
    cantidad: 1,
    unidad: "NIU",
    codigoProducto: "",
    codigoSubpartida: "",
    esBienNormalizado: false,
    tipoCodigoProductoGS1: "",
    codigoProductoGS1: "",
    codigoProductoSunat: "",
  };
}

// Validación de formato de documento de identidad según schemeID (catálogo 06):
// 6=RUC exige 11 dígitos, 1=DNI exige 8 dígitos (rechazo SUNAT si no cumplen);
// 4=Carné Ext./7=Pasaporte/0=Sin documento no tienen formato fijo, solo no vacío.
export function documentoValido(schemeID, numDoc) {
  const v = (numDoc || "").trim();
  if (schemeID === "6") return /^\d{11}$/.test(v);
  if (schemeID === "1") return /^\d{8}$/.test(v);
  if (schemeID === "-") return v === "-";
  return v.length > 0;
}

// Serie SUNAT: exactamente 4 caracteres alfanuméricos (ej. F001, B001, FC01, T001).
export function serieValida(serie) {
  return /^[A-Z0-9]{4}$/.test((serie || "").trim());
}

// Guía de remisión relacionada (cac:DespatchDocumentReference): se tipea a mano porque puede ser
// física o emitida fuera del ERP. Formato SERIE-CORRELATIVO (ej. T001-00001234, 0001-1234).
export function formatearGuiaRemision(g) {
  return g ? `${g.serie}-${String(g.correlativo).padStart(8, "0")}` : "";
}
export function parsearGuiaRemision(texto) {
  const m = /^([A-Z0-9]{4})-(\d{1,8})$/.exec((texto || "").trim().toUpperCase());
  return m && Number(m[2]) > 0 ? { serie: m[1], correlativo: Number(m[2]) } : null;
}
// Guías que cita un comprobante, ya formateadas. Los anteriores a guiasRelacionadas solo tienen guiaRelacionada.
export function guiasDelComprobante(c) {
  const guias = c?.guiasRelacionadas?.length ? c.guiasRelacionadas : [c?.guiaRelacionada];
  return guias.filter((g) => g?.serie && g.correlativo).map(formatearGuiaRemision);
}

// Ubigeo INEI: exactamente 6 dígitos (2 departamento + 2 provincia + 2 distrito).
export function ubigeoValido(ubigeo) {
  return /^\d{6}$/.test((ubigeo || "").trim());
}

// Intales registra sus CPE y GRE en mayúsculas. Va en onChangeCapture del contenedor del formulario: corre antes
// del onChange de cada campo, así todos los setState reciben ya el texto en mayúsculas sin tocar campo por campo.
// Durante una composición (tilde con tecla muerta) no se toca el valor para no romperla; al cerrarla,
// onCompositionEndCapture la pasa a mayúsculas y redispara el input para que React actualice su estado.
const esCampoDeTexto = (el) => el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && (el.type === "text" || el.type === "search"));

export function mayusculasAlEscribir(e) {
  const el = e.target;
  if (!esCampoDeTexto(el) || e.nativeEvent?.isComposing) return;
  const mayus = el.value.toUpperCase();
  if (mayus === el.value) return;
  const { selectionStart, selectionEnd } = el;
  el.value = mayus;
  el.setSelectionRange(selectionStart, selectionEnd);
}

export function mayusculasAlComponer(e) {
  const el = e.target;
  if (!esCampoDeTexto(el) || el.value === el.value.toUpperCase()) return;
  const { selectionStart, selectionEnd } = el;
  // El setter del prototipo esquiva el rastreador de valor de React; si no, React no detecta el cambio y no llama a onChange.
  const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value").set;
  setter.call(el, el.value.toUpperCase());
  el.setSelectionRange(selectionStart, selectionEnd);
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

// Placa de vehículo para GRE: SUNAT valida el nodo cac:TransportEquipment/cbc:ID
// como alfanumérico sin separadores (errorCode 2567 confirmado en producción con
// una guía rechazada por enviar solo "-" como placa) — se normaliza quitando
// guiones/espacios antes de validar y de mandar a la API.
export function normalizarPlaca(placa) {
  return (placa || "").trim().toUpperCase().replace(/[-\s]/g, "");
}
export function placaValida(placa) {
  return /^[A-Z0-9]{5,8}$/.test(normalizarPlaca(placa));
}

// Cuenta de detracciones del Banco de la Nación: 11 dígitos sin separador
// (confirmado contra una factura real emitida por SUNAT — recuadro
// "Información de la detracción" mostrando "00013180369" — y contra el
// estándar de cuentas del BN, que siempre son de 11 dígitos. Corrige un
// supuesto previo de "4 + 10 dígitos con guion" tomado de un fixture de
// Greenter que no representaba el formato real).
export function normalizarCuentaDetraccion(cuenta) {
  return (cuenta || "").replace(/\D/g, "").slice(0, 11);
}
export function cuentaDetraccionValida(cuenta) {
  return /^\d{11}$/.test(normalizarCuentaDetraccion(cuenta));
}

export const TIPO_MONEDA = [
  { valor: "PEN", label: "PEN — Soles" },
  { valor: "USD", label: "USD — Dólares" },
];

// Catálogo 54 — Bienes y servicios sujetos a detracción (espejo de Backend/src/utils/catalogos.js).
// Porcentajes confirmados contra los Anexos I-IV de la R.S. N° 183-2004/SUNAT y sus modificatorias
// (RS 246-2017, RS 082-2018, RS 152-2018, RS 071-2018, RS 130-2019), leídos completos 2026-07-12.
// 027 y 040 quedan sin verificar (se rigen por resoluciones aparte, no incluidas en esos Anexos).
export const DETRACCION_BIENES_SERVICIOS = [
  { codigo: "001", descripcion: "Azúcar y melaza de caña", porcentaje: 10 },
  { codigo: "002", descripcion: "Arroz", porcentaje: null },
  { codigo: "003", descripcion: "Alcohol etílico", porcentaje: 10 },
  { codigo: "004", descripcion: "Recursos hidrobiológicos", porcentaje: 4 },
  { codigo: "005", descripcion: "Maíz amarillo duro", porcentaje: 4 },
  { codigo: "006", descripcion: "Algodón", porcentaje: null },
  { codigo: "007", descripcion: "Caña de azúcar", porcentaje: 10 },
  { codigo: "008", descripcion: "Madera", porcentaje: 4 },
  { codigo: "009", descripcion: "Arena y piedra", porcentaje: 10 },
  { codigo: "010", descripcion: "Residuos, subproductos, desechos", porcentaje: 15 },
  { codigo: "011", descripcion: "Bienes gravados con IGV por renuncia a la exoneración", porcentaje: 10 },
  { codigo: "012", descripcion: "Intermediación laboral y tercerización", porcentaje: 12 },
  { codigo: "013", descripcion: "Animales vivos", porcentaje: null },
  { codigo: "014", descripcion: "Carnes y despojos comestibles", porcentaje: 4 },
  { codigo: "015", descripcion: "Abonos, cueros y pieles", porcentaje: null },
  { codigo: "016", descripcion: "Aceite de pescado", porcentaje: 10 },
  { codigo: "017", descripcion: "Harina, polvo y pellets de pescado", porcentaje: 4 },
  { codigo: "018", descripcion: "Embarcaciones pesqueras", porcentaje: null },
  { codigo: "019", descripcion: "Arrendamiento de bienes muebles", porcentaje: 10 },
  { codigo: "020", descripcion: "Mantenimiento y reparación de bienes muebles", porcentaje: 12 },
  { codigo: "021", descripcion: "Movimiento de carga", porcentaje: 10 },
  { codigo: "022", descripcion: "Otros servicios empresariales", porcentaje: 12 },
  { codigo: "023", descripcion: "Leche", porcentaje: 4 },
  { codigo: "024", descripcion: "Comisión mercantil", porcentaje: 10 },
  { codigo: "025", descripcion: "Fabricación de bienes por encargo", porcentaje: 10 },
  { codigo: "026", descripcion: "Servicio de transporte de personas", porcentaje: 10 },
  { codigo: "027", descripcion: "Servicio de transporte de carga", porcentaje: 4 },
  { codigo: "028", descripcion: "Transporte de pasajeros", porcentaje: null },
  { codigo: "029", descripcion: "Algodón en rama sin desmontar", porcentaje: null },
  { codigo: "030", descripcion: "Contratos de construcción", porcentaje: 4 },
  { codigo: "031", descripcion: "Oro gravado con IGV", porcentaje: 10 },
  { codigo: "032", descripcion: "Páprika y otros frutos de los géneros capsicum o pimienta", porcentaje: 10 },
  { codigo: "033", descripcion: "Espárragos", porcentaje: null },
  { codigo: "034", descripcion: "Minerales metálicos no auríferos", porcentaje: 10 },
  { codigo: "035", descripcion: "Bienes exonerados del IGV", porcentaje: 1.5 },
  { codigo: "036", descripcion: "Oro y demás minerales metálicos exonerados del IGV", porcentaje: 1.5 },
  { codigo: "037", descripcion: "Demás servicios gravados con IGV", porcentaje: 12 },
  { codigo: "039", descripcion: "Minerales no metálicos", porcentaje: 10 },
  { codigo: "040", descripcion: "Bien inmueble gravado con IGV", porcentaje: 4 },
  { codigo: "041", descripcion: "Plomo", porcentaje: 15 },
];

// Para emitir el CPE: 004, 026 y 027 van con tipo de operación 1002/1003/1004 y datos (embarcación, ruta, vehículo)
// que la factura aún no arma; el backend los rechaza. En compras sí se registran.
export const DETRACCION_VENTA_CPE = DETRACCION_BIENES_SERVICIOS.filter((b) => !["004", "026", "027"].includes(b.codigo));

// Copia exacta de Backend/src/utils/montosCpe.js (calcularLineaCpe / calcularTotalesCpe), que es lo que va escrito en
// el XML: cada valor de línea redondeado a 2 decimales y los totales como suma de esos valores ya redondeados. Si este
// cálculo se aparta en un céntimo, el monto neto pendiente con el que se arman las cuotas no cuadra con el del XML y
// SUNAT rechaza con 3319 (origen SIPAPP-HUAQUIAN a3f7548). Cambiar uno obliga a cambiar el otro.
export function calcularLineaComprobante(item) {
  const baseAntesDescuento = r2((Number(item.cantidad) || 0) * (Number(item.valorUnitario) || 0));
  const descuentoPct   = Number(item.descuentoPorcentaje) || 0;
  const montoDescuento = descuentoPct > 0 ? r2(baseAntesDescuento * descuentoPct) : 0;
  const base = r2(baseAntesDescuento - montoDescuento);
  const igv  = r2(item.afectacion === "10" ? base * (18 / 100) : 0);
  return { baseAntesDescuento, montoDescuento, base, igv, total: r2(base + igv) };
}

export function totalesComprobante(lineas, otrosCargos = 0, montoRedondeo = 0) {
  const base      = r2(lineas.reduce((s, l) => s + l.base, 0));
  const descuento = r2(lineas.reduce((s, l) => s + l.montoDescuento, 0));
  const igv       = r2(lineas.reduce((s, l) => s + l.igv, 0));
  const taxExclusive = r2(base + (Number(otrosCargos) || 0));
  const taxInclusive = r2(taxExclusive + igv);
  return {
    base, igv, descuento,
    total:      r2(base + igv),
    totalPagar: r2(taxInclusive + (Number(montoRedondeo) || 0)),
  };
}

// OC de una cotización no afecta a IGV (trabajo en el extranjero): su factura es de exportación (tipo de operación
// 0200, afectación 40) y todavía no se emite desde la app — ver EmitirComprobante.jsx y ModalCrearFactura.jsx.
export const MSG_OC_SIN_IGV =
  "Esta OC es de una cotización sin IGV (venta al exterior): su factura es de exportación. Emítela desde «Emitir " +
  "comprobante» (Crear factura de la OC) con la opción Exportación.";
