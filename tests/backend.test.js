/**
 * backend.test.js — Pruebas del backend con un Electron simulado (mock de
 * ipcMain, dialog, BrowserWindow). Ejecutar con: npm test
 *
 * Cubre: login, bloqueo y cambio de clave; permisos de cajero contra cada
 * función de admin; pedidos sin venta; entrega que registra la venta;
 * cancelación con devolución; validación de precios; precio de combo de la
 * BD; rollback; numeración sin choques; semanas y rangos; contenido real del
 * Excel; persistencia al reabrir la base.
 */
const Module = require('module');
const fs = require('fs');
const os = require('os');
const path = require('path');

// ---------- Mock de electron ----------
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'kara-test-'));
const handlers = {};
const errorBoxes = [];

const mockWebContents = () => ({
  print: async () => ({}),
  send: () => {},
  on: (event, cb) => { if (event === 'did-finish-load') cb(); },
});

const mockElectron = {
  app: {
    getPath: (name) => path.join(TMP, name),
    on: () => {},
    quit: () => {},
    whenReady: async () => {},
    disableHardwareAcceleration: () => {},
    requestSingleInstanceLock: () => true,
    setName: () => {},
  },
  ipcMain: {
    handle: (canal, fn) => { handlers[canal] = fn; },
    removeHandler: () => {},
    on: () => {},
  },
  dialog: {
    showErrorBox: (title, content) => { errorBoxes.push({ title, content }); },
    showSaveDialog: async () => ({ canceled: false, filePath: path.join(TMP, 'reporte-gestion.xlsx') }),
  },
  BrowserWindow: class {
    static getAllWindows() { return []; }
    constructor() { this.webContents = mockWebContents(); }
    loadURL() {}
    loadFile() {}
    show() {}
    focus() {}
    destroy() {}
  },
  shell: { openExternal: () => {} },
};

const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'electron') return mockElectron;
  return origLoad.apply(this, arguments);
};

// ---------- Cargar módulos del backend ----------
const dbw = require('../electron/db');
const v = require('../electron/validaciones');
const reportes = require('../electron/reportes');
const { registerHandlers } = require('../electron/handlers');

// ---------- Mini runner ----------
let passed = 0;
let failed = 0;
const failures = [];

function check(cond, nombre, detalle) {
  if (cond) {
    passed += 1;
    console.log(`  ✓ ${nombre}`);
  } else {
    failed += 1;
    failures.push(`${nombre} ${detalle || ''}`);
    console.log(`  ✗ ${nombre} ${detalle || ''}`);
  }
}

async function ok(canal, arg, nombre) {
  const res = await handlers[canal](null, arg);
  if (!res || res.ok !== true) {
    throw new Error(`FAIL ${canal} (${nombre || '?'}): ${res ? res.error : 'respuesta vacía'}`);
  }
  return res.data;
}

async function falla(canal, arg, nombre) {
  const res = await handlers[canal](null, arg);
  if (!res || res.ok === true) {
    throw new Error(`Esperaba error en ${canal} (${nombre || '?'}) pero éxito`);
  }
  return res.error;
}

function section(titulo) {
  console.log(`\n== ${titulo} ==`);
}

