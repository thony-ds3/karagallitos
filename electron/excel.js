/**
 * excel.js — Genera el libro de gestiones con exceljs (6 hojas).
 * Estilo: título amarillo, encabezados rojos con texto blanco, filas
 * alternadas en crema, filtros, primera fila fija, formato "Bs" #,##0.00 y
 * fila TOTAL con fórmulas SUM. Las ventas anuladas no suman a ningún total.
 */
const ExcelJS = require('exceljs');

const COLORS = {
  amarillo: 'FFFFC20E',
  rojo: 'FFC8102E',
  crema: 'FFFFF8E1',
  blanco: 'FFFFFFFF',
  marron: 'FF2B1408',
};

const NUM_BS = '#,##0.00';

function estiloHeader(fila, cols) {
  for (let c = 1; c <= cols; c += 1) {
    const celda = fila.getCell(c);
    celda.font = { bold: true, color: { argb: COLORS.blanco }, size: 11 };
    celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.rojo } };
    celda.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    celda.border = {
      top: { style: 'thin', color: { argb: COLORS.marron } },
      left: { style: 'thin', color: { argb: COLORS.marron } },
      bottom: { style: 'thin', color: { argb: COLORS.marron } },
      right: { style: 'thin', color: { argb: COLORS.marron } },
    };
  }
  fila.height = 20;
}

function estiloFila(fila, cols, idx) {
  for (let c = 1; c <= cols; c += 1) {
    const celda = fila.getCell(c);
    if (idx % 2 === 1) {
      celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.crema } };
    }
    celda.font = { color: { argb: COLORS.marron }, size: 10 };
    celda.border = {
      top: { style: 'thin', color: { argb: 'FFD8C9AE' } },
      bottom: { style: 'thin', color: { argb: 'FFD8C9AE' } },
    };
  }
}

function titulo(hoja, texto, cols) {
  const fila = hoja.addRow([texto]);
  for (let c = 1; c <= cols; c += 1) {
    const celda = fila.getCell(c);
    celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.amarillo } };
    celda.font = { bold: true, color: { argb: COLORS.marron }, size: 14 };
  }
  fila.height = 24;
  return fila;
}

function formarBs(cents) {
  return Math.round(cents || 0) / 100;
}

/**
 * data: resultado de reportes.resumen(dbw, desde, hasta)
 * Retorna un Workbook listo para guardar.
 */
