// Nombre de archivo de un PDF exportado: termina con la razón social del destinatario
// (cliente o proveedor). El punto final de "S.A.C." se quita para no dejar "S.A.C..pdf".
export function nombrePdf(base, razonSocial) {
  const limpiar = (s) => String(s || "").replace(/[\\/:*?"<>|]/g, "-").replace(/\s+/g, " ").trim();
  const destinatario = limpiar(razonSocial).replace(/[.\s]+$/, "");
  return `${limpiar(base)}${destinatario ? ` - ${destinatario}` : ""}.pdf`;
}
