import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { fetchAuth } from "./fetchAuth";
import { formatearFecha } from "./fecha";
import { cargarImagen, formatoImagen, DIRECCION_EMISOR } from "./cotizacionPdf";
import { money } from "./compras";
import { nombrePdf } from "./nombrePdf";

const NAVY = [0, 0, 40];
const M = 12;
const ALTO_LOGO = 25;
const ANCHO_MARCA_AGUA = 120;

export const ESTILO_TABLA = {
  margin: { left: M, right: M },
  headStyles: { fillColor: NAVY, textColor: 255, fontSize: 8.5 },
  styles: { fontSize: 8.5, cellPadding: 1.8 },
};

// Logo, lema y dirección como en la factura (facturaPdf.js), con su marca de agua,
// + RUC (sin razón social); caja con título, número y fecha a la derecha. Se llama
// recién creado el doc: la marca de agua tiene que quedar debajo de todo.
// Devuelve la primera `y` libre.
export async function encabezado(doc, titulo, codigo, fecha) {
  const emisorRes = await fetchAuth("/cotizaciones/emisor");
  const emisor = emisorRes.ok ? await emisorRes.json() : { ruc: "" };
  const logo = await cargarImagen("/assets/logos/intales_logo.jpeg");
  const PAGE_W = doc.internal.pageSize.getWidth();
  const PAGE_H = doc.internal.pageSize.getHeight();

  if (logo) {
    const marcaAgua = () => {
      const w = ANCHO_MARCA_AGUA;
      const h = w * (logo.naturalHeight / logo.naturalWidth);
      doc.saveGraphicsState();
      doc.setGState(new doc.GState({ opacity: 0.08 }));
      doc.addImage(logo, formatoImagen(logo), (PAGE_W - w) / 2, (PAGE_H - h) / 2, w, h);
      doc.restoreGraphicsState();
    };
    marcaAgua();
    doc.internal.events.subscribe("addPage", marcaAgua);
  }

  let xCentro = M + 37;
  let yTexto = M + 10;
  if (logo) {
    const logoW = ALTO_LOGO * (logo.naturalWidth / logo.naturalHeight);
    doc.addImage(logo, formatoImagen(logo), M + 20, M, logoW, ALTO_LOGO);
    xCentro = M + 20 + logoW / 2;
    yTexto = M + ALTO_LOGO + 4;
  }
  // Ancho simétrico al centro del logo para que el texto centrado no se salga del margen izquierdo.
  const anchoTexto = 2 * (xCentro - M);
  doc.setTextColor(0, 0, 0);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(6);
  doc.text("Especialistas en Metalmecánica", xCentro, yTexto, { align: "center" });
  doc.setFont("helvetica", "normal");
  const direccion = doc.splitTextToSize(DIRECCION_EMISOR, anchoTexto);
  doc.text(direccion, xCentro, yTexto + 3.5, { align: "center" });
  yTexto += 3.5 + direccion.length * 3 + 1.5;
  doc.setFontSize(8);
  doc.text(`RUC ${emisor.ruc || "—"}`, xCentro, yTexto, { align: "center" });

  const cajaW = 72;
  const cajaX = PAGE_W - M - cajaW;
  doc.setDrawColor(...NAVY);
  doc.setLineWidth(0.4);
  doc.rect(cajaX, M, cajaW, 22);
  doc.setTextColor(...NAVY);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text(titulo, cajaX + cajaW / 2, M + 7, { align: "center" });
  doc.setFontSize(12);
  doc.text(`N° ${codigo}`, cajaX + cajaW / 2, M + 13.5, { align: "center" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(0, 0, 0);
  doc.text(`Fecha: ${formatearFecha(fecha)}`, cajaX + cajaW / 2, M + 19, { align: "center" });

  return Math.max(yTexto, M + 22) + 6;
}

export function bloqueDatos(doc, y, filas) {
  autoTable(doc, {
    startY: y,
    margin: { left: M, right: M },
    theme: "plain",
    body: filas,
    styles: { fontSize: 9, cellPadding: 1.2 },
    columnStyles: { 0: { fontStyle: "bold", cellWidth: 34 } },
  });
  return doc.lastAutoTable.finalY + 4;
}

export async function exportarSolicitudCotizacionPdf(licitacion, proveedor) {
  const doc = new jsPDF({ compress: true });
  const empresa = proveedor.empresa || {};
  let y = await encabezado(doc, "SOLICITUD DE COTIZACIÓN", licitacion.codigo, proveedor.fechaEnvio || licitacion.createdAt);
  y = bloqueDatos(doc, y, [
    ["Proveedor", empresa.razonSocial || proveedor.razonSocial || "—"],
    ["RUC", empresa.ruc || proveedor.ruc || "—"],
    ["Dirección", empresa.direccion || "—"],
  ]);
  autoTable(doc, {
    ...ESTILO_TABLA,
    startY: y,
    head: [["#", "SC", "Descripción", "Tipo de artículo", "Und.", "Cantidad"]],
    body: licitacion.items.map((it, i) => [i + 1, it.scCodigo, it.descripcion, it.tipoArticulo?.nombre || "—", it.unidad, it.cantidad]),
    columnStyles: { 0: { cellWidth: 8, halign: "center" }, 1: { cellWidth: 22 }, 4: { cellWidth: 16, halign: "center" }, 5: { cellWidth: 18, halign: "right" } },
  });
  y = doc.lastAutoTable.finalY + 8;
  doc.setFontSize(9);
  const ancho = doc.internal.pageSize.getWidth() - M * 2;
  doc.text(doc.splitTextToSize("Favor de cotizar precios unitarios sin IGV indicando moneda, plazo de entrega y forma de pago.", ancho), M, y);
  doc.save(nombrePdf(`${licitacion.codigo}_${empresa.ruc || proveedor.ruc || "proveedor"}`, empresa.razonSocial || proveedor.razonSocial));
}

export async function exportarOrdenCompraProveedorPdf(ocp) {
  const doc = new jsPDF({ compress: true });
  const PAGE_W = doc.internal.pageSize.getWidth();
  const m = (v) => money(v, ocp.moneda);
  let y = await encabezado(doc, "ORDEN DE COMPRA", ocp.codigo, ocp.fecha);
  y = bloqueDatos(doc, y, [
    ["Proveedor", ocp.proveedorRazonSocial || "—"],
    ["RUC", ocp.proveedorRuc || "—"],
    ["Dirección", ocp.proveedorDireccion || "—"],
    ["Forma de pago", ocp.formaPago || "—"],
    ["Lugar de entrega", ocp.lugarEntrega || "—"],
    ["Fecha de entrega", ocp.fechaEntrega ? formatearFecha(ocp.fechaEntrega) : "—"],
    ["Moneda", ocp.moneda === "USD" ? "Dólares (US$)" : "Soles (S/)"],
  ]);
  const conIgv = ocp.afectoIgv && ocp.preciosConIgv;
  autoTable(doc, {
    ...ESTILO_TABLA,
    startY: y,
    // Los precios van como los cotizó el proveedor: con IGV si la OC se emitió así.
    head: [["#", "Descripción", "Und.", "Cant.", conIgv ? "P. unit. con IGV" : "P. unit.", conIgv ? "Importe con IGV" : "Subtotal"]],
    body: ocp.items.map((it, i) => [i + 1, it.descripcion, it.unidad, it.cantidad,
      m(conIgv ? it.precioCotizado : it.precioUnitario), m(conIgv ? Math.round(it.cantidad * it.precioCotizado * 100) / 100 : it.subtotal)]),
    columnStyles: {
      0: { cellWidth: 8, halign: "center" }, 2: { cellWidth: 16, halign: "center" }, 3: { cellWidth: 16, halign: "right" },
      4: { cellWidth: 28, halign: "right" }, 5: { cellWidth: 30, halign: "right" },
    },
  });
  autoTable(doc, {
    startY: doc.lastAutoTable.finalY + 2,
    margin: { left: PAGE_W - M - 74, right: M },
    theme: "plain",
    body: [["Subtotal", m(ocp.subtotal)], [ocp.afectoIgv ? "IGV 18%" : "No afecto a IGV", m(ocp.igv)], ["TOTAL", m(ocp.total)]],
    styles: { fontSize: 9, cellPadding: 1.2 },
    columnStyles: { 0: { fontStyle: "bold" }, 1: { halign: "right" } },
    didParseCell: (d) => { if (d.row.index === 2) d.cell.styles.fontStyle = "bold"; },
  });
  y = doc.lastAutoTable.finalY + 6;
  if (ocp.observaciones) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.text("Observaciones:", M, y);
    doc.setFont("helvetica", "normal");
    doc.text(doc.splitTextToSize(ocp.observaciones, PAGE_W - M * 2), M, y + 5);
  }
  doc.save(nombrePdf(ocp.codigo, ocp.proveedorRazonSocial));
}
