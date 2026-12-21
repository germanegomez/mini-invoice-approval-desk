const fieldNames = new Map(Object.entries({
  "Precio unitario": "Unit price", Cantidad: "Quantity", Subtotal: "Subtotal", Descripción: "Description",
  "Desglose de IVA": "VAT breakdown", "Importe total": "Invoice total", "Otros tributos": "Other taxes",
  "Razón social del emisor": "Issuer name", "CUIT del emisor": "Issuer tax ID", "CUIT del receptor": "Recipient tax ID",
  "Fecha de emisión": "Issue date", "Número del comprobante": "Invoice number", "Punto de venta": "Point of sale",
  Moneda: "Currency", CAE: "CAE", "Revisión del comprobante": "Document review",
}));

export function fieldName(label: string | null) {
  const [name, line] = (label ?? "").split(" · renglón ");
  const field = fieldNames.get(name) ?? "Invoice field";
  return line && /^\d+$/.test(line) ? `${field} (line ${line})` : field;
}

const valueLabels: Record<string, string> = {
  razon_social_emisor: "Issuer name", nombre_comercial_emisor: "Issuer trade name",
  importe_total: "Invoice total", subtotal: "Subtotal", punto_de_venta: "Point of sale",
  comp_nro: "Invoice number", fecha_emision: "Issue date", moneda: "Currency", cae: "CAE",
  cuit_emisor: "Issuer tax ID", cuit_receptor: "Recipient tax ID", fecha_vencimiento_pago: "Due date",
  tipo_factura: "Invoice type", tipo_comprobante: "Document type", tipo_cambio: "Exchange rate",
  descripcion: "Description", codigo: "Item code", cantidad: "Quantity", precio_unitario: "Unit price",
  fecha_inicio_actividades: "Business start date", periodo_desde: "Period start", periodo_hasta: "Period end",
  importe_otros_tributos: "Other taxes", subtotales_iva: "VAT breakdown",
};

export function reviewValueKey(path: string) {
  const item = /^\/items\/(\d+)\/(\w+)$/.exec(path);
  if (item) return `Renglón ${Number(item[1]) + 1} · ${item[2]}`;
  if (/^\/subtotales_iva(?:\/|$)/.test(path)) return "subtotales_iva";
  const aliases: Record<string, string> = {
    "/emisor/cuit": "cuit_emisor", "/receptor/cuit": "cuit_receptor",
    "/emisor/razon_social": "razon_social_emisor", "/emisor/nombre_comercial": "nombre_comercial_emisor",
    "/comprobante/moneda/codigo": "moneda",
  };
  return aliases[path] ?? path.split("/").at(-1) ?? path;
}

export function valueLabel(key: string) {
  const line = /^Renglón (\d+) · (.+)$/.exec(key);
  return line ? `${valueLabels[line[2]] ?? line[2]} (line ${line[1]})` : valueLabels[key] ?? key;
}
