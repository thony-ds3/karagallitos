/**
 * reportes.js — Consultas de reporte y gestiones (resumen, semanas, por día,
 * por producto, cancelaciones, anuladas). Solo ventas entregadas y NO
 * anuladas cuentan en los totales. Los combos cuentan como 1 plato + 1
 * refresco en unidades vendidas.
 */

function mesLabel(anio, mes) {
  const nombres = [
    'ene', 'feb', 'mar', 'abr', 'may', 'jun',
    'jul', 'ago', 'sep', 'oct', 'nov', 'dic',
  ];
  return `${nombres[mes - 1]} ${anio}`;
}

/** Semanas del mes: 1-7, 8-14, 15-21, 22-28, 29-fin. */
function semanasDelMes(anio, mes) {
  const dias = new Date(anio, mes, 0).getDate();
  const ranges = [
    [1, 7],
    [8, 14],
    [15, 21],
    [22, 28],
  ];
  const out = [];
  for (const [inicio, fin] of ranges) {
    if (inicio <= dias) {
      const realFin = Math.min(fin, dias);
      out.push({
        inicio: `${anio}-${String(mes).padStart(2, '0')}-${String(inicio).padStart(2, '0')}`,
        fin: `${anio}-${String(mes).padStart(2, '0')}-${String(realFin).padStart(2, '0')}`,
        etiqueta: `${inicio}-${realFin} ${mesLabel(anio, mes)}`,
      });
    }
  }
  if (dias >= 29) {
    out.push({
      inicio: `${anio}-${String(mes).padStart(2, '0')}-29`,
      fin: `${anio}-${String(mes).padStart(2, '0')}-${String(dias).padStart(2, '0')}`,
      etiqueta: `29-${dias} ${mesLabel(anio, mes)}`,
    });
  }
  return out;
}

function mesesEnRango(desde, hasta) {
  const out = [];
  let anio = Number(desde.slice(0, 4));
  let mes = Number(desde.slice(5, 7));
  const anioFin = Number(hasta.slice(0, 4));
  const mesFin = Number(hasta.slice(5, 7));
  while (anio < anioFin || (anio === anioFin && mes <= mesFin)) {
    out.push({ anio, mes, etiqueta: mesLabel(anio, mes) });
    mes += 1;
    if (mes > 12) {
      mes = 1;
      anio += 1;
    }
  }
  return out;
}

/**
 * Resumen de gestiones para el rango [desde, hasta].
 * dbw: wrapper tipo better-sqlite3 (prepare/get/all).
 */
