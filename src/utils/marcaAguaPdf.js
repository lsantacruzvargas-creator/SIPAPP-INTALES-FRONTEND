// Comprobante RECHAZADO por SUNAT: no tiene validez, y el PDF lo dice con «RECHAZADA» en rojo y negrita, en diagonal,
// debajo del contenido de cada página (también las que agrega autoTable).
export function marcarRechazado(doc) {
  const pintar = () => {
    const ancho = doc.internal.pageSize.getWidth();
    const alto = doc.internal.pageSize.getHeight();
    // La página puede abrirse a mitad del contenido: se devuelve la fuente y el color con que se venía escribiendo.
    const { fontName, fontStyle } = doc.getFont();
    const tamano = doc.getFontSize();
    const color = doc.getTextColor();
    doc.saveGraphicsState();
    doc.setGState(new doc.GState({ opacity: 0.2 }));
    doc.setFont("helvetica", "bold");
    doc.setFontSize(96);
    doc.setTextColor(220, 38, 38);
    // jsPDF rota alrededor del inicio del texto: se corre medio ancho a lo largo de la diagonal para centrarlo.
    const angulo = 45;
    const rad = (angulo * Math.PI) / 180;
    const mitad = doc.getTextWidth("RECHAZADA") / 2;
    doc.text("RECHAZADA", ancho / 2 - mitad * Math.cos(rad), alto / 2 + mitad * Math.sin(rad), { angle: angulo });
    doc.restoreGraphicsState();
    doc.setFont(fontName, fontStyle);
    doc.setFontSize(tamano);
    doc.setTextColor(color);
  };
  pintar();
  doc.internal.events.subscribe("addPage", pintar);
}