async function construirLibro(data) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'K\'aragallitos';
  wb.created = new Date();

  // ---------------- Hoja 1: Resumen ----------------
  const resumen = wb.addWorksheet('Resumen');
  titulo(resumen, `K'ARAGALLITOS — GESTIÓN ${data.desde} al ${data.hasta}`, 5);
  resumen.addRow([]);
  resumen.addRow(['Indicadores', '', '', '', '']);
  estiloHeader(resumen.getRow(resumen.rowCount), 5);
  const ind = data.indicadores;
  resumen.addRow(['Ventas entregadas (tickets)', ind.tickets, '', '', '']);
  resumen.addRow(['Dinero ingresado (Bs)', formarBs(ind.ingresadoCents), '', '', '']);
  resumen.addRow(['Devuelto en cancelaciones (Bs)', formarBs(ind.devueltoCents), '', '', '']);
  resumen.addRow(['Neto ingresado (Bs)', formarBs(ind.netoCents), '', '', '']);
  resumen.addRow(['Unidades vendidas', ind.unidades, '', '', '']);
  resumen.addRow(['Pedidos cancelados', ind.cancelados, '', '', '']);
  resumen.addRow(['Ventas anuladas (no suman)', ind.anuladas, '', '', '']);
  for (let r = 3; r <= resumen.rowCount; r += 1) {
    estiloFila(resumen.getRow(r), 5, r);
    const celda = resumen.getRow(r).getCell(2);
    if (typeof celda.value === 'number' && r >= 5 && r <= 6) {
      celda.numFmt = NUM_BS;
    }
  }
  resumen.addRow([]);
  resumen.addRow(['Detalle por mes', 'Tickets', 'Ingresado (Bs)', 'Devuelto (Bs)', 'Neto (Bs)']);
  const headerMes = resumen.getRow(resumen.rowCount);
  estiloHeader(headerMes, 5);
  const primeraMes = resumen.rowCount + 1;
  for (const m of data.porMes) {
    resumen.addRow([m.etiqueta, m.tickets, formarBs(m.ingresadoCents), formarBs(m.devueltoCents), formarBs(m.netoCents)]);
  }
  const filasMes = resumen.rowCount - primeraMes + 1;
  for (let r = primeraMes; r <= resumen.rowCount; r += 1) {
    estiloFila(resumen.getRow(r), 5, r);
    resumen.getRow(r).getCell(3).numFmt = NUM_BS;
    resumen.getRow(r).getCell(4).numFmt = NUM_BS;
    resumen.getRow(r).getCell(5).numFmt = NUM_BS;
  }
  resumen.addRow(['TOTAL', `=SUM(B${primeraMes}:B${resumen.rowCount})`, `=SUM(C${primeraMes}:C${resumen.rowCount})`, `=SUM(D${primeraMes}:D${resumen.rowCount})`, `=SUM(E${primeraMes}:E${resumen.rowCount})`]);
  const filaTotal = resumen.getRow(resumen.rowCount);
  for (let c = 1; c <= 5; c += 1) {
    filaTotal.getCell(c).font = { bold: true, color: { argb: COLORS.rojo } };
    filaTotal.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.crema } };
    filaTotal.getCell(c).border = {
      top: { style: 'double', color: { argb: COLORS.marron } },
      bottom: { style: 'double', color: { argb: COLORS.marron } },
    };
  }
  filaTotal.getCell(3).numFmt = NUM_BS;
  filaTotal.getCell(4).numFmt = NUM_BS;
  filaTotal.getCell(5).numFmt = NUM_BS;
  resumen.getColumn(1).width = 34;
  for (let c = 2; c <= 5; c += 1) resumen.getColumn(c).width = 16;

  // ---------------- Hoja 2: Semanas ----------------
  const semanas = wb.addWorksheet('Semanas');
  titulo(semanas, 'SEMANAS (1-7, 8-14, 15-21, 22-28, 29-fin)', 5);
  semanas.addRow(['Semana', 'Desde', 'Hasta', 'Tickets', 'Ingresado (Bs)']);
  estiloHeader(semanas.getRow(semanas.rowCount), 5);
  const primeraSemana = semanas.rowCount + 1;
  for (const s of data.semanas) {
    semanas.addRow([s.etiqueta, s.desde, s.hasta, s.tickets, formarBs(s.ingresadoCents)]);
  }
  for (let r = primeraSemana; r <= semanas.rowCount; r += 1) {
    estiloFila(semanas.getRow(r), 5, r);
    semanas.getRow(r).getCell(5).numFmt = NUM_BS;
  }
  semanas.addRow(['TOTAL', '', '', `=SUM(D${primeraSemana}:D${semanas.rowCount})`, `=SUM(E${primeraSemana}:E${semanas.rowCount})`]);
  const filaTotalSem = semanas.getRow(semanas.rowCount);
  for (let c = 1; c <= 5; c += 1) {
    filaTotalSem.getCell(c).font = { bold: true, color: { argb: COLORS.rojo } };
    filaTotalSem.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.crema } };
  }
  filaTotalSem.getCell(5).numFmt = NUM_BS;
  semanas.getColumn(1).width = 26;
  semanas.getColumn(2).width = 12;
  semanas.getColumn(3).width = 12;
  semanas.getColumn(4).width = 10;
  semanas.getColumn(5).width = 16;

  // ---------------- Hoja 3: Detalle de ventas ----------------
  const detalle = wb.addWorksheet('Detalle de ventas');
  titulo(detalle, `DETALLE DE VENTAS ENTREGADAS ${data.desde} al ${data.hasta}`, 8);
  detalle.addRow(['Ticket', 'Fecha', 'Hora', 'Cajero', 'Pago', 'Producto', 'Cant.', 'Importe (Bs)']);
  estiloHeader(detalle.getRow(detalle.rowCount), 8);
  detalle.getRow(detalle.rowCount).eachCell((cell) => {
    // marcar la fila de encabezado para el filtro
  });
  const headerDetalle = detalle.rowCount;
  const primeraDetalle = detalle.rowCount + 1;
  for (const dv of data.detalleVentas) {
    detalle.addRow([
      dv.ticket, dv.fecha, dv.hora, dv.cajero, dv.pago,
      dv.combo === 1 ? `Combo: ${dv.nombre}` : dv.nombre,
      dv.cantidad, formarBs(dv.precio_cents * dv.cantidad),
    ]);
  }
  for (let r = primeraDetalle; r <= detalle.rowCount; r += 1) {
    estiloFila(detalle.getRow(r), 8, r);
    detalle.getRow(r).getCell(8).numFmt = NUM_BS;
  }
  detalle.addRow(['TOTAL', '', '', '', '', '', '', `=SUM(H${primeraDetalle}:H${detalle.rowCount})`]);
  const filaTotalDet = detalle.getRow(detalle.rowCount);
  for (let c = 1; c <= 8; c += 1) {
    filaTotalDet.getCell(c).font = { bold: true, color: { argb: COLORS.rojo } };
    filaTotalDet.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.crema } };
  }
  filaTotalDet.getCell(8).numFmt = NUM_BS;
  detalle.autoFilter = { from: { row: headerDetalle, column: 1 }, to: { row: headerDetalle, column: 8 } };
  detalle.views = [{ state: 'frozen', ySplit: headerDetalle }];
  detalle.getColumn(1).width = 10;
  detalle.getColumn(2).width = 12;
  detalle.getColumn(3).width = 8;
  detalle.getColumn(4).width = 14;
  detalle.getColumn(5).width = 10;
  detalle.getColumn(6).width = 38;
  detalle.getColumn(7).width = 8;
  detalle.getColumn(8).width = 16;

  // ---------------- Hoja 4: Productos ----------------
  const productos = wb.addWorksheet('Productos');
  titulo(productos, 'PRODUCTOS — UNIDADES E IMPORTE (combo = 1 plato + 1 refresco)', 6);
  productos.addRow(['Producto', 'Categoría', 'Cantidad', 'Importe (Bs)', '% del total', '']);
  estiloHeader(productos.getRow(productos.rowCount), 6);
  const headerProd = productos.rowCount;
  const primeraProd = productos.rowCount + 1;
  for (const p of data.porProducto) {
    productos.addRow([p.nombre, p.categoria, p.cantidad, formarBs(p.importeCents), p.pct / 100, '']);
  }
  for (let r = primeraProd; r <= productos.rowCount; r += 1) {
    estiloFila(productos.getRow(r), 6, r);
    productos.getRow(r).getCell(4).numFmt = NUM_BS;
    productos.getRow(r).getCell(5).numFmt = '0.00%';
  }
  productos.addRow(['TOTAL', '', `=SUM(C${primeraProd}:C${productos.rowCount})`, `=SUM(D${primeraProd}:D${productos.rowCount})`, '', '']);
  const filaTotalProd = productos.getRow(productos.rowCount);
  for (let c = 1; c <= 6; c += 1) {
    filaTotalProd.getCell(c).font = { bold: true, color: { argb: COLORS.rojo } };
    filaTotalProd.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.crema } };
  }
  filaTotalProd.getCell(4).numFmt = NUM_BS;
  productos.autoFilter = { from: { row: headerProd, column: 1 }, to: { row: headerProd, column: 6 } };
  productos.views = [{ state: 'frozen', ySplit: headerProd }];
  productos.getColumn(1).width = 38;
  productos.getColumn(2).width = 14;
  productos.getColumn(3).width = 10;
  productos.getColumn(4).width = 16;
  productos.getColumn(5).width = 12;

  // ---------------- Hoja 5: Cancelaciones ----------------
  const cancelaciones = wb.addWorksheet('Cancelaciones');
  titulo(cancelaciones, 'CANCELACIONES (pedidos cancelados con devolución)', 8);
  cancelaciones.addRow(['Pedido', 'Fecha', 'Hora', 'Pago', 'Pagado (Bs)', 'Devuelto (Bs)', 'Retenido (Bs)', 'Motivo']);
  estiloHeader(cancelaciones.getRow(cancelaciones.rowCount), 8);
  const headerCanc = cancelaciones.rowCount;
  const primeraCanc = cancelaciones.rowCount + 1;
  for (const c of data.cancelaciones) {
    cancelaciones.addRow([c.numero, c.fecha, c.hora, c.pago, formarBs(c.pagadoCents), formarBs(c.devueltoCents), formarBs(c.retenidoCents), c.motivo]);
  }
  for (let r = primeraCanc; r <= cancelaciones.rowCount; r += 1) {
    estiloFila(cancelaciones.getRow(r), 8, r);
    for (const col of [5, 6, 7]) cancelaciones.getRow(r).getCell(col).numFmt = NUM_BS;
  }
  cancelaciones.addRow(['TOTAL', '', '', '', `=SUM(E${primeraCanc}:E${cancelaciones.rowCount})`, `=SUM(F${primeraCanc}:F${cancelaciones.rowCount})`, `=SUM(G${primeraCanc}:G${cancelaciones.rowCount})`, '']);
  const filaTotalCanc = cancelaciones.getRow(cancelaciones.rowCount);
  for (let c = 1; c <= 8; c += 1) {
    filaTotalCanc.getCell(c).font = { bold: true, color: { argb: COLORS.rojo } };
    filaTotalCanc.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.crema } };
  }
  for (const col of [5, 6, 7]) filaTotalCanc.getCell(col).numFmt = NUM_BS;
  cancelaciones.autoFilter = { from: { row: headerCanc, column: 1 }, to: { row: headerCanc, column: 8 } };
  cancelaciones.views = [{ state: 'frozen', ySplit: headerCanc }];
  cancelaciones.getColumn(1).width = 10;
  cancelaciones.getColumn(2).width = 12;
  cancelaciones.getColumn(3).width = 8;
  cancelaciones.getColumn(4).width = 10;
  cancelaciones.getColumn(5).width = 14;
  cancelaciones.getColumn(6).width = 14;
  cancelaciones.getColumn(7).width = 14;
  cancelaciones.getColumn(8).width = 40;

  // ---------------- Hoja 6: Anuladas ----------------
  const anuladas = wb.addWorksheet('Anuladas');
  titulo(anuladas, 'VENTAS ANULADAS (no suman a ningún total)', 7);
  anuladas.addRow(['Ticket', 'Fecha', 'Hora', 'Cajero', 'Pago', 'Total (Bs)', 'Anulada por']);
  estiloHeader(anuladas.getRow(anuladas.rowCount), 7);
  const headerAnu = anuladas.rowCount;
  const primeraAnu = anuladas.rowCount + 1;
  for (const a of data.anuladas) {
    anuladas.addRow([a.ticket, a.fecha, a.hora, a.cajero, a.pago, formarBs(a.totalCents), a.anuladaPor]);
  }
  for (let r = primeraAnu; r <= anuladas.rowCount; r += 1) {
    estiloFila(anuladas.getRow(r), 7, r);
    anuladas.getRow(r).getCell(6).numFmt = NUM_BS;
  }
  anuladas.autoFilter = { from: { row: headerAnu, column: 1 }, to: { row: headerAnu, column: 7 } };
  anuladas.views = [{ state: 'frozen', ySplit: headerAnu }];
  anuladas.getColumn(1).width = 10;
  anuladas.getColumn(2).width = 12;
  anuladas.getColumn(3).width = 8;
  anuladas.getColumn(4).width = 14;
  anuladas.getColumn(5).width = 10;
  anuladas.getColumn(6).width = 14;
  anuladas.getColumn(7).width = 20;

  return wb;
}

async function bufferLibro(data) {
  const wb = await construirLibro(data);
  return wb.xlsx.writeBuffer();
}

module.exports = { construirLibro, bufferLibro, COLORS, NUM_BS };
