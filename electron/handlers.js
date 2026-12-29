const { ipcMain, dialog, BrowserWindow, app } = require('electron');
const bcrypt = require('bcryptjs');
const ExcelJS = require('exceljs');
const path = require('path');
const { getDb } = require('./db');
const { abrirCocina } = require('./windows');
const licencia = require('./licencia');

// Sesión por ventana: cada ventana (caja, cocina) tiene su propio estado.
// La cocina no usa un usuario: se autoriza al abrirla y solo puede consultar
// pedidos pendientes y marcarlos como listos.
const sesiones = new Map(); // webContents.id -> { id, usuario, rol, debeCambiar }
const cocinaIds = new Set(); // webContents.id de la ventana de cocina autorizada

const idVentana = (e) => e?.sender?.id;
const esCocina = (e) => cocinaIds.has(idVentana(e));
const sesionDe = (e) => sesiones.get(idVentana(e)) || null;

const bs = (c) => (c / 100).toFixed(2);
const requireLogin = (e) => {
  const s = sesionDe(e);
  if (!s) throw new Error('Sesión no iniciada');
  if (s.debeCambiar) throw new Error('Debes cambiar tu contraseña primero');
  return s;
};
const requireAdmin = (e) => { const s = requireLogin(e); if (s.rol !== 'admin') throw new Error('Solo el administrador'); return s; };
// La cocina autorizada no necesita usuario; una ventana de caja sí.
const requireCocina = (e) => { if (!esCocina(e)) requireLogin(e); };

// Monto en Bs: solo dígitos y un separador decimal (. o ,), máximo 2 decimales. Devuelve centavos o null.
const parseMonto = (v) => {
  const t = String(v ?? '').trim().replace(',', '.');
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(parseFloat(t) * 100);
};
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const pad = (n) => String(n).padStart(2, '0');
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtFecha = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseFecha = (s) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.getFullYear() === Number(m[1]) && d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[3]) ? d : null;
};
const fechaValida = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && !!parseFecha(s);
const sumarDias = (s, n) => { const d = parseFecha(s); d.setDate(d.getDate() + n); return fmtFecha(d); };

// Rangos del reporte comparativo: período actual y el anterior equivalente.
function rangoComparativo(periodo, fechaRef) {
  const ref = parseFecha(fechaRef) || parseFecha(ahora().fecha);
  let ini, fin, pIni, pFin, etiqueta, etiquetaAnterior;
  if (periodo === 'semana') {
    const off = (ref.getDay() + 6) % 7; // lunes = 0
    ini = new Date(ref); ini.setDate(ref.getDate() - off);
    fin = new Date(ini); fin.setDate(ini.getDate() + 6);
    pIni = new Date(ini); pIni.setDate(ini.getDate() - 7);
    pFin = new Date(ini); pFin.setDate(ini.getDate() - 1);
    etiqueta = `${fmtFecha(ini)} al ${fmtFecha(fin)}`;
    etiquetaAnterior = `${fmtFecha(pIni)} al ${fmtFecha(pFin)}`;
  } else if (periodo === 'mes') {
    ini = new Date(ref.getFullYear(), ref.getMonth(), 1);
    fin = new Date(ref.getFullYear(), ref.getMonth() + 1, 0);
    pIni = new Date(ref.getFullYear(), ref.getMonth() - 1, 1);
    pFin = new Date(ref.getFullYear(), ref.getMonth(), 0);
    etiqueta = `${MESES[ini.getMonth()]} ${ini.getFullYear()}`;
    etiquetaAnterior = `${MESES[pIni.getMonth()]} ${pIni.getFullYear()}`;
  } else {
    ini = new Date(ref.getFullYear(), 0, 1);
    fin = new Date(ref.getFullYear(), 11, 31);
    pIni = new Date(ref.getFullYear() - 1, 0, 1);
    pFin = new Date(ref.getFullYear() - 1, 11, 31);
    etiqueta = `${ref.getFullYear()}`;
    etiquetaAnterior = `${ref.getFullYear() - 1}`;
  }
  return { desde: fmtFecha(ini), hasta: fmtFecha(fin), pDesde: fmtFecha(pIni), pHasta: fmtFecha(pFin), etiqueta, etiquetaAnterior };
}

const ahora = () => {
  const s = new Date().toLocaleString('sv-SE'); // "2026-10-09 19:43:26"
  return { fecha: s.slice(0, 10), hora: s.slice(11, 16), ts: s.slice(0, 16) };
};
// Avisa a todas las ventanas (caja y cocina) que los pedidos cambiaron
const avisar = () => BrowserWindow.getAllWindows().forEach((w) => { try { w.webContents.send('pedidos:cambio'); } catch (_) { /* ventana cerrándose */ } });

const SEL_PEDIDO = `
  SELECT p.id, p.numero, p.fecha, p.hora, p.pago, p.total_cents, p.estado, p.listo, p.devuelto_cents, p.motivo,
         p.entregado_en, p.cancelado_en, u.usuario,
         (SELECT group_concat(cantidad || ' x ' || nombre, ', ') FROM pedido_items WHERE pedido_id=p.id) AS detalle
  FROM pedidos p JOIN usuarios u ON u.id=p.usuario_id`;

// ---------- Impresión (ticket del cliente y comanda de cocina, 80 mm) ----------
function configNegocio(db) {
  const get = (clave) => {
    try { return (db.prepare('SELECT valor FROM config WHERE clave=?').get(clave)?.valor || '').trim(); } catch (_) { return ''; }
  };
  return { direccion: get('direccion') || '[DIRECCIÓN]', telefono: get('telefono') || '[TELÉFONO]' };
}

function nombreItem(it) {
  const n = String(it.nombre || '');
  if (it.combo === 1 && !/^combo:/i.test(n)) return `Combo: ${n} + refresco`;
  return n;
}