function fechaActual() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// ---------- Arranque ----------
async function main() {
  await dbw.initDatabase(TMP);
  registerHandlers();

  section('1. Inicio, admin por defecto y cambio de clave obligatorio');
  let s = await ok('login', { usuario: 'admin', clave: 'admin123' }, 'login admin/admin123');
  check(s.rol === 'admin', 'login devuelve rol admin');
  check(s.debeCambiarClave === true, 'Primer ingreso exige cambio de clave');

  // Mientras no cambie la clave, el backend bloquea todo lo demás.
  await falla('productos:listar', undefined, 'bloqueo pre-cambio de clave');

  await ok('changeClave', { actual: 'admin123', nueva: 'admin456' }, 'cambio de clave');
  s = await ok('getSession', undefined, 'getSession');
  check(s.debeCambiarClave === false, 'Cambio de clave libera la sesión');
  check(s.usuario === 'admin', 'Sesión del admin correcta');

  // La nueva clave no puede ser la inicial ni menor a 6.
  await falla('login', { usuario: 'admin', clave: 'admin123' }, 'clave inicial ya no sirve');
  const errClav = await falla('changeClave', { actual: 'admin456', nueva: 'admin123' }, 'clave igual a la inicial');
  check(/inicial/.test(errClav), 'rechaza contraseña igual a la inicial');
  await falla('changeClave', { actual: 'admin456', nueva: '123' }, 'clave menor a 6');

  section('2. Bloqueo por 5 intentos fallidos y restablecimiento');
  for (let i = 0; i < 4; i += 1) {
    await falla('login', { usuario: 'admin', clave: 'mala' }, `intento ${i + 1}`);
  }
  const errBloq = await falla('login', { usuario: 'admin', clave: 'admin456' }, 'quinto intento bloquea');
  check(/bloquead/i.test(errBloq), '5 intentos bloquean la cuenta');
  const errAun = await falla('login', { usuario: 'admin', clave: 'admin456' }, 'correcta tras bloqueo');
  check(/bloquead/i.test(errAun), 'Cuenta sigue bloqueada tras bloqueo');

  // La sesión admin previa (en memoria) puede restablecer la clave del bloqueado.
  const reset = await ok('usuarios:resetClave', { id: 1 }, 'reset de clave (desbloquea)');
  check(typeof reset.clave === 'string' && reset.clave.length >= 6, 'reset genera clave temporal');
  await falla('login', { usuario: 'admin', clave: 'admin456' }, 'clave anterior ya no sirve');
  const s2 = await ok('login', { usuario: 'admin', clave: reset.clave }, 'login con clave temporal');
  check(s2.debeCambiarClave === true, 'clave restablecida exige cambio al entrar');
  await ok('changeClave', { actual: reset.clave, nueva: 'admin456' }, 'cambio tras reset');

  section('3. Productos y validación de precios');
  await ok('productos:guardar', { nombre: 'Pollo entero', categoria: 'Platos', presentacion: '1 pollo', precio: '40.00', precioCombo: '48.00' }, 'producto con combo');
  await ok('productos:guardar', { nombre: '1/4 pollo + papas', categoria: 'Platos', presentacion: '', precio: '15.00' }, 'producto sin combo (nombre con signos)');
  await ok('productos:guardar', { nombre: 'Refresco grande', categoria: 'Refrescos', precio: '8.00' }, 'refresco');
  await ok('productos:guardar', { nombre: 'Aderezo extra', categoria: 'Extras', precio: '3.00' }, 'extra');

  const productos = await ok('productos:listar', undefined, 'listar productos');
  check(productos.length === 4, '4 productos registrados');
  const pollo = productos.find((p) => p.nombre === 'Pollo entero');
  check(pollo.precio_cents === 4000 && pollo.precio_con_refresco_cents === 4800, 'precios guardados en centavos');

  // Casos de validación de precio
  const casosPrecio = [
    ['-5', false], ['+5', false], ['abc', false], ['1e5', false], ['', false],
    ['0', false], ['5.555', false], ['12,50', true], ['9999999.99', true],
    ['10000000', false], ['1.23', true], ['0,01', true], ['2,0', true],
  ];
  for (const [texto, debeFuncionar] of casosPrecio) {
    const arg = { nombre: 'P-test', categoria: 'Extras', precio: texto };
    if (debeFuncionar) {
      await ok('productos:guardar', arg, `precio "${texto}" aceptado`);
    } else {
      const err = await falla('productos:guardar', arg, `precio "${texto}" rechazado`);
      check(/precio/i.test(err), `precio "${texto}" rechazado con motivo`);
    }
  }
  // Nombre sin restricción de caracteres
  await ok('productos:guardar', { nombre: '1/4 pollo + papas (x2)!', categoria: 'Platos', precio: '20.00' }, 'nombre con números/signos aceptado');
  await falla('productos:guardar', { nombre: '  ', categoria: 'Platos', precio: '20.00' }, 'nombre obligatorio');
  await falla('productos:guardar', { nombre: 'X', categoria: 'Platos', precio: '10.00', precioCombo: '9.00' }, 'combo menor al solo');
  await falla('productos:guardar', { nombre: 'X', categoria: 'Platos', precio: '10.00', precioCombo: '10.00' }, 'combo igual al solo');
  await ok('productos:guardar', { nombre: 'X', categoria: 'Platos', precio: '10.00', precioCombo: '11.00' }, 'combo mayor al solo');
  await falla('productos:guardar', { nombre: 'X', categoria: 'Otros', precio: '10.00' }, 'categoría inválida');

  // Limpiar productos de prueba para no contaminar los reportes
  const todos = await ok('productos:listar', undefined, 'listar');
  for (const p of todos) {
    if (['P-test', 'X'].includes(p.nombre)) await ok('productos:eliminar', { id: p.id }, 'baja producto prueba');
  }
  const productoFinal = await ok('productos:listar', undefined, 'productos finales');
  check(productoFinal.length === 5, '5 productos activos (4 iniciales + 1 nombre con signos)');

  section('3bis. Configuración del negocio (dirección/teléfono del ticket)');
  const ticketMod = require('../electron/ticket');
  let cfg = await ok('config:obtener', undefined, 'config por defecto');
  check(cfg.direccion === '[DIRECCIÓN]' && cfg.telefono === '[TELÉFONO]', 'config por defecto = marcadores');
  await ok('config:guardar', { direccion: 'Av. Mariscal Santa Cruz 123', telefono: '+591 70000000' }, 'guardar config');
  cfg = await ok('config:obtener', undefined, 'config guardada');
  check(cfg.direccion === 'Av. Mariscal Santa Cruz 123', 'config direccion guardada');
  check(cfg.telefono === '+591 70000000', 'config telefono guardada');
  await falla('config:guardar', { direccion: '  ', telefono: 'x' }, 'direccion obligatoria');
  await falla('config:guardar', { direccion: 'x'.repeat(121), telefono: 'x' }, 'direccion larga');
  await falla('config:guardar', { direccion: 'x', telefono: 'y'.repeat(41) }, 'telefono largo');
  const htmlCfg = ticketMod.buildTicketHtml(
    { numero: 42, fecha: '2026-01-01', hora: '10:00', usuario: 'admin', pago: 'Efectivo', total_cents: 10000, items: [] },
    cfg
  );
  check(htmlCfg.includes('Av. Mariscal Santa Cruz 123'), 'ticket muestra dirección configurada');
  check(htmlCfg.includes('+591 70000000'), 'ticket muestra teléfono configurado');
  const htmlDef = ticketMod.buildTicketHtml(
    { numero: 1, fecha: 'x', hora: 'y', usuario: 'u', pago: 'Efectivo', total_cents: 100, items: [] },
    null
  );
  check(htmlDef.includes('[DIRECCIÓN]') && htmlDef.includes('[TELÉFONO]'), 'ticket sin config muestra marcadores');

  section('4. Creación de pedido SIN registrar venta');
  const p1 = await ok('pedidos:crear', { items: [{ productoId: pollo.id, cantidad: 2 }], pago: 'Efectivo' }, 'pedido 1');
  check(p1.numero === 1, 'pedido Nº 1');
  check(p1.total_cents === 8000, 'total 2 pollos = 8000 cents');
  let ventas = await ok('ventas:listar', {}, 'listar ventas');
  check(ventas.length === 0, 'NO hay venta tras cobrar el pedido');

  section('5. Precio de combo tomado de la base de datos');
  const refrescoId = productos.find((x) => x.nombre === 'Refresco grande').id;
  const p2 = await ok('pedidos:crear', {
    items: [{ productoId: pollo.id, cantidad: 1, combo: 1 }, { productoId: refrescoId, cantidad: 2 }],
    pago: 'QR',
  }, 'pedido 2 con combo');
  check(p2.numero === 2, 'pedido Nº 2');
  check(p2.total_cents === 4800 + 1600, 'combo cobra precio_con_refresco_cents de la BD (4800)');
  const lineaCombo = p2.items.find((i) => i.combo === 1);
  check(lineaCombo.nombre === 'Combo: Pollo entero + refresco', 'línea combo con nombre correcto');

  // Precio enviado desde la pantalla se ignora
  const p2b = await ok('pedidos:crear', {
    items: [{ productoId: pollo.id, cantidad: 1, combo: 1, precio: 1, precioCents: 1 }],
    pago: 'Efectivo',
  }, 'pedido con precio fake');
  check(p2b.total_cents === 4800, 'precio inyectado desde pantalla ignorado');
  await ok('pedidos:cancelar', { numero: p2b.numero, motivo: 'prueba de precio ignorado', devuelto: '0' }, 'cancelar pedido fake precio');

  // Mismo plato suelto y combo en líneas distintas
  const p2c = await ok('pedidos:crear', {
    items: [{ productoId: pollo.id, cantidad: 1 }, { productoId: pollo.id, cantidad: 1, combo: 1 }],
    pago: 'Efectivo',
  }, 'pedido con plato suelto + combo');
  check(p2c.items.length === 2, 'mismo plato en dos líneas distintas');
  await ok('pedidos:cancelar', { numero: p2c.numero, motivo: 'prueba líneas', devuelto: '0' }, 'cancelar');

  // Plato sin precio de combo no admite combo
  const sinCombo = productos.find((x) => x.nombre === '1/4 pollo + papas');
  const errNoCombo = await falla('pedidos:crear', { items: [{ productoId: sinCombo.id, cantidad: 1, combo: 1 }], pago: 'Efectivo' }, 'combo sin precio');
  check(/combo/i.test(errNoCombo), 'plato sin precio de combo rechaza combo');

  section('6. Rollback ante productos inválidos');
  const antes = (await ok('pedidos:listar', {}, 'listar pedidos')).length;
  await falla('pedidos:crear', { items: [{ productoId: pollo.id, cantidad: 1 }, { productoId: 9999, cantidad: 1 }], pago: 'Efectivo' }, 'producto inválido');
  const después = (await ok('pedidos:listar', {}, 'listar pedidos')).length;
  check(antes === después, 'no se crea el pedido (rollback)');
  await falla('pedidos:crear', { items: [{ productoId: pollo.id, cantidad: 0 }], pago: 'Efectivo' }, 'cantidad inválida');
  await falla('pedidos:crear', { items: [], pago: 'Efectivo' }, 'pedido vacío');
  await falla('pedidos:crear', { items: [{ productoId: pollo.id, cantidad: 1 }], pago: 'Tarjeta' }, 'pago inválido');

  section('7. Entrega que registra la venta');
  const ent = await ok('pedidos:entregar', { numero: p1.numero }, 'entregar pedido 1');
  check(ent.ticket === 1, 'venta con ticket = número de pedido');
  ventas = await ok('ventas:listar', {}, 'listar ventas');
  check(ventas.length === 1, '1 venta registrada tras entrega');
  check(ventas[0].anulada === 0, 'venta no anulada');
  await falla('pedidos:entregar', { numero: p1.numero }, 'entregar dos veces');

  section('8. Cancelación con devolución');
  await falla('pedidos:cancelar', { numero: p2.numero, motivo: 'ab', devuelto: '0' }, 'motivo menor a 3');
  await falla('pedidos:cancelar', { numero: p2.numero, motivo: 'x'.repeat(201), devuelto: '0' }, 'motivo mayor a 200');
  const errDev = await falla('pedidos:cancelar', { numero: p2.numero, motivo: 'cliente se retiró', devuelto: '999.00' }, 'devuelto mayor a lo pagado');
  check(/devuelto|supera/i.test(errDev), 'devuelto > pagado rechazado');
  await falla('pedidos:cancelar', { numero: p2.numero, motivo: 'cliente se retiró', devuelto: '5,555' }, 'devuelto con 3 decimales');
  const cancel = await ok('pedidos:cancelar', { numero: p2.numero, motivo: 'cliente se retiró', devuelto: '64.00' }, 'cancelar con devolución');
  check(cancel.devuelto_cents === 6400, 'devuelto registrado en centavos');
  ventas = await ok('ventas:listar', {}, 'listar ventas');
  check(ventas.length === 1, 'cancelación NO genera venta');
  await falla('pedidos:cancelar', { numero: p2.numero, motivo: 'otra vez', devuelto: '0' }, 'cancelar pedido ya cancelado');

  section('9. Numeración correlativa sin choques');
  const nums = [];
  for (let i = 0; i < 3; i += 1) {
    const p = await ok('pedidos:crear', { items: [{ productoId: sinCombo.id, cantidad: 1 }], pago: 'Efectivo' }, 'pedido de numeración');
    nums.push(p.numero);
    if (i === 0) await ok('pedidos:entregar', { numero: p.numero }, 'entregar pedido nuevo');
    if (i === 1) await ok('pedidos:cancelar', { numero: p.numero, motivo: 'prueba numeración', devuelto: '0' }, 'cancelar pedido nuevo');
  }
  check(nums[0] === 5 && nums[1] === 6 && nums[2] === 7, `numeración continua 5,6,7 sin saltos (got ${nums.join(',')})`);
  const todosPed = await ok('pedidos:listar', {}, 'listar pedidos');
  const numSet = new Set(todosPed.map((p) => p.numero));
  check(numSet.size === todosPed.length, 'no hay números repetidos en pedidos');
  const todosVen = await ok('ventas:listar', {}, 'listar ventas');
  const ticketSet = new Set(todosVen.map((v) => v.ticket));
  for (const t of ticketSet) {
    const ped = todosPed.find((p) => p.numero === t);
    check(!!ped && ped.estado === 'entregado', `ticket ${t} ↔ pedido ${t} entregado`);
  }
  const entPed = todosPed.filter((p) => p.estado === 'entregado');
  check(entPed.every((p) => ticketSet.has(p.numero)), 'todos los pedidos entregados tienen venta');

  section('10. Cajero: permisos contra cada función de admin');
  await ok('usuarios:guardar', { usuario: 'cajero1', rol: 'cajero', activo: true, clave: 'cajero123' }, 'crear cajero');
  const sesionAdmin = await ok('login', { usuario: 'admin', clave: 'admin456' }, 'login admin');
  check(sesionAdmin.rol === 'admin', 'admin logueado');
  const sesionCaj = await ok('login', { usuario: 'cajero1', clave: 'cajero123' }, 'login cajero');
  check(sesionCaj.rol === 'cajero', 'cajero logueado');

  // Cajero sí puede:
  const cjPed = await ok('pedidos:listar', {}, 'cajero lista pedidos');
  check(cjPed.length > 0, 'cajero ve pedidos');
  const cp = await ok('pedidos:crear', { items: [{ productoId: sinCombo.id, cantidad: 1 }], pago: 'Efectivo' }, 'cajero crea pedido');
  await ok('pedidos:entregar', { numero: cp.numero }, 'cajero entrega');
  const cp2 = await ok('pedidos:crear', { items: [{ productoId: sinCombo.id, cantidad: 1 }], pago: 'Efectivo' }, 'cajero crea pedido 2');
  await ok('pedidos:cancelar', { numero: cp2.numero, motivo: 'prueba cajero', devuelto: '0' }, 'cajero cancela');
  // Cajero marca listo en un pedido pendiente (el Nº 7 del admin)
  await ok('pedidos:marcarListo', { numero: 7 }, 'cajero marca listo');

  // Cajero sí puede VER productos (lectura, para cobrar) pero NO editarlos
  const cjProd = await ok('productos:listar', undefined, 'cajero lista productos');
  check(cjProd.length > 0, 'cajero ve productos para vender');
  await falla('productos:guardar', { nombre: 'X', categoria: 'Platos', precio: '10.00' }, 'cajero guardar producto');
  await falla('productos:eliminar', { id: 1 }, 'cajero eliminar producto');
  await falla('productos:exportarExcel', undefined, 'cajero exportar catálogo');
  await falla('usuarios:listar', undefined, 'cajero usuarios');
  await falla('usuarios:guardar', { usuario: 'hack', rol: 'admin', activo: true, clave: 'hack123' }, 'cajero crear usuario');
  await falla('usuarios:resetClave', { id: 1 }, 'cajero reset clave');
  await falla('ventas:listar', {}, 'cajero ventas');
  await falla('reporte:diario', { fecha: fechaActual() }, 'cajero reporte');
  await falla('ventas:anular', { ticket: 1 }, 'cajero anular');
  await falla('gestiones:resumen', {}, 'cajero gestiones');
  await falla('gestiones:excel', { scope: 'rango', desde: '2026-01-01', hasta: '2026-12-31' }, 'cajero excel gestiones');
  await falla('admin:respaldo', undefined, 'cajero respaldo');
  await falla('admin:abrirCocina', undefined, 'cajero abrir cocina');
  await falla('config:guardar', { direccion: 'x', telefono: 'y' }, 'cajero guardar config');
  // El cajero sí puede LEER la config (aparece en sus tickets)
  const cjCfg = await ok('config:obtener', undefined, 'cajero leer config');
  check(cjCfg.direccion === 'Av. Mariscal Santa Cruz 123', 'cajero ve config del negocio');

  // El admin sí puede todo
  await ok('login', { usuario: 'admin', clave: 'admin456' }, 'login admin (re)');
  await ok('usuarios:listar', undefined, 'admin lista usuarios');
  await ok('productos:listar', undefined, 'admin lista productos');
  await ok('ventas:listar', {}, 'admin lista ventas');
  await ok('reporte:diario', { fecha: fechaActual() }, 'admin reporte');
  await ok('gestiones:resumen', {}, 'admin gestiones');
  await ok('admin:respaldo', undefined, 'admin respaldo manual');

  section('11. Reporte diario');
  const rep = await ok('reporte:diario', { fecha: fechaActual() }, 'reporte del día');
  check(rep.fecha === fechaActual(), 'fecha correcta');
  check(rep.ventasEntregadas.length === 3, `3 ventas entregadas del día (got ${rep.ventasEntregadas.length})`);
  const esperadoIngreso = rep.ventasEntregadas.reduce((s, x) => s + x.total_cents, 0);
  check(rep.ingresadoCents === esperadoIngreso, 'ingresado = suma de ventas entregadas');
  check(rep.devueltoCents === 6400, 'devuelto de cancelaciones del día (6400)');
  check(rep.promedioTicketCents === Math.round(rep.ingresadoCents / rep.ventasEntregadas.length), 'promedio por ticket');
  check(typeof rep.pendientes === 'number', 'pedidos pendientes del día');

  section('12. Anulación de venta (admin, sin borrar)');
  // Entregar un pedido con combo para luego anular su venta (no afecta el conteo de pollo)
  const pComb = await ok('pedidos:crear', { items: [{ productoId: pollo.id, cantidad: 1, combo: 1 }], pago: 'Efectivo' }, 'pedido combo entregable');
  const entComb = await ok('pedidos:entregar', { numero: pComb.numero }, 'entregar combo');
  const repBefore = await ok('reporte:diario', { fecha: fechaActual() }, 'reporte antes de anular');
  check(repBefore.ventasEntregadas.some((x) => x.ticket === pComb.numero), 'venta combo en reporte');
  await ok('ventas:anular', { ticket: pComb.numero }, 'anular venta combo');
  await falla('ventas:anular', { ticket: pComb.numero }, 'anular dos veces');
  const rep2 = await ok('reporte:diario', { fecha: fechaActual() }, 'reporte tras anulación');
  check(!rep2.ventasEntregadas.some((x) => x.ticket === pComb.numero), 'venta anulada excluida del reporte');
  const venAn = await ok('ventas:listar', { anuladas: true }, 'ventas anuladas');
  check(venAn.some((x) => x.ticket === pComb.numero), 'venta anulada sigue registrada (marcada)');

  section('13. Gestiones: semanas y rangos');
  const anio = new Date().getFullYear();
  const semanas = reportes.semanasDelMes(anio, 11);
  check(semanas.length === 5, 'noviembre tiene 5 semanas (29-fin)');
  check(semanas[0].inicio === `${anio}-11-01` && semanas[0].fin === `${anio}-11-07`, 'semana 1: 1-7');
  check(semanas[4].inicio === `${anio}-11-29` && semanas[4].fin === `${anio}-11-30`, 'semana 5: 29-fin');
  const semFeb = reportes.semanasDelMes(anio, 2);
  check(semFeb.length === 4, 'febrero 2026 tiene 4 semanas');

  const ges = await ok('gestiones:resumen', { desde: `${anio}-01-01`, hasta: `${anio}-12-31` }, 'gestión del año');
  check(ges.indicadores.tickets === 3, `tickets de la gestión = 3 (got ${ges.indicadores.tickets})`);
  check(ges.indicadores.devueltoCents === 6400, 'devuelto total de gestión');
  // Ventas no anuladas: venta 1 (2 pollos), venta 5 (1/4 pollo), venta cp (1/4 pollo)
  check(ges.indicadores.ingresadoCents === 8000 + 1500 + 1500, 'ingresado = 11000');
  // Unidades: 2 + 1 + 1 = 4
  check(ges.indicadores.unidades === 4, `unidades vendidas = 4 (got ${ges.indicadores.unidades})`);
  const pp = ges.porProducto.find((x) => x.nombre === 'Pollo entero');
  check(pp && pp.cantidad === 2, 'unidades del plato "Pollo entero" = 2');
  check(pp && pp.importeCents === 8000, 'importe del plato = 8000');
  check(pp && pp.pct > 0, 'porcentaje del total calculado');
  const cuar = ges.porProducto.find((x) => x.nombre === '1/4 pollo + papas');
  check(cuar && cuar.cantidad === 2 && cuar.importeCents === 3000, 'cuartos de pollo vendidos');
  await falla('gestiones:resumen', { desde: `${anio}-12-31`, hasta: `${anio}-01-01` }, 'rango invertido');

  section('14. Excel real: hojas, totales, fórmulas');
  const excelPath = path.join(TMP, 'reporte-gestion.xlsx');
  const excelRes = await ok('gestiones:excel', { scope: 'rango', desde: `${anio}-01-01`, hasta: `${anio}-12-31` }, 'descargar Excel gestión');
  check(excelRes.archivo === excelPath, 'archivo escrito');
  const ExcelJS = require('exceljs');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(excelPath);
  check(
    wb.worksheets.map((w) => w.name).join(',') === 'Resumen,Semanas,Detalle de ventas,Productos,Cancelaciones,Anuladas',
    `las 6 hojas del libro (got ${wb.worksheets.map((w) => w.name).join(',')})`
  );
  const resumenSheet = wb.getWorksheet('Resumen');
  const colA = resumenSheet.getColumn(1).values;
  const totalRowResumen = colA.findIndex((x) => x && String(x).startsWith('TOTAL'));
  check(totalRowResumen > 0, 'fila TOTAL en Resumen');
  check(String(resumenSheet.getRow(totalRowResumen).getCell(3).value || '').startsWith('=SUM('), 'TOTAL Resumen con fórmula SUM');
  const detalleSheet = wb.getWorksheet('Detalle de ventas');
  const totalDet = detalleSheet.getColumn(1).values.findIndex((x) => x && String(x).startsWith('TOTAL'));
  check(String(detalleSheet.getRow(totalDet).getCell(8).value || '').startsWith('=SUM('), 'TOTAL Detalle con fórmula SUM');
  check(detalleSheet.views && detalleSheet.views.length > 0 && detalleSheet.views[0].state === 'frozen', 'primera fila fija en Detalle');
  check(detalleSheet.autoFilter !== undefined, 'filtros en Detalle');
  const prodSheet = wb.getWorksheet('Productos');
  const nombresCol = prodSheet.getColumn(1).values;
  check(nombresCol.some((x) => x === 'Pollo entero'), 'Productos: fila del plato');
  const polloRow = nombresCol.indexOf('Pollo entero');
  check(prodSheet.getRow(polloRow).getCell(3).value === 2, 'Productos: cantidad 2');
  check(prodSheet.getRow(polloRow).getCell(4).value === 80, 'Productos: importe 80.00');
  const cancSheet = wb.getWorksheet('Cancelaciones');
  check(cancSheet.getColumn(1).values.some((x) => x === p2.numero), 'Cancelaciones: pedido cancelado');
  const anuSheet = wb.getWorksheet('Anuladas');
  check(anuSheet.getColumn(1).values.some((x) => x === pComb.numero), 'Anuladas: ticket del combo anulada');
  const semSheet = wb.getWorksheet('Semanas');
  check(semSheet.getColumn(1).values.some((x) => x && String(x).includes('nov')), 'Semanas: bucket de noviembre');

  // Excel de catálogo
  const catRes = await ok('productos:exportarExcel', undefined, 'exportar catálogo');
  const catWb = new ExcelJS.Workbook();
  await catWb.xlsx.readFile(catRes.archivo);
  const catSheet = catWb.getWorksheet('Catálogo');
  check(catSheet.getColumn(1).values.some((x) => x === 'Pollo entero'), 'catálogo contiene pollo');

  section('15. Cocina');
  const cocina = await ok('cocina:listar', undefined, 'cocina lista');
  check(cocina.length > 0, 'cocina muestra pedidos pendientes');
  check(cocina.every((p) => p.estado === 'pendiente'), 'cocina solo muestra pendientes');
  check(typeof cocina[0].minutos === 'number' && cocina[0].minutos >= 0, 'minutos de espera calculados');
  check(cocina.some((p) => p.listo === true), 'cocina muestra el pedido marcado listo');

  section('16. Persistencia al reabrir la base');
  const dbFile = dbw.getDbPath();
  check(fs.existsSync(dbFile), 'archivo de base existe');
  const respDir = dbw.getBackupDir();
  check(fs.existsSync(respDir), 'carpeta respaldos existe');
  dbw.closeDatabase();
  await dbw.initDatabase(TMP);
  registerHandlers();
  const sesionAfter = await ok('login', { usuario: 'admin', clave: 'admin456' }, 'login tras reopen');
  check(sesionAfter.rol === 'admin', 'admin persiste');
  const prodsAfter = await ok('productos:listar', undefined, 'productos tras reopen');
  check(prodsAfter.length === 5, 'productos persisten');
  const ventsAfter = await ok('ventas:listar', {}, 'ventas tras reopen');
  check(ventsAfter.length >= 2, 'ventas persisten');
  const pedidosAfter = await ok('pedidos:listar', {}, 'pedidos tras reopen');
  check(pedidosAfter.some((p) => p.numero === p1.numero), 'pedidos persisten');
  const gesAfter = await ok('gestiones:resumen', { desde: `${anio}-01-01`, hasta: `${anio}-12-31` }, 'gestión tras reopen');
  check(gesAfter.indicadores.tickets === ges.indicadores.tickets, 'todos los totales persisten');
  check(gesAfter.porProducto.find((x) => x.nombre === 'Pollo entero').cantidad === 2, 'unidades del producto persisten');
  const cfgAfter = await ok('config:obtener', undefined, 'config tras reopen');
  check(cfgAfter.direccion === 'Av. Mariscal Santa Cruz 123', 'config del negocio persiste');

  section('17. Detalles de negocio');
  await falla('usuarios:guardar', { usuario: 'AB', rol: 'cajero', activo: true, clave: 'abc1234' }, 'usuario 2 chars');
  await falla('usuarios:guardar', { usuario: 'usuario_muy_largo_mas_de_20', rol: 'cajero', activo: true, clave: 'abc1234' }, 'usuario >20 chars');
  const adminId = (await ok('usuarios:listar', undefined, 'usuarios')).find((u) => u.rol === 'admin' && u.activo).id;
  await falla('usuarios:guardar', { id: adminId, usuario: 'admin', rol: 'cajero', activo: true }, 'quitar último admin');
  const err1 = await falla('login', { usuario: 'noexiste', clave: 'x' }, 'login inexistente');
  const err2 = await falla('login', { usuario: 'admin', clave: 'x' }, 'login malísima');
  check(err1.includes('incorrectos') && err2.includes('incorrectos'), 'mensajes genéricos sin revelar usuario');
  // Validación directa de la función compartida
  const casos = [
    ['-5', false], ['+5', false], ['abc', false], ['1e5', false], ['', false],
    ['0', false], ['5.555', false], ['12,50', true], ['0,00', false],
  ];
  for (const [texto, debe] of casos) {
    let res;
    try {
      res = v.precioCents(texto, { obligatorio: true });
    } catch (e) {
      res = null;
    }
    check(debe ? typeof res === 'number' : res === null, `validaciones.precioCents("${texto}")`);
  }
  check(v.precioCents('12,50') === 1250, 'validaciones: 12,50 -> 1250 cents');

  section('18. Sanitización de precio del FRONTEND (módulo puro)');
  const utils = await import('../src/utils.js');
  const casosSanitizar = [
    ['-5', '5'], ['+5', '5'], ['abc', ''], ['1e5', '15'], ['', ''],
    ['0', '0'], ['5.555', '5.55'], ['12,50', '12.50'], ['5.', '5'],
    ['2.0099', '2.00'], ['99999999', '9999999'], ['5.5.5', '5.55'],
    ['1,2,3', '1.23'], ['-0,50', '0.50'],
  ];
  for (const [entrada, esperado] of casosSanitizar) {
    const got = utils.sanitizarPrecio(entrada);
    check(got === esperado, `sanitizarPrecio("${entrada}") = "${got}" (esperado "${esperado}")`);
  }
  // Validación frontend-backend coherente
  for (const [texto, debe] of [['12,50', true], ['', false], ['0', false], ['abc', false], ['5.555', false]]) {
    const res = utils.validarPrecioTexto(texto);
    check(debe ? res.ok === true : res.ok === false, `validarPrecioTexto frontend ("${texto}")`);
  }
  // Semanas del frontend
  const semFront = utils.semanasDelMes(2026, 11);
  check(semFront.length === 5 && semFront[4].fin === '2026-11-30', 'semanasDelMes frontend');

  section('19. CLI crear-usuario (sin Electron)');
  const { execFileSync } = require('child_process');
  const cliDir = path.join(TMP, 'cli-data');
  const cliScript = path.join(__dirname, '..', 'scripts', 'crear-usuario.js');

  // IMPORTANTE: sql.js guarda la base en memoria. Si el test mantiene la base
  // abierta mientras el CLI (proceso aparte) escribe al archivo, el
  // closeDatabase() del test persiste su estado en memoria y PISA los cambios
  // del CLI. Por eso se cierra la base del test ANTES de cada invocación del
  // CLI, para que el CLI sea el último escritor y el re-abrir lea sus cambios.
  dbw.closeDatabase();

  // CREAR dueno
  const out1 = execFileSync(process.execPath, [
    cliScript, '--data', cliDir, '--usuario', 'dueno', '--clave', 'dueno1234', '--rol', 'admin',
  ], { encoding: 'utf8' });
  check(out1.includes('creado'), 'CLI crea usuario (output)');
  await dbw.initDatabase(cliDir);
  registerHandlers();
  const sesDueno = await ok('login', { usuario: 'dueno', clave: 'dueno1234' }, 'login con usuario CLI');
  check(sesDueno.rol === 'admin', 'CLI rol admin');
  check(sesDueno.debeCambiarClave === true, 'CLI marca cambio obligatorio');

  // RESETEAR dueno con --sin-cambio-obligatorio
  dbw.closeDatabase();
  execFileSync(process.execPath, [
    cliScript, '--data', cliDir, '--usuario', 'dueno', '--clave', 'dueno1234', '--rol', 'admin', '--sin-cambio-obligatorio',
  ], { encoding: 'utf8' });
  await dbw.initDatabase(cliDir);
  registerHandlers();
  const sesDueno2 = await ok('login', { usuario: 'dueno', clave: 'dueno1234' }, 'login tras --sin-cambio');
  check(sesDueno2.debeCambiarClave === false, 'flag --sin-cambio-obligatorio funciona');

  // Validaciones del CLI (usuario inválido)
  dbw.closeDatabase();
  let cliErr = '';
  try {
    execFileSync(process.execPath, [
      cliScript, '--data', cliDir, '--usuario', 'AB', '--clave', 'abc123', '--rol', 'admin',
    ], { encoding: 'utf8' });
  } catch (e) {
    cliErr = (e.stdout || '') + (e.stderr || '');
  }
  check(cliErr.length > 0, 'CLI rechaza usuario inválido');

  // CREAR cajerocli
  const outCj = execFileSync(process.execPath, [
    cliScript, '--data', cliDir, '--usuario', 'cajerocli', '--clave', 'cajero123', '--rol', 'cajero', '--sin-cambio-obligatorio',
  ], { encoding: 'utf8' });
  check(outCj.includes('creado'), 'CLI crea cajero (output)');
  await dbw.initDatabase(cliDir);
  registerHandlers();
  const sesCli = await ok('login', { usuario: 'cajerocli', clave: 'cajero123' }, 'login cajero CLI');
  check(sesCli.rol === 'cajero', 'CLI rol cajero');
  check(sesCli.debeCambiarClave === false, 'CLI --sin-cambio en cajero');

  // El admin por defecto queda intacto en la base del CLI
  const sesAdminCli = await ok('login', { usuario: 'admin', clave: 'admin123' }, 'admin por defecto del CLI');
  check(sesAdminCli.debeCambiarClave === true, 'admin por defecto del CLI con cambio obligatorio');
  dbw.closeDatabase();

  // Resultado
  console.log('\n================ RESULTADO ================');
  console.log(`Pasadas: ${passed} · Fallidas: ${failed}`);
  if (failures.length) {
    console.log('\nFallos:');
    for (const f of failures) console.log('  - ' + f);
  }
  console.log(`Ruta temp: ${TMP}`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('\nERROR INESPERADO:', err);
  process.exit(1);
});