function resumen(dbw, desde, hasta) {
  if (!desde || !hasta || !/^\d{4}-\d{2}-\d{2}$/.test(desde) || !/^\d{4}-\d{2}-\d{2}$/.test(hasta)) {
    throw new Error('Fechas inválidas (formato YYYY-MM-DD)');
  }
  if (desde > hasta) throw new Error('La fecha inicial no puede ser mayor que la final');

  // Ventas entregadas y no anuladas del rango
  const ventas = dbw.all(
    `SELECT v.*, u.usuario AS cajero FROM ventas v
     JOIN usuarios u ON u.id = v.usuario_id
     WHERE v.fecha BETWEEN ? AND ? AND v.anulada = 0
     ORDER BY v.fecha, v.hora`,
    desde,
    hasta
  );

  // Cancelaciones del rango
  const cancelados = dbw.all(
    `SELECT p.*, u.usuario AS cajero FROM pedidos p
     JOIN usuarios u ON u.id = p.usuario_id
     WHERE p.estado = 'cancelado' AND p.fecha BETWEEN ? AND ?
     ORDER BY p.fecha, p.hora`,
    desde,
    hasta
  );

  // Pedido entregado / cancelado con devolución (para cancelaciones)
  // Unidades por producto (combo = 1 plato + 1 refresco)
  const lineItems = dbw.all(
    `SELECT vi.producto_id, vi.nombre, vi.cantidad, vi.precio_cents, vi.combo,
            p.categoria, v.fecha
     FROM venta_items vi
     JOIN ventas v ON v.id = vi.venta_id
     LEFT JOIN productos p ON p.id = vi.producto_id
     WHERE v.fecha BETWEEN ? AND ? AND v.anulada = 0
     ORDER BY v.fecha, v.hora`,
    desde,
    hasta
  );

  const productos = new Map(); // productoId -> {nombre, categoria, cantidad, importeCents}
  let refrescoCombo = 0;
  let totalUnidades = 0;
  let totalIngresadoCents = 0;

  for (const li of lineItems) {
    const prod =
      productos.get(li.producto_id) ||
      { productoId: li.producto_id, nombre: li.nombre, categoria: li.categoria || '—', cantidad: 0, importeCents: 0 };
    prod.cantidad += li.cantidad;
    prod.importeCents += li.precio_cents * li.cantidad;
    productos.set(li.producto_id, prod);
    if (li.combo === 1) {
      refrescoCombo += li.cantidad; // combo cuenta como 1 plato + 1 refresco
    }
    totalUnidades += li.cantidad + (li.combo === 1 ? li.cantidad : 0);
    totalIngresadoCents += li.precio_cents * li.cantidad;
  }

  if (refrescoCombo > 0) {
    productos.set(null, {
      productoId: null,
      nombre: 'Refresco (combo)',
      categoria: 'Refrescos',
      cantidad: refrescoCombo,
      importeCents: 0,
    });
  }

  const porProducto = Array.from(productos.values()).sort((a, b) => b.importeCents - a.importeCents);
  for (const p of porProducto) {
    p.pct = totalIngresadoCents > 0 ? (p.importeCents / totalIngresadoCents) * 100 : 0;
  }

  // Por día
  const porDiaMap = new Map();
  for (const v of ventas) {
    const d = porDiaMap.get(v.fecha) || { fecha: v.fecha, ventasCents: 0, devueltoCents: 0, netoCents: 0, tickets: 0, unidades: 0 };
    d.ventasCents += v.total_cents;
    d.tickets += 1;
    d.unidades += 1;
    porDiaMap.set(v.fecha, d);
  }
  for (const c of cancelados) {
    const d = porDiaMap.get(c.fecha) || { fecha: c.fecha, ventasCents: 0, devueltoCents: 0, netoCents: 0, tickets: 0, unidades: 0 };
    d.devueltoCents += c.devuelto_cents;
    porDiaMap.set(c.fecha, d);
  }
  const porDia = Array.from(porDiaMap.values())
    .map((d) => ({ ...d, netoCents: d.ventasCents - d.devueltoCents }))
    .sort((a, b) => a.fecha.localeCompare(b.fecha));

  // Detalle por mes
  const porMes = mesesEnRango(desde, hasta).map(({ anio, mes, etiqueta }) => {
    const inicio = `${anio}-${String(mes).padStart(2, '0')}-01`;
    const fin = `${anio}-${String(mes).padStart(2, '0')}-${String(new Date(anio, mes, 0).getDate()).padStart(2, '0')}`;
    const v = ventas.filter((x) => x.fecha >= inicio && x.fecha <= fin);
    const c = cancelados.filter((x) => x.fecha >= inicio && x.fecha <= fin);
    const ingresado = v.reduce((s, x) => s + x.total_cents, 0);
    const devuelto = c.reduce((s, x) => s + x.devuelto_cents, 0);
    return {
      etiqueta,
      tickets: v.length,
      ingresadoCents: ingresado,
      devueltoCents: devuelto,
      netoCents: ingresado - devuelto,
      cancelados: c.length,
    };
  });

  // Semanas: buckets 1-7 / 8-14 / 15-21 / 22-28 / 29-fin por cada mes del rango
  const semanas = [];
  for (const { anio, mes, etiqueta } of mesesEnRango(desde, hasta)) {
    for (const semana of semanasDelMes(anio, mes)) {
      const v = ventas.filter((x) => x.fecha >= semana.inicio && x.fecha <= semana.fin);
      const c = cancelados.filter((x) => x.fecha >= semana.inicio && x.fecha <= semana.fin);
      semanas.push({
        etiqueta: `${semana.etiqueta} · ${mesLabel(anio, mes)}`,
        desde: semana.inicio,
        hasta: semana.fin,
        tickets: v.length,
        ingresadoCents: v.reduce((s, x) => s + x.total_cents, 0),
        devueltoCents: c.reduce((s, x) => s + x.devuelto_cents, 0),
      });
    }
  }

  const totalDevueltoCents = cancelados.reduce((s, x) => s + x.devuelto_cents, 0);
  const detalleVentas = dbw.all(
    `SELECT vi.*, v.ticket, v.fecha, v.hora, v.pago, u.usuario AS cajero
     FROM venta_items vi
     JOIN ventas v ON v.id = vi.venta_id
     JOIN usuarios u ON u.id = v.usuario_id
     WHERE v.fecha BETWEEN ? AND ? AND v.anulada = 0
     ORDER BY v.fecha, v.hora, vi.id`,
    desde,
    hasta
  );

  const anuladas = dbw.all(
    `SELECT v.ticket, v.fecha, v.hora, v.pago, v.total_cents, u.usuario AS cajero,
            v.anulada_por, v.anulada_en
     FROM ventas v JOIN usuarios u ON u.id = v.usuario_id
     WHERE v.anulada = 1 AND v.fecha BETWEEN ? AND ?
     ORDER BY v.fecha, v.hora`,
    desde,
    hasta
  );

  return {
    desde,
    hasta,
    indicadores: {
      tickets: ventas.length,
      ingresadoCents: totalIngresadoCents,
      devueltoCents: totalDevueltoCents,
      netoCents: totalIngresadoCents - totalDevueltoCents,
      unidades: totalUnidades,
      cancelados: cancelados.length,
      anuladas: anuladas.length,
    },
    porMes,
    porDia,
    porProducto,
    semanas,
    detalleVentas,
    cancelaciones: cancelados.map((c) => ({
      numero: c.numero,
      fecha: c.fecha,
      hora: c.hora,
      pago: c.pago,
      pagadoCents: c.total_cents,
      devueltoCents: c.devuelto_cents,
      retenidoCents: c.total_cents - c.devuelto_cents,
      motivo: c.motivo,
      cajero: c.cajero,
    })),
    anuladas: anuladas.map((a) => ({
      ticket: a.ticket,
      fecha: a.fecha,
      hora: a.hora,
      pago: a.pago,
      totalCents: a.total_cents,
      cajero: a.cajero,
      anuladaPor: a.anulada_por,
      anuladaEn: a.anulada_en,
    })),
  };
}

module.exports = { resumen, semanasDelMes, mesesEnRango, mesLabel };