function buildTicketHtml(pedido, items, config) {
  const lineas = (items || []).map((it) => `<div class="linea"><span>${Number(it.cantidad)} × ${esc(nombreItem(it))}</span><span>Bs ${bs(it.cantidad * it.precio_cents)}</span></div>`).join('');
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"/><style>
    @page{size:80mm auto;margin:4mm} *{box-sizing:border-box}
    body{font-family:"Segoe UI",Arial,sans-serif;font-size:12px;color:#000;margin:0}
    .c{text-align:center}.marca{font-size:22px;font-weight:bold;letter-spacing:1px}.sub{font-size:11px;margin-top:2px}
    .marcadores{font-size:10px;margin:6px 0;color:#444}.num{font-size:28px;font-weight:bold;text-align:center;margin:8px 0 2px}
    .lbl{text-align:center;font-size:10px}.datos{font-size:10px;text-align:center;margin:6px 0}
    hr{border:0;border-top:1px dashed #000;margin:6px 0}
    .linea{display:flex;justify-content:space-between;gap:8px;font-size:12px;margin:2px 0}
    .total{font-size:15px;font-weight:bold;display:flex;justify-content:space-between;margin-top:6px}
    .pie{font-size:10px;text-align:center;margin-top:8px}
  </style></head><body>
    <div class="c marca">K'ARAGALLITOS</div>
    <div class="c sub">Pollos a la brasa</div>
    <div class="c marcadores">${esc(config.direccion)} · ${esc(config.telefono)}</div><hr/>
    <div class="num">PEDIDO Nº ${String(pedido.numero).padStart(4, '0')}</div>
    <div class="lbl">FECHA: ${esc(pedido.fecha)} · ${esc(pedido.hora)}</div>
    <div class="datos">CAJERO: ${esc(pedido.usuario)}</div><hr/>
    ${lineas || '<div class="linea">Sin detalle</div>'}<hr/>
    <div class="total"><span>TOTAL</span><span>Bs ${bs(pedido.total_cents)}</span></div>
    <div class="total"><span>PAGO</span><span>${esc(pedido.pago)}</span></div><hr/>
    <div class="pie">Presente este ticket para retirar su pedido${pedido.estado === 'cancelado' ? '<br/><b>PEDIDO CANCELADO</b>' : ''}</div>
  </body></html>`;
}

function buildComandaHtml(pedido, items, reimpresion = false) {
  const lista = items || [];
  const lineas = lista.map((it) => `<div class="item"><span class="cant">${Number(it.cantidad)} ×</span><span>${esc(nombreItem(it))}</span></div>`).join('');
  const totalItems = lista.reduce((s, it) => s + Number(it.cantidad || 0), 0);
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"/><style>
    @page{size:80mm auto;margin:4mm} *{box-sizing:border-box}
    body{font-family:"Segoe UI",Arial,sans-serif;font-size:14px;color:#000;margin:0}
    .c{text-align:center}.marca{font-size:24px;font-weight:bold;letter-spacing:1px}
    .sub{font-size:15px;font-weight:bold;margin-top:4px;letter-spacing:1px}
    hr{border:0;border-top:2px dashed #000;margin:8px 0}
    .lbl{text-align:center;font-size:11px;letter-spacing:1px}.num{font-size:44px;font-weight:bold;text-align:center;line-height:1.05;margin:2px 0 4px}
    .datos{text-align:center;font-size:12px;margin-bottom:4px}
    .item{display:flex;gap:9px;align-items:flex-start;font-size:20px;font-weight:bold;margin:7px 0;line-height:1.2}
    .cant{min-width:42px}
    .pie{font-size:10px;text-align:center;margin-top:8px}
  </style></head><body>
    <div class="c marca">K'ARAGALLITOS</div>
    <div class="c sub">COMANDA DE COCINA${reimpresion ? ' · REIMPRESIÓN' : ''}</div><hr/>
    <div class="lbl">PEDIDO Nº</div>
    <div class="num">${String(pedido.numero).padStart(4, '0')}</div>
    <div class="datos">${esc(pedido.fecha)} · ${esc(pedido.hora)}</div><hr/>
    ${lineas || '<div class="item">Sin detalle</div>'}<hr/>
    <div class="pie">${totalItems} ítem${totalItems === 1 ? '' : 's'} · ${reimpresion ? 'Reimpresión de comanda' : 'Comanda generada al cobrar'}</div>
  </body></html>`;
}

// Imprime HTML en una ventana oculta con el diálogo de impresión del sistema.
async function imprimirHtml(html) {
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });
  try {
    await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
    return await new Promise((resolve) => {
      win.webContents.print({ silent: false, printBackground: false }, (ok, motivo) => {
        try { if (!win.isDestroyed()) win.close(); } catch (_) { /* ya cerrada */ }
        resolve(ok ? { ok: true } : { ok: false, error: motivo || 'Impresión cancelada' });
      });
    });
  } catch (e) {
    try { if (!win.isDestroyed()) win.close(); } catch (_) { /* ya cerrada */ }
    return { ok: false, error: e.message };
  }
}

function registerHandlers() {
  const db = getDb();

  // Registro de auditoría: nunca debe interrumpir la operación principal.
  const auditar = (usuario, accion, detalle = '') => {
    try {
      const t = ahora();
      db.prepare('INSERT INTO auditoria (fecha, hora, usuario_id, usuario, accion, detalle) VALUES (?,?,?,?,?,?)')
        .run(t.fecha, t.hora, usuario?.id ?? null, usuario?.usuario || 'sistema', accion, String(detalle || '').slice(0, 600));
    } catch (_) { /* sin auditoría no se bloquea la venta */ }
  };

  // Movimientos de caja para una fecha (pedidos cobrados ese día, devoluciones y gastos).
  // Los pedidos cuya venta fue anulada no cuentan como ingreso (el dinero se devolvió).
  const resumenCaja = (fecha) => {
    const ing = db.prepare(`SELECT
        COALESCE(SUM(CASE WHEN p.pago='Efectivo' THEN p.total_cents ELSE 0 END),0) AS ing_ef,
        COALESCE(SUM(CASE WHEN p.pago='QR' THEN p.total_cents ELSE 0 END),0) AS ing_qr
      FROM pedidos p LEFT JOIN ventas v ON v.id=p.venta_id
      WHERE p.fecha=? AND (v.id IS NULL OR v.anulada=0)`).get(fecha);
    const dev = db.prepare(`SELECT
        COALESCE(SUM(CASE WHEN pago='Efectivo' THEN devuelto_cents ELSE 0 END),0) AS dev_ef,
        COALESCE(SUM(CASE WHEN pago='QR' THEN devuelto_cents ELSE 0 END),0) AS dev_qr
      FROM pedidos WHERE estado='cancelado' AND substr(cancelado_en,1,10)=?`).get(fecha);
    const gastos = db.prepare('SELECT * FROM gastos WHERE fecha=? ORDER BY hora DESC, id DESC').all(fecha);
    const gastosEfectivo = gastos.filter((g) => g.metodo === 'Efectivo').reduce((a, g) => a + g.monto_cents, 0);
    const gastosQR = gastos.filter((g) => g.metodo === 'QR').reduce((a, g) => a + g.monto_cents, 0);
    const cierre = db.prepare('SELECT * FROM cierres_caja WHERE fecha=?').get(fecha) || null;
    return {
      fecha,
      ingresosEfectivo: ing.ing_ef,
      ingresosQR: ing.ing_qr,
      devolucionesEfectivo: dev.dev_ef,
      devolucionesQR: dev.dev_qr,
      gastosEfectivo,
      gastosQR,
      gastos,
      cierre,
    };
  };

  // Resumen de caja con el efectivo esperado en el cajón y lo esperado por QR.
  const resumenCajaCompleto = (fecha, fondoInicial = null) => {
    const r = resumenCaja(fecha);
    const fondo = fondoInicial !== null ? fondoInicial : (r.cierre?.fondo_inicial_cents || 0);
    const esperadoEfectivo = fondo + r.ingresosEfectivo - r.devolucionesEfectivo - r.gastosEfectivo;
    const esperadoQR = r.ingresosQR - r.devolucionesQR - r.gastosQR;
    return { ...r, fondoInicial: fondo, esperadoEfectivo, esperadoQR };
  };

  const metricasRango = (desde, hasta) => {
    const v = db.prepare('SELECT COUNT(*) AS tickets, COALESCE(SUM(total_cents),0) AS total FROM ventas WHERE fecha BETWEEN ? AND ? AND anulada=0').get(desde, hasta);
    const u = db.prepare(`SELECT COALESCE(SUM(i.cantidad * (1 + i.combo)),0) AS unidades
      FROM venta_items i JOIN ventas v ON v.id=i.venta_id
      WHERE v.fecha BETWEEN ? AND ? AND v.anulada=0`).get(desde, hasta).unidades;
    const d = db.prepare(`SELECT COALESCE(SUM(devuelto_cents),0) AS devuelto
      FROM pedidos WHERE estado='cancelado' AND substr(cancelado_en,1,10) BETWEEN ? AND ?`).get(desde, hasta).devuelto;
    return {
      tickets: v.tickets,
      total: v.total,
      unidades: u,
      devuelto: d,
      neto: v.total - d,
      promedio: v.tickets ? Math.round(v.total / v.tickets) : 0,
    };
  };

  // ---------- LICENCIA (público: se usa también desde el login) ----------
  ipcMain.handle('licencia:estado', (e) => {
    if (esCocina(e)) throw new Error('No permitido');
    return licencia.estado(db);
  });
  ipcMain.handle('licencia:activar', (e, clave) => {
    if (esCocina(e)) throw new Error('No permitido');
    const r = licencia.activar(db, clave);
    if (r.ok) {
      const s = sesionDe(e) || { usuario: 'sistema' };
      const est = r.estado;
      auditar(s, 'licencia_activar', `${est.cliente || ''} (${est.tipo || ''}${est.expira ? `, vence ${est.expira}` : ', permanente'})`);
    }
    return r;
  });

  // ---------- AUTH ----------
  ipcMain.handle('auth:login', (e, usuario, clave) => {
    if (esCocina(e)) return { ok: false, error: 'La pantalla de cocina no inicia sesión' };
    const est = licencia.estado(db);
    if (!licencia.permitido(est)) {
      const msg = est.estado === 'vencida' && est.motivo === 'prueba'
        ? 'La prueba gratuita terminó. Activa tu licencia para continuar.'
        : `Licencia no válida${est.error ? `: ${est.error}` : ''}. Activa tu licencia para continuar.`;
      return { ok: false, error: msg, licencia: est };
    }
    const MAL = { ok: false, error: 'Usuario o contraseña incorrectos' };
    const nombre = String(usuario).trim().toLowerCase();
    const u = db.prepare('SELECT * FROM usuarios WHERE usuario=? AND activo=1').get(nombre);
    if (!u) {
      auditar({ usuario: nombre || '(vacío)' }, 'login_fallido', 'Usuario inexistente o inactivo');
      return MAL;
    }
    if (u.bloqueado_hasta && new Date(u.bloqueado_hasta) > new Date())
      return { ok: false, error: 'Cuenta bloqueada unos minutos por intentos fallidos' };

    if (!bcrypt.compareSync(clave, u.clave_hash)) {
      if (u.intentos + 1 >= 5) {
        db.prepare('UPDATE usuarios SET intentos=0, bloqueado_hasta=? WHERE id=?')
          .run(new Date(Date.now() + 5 * 60000).toISOString(), u.id);
        auditar({ id: u.id, usuario: u.usuario }, 'login_fallido', 'Cuenta bloqueada 5 minutos por intentos fallidos');
      } else {
        db.prepare('UPDATE usuarios SET intentos=? WHERE id=?').run(u.intentos + 1, u.id);
        auditar({ id: u.id, usuario: u.usuario }, 'login_fallido', `Intento fallido ${u.intentos + 1} de 5`);
      }
      return MAL;
    }
    db.prepare('UPDATE usuarios SET intentos=0, bloqueado_hasta=NULL WHERE id=?').run(u.id);
    const s = { id: u.id, usuario: u.usuario, rol: u.rol, debeCambiar: !!u.debe_cambiar_clave };
    sesiones.set(idVentana(e), s);
    auditar(s, 'login', `Inicio de sesión (${u.rol})`);
    return { ok: true, user: { id: s.id, usuario: s.usuario, rol: s.rol, debeCambiarClave: s.debeCambiar } };
  });
  ipcMain.handle('auth:logout', (e) => { sesiones.delete(idVentana(e)); return true; });
  ipcMain.handle('auth:cambiarClave', (e, nueva) => {
    const s = sesionDe(e);
    if (!s) throw new Error('Sesión no iniciada');
    if (!nueva || nueva.length < 6) return { ok: false, error: 'Mínimo 6 caracteres' };
    if (nueva === 'admin123') return { ok: false, error: 'Elige una contraseña distinta a la inicial' };
    db.prepare('UPDATE usuarios SET clave_hash=?, debe_cambiar_clave=0 WHERE id=?').run(bcrypt.hashSync(nueva, 10), s.id);
    s.debeCambiar = false;
    auditar(s, 'cambio_clave', 'El usuario cambió su contraseña');
    return { ok: true };
  });

  // ---------- PRODUCTOS ----------
  ipcMain.handle('productos:listar', (e, todos = false) => {
    requireLogin(e);
    if (todos) requireAdmin(e);
    return db.prepare(`SELECT * FROM productos ${todos ? '' : 'WHERE activo=1'} ORDER BY categoria, nombre`).all();
  });
  ipcMain.handle('productos:guardar', (e, p) => {
    const s = requireAdmin(e);
    const nombre = String(p.nombre || '').trim();
    if (!nombre || nombre.length > 60) return { ok: false, error: 'El nombre es obligatorio (máximo 60 caracteres)' };
    if (!['Platos', 'Refrescos', 'Extras'].includes(p.categoria)) return { ok: false, error: 'Categoría inválida' };
    const solo = parseMonto(p.precio);
    if (solo === null || solo <= 0) return { ok: false, error: 'El precio es obligatorio: solo números mayores a 0, con hasta 2 decimales' };
    let con = null;
    if (p.precioConRefresco !== '' && p.precioConRefresco !== null && p.precioConRefresco !== undefined) {
      con = parseMonto(p.precioConRefresco);
      if (con === null || con <= 0) return { ok: false, error: 'El precio del combo: solo números mayores a 0, con hasta 2 decimales' };
      if (con <= solo) return { ok: false, error: 'El precio del combo (plato + refresco) debe ser mayor al precio solo' };
    }
    const presentacion = String(p.presentacion || '').trim();
    const activo = p.activo ? 1 : 0;
    if (p.id) {
      const old = db.prepare('SELECT * FROM productos WHERE id=?').get(p.id);
      if (!old) return { ok: false, error: 'Producto no encontrado' };
      db.prepare(`UPDATE productos SET nombre=?, categoria=?, presentacion=?, precio_cents=?, precio_con_refresco_cents=?, activo=? WHERE id=?`)
        .run(nombre, p.categoria, presentacion, solo, con, activo, p.id);
      const cambios = [];
      if (old.nombre !== nombre) cambios.push(`nombre: "${old.nombre}" → "${nombre}"`);
      if (old.categoria !== p.categoria) cambios.push(`categoría: ${old.categoria} → ${p.categoria}`);
      if ((old.presentacion || '') !== presentacion) cambios.push(`presentación: "${old.presentacion || ''}" → "${presentacion}"`);
      if (old.precio_cents !== solo) cambios.push(`precio: Bs ${bs(old.precio_cents)} → Bs ${bs(solo)}`);
      if ((old.precio_con_refresco_cents || null) !== con) cambios.push(`precio combo: ${old.precio_con_refresco_cents ? `Bs ${bs(old.precio_con_refresco_cents)}` : '—'} → ${con ? `Bs ${bs(con)}` : '—'}`);
      if (!!old.activo !== !!activo) cambios.push(`estado: ${old.activo ? 'activo' : 'inactivo'} → ${activo ? 'activo' : 'inactivo'}`);
      auditar(s, 'producto_editar', `Producto #${p.id} "${nombre}": ${cambios.length ? cambios.join('; ') : 'sin cambios'}`);
    } else {
      db.prepare(`INSERT INTO productos (nombre, categoria, presentacion, precio_cents, precio_con_refresco_cents) VALUES (?,?,?,?,?)`)
        .run(nombre, p.categoria, presentacion, solo, con);
      auditar(s, 'producto_crear', `"${nombre}" (${p.categoria}) · Bs ${bs(solo)}${con ? ` · combo Bs ${bs(con)}` : ''}`);
    }
    return { ok: true };
  });

  // ---------- USUARIOS (solo admin) ----------
  ipcMain.handle('usuarios:listar', (e) => {
    requireAdmin(e);
    return db.prepare('SELECT id, usuario, rol, activo FROM usuarios ORDER BY usuario').all();
  });
  ipcMain.handle('usuarios:guardar', (e, u) => {
    const s = requireAdmin(e);
    const nombre = String(u.usuario || '').trim().toLowerCase();
    if (!/^[a-z0-9_.]{3,20}$/.test(nombre)) return { ok: false, error: 'Usuario: 3 a 20 letras, números, punto o guion bajo' };
    if (!['admin', 'cajero'].includes(u.rol)) return { ok: false, error: 'Rol inválido' };
    if ((!u.id || u.clave) && (!u.clave || u.clave.length < 6)) return { ok: false, error: 'La contraseña necesita al menos 6 caracteres' };
    try {
      if (u.id) {
        const old = db.prepare('SELECT * FROM usuarios WHERE id=?').get(u.id);
        if (!old) return { ok: false, error: 'Usuario no encontrado' };
        const quitaAdmin = u.rol !== 'admin' || !u.activo;
        if (quitaAdmin) {
          const otros = db.prepare("SELECT COUNT(*) AS n FROM usuarios WHERE rol='admin' AND activo=1 AND id<>?").get(u.id).n;
          if (otros === 0) return { ok: false, error: 'Debe quedar al menos un administrador activo' };
        }
        db.prepare('UPDATE usuarios SET usuario=?, rol=?, activo=? WHERE id=?').run(nombre, u.rol, u.activo ? 1 : 0, u.id);
        if (u.clave) {
          db.prepare('UPDATE usuarios SET clave_hash=?, debe_cambiar_clave=1, intentos=0, bloqueado_hasta=NULL WHERE id=?')
            .run(bcrypt.hashSync(u.clave, 10), u.id);
        }
        const cambios = [];
        if (old.usuario !== nombre) cambios.push(`usuario: ${old.usuario} → ${nombre}`);
        if (old.rol !== u.rol) cambios.push(`rol: ${old.rol} → ${u.rol}`);
        if (!!old.activo !== !!u.activo) cambios.push(`estado: ${old.activo ? 'activo' : 'inactivo'} → ${u.activo ? 'activo' : 'inactivo'}`);
        if (u.clave) cambios.push('contraseña restablecida');
        auditar(s, 'usuario_editar', `Usuario #${u.id} "${nombre}": ${cambios.length ? cambios.join('; ') : 'sin cambios'}`);
      } else {
        db.prepare('INSERT INTO usuarios (usuario, clave_hash, rol, debe_cambiar_clave) VALUES (?,?,?,1)')
          .run(nombre, bcrypt.hashSync(u.clave, 10), u.rol);
        auditar(s, 'usuario_crear', `"${nombre}" (${u.rol})`);
      }
    } catch (e) {
      return { ok: false, error: e.message.includes('UNIQUE') ? 'Ese usuario ya existe' : e.message };
    }
    return { ok: true };
  });

  // ---------- PEDIDOS ----------
  // El cliente PAGA primero: se crea el pedido en estado "pendiente".
  // Aún NO es una venta registrada: eso ocurre recién al entregarlo.
  ipcMain.handle('pedidos:crear', (e, { items, pago }) => {
    const s = requireLogin(e);
    if (!items?.length) return { ok: false, error: 'Pedido vacío' };
    if (!['Efectivo', 'QR'].includes(pago)) return { ok: false, error: 'Forma de pago inválida' };
    if (items.some((i) => !Number.isInteger(i.cantidad) || i.cantidad < 1 || i.cantidad > 99)) return { ok: false, error: 'Cantidad inválida' };

    const crear = db.transaction(() => {
      const t = ahora();
      const filas = items.map((it) => {
        const p = db.prepare('SELECT * FROM productos WHERE id=? AND activo=1').get(it.productoId);
        if (!p) throw new Error('Producto no disponible');
        const combo = !!it.combo;
        if (combo && !(p.precio_con_refresco_cents > 0)) throw new Error(`"${p.nombre}" no tiene precio de combo`);
        // El precio SIEMPRE sale de la base de datos: combo = plato + refresco
        return { p, combo, cantidad: it.cantidad,
          precio: combo ? p.precio_con_refresco_cents : p.precio_cents,
          nombre: combo ? `Combo: ${p.nombre} + refresco` : p.nombre };
      });
      const total = filas.reduce((s, f) => s + f.precio * f.cantidad, 0);
      const numero = db.prepare(`SELECT MAX(COALESCE((SELECT MAX(numero) FROM pedidos),0), COALESCE((SELECT MAX(ticket) FROM ventas),0)) + 1 AS n`).get().n;
      const r = db.prepare('INSERT INTO pedidos (numero, fecha, hora, usuario_id, pago, total_cents) VALUES (?,?,?,?,?,?)')
        .run(numero, t.fecha, t.hora, s.id, pago, total);
      const ins = db.prepare('INSERT INTO pedido_items (pedido_id, producto_id, nombre, cantidad, precio_cents, combo) VALUES (?,?,?,?,?,?)');
      filas.forEach((f) => ins.run(r.lastInsertRowid, f.p.id, f.nombre, f.cantidad, f.precio, f.combo ? 1 : 0));
      return { id: r.lastInsertRowid, numero };
    });
    try { const r = crear(); avisar(); return { ok: true, ...r }; } catch (e) { return { ok: false, error: e.message }; }
  });

  // Admin: todos los pedidos (filtra por fecha y estado). Cajero: los pendientes + lo de hoy.
  ipcMain.handle('pedidos:listar', (e, { fecha = '', estado = '' } = {}) => {
    const s = requireLogin(e);
    const hoy = ahora().fecha;
    const cond = []; const par = [];
    if (s.rol === 'admin') {
      if (fecha) { cond.push('(p.fecha=? OR substr(p.entregado_en,1,10)=? OR substr(p.cancelado_en,1,10)=?)'); par.push(fecha, fecha, fecha); }
    } else {
      cond.push(`(p.estado='pendiente' OR p.fecha=? OR substr(COALESCE(p.entregado_en,p.cancelado_en,''),1,10)=?)`);
      par.push(hoy, hoy);
    }
    if (['pendiente', 'entregado', 'cancelado'].includes(estado)) { cond.push('p.estado=?'); par.push(estado); }
    return db.prepare(`${SEL_PEDIDO} ${cond.length ? 'WHERE ' + cond.join(' AND ') : ''} ORDER BY p.numero DESC LIMIT 500`).all(...par);
  });

  // Entregar: recién aquí el pedido se registra como venta en la base de datos.
  ipcMain.handle('pedidos:entregar', (e, id) => {
    const s = requireLogin(e);
    const entregar = db.transaction(() => {
      const p = db.prepare('SELECT * FROM pedidos WHERE id=?').get(id);
      if (!p) throw new Error('Pedido no encontrado');
      if (p.estado !== 'pendiente') throw new Error(`El pedido ya está ${p.estado}`);
      const t = ahora();
      const v = db.prepare('INSERT INTO ventas (ticket, fecha, hora, usuario_id, pago, total_cents) VALUES (?,?,?,?,?,?)')
        .run(p.numero, t.fecha, t.hora, p.usuario_id, p.pago, p.total_cents);
      db.prepare(`INSERT INTO venta_items (venta_id, producto_id, nombre, cantidad, precio_cents, combo)
                  SELECT ?, producto_id, nombre, cantidad, precio_cents, combo FROM pedido_items WHERE pedido_id=?`).run(v.lastInsertRowid, id);
      db.prepare("UPDATE pedidos SET estado='entregado', entregado_en=?, entregado_por=?, venta_id=? WHERE id=?")
        .run(t.ts, s.id, v.lastInsertRowid, id);
    });
    try { entregar(); avisar(); return { ok: true }; } catch (e) { return { ok: false, error: e.message }; }
  });

  // Cancelar un pedido pendiente: queda a la vista como cancelado, con el dinero devuelto y el motivo.
  ipcMain.handle('pedidos:cancelar', (e, id, { devuelto, motivo } = {}) => {
    const s = requireLogin(e);
    const razon = String(motivo || '').trim();
    if (razon.length < 3 || razon.length > 200) return { ok: false, error: 'Escribe el motivo (3 a 200 caracteres)' };
    const cancelar = db.transaction(() => {
      const p = db.prepare('SELECT * FROM pedidos WHERE id=?').get(id);
      if (!p) throw new Error('Pedido no encontrado');
      if (p.estado !== 'pendiente') throw new Error(`El pedido ya está ${p.estado}`);
      const dev = parseMonto(devuelto);
      if (dev === null) throw new Error('Monto devuelto inválido: solo números positivos, con hasta 2 decimales');
      if (dev > p.total_cents) throw new Error(`El monto devuelto no puede superar lo pagado (${bs(p.total_cents)})`);
      db.prepare("UPDATE pedidos SET estado='cancelado', devuelto_cents=?, motivo=?, cancelado_en=?, cancelado_por=? WHERE id=?")
        .run(dev, razon, ahora().ts, s.id, id);
      return { numero: p.numero, total: p.total_cents, devuelto: dev };
    });
    try {
      const r = cancelar();
      avisar();
      auditar(s, 'pedido_cancelar', `Pedido #${r.numero} (pagó Bs ${bs(r.total)}) · devuelto Bs ${bs(r.devuelto)} · motivo: ${razon}`);
      return { ok: true };
    } catch (e) { return { ok: false, error: e.message }; }
  });

  // Cocina: marca "listo" (el cajero lo ve y lo entrega al cliente)
  ipcMain.handle('pedidos:listo', (e, id) => {
    requireCocina(e);
    db.prepare("UPDATE pedidos SET listo=1 WHERE id=? AND estado='pendiente'").run(id);
    avisar();
    return { ok: true };
  });

  ipcMain.handle('pedidos:cocina', (e) => {
    requireCocina(e);
    const pedidos = db.prepare("SELECT id, numero, fecha, hora, listo FROM pedidos WHERE estado='pendiente' ORDER BY numero ASC").all();
    const items = db.prepare('SELECT nombre, cantidad, combo FROM pedido_items WHERE pedido_id=?');
    return pedidos.map((p) => ({ ...p, items: items.all(p.id) }));
  });

  ipcMain.handle('cocina:abrir', (e) => {
    const s = requireAdmin(e);
    const win = abrirCocina();
    if (win) {
      const id = win.webContents.id;
      if (!cocinaIds.has(id)) {
        cocinaIds.add(id);
        win.once('closed', () => cocinaIds.delete(id));
      }
    }
    auditar(s, 'cocina_abrir', 'Abrió la pantalla de cocina');
    return { ok: true };
  });

  // Anular una venta ya entregada (solo admin). Nunca se borra: queda marcada.
  ipcMain.handle('ventas:anular', (e, id) => {
    const s = requireAdmin(e);
    const v = db.prepare('SELECT * FROM ventas WHERE id=?').get(id);
    if (!v) return { ok: false, error: 'Venta no encontrada' };
    if (v.anulada) return { ok: false, error: 'La venta ya está anulada' };
    db.prepare("UPDATE ventas SET anulada=1, anulada_por=?, anulada_en=datetime('now','localtime') WHERE id=?").run(s.id, id);
    auditar(s, 'venta_anular', `Ticket #${String(v.ticket).padStart(4, '0')} · Bs ${bs(v.total_cents)} · pago ${v.pago}`);
    return { ok: true };
  });

  // ---------- REPORTE DIARIO ----------
  const reporteDia = (fecha) => {
    const ventas = db.prepare(`
      SELECT v.id, v.ticket, v.hora, v.pago, v.total_cents, v.anulada, u.usuario,
             (SELECT group_concat(cantidad || ' x ' || nombre, ', ') FROM venta_items WHERE venta_id=v.id) AS detalle
      FROM ventas v JOIN usuarios u ON u.id=v.usuario_id WHERE v.fecha=?`).all(fecha)
      .map((v) => ({ ...v, kind: 'venta', estado: v.anulada ? 'Anulada' : 'Entregado', devuelto_cents: 0, motivo: '' }));
    const cancelados = db.prepare(`${SEL_PEDIDO} WHERE p.estado='cancelado' AND substr(p.cancelado_en,1,10)=?`).all(fecha)
      .map((p) => ({ id: p.id, kind: 'cancelado', ticket: p.numero, hora: (p.cancelado_en || '').slice(11, 16), pago: p.pago,
        total_cents: p.total_cents, anulada: 0, usuario: p.usuario, detalle: p.detalle, estado: 'Cancelado',
        devuelto_cents: p.devuelto_cents, motivo: p.motivo }));
    const filas = [...ventas, ...cancelados].sort((a, b) => b.ticket - a.ticket);
    const validas = ventas.filter((v) => !v.anulada);
    const total = validas.reduce((s, v) => s + v.total_cents, 0);
    const platos = db.prepare(`SELECT COALESCE(SUM(i.cantidad * (1 + i.combo)),0) AS n FROM venta_items i JOIN ventas v ON v.id=i.venta_id WHERE v.fecha=? AND v.anulada=0`).get(fecha).n;
    const devuelto = cancelados.reduce((s, c) => s + c.devuelto_cents, 0);
    const pendientes = db.prepare("SELECT COUNT(*) AS n FROM pedidos WHERE estado='pendiente'").get().n;
    return { fecha, ventas: filas, total, tickets: validas.length, platos, devuelto, pendientes,
      promedio: validas.length ? Math.round(total / validas.length) : 0 };
  };
  ipcMain.handle('reportes:dia', (e, fecha) => { requireAdmin(e); return reporteDia(fecha); });

  // Reporte comparativo: período actual vs. período anterior equivalente,
  // con desglose de ventas por hora, por cajero y por forma de pago.
  ipcMain.handle('reportes:comparativo', (e, { periodo = 'semana', fecha = '' } = {}) => {
    requireAdmin(e);
    if (!['semana', 'mes', 'anio'].includes(periodo)) return { ok: false, error: 'Período inválido' };
    if (fecha && !fechaValida(fecha)) return { ok: false, error: 'Fecha inválida' };
    const r = rangoComparativo(periodo, fecha || null);
    const actual = metricasRango(r.desde, r.hasta);
    const anterior = metricasRango(r.pDesde, r.pHasta);
    const varPct = (a, b) => (b === 0 ? (a === 0 ? 0 : null) : Math.round(((a - b) / b) * 1000) / 10);
    const variacion = {
      total: varPct(actual.total, anterior.total),
      tickets: varPct(actual.tickets, anterior.tickets),
      unidades: varPct(actual.unidades, anterior.unidades),
      neto: varPct(actual.neto, anterior.neto),
      promedio: varPct(actual.promedio, anterior.promedio),
      devuelto: varPct(actual.devuelto, anterior.devuelto),
    };
    const horas = db.prepare(`SELECT substr(hora,1,2) AS hora, COUNT(*) AS tickets, COALESCE(SUM(total_cents),0) AS total
                              FROM ventas WHERE fecha BETWEEN ? AND ? AND anulada=0 GROUP BY substr(hora,1,2)`).all(r.desde, r.hasta);
    const porHoraMap = new Map(horas.map((h) => [h.hora, h]));
    const porHora = Array.from({ length: 24 }, (_, i) => {
      const h = pad(i), x = porHoraMap.get(h);
      return { hora: h, tickets: x?.tickets || 0, total: x?.total || 0 };
    });
    const porCajero = db.prepare(`SELECT u.usuario, COUNT(*) AS tickets, COALESCE(SUM(v.total_cents),0) AS total
                                   FROM ventas v JOIN usuarios u ON u.id=v.usuario_id
                                   WHERE v.fecha BETWEEN ? AND ? AND v.anulada=0
                                   GROUP BY u.id, u.usuario ORDER BY total DESC, u.usuario`).all(r.desde, r.hasta)
      .map((c) => ({ ...c, promedio: c.tickets ? Math.round(c.total / c.tickets) : 0 }));
    const porPago = db.prepare(`SELECT pago, COUNT(*) AS tickets, COALESCE(SUM(total_cents),0) AS total
                                 FROM ventas WHERE fecha BETWEEN ? AND ? AND anulada=0
                                 GROUP BY pago ORDER BY total DESC, pago`).all(r.desde, r.hasta);
    return { ok: true, periodo, ...r, actual, anterior, variacion, porHora, porCajero, porPago };
  });

  ipcMain.handle('reportes:exportar', async (e, fecha) => {
    requireAdmin(e);
    const r = reporteDia(fecha);
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Pedidos del día');
    ws.columns = [
      { header: 'Ticket', key: 't', width: 10 }, { header: 'Hora', key: 'h', width: 10 },
      { header: 'Detalle', key: 'd', width: 46 }, { header: 'Pago', key: 'p', width: 12 },
      { header: 'Cajero', key: 'c', width: 14 }, { header: 'Total (Bs)', key: 'tot', width: 14 },
      { header: 'Estado', key: 'e', width: 12 }, { header: 'Devuelto (Bs)', key: 'dev', width: 15 }, { header: 'Motivo', key: 'm', width: 30 },
    ];
    r.ventas.forEach((v) => ws.addRow({ t: v.ticket, h: v.hora, d: v.detalle, p: v.pago, c: v.usuario, tot: v.total_cents / 100, e: v.estado, dev: v.devuelto_cents / 100, m: v.motivo }));
    ws.addRow({ d: 'TOTAL VENDIDO (entregados)', tot: r.total / 100 }).font = { bold: true };
    ws.addRow({ d: 'TOTAL DEVUELTO', dev: r.devuelto / 100 }).font = { bold: true };
    ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFC8102E' } };
    return guardarExcel(wb, `Reporte_${fecha}.xlsx`);
  });

  ipcMain.handle('catalogo:exportar', async (e) => {
    requireAdmin(e);
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Catálogo');
    ws.columns = [
      { header: 'Producto', key: 'n', width: 28 }, { header: 'Categoría', key: 'c', width: 14 },
      { header: 'Presentación', key: 'p', width: 16 }, { header: 'Precio solo (Bs)', key: 's', width: 18 },
      { header: 'Precio + refresco (Bs)', key: 'r', width: 22 },
    ];
    db.prepare('SELECT * FROM productos WHERE activo=1 ORDER BY categoria, nombre').all().forEach((p) =>
      ws.addRow({ n: p.nombre, c: p.categoria, p: p.presentacion, s: p.precio_cents / 100, r: p.precio_con_refresco_cents ? p.precio_con_refresco_cents / 100 : '' }));
    ws.getRow(1).font = { bold: true, color: { argb: 'FF2B1408' } };
    ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFC20E' } };
    return guardarExcel(wb, 'Catalogo_KAragallitos.xlsx');
  });

  // ---------- GESTIONES (solo admin): año -> mes -> semanas ----------
  // Semana 1 = días 1-7, semana 2 = 8-14, semana 3 = 15-21, semana 4 = 22-28, semana 5 = 29-fin de mes.
  // Solo cuentan las ventas ENTREGADAS y no anuladas.
  const unir = (filas, clave, campo) => Object.fromEntries(filas.map((f) => [f[clave], f[campo]]));

  ipcMain.handle('gestion:resumen', (e, anio) => {
    requireAdmin(e);
    const y = String(parseInt(anio, 10));
    if (!/^\d{4}$/.test(y)) throw new Error('Año inválido');
    const base = db.prepare(`SELECT substr(fecha,6,2) AS mes, COUNT(*) AS tickets, COALESCE(SUM(total_cents),0) AS total
                             FROM ventas WHERE substr(fecha,1,4)=? AND anulada=0 GROUP BY mes`).all(y);
    const uni = db.prepare(`SELECT substr(v.fecha,6,2) AS mes, COALESCE(SUM(i.cantidad * (1 + i.combo)),0) AS unidades
                            FROM venta_items i JOIN ventas v ON v.id=i.venta_id WHERE substr(v.fecha,1,4)=? AND v.anulada=0 GROUP BY mes`).all(y);
    const dev = db.prepare(`SELECT substr(cancelado_en,6,2) AS mes, COALESCE(SUM(devuelto_cents),0) AS devuelto
                            FROM pedidos WHERE estado='cancelado' AND substr(cancelado_en,1,4)=? GROUP BY mes`).all(y);
    const t = unir(base, 'mes', 'tickets'), m = unir(base, 'mes', 'total'), u = unir(uni, 'mes', 'unidades'), d = unir(dev, 'mes', 'devuelto');
    const meses = Array.from({ length: 12 }, (_, i) => {
      const k = String(i + 1).padStart(2, '0');
      return { mes: i + 1, tickets: t[k] || 0, unidades: u[k] || 0, total: m[k] || 0, devuelto: d[k] || 0 };
    });
    const anios = db.prepare('SELECT DISTINCT substr(fecha,1,4) AS a FROM ventas ORDER BY a DESC').all().map((r) => r.a);
    return { anio: Number(y), meses, anios };
  });

  ipcMain.handle('gestion:semanas', (e, anio, mes) => {
    requireAdmin(e);
    const a = parseInt(anio, 10), m = parseInt(mes, 10);
    if (!(a >= 2000 && a <= 2100) || !(m >= 1 && m <= 12)) throw new Error('Año o mes inválido');
    const ym = `${a}-${String(m).padStart(2, '0')}`;
    const dias = new Date(a, m, 0).getDate();
    const SEM = "((CAST(substr(%F,9,2) AS INTEGER)-1)/7)+1";
    const base = db.prepare(`SELECT ${SEM.replace('%F', 'fecha')} AS sem, COUNT(*) AS tickets, COALESCE(SUM(total_cents),0) AS total
                             FROM ventas WHERE substr(fecha,1,7)=? AND anulada=0 GROUP BY sem`).all(ym);
    const uni = db.prepare(`SELECT ${SEM.replace('%F', 'v.fecha')} AS sem, COALESCE(SUM(i.cantidad * (1 + i.combo)),0) AS unidades
                            FROM venta_items i JOIN ventas v ON v.id=i.venta_id WHERE substr(v.fecha,1,7)=? AND v.anulada=0 GROUP BY sem`).all(ym);
    const dev = db.prepare(`SELECT ${SEM.replace('%F', 'cancelado_en')} AS sem, COALESCE(SUM(devuelto_cents),0) AS devuelto
                            FROM pedidos WHERE estado='cancelado' AND substr(cancelado_en,1,7)=? GROUP BY sem`).all(ym);
    const t = unir(base, 'sem', 'tickets'), mt = unir(base, 'sem', 'total'), u = unir(uni, 'sem', 'unidades'), d = unir(dev, 'sem', 'devuelto');
    const semanas = Array.from({ length: Math.ceil(dias / 7) }, (_, i) => {
      const n = i + 1, ini = i * 7 + 1, fin = Math.min(n * 7, dias);
      return { semana: n, desde: `${ym}-${String(ini).padStart(2, '0')}`, hasta: `${ym}-${String(fin).padStart(2, '0')}`,
        tickets: t[n] || 0, unidades: u[n] || 0, total: mt[n] || 0, devuelto: d[n] || 0 };
    });
    return { anio: a, mes: m, semanas };
  });

  // Formulario "de fecha hasta fecha": cuánto se vendió y cuánto dinero entró
  ipcMain.handle('gestion:rango', (e, desde, hasta) => {
    requireAdmin(e);
    const f = /^\d{4}-\d{2}-\d{2}$/;
    if (!f.test(desde) || !f.test(hasta)) return { ok: false, error: 'Elige las dos fechas' };
    if (desde > hasta) return { ok: false, error: 'La fecha "desde" no puede ser posterior a "hasta"' };
    const tot = db.prepare(`SELECT COUNT(*) AS tickets, COALESCE(SUM(total_cents),0) AS total FROM ventas WHERE fecha BETWEEN ? AND ? AND anulada=0`).get(desde, hasta);
    const unidades = db.prepare(`SELECT COALESCE(SUM(i.cantidad * (1 + i.combo)),0) AS n FROM venta_items i JOIN ventas v ON v.id=i.venta_id WHERE v.fecha BETWEEN ? AND ? AND v.anulada=0`).get(desde, hasta).n;
    const devuelto = db.prepare(`SELECT COALESCE(SUM(devuelto_cents),0) AS n FROM pedidos WHERE estado='cancelado' AND substr(cancelado_en,1,10) BETWEEN ? AND ?`).get(desde, hasta).n;
    const porDia = db.prepare(`SELECT fecha, COUNT(*) AS tickets, COALESCE(SUM(total_cents),0) AS total FROM ventas WHERE fecha BETWEEN ? AND ? AND anulada=0 GROUP BY fecha ORDER BY fecha`).all(desde, hasta);
    const productos = db.prepare(`SELECT i.nombre, SUM(i.cantidad) AS cantidad, SUM(i.cantidad*i.precio_cents) AS total
                                  FROM venta_items i JOIN ventas v ON v.id=i.venta_id WHERE v.fecha BETWEEN ? AND ? AND v.anulada=0
                                  GROUP BY i.nombre ORDER BY cantidad DESC`).all(desde, hasta);
    return { ok: true, desde, hasta, tickets: tot.tickets, total: tot.total, unidades, devuelto, porDia, productos };
  });

  // Excel de gestión: año completo, un mes o un rango de fechas
  ipcMain.handle('gestion:exportar', async (e, o = {}) => {
    requireAdmin(e);
    const a = parseInt(o.anio, 10), m = parseInt(o.mes, 10);
    let desde, hasta, nombre, titulo;
    if (o.tipo === 'rango') {
      const f = /^\d{4}-\d{2}-\d{2}$/;
      if (!f.test(o.desde) || !f.test(o.hasta)) return { ok: false, error: 'Elige las dos fechas' };
      if (o.desde > o.hasta) return { ok: false, error: 'La fecha "desde" no puede ser posterior a "hasta"' };
      desde = o.desde; hasta = o.hasta; nombre = `Ventas_${desde}_a_${hasta}`; titulo = `Ventas del ${desde} al ${hasta}`;
    } else if (o.tipo === 'mes') {
      if (!(a >= 2000 && a <= 2100) || !(m >= 1 && m <= 12)) throw new Error('Año o mes inválido');
      desde = `${a}-${pad(m)}-01`; hasta = `${a}-${pad(m)}-${pad(new Date(a, m, 0).getDate())}`;
      nombre = `Ventas_${a}-${pad(m)}`; titulo = `${MESES[m - 1]} ${a}`;
    } else {
      if (!(a >= 2000 && a <= 2100)) throw new Error('Año inválido');
      desde = `${a}-01-01`; hasta = `${a}-12-31`; nombre = `Gestion_${a}`; titulo = `Gestión ${a}`;
    }
    return guardarExcel(construirExcelGestion(db, { desde, hasta, titulo }), `${nombre}.xlsx`);
  });

  // ---------- TICKET (se imprime al pagar, con el número de pedido) ----------
  ipcMain.handle('ticket:imprimir', async (e, pedidoId) => {
    requireLogin(e);
    const v = db.prepare('SELECT p.*, u.usuario FROM pedidos p JOIN usuarios u ON u.id=p.usuario_id WHERE p.id=?').get(pedidoId);
    const items = db.prepare('SELECT * FROM pedido_items WHERE pedido_id=?').all(pedidoId);
    const html = `<html><head><meta charset="utf-8"><style>
      @page{size:80mm auto;margin:0} body{font:12px monospace;width:72mm;margin:2mm;color:#000}
      .c{text-align:center} .r{display:flex;justify-content:space-between} hr{border:0;border-top:1px dashed #000}
      .t{font-size:16px;font-weight:bold} .n{font-size:30px;font-weight:bold}</style></head><body>
      <div class="c t">K'aragallitos</div><div class="c">Pollos a la broaster<br>[DIRECCIÓN] · [TELÉFONO]</div><hr>
      <div class="c">PEDIDO Nº</div><div class="c n">${String(v.numero).padStart(4, '0')}</div>
      <div>${v.fecha} ${v.hora}<br>Cajero: ${v.usuario}</div><hr>
      ${items.map((i) => `<div class="r"><span>${i.cantidad} ${i.nombre}</span><span>${bs(i.cantidad * i.precio_cents)}</span></div>`).join('')}<hr>
      <div class="r t"><span>TOTAL Bs</span><span>${bs(v.total_cents)}</span></div><div>Pago: ${v.pago}</div><hr>
      <div class="c">Presente este ticket para<br>retirar su pedido</div><div class="c">¡Gracias por su compra!</div></body></html>`;
    const win = new BrowserWindow({ show: false });
    await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
    return new Promise((resolve) => win.webContents.print({ silent: false, printBackground: false }, (ok) => { win.close(); resolve({ ok }); }));
  });
}

// ---------- Construcción del Excel de gestión ----------
const C = { rojo: 'FFC8102E', amarillo: 'FFFFC20E', tinta: 'FF2B1408', crema: 'FFFFF8E1', linea: 'FFE6D5B0' };
const BORDE = Object.fromEntries(['top', 'left', 'bottom', 'right'].map((k) => [k, { style: 'thin', color: { argb: C.linea } }]));
const MONEDA = '"Bs" #,##0.00';
const redondear = (n) => Math.round(n * 100) / 100;

function encabezadoHoja(ws, texto, sub, ncols) {
  ws.mergeCells(1, 1, 1, ncols); ws.mergeCells(2, 1, 2, ncols);
  const t = ws.getCell(1, 1);
  t.value = texto; t.font = { bold: true, size: 16, color: { argb: C.tinta } };
  t.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.amarillo } };
  t.alignment = { vertical: 'middle', indent: 1 }; ws.getRow(1).height = 30;
  const u = ws.getCell(2, 1); u.value = sub; u.font = { italic: true, color: { argb: 'FF6B4A36' } }; u.alignment = { indent: 1 };
}

// Dibuja una tabla desde la fila "ini". Devuelve la siguiente fila libre.
function tabla(ws, ini, cols, filas, { totales = [], filtro = true } = {}) {
  cols.forEach((c, i) => { ws.getColumn(i + 1).width = Math.max(ws.getColumn(i + 1).width || 0, c.w); });
  const h = ws.getRow(ini);
  cols.forEach((c, i) => {
    const cell = h.getCell(i + 1);
    cell.value = c.h; cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.rojo } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }; cell.border = BORDE;
  });
  h.height = 24;
  filas.forEach((f, r) => {
    const row = ws.getRow(ini + 1 + r);
    f.forEach((v, i) => {
      const cell = row.getCell(i + 1);
      cell.value = v; cell.border = BORDE;
      if (cols[i].fmt) cell.numFmt = cols[i].fmt;
      if (cols[i].wrap) cell.alignment = { wrapText: true, vertical: 'top' };
      if (r % 2) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.crema } };
    });
  });
  let fin = ini + filas.length;
  if (filtro && filas.length) ws.autoFilter = { from: { row: ini, column: 1 }, to: { row: fin, column: cols.length } };
  if (totales.some(Boolean)) {
    const t = ws.getRow(fin + 1);
    cols.forEach((c, i) => {
      const cell = t.getCell(i + 1);
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.amarillo } };
      cell.font = { bold: true, color: { argb: C.tinta } }; cell.border = BORDE;
      if (i === 0) cell.value = 'TOTAL';
      if (totales[i]) {
        const L = ws.getColumn(i + 1).letter;
        cell.value = { formula: filas.length ? `SUM(${L}${ini + 1}:${L}${fin})` : '0', result: redondear(filas.reduce((s, f) => s + (Number(f[i]) || 0), 0)) };
        if (c.fmt) cell.numFmt = c.fmt;
      }
    });
    fin++;
  }
  return fin + 1;
}

function construirExcelGestion(db, { desde, hasta, titulo }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "K'aragallitos"; wb.created = new Date();
  const sub = `Periodo: ${desde} al ${hasta}  ·  Solo pedidos entregados (las anuladas y cancelaciones van en hojas aparte)`;
  const U = 'COALESCE(SUM(i.cantidad * (1 + i.combo)),0)';

  const mesesV = db.prepare(`SELECT substr(fecha,1,7) AS ym, COUNT(*) AS tickets, COALESCE(SUM(total_cents),0) AS total FROM ventas WHERE fecha BETWEEN ? AND ? AND anulada=0 GROUP BY ym`).all(desde, hasta);
  const mesesU = db.prepare(`SELECT substr(v.fecha,1,7) AS ym, ${U} AS unidades FROM venta_items i JOIN ventas v ON v.id=i.venta_id WHERE v.fecha BETWEEN ? AND ? AND v.anulada=0 GROUP BY ym`).all(desde, hasta);
  const mesesD = db.prepare(`SELECT substr(cancelado_en,1,7) AS ym, COALESCE(SUM(devuelto_cents),0) AS devuelto FROM pedidos WHERE estado='cancelado' AND substr(cancelado_en,1,10) BETWEEN ? AND ? GROUP BY ym`).all(desde, hasta);
  const yms = [...new Set([...mesesV, ...mesesU, ...mesesD].map((r) => r.ym))].sort();
  const mv = unir2(mesesV, 'ym'), mu = unir2(mesesU, 'ym'), md = unir2(mesesD, 'ym');
  const nomMes = (ym) => `${MESES[parseInt(ym.slice(5), 10) - 1]} ${ym.slice(0, 4)}`;

  const tot = db.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(total_cents),0) AS t FROM ventas WHERE fecha BETWEEN ? AND ? AND anulada=0`).get(desde, hasta);
  const unidades = db.prepare(`SELECT ${U} AS n FROM venta_items i JOIN ventas v ON v.id=i.venta_id WHERE v.fecha BETWEEN ? AND ? AND v.anulada=0`).get(desde, hasta).n;
  const devuelto = db.prepare(`SELECT COALESCE(SUM(devuelto_cents),0) AS n FROM pedidos WHERE estado='cancelado' AND substr(cancelado_en,1,10) BETWEEN ? AND ?`).get(desde, hasta).n;
  const nAnul = db.prepare(`SELECT COUNT(*) AS n FROM ventas WHERE fecha BETWEEN ? AND ? AND anulada=1`).get(desde, hasta).n;

  // 1. Resumen
  const r = wb.addWorksheet('Resumen', { views: [{ showGridLines: false }] });
  encabezadoHoja(r, `K'aragallitos · ${titulo}`, sub, 5);
  let sig = tabla(r, 4, [{ h: 'Indicador', w: 34 }, { h: 'Valor', w: 20 }], [
    ['Unidades vendidas (platos y refrescos)', unidades], ['Ventas entregadas (tickets)', tot.n],
    ['Dinero ingresado', tot.t / 100], ['Devuelto por cancelaciones', devuelto / 100],
    ['Promedio por ticket', tot.n ? redondear(tot.t / 100 / tot.n) : 0], ['Ventas anuladas (no suman)', nAnul],
  ], { filtro: false });
  r.getCell('B7').numFmt = MONEDA; r.getCell('B8').numFmt = MONEDA; r.getCell('B9').numFmt = MONEDA;
  r.getCell(`A${sig}`).value = 'Detalle por mes'; r.getCell(`A${sig}`).font = { bold: true, size: 13 };
  tabla(r, sig + 1, [{ h: 'Mes', w: 34 }, { h: 'Unidades', w: 20 }, { h: 'Tickets', w: 18 }, { h: 'Dinero ingresado', w: 22, fmt: MONEDA }, { h: 'Devuelto', w: 18, fmt: MONEDA }],
    yms.map((ym) => [nomMes(ym), mu[ym]?.unidades || 0, mv[ym]?.tickets || 0, (mv[ym]?.total || 0) / 100, (md[ym]?.devuelto || 0) / 100]),
    { totales: [false, true, true, true, true], filtro: false });

  // 2. Semanas (1-7, 8-14, 15-21, 22-28, 29-fin)
  const SEM = (f) => `((CAST(substr(${f},9,2) AS INTEGER)-1)/7)+1`;
  const sV = db.prepare(`SELECT substr(fecha,1,7) AS ym, ${SEM('fecha')} AS sem, COUNT(*) AS tickets, COALESCE(SUM(total_cents),0) AS total FROM ventas WHERE fecha BETWEEN ? AND ? AND anulada=0 GROUP BY ym, sem`).all(desde, hasta);
  const sU = db.prepare(`SELECT substr(v.fecha,1,7) AS ym, ${SEM('v.fecha')} AS sem, ${U} AS unidades FROM venta_items i JOIN ventas v ON v.id=i.venta_id WHERE v.fecha BETWEEN ? AND ? AND v.anulada=0 GROUP BY ym, sem`).all(desde, hasta);
  const claves = [...new Set([...sV, ...sU].map((x) => `${x.ym}|${x.sem}`))].sort();
  const get = (arr, ym, sem) => arr.find((x) => x.ym === ym && x.sem === sem) || {};
  const ws2 = wb.addWorksheet('Semanas');
  encabezadoHoja(ws2, `Ventas por semana · ${titulo}`, sub, 6);
  const f2 = claves.map((k) => {
    const [ym, sm] = k.split('|'); const sem = Number(sm);
    const dias = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5)), 0).getDate();
    const v = get(sV, ym, sem), u = get(sU, ym, sem);
    return [nomMes(ym), `Semana ${sem}`, `${(sem - 1) * 7 + 1} al ${Math.min(sem * 7, dias)}`, u.unidades || 0, v.tickets || 0, (v.total || 0) / 100];
  });
  tabla(ws2, 4, [{ h: 'Mes', w: 22 }, { h: 'Semana', w: 14 }, { h: 'Días', w: 12 }, { h: 'Unidades', w: 14 }, { h: 'Tickets', w: 12 }, { h: 'Dinero ingresado', w: 22, fmt: MONEDA }], f2, { totales: [false, false, false, true, true, true] });
  ws2.views = [{ state: 'frozen', ySplit: 4 }];

  // 3. Detalle de ventas (entregadas)
  const LIST = `SELECT v.fecha, v.hora, v.ticket, v.pago, v.total_cents, u.usuario, v.anulada_en,
      (SELECT group_concat(cantidad || ' x ' || nombre, ', ') FROM venta_items WHERE venta_id=v.id) AS detalle
      FROM ventas v JOIN usuarios u ON u.id=v.usuario_id WHERE v.fecha BETWEEN ? AND ? AND v.anulada=? ORDER BY v.fecha, v.hora, v.ticket`;
  const ws3 = wb.addWorksheet('Detalle de ventas');
  encabezadoHoja(ws3, `Detalle de ventas · ${titulo}`, sub, 7);
  tabla(ws3, 4, [{ h: 'Fecha', w: 13 }, { h: 'Hora', w: 9 }, { h: 'Ticket', w: 10 }, { h: 'Detalle', w: 60, wrap: true }, { h: 'Pago', w: 12 }, { h: 'Cajero', w: 14 }, { h: 'Total', w: 16, fmt: MONEDA }],
    db.prepare(LIST).all(desde, hasta, 0).map((v) => [v.fecha, v.hora, v.ticket, v.detalle, v.pago, v.usuario, v.total_cents / 100]), { totales: [false, false, false, false, false, false, true] });
  ws3.views = [{ state: 'frozen', ySplit: 4 }];

  // 4. Productos
  const prods = db.prepare(`SELECT i.nombre, SUM(i.cantidad) AS cantidad, SUM(i.cantidad*i.precio_cents) AS total FROM venta_items i JOIN ventas v ON v.id=i.venta_id WHERE v.fecha BETWEEN ? AND ? AND v.anulada=0 GROUP BY i.nombre ORDER BY cantidad DESC, i.nombre`).all(desde, hasta);
  const ws4 = wb.addWorksheet('Productos');
  encabezadoHoja(ws4, `Productos vendidos · ${titulo}`, sub, 4);
  tabla(ws4, 4, [{ h: 'Producto', w: 46 }, { h: 'Cantidad', w: 14 }, { h: 'Importe', w: 18, fmt: MONEDA }, { h: '% del total', w: 14, fmt: '0.0%' }],
    prods.map((p) => [p.nombre, p.cantidad, p.total / 100, tot.t ? p.total / tot.t : 0]), { totales: [false, true, true, true] });
  ws4.views = [{ state: 'frozen', ySplit: 4 }];

  // 5. Cancelaciones
  const canc = db.prepare(`${SEL_PEDIDO} WHERE p.estado='cancelado' AND substr(p.cancelado_en,1,10) BETWEEN ? AND ? ORDER BY p.cancelado_en`).all(desde, hasta);
  const ws5 = wb.addWorksheet('Cancelaciones');
  encabezadoHoja(ws5, `Pedidos cancelados · ${titulo}`, sub, 8);
  tabla(ws5, 4, [{ h: 'Fecha', w: 13 }, { h: 'Hora', w: 9 }, { h: 'Pedido', w: 10 }, { h: 'Detalle', w: 46, wrap: true }, { h: 'Pagado', w: 14, fmt: MONEDA }, { h: 'Devuelto', w: 14, fmt: MONEDA }, { h: 'Retenido', w: 14, fmt: MONEDA }, { h: 'Motivo', w: 36, wrap: true }],
    canc.map((c) => [c.cancelado_en.slice(0, 10), c.cancelado_en.slice(11, 16), c.numero, c.detalle, c.total_cents / 100, c.devuelto_cents / 100, (c.total_cents - c.devuelto_cents) / 100, c.motivo]),
    { totales: [false, false, false, false, true, true, true, false] });
  ws5.views = [{ state: 'frozen', ySplit: 4 }];

  // 6. Anuladas
  const ws6 = wb.addWorksheet('Anuladas');
  encabezadoHoja(ws6, `Ventas anuladas · ${titulo}`, 'No se suman a ningún total del libro.', 7);
  tabla(ws6, 4, [{ h: 'Fecha', w: 13 }, { h: 'Hora', w: 9 }, { h: 'Ticket', w: 10 }, { h: 'Detalle', w: 60, wrap: true }, { h: 'Pago', w: 12 }, { h: 'Cajero', w: 14 }, { h: 'Total anulado', w: 16, fmt: MONEDA }],
    db.prepare(LIST).all(desde, hasta, 1).map((v) => [v.fecha, v.hora, v.ticket, v.detalle, v.pago, v.usuario, v.total_cents / 100]));
  ws6.views = [{ state: 'frozen', ySplit: 4 }];
  return wb;
}
const unir2 = (filas, clave) => Object.fromEntries(filas.map((f) => [f[clave], f]));

async function guardarExcel(wb, nombre) {
  const { canceled, filePath } = await dialog.showSaveDialog({ defaultPath: path.join(app.getPath('documents'), nombre), filters: [{ name: 'Excel', extensions: ['xlsx'] }] });
  if (canceled) return { ok: false };
  await wb.xlsx.writeFile(filePath);
  return { ok: true, filePath };
}

module.exports = { registerHandlers };
