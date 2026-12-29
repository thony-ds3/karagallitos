/**
 * licencia.js — Licencia offline con firma Ed25519, período de prueba y
 * ligado opcional a un equipo.
 *
 * La clave pública está incrustada aquí; la clave privada NO se distribuye con
 * la app (vive fuera del repositorio y la usa scripts/generar-licencia.js).
 * Formato de licencia:  KARA1.<payload base64url>.<firma base64url>
 * Payload: { v: 1, cliente, tipo: 'full'|'anual', expira: 'YYYY-MM-DD'|null,
 *            emitida: 'YYYY-MM-DD', equipo?: 'XXXX-XXXX-XXXX' }
 */
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAsH2jniirHkieqKB8ki2nj6ebmEgCNUpcIFgMrFKv1tA=
-----END PUBLIC KEY-----`;

const PREFIJO = 'KARA1';
const DIAS_PRUEBA = 15;

const pad = (n) => String(n).padStart(2, '0');
const fechaAISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hoy = () => new Date().toLocaleDateString('sv-SE');

function parsearFecha(texto) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(texto || ''));
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (d.getFullYear() !== Number(m[1]) || d.getMonth() !== Number(m[2]) - 1 || d.getDate() !== Number(m[3])) return null;
  return d;
}

function sumarDias(texto, dias) {
  const d = parsearFecha(texto);
  if (!d) return texto;
  d.setDate(d.getDate() + dias);
  return fechaAISO(d);
}

function diferenciaDias(desde, hasta) {
  const a = parsearFecha(desde);
  const b = parsearFecha(hasta);
  if (!a || !b) return 0;
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

/** Normaliza un código de equipo a formato XXXX-XXXX-XXXX (12 hex). Devuelve null si no es válido. */
function normalizarEquipo(texto) {
  const hex = String(texto || '').toUpperCase().replace(/[^0-9A-F]/g, '');
  return /^[0-9A-F]{12}$/.test(hex) ? `${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}` : null;
}

/**
 * Código estable del equipo actual (no es un identificador secreto): se usa
 * solo para poder emitir licencias ligadas a esta PC. Si cambia el nombre del
 * equipo o la placa de red, cambia el código y hay que pedir una licencia nueva.
 */
function equipoId() {
  const ifaces = os.networkInterfaces();
  const macs = [];
  Object.keys(ifaces).sort().forEach((nombre) => {
    (ifaces[nombre] || []).forEach((i) => {
      if (!i.internal && i.mac && i.mac !== '00:00:00:00:00:00') macs.push(String(i.mac).toLowerCase());
    });
  });
  const base = [os.hostname(), os.platform(), os.arch(), [...new Set(macs)].sort().join(',')].join('|');
  const hex = crypto.createHash('sha256').update(base).digest('hex').slice(0, 12).toUpperCase();
  return `${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}`;
}

// Estado local persistente (fuera de la base de datos): guarda el inicio de la
// prueba y la última fecha vista. Así, borrar la carpeta de datos de la app no
// reinicia la prueba, y retrasar el reloj del sistema no alarga la vigencia.
function rutaEstado() {
  const dir = process.env.KARA_LICENCIA_ESTADO
    || path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), '.config'), 'Karagallitos');
  return path.join(dir, 'licencia-estado.json');
}

function leerEstadoLocal() {
  try {
    const j = JSON.parse(fs.readFileSync(rutaEstado(), 'utf8'));
    return {
      inicio: parsearFecha(j.inicio) ? j.inicio : null,
      ultimaVez: parsearFecha(j.ultimaVez) ? j.ultimaVez : null,
    };
  } catch (_) {
    return { inicio: null, ultimaVez: null };
  }
}

function guardarEstadoLocal(estado) {
  try {
    const f = rutaEstado();
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, JSON.stringify(estado));
  } catch (_) { /* si no se puede escribir, se sigue usando la base de datos */ }
}

/** Fecha de hoy, pero nunca anterior a la última fecha ya vista (anti-retroceso de reloj). */
function hoyEfectivo() {
  const h = hoy();
  const local = leerEstadoLocal();
  return local.ultimaVez && local.ultimaVez > h ? local.ultimaVez : h;
}

/** Verifica formato, firma, equipo (si la licencia lo indica) y vencimiento. No consulta la base. */
function verificarClave(clave, hoyRef) {
  if (typeof clave !== 'string' || !clave.trim()) return { ok: false, error: 'Ingresa el código de licencia' };
  const partes = clave.trim().split('.');
  if (partes.length !== 3 || partes[0] !== PREFIJO) return { ok: false, error: 'Formato de licencia inválido' };
  const [, payload, firma] = partes;
  try {
    const valida = crypto.verify(null, Buffer.from(payload), PUBLIC_KEY, Buffer.from(firma, 'base64url'));
    if (!valida) return { ok: false, error: 'La firma de la licencia no es válida' };
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data || data.v !== 1 || !data.cliente) return { ok: false, error: 'Contenido de licencia inválido' };
    if (data.equipo) {
      const esperado = normalizarEquipo(data.equipo);
      if (!esperado) return { ok: false, error: 'Código de equipo inválido en la licencia' };
      if (esperado !== normalizarEquipo(equipoId())) {
        return { ok: false, error: `Esta licencia fue emitida para otro equipo (${esperado})` };
      }
    }
    const ref = parsearFecha(hoyRef) ? hoyRef : hoyEfectivo();
    if (data.expira) {
      if (!parsearFecha(data.expira)) return { ok: false, error: 'Fecha de vencimiento inválida' };
      if (data.expira < ref) return { ok: false, error: `La licencia venció el ${data.expira}`, vencida: true, data };
    }
    return { ok: true, data };
  } catch (_) {
    return { ok: false, error: 'No se pudo leer la licencia' };
  }
}

function leerConfig(db, clave) {
  const r = db.prepare('SELECT valor FROM config WHERE clave=?').get(clave);
  return r ? r.valor : null;
}

function guardarConfig(db, clave, valor) {
  const ex = db.prepare('SELECT 1 AS x FROM config WHERE clave=?').get(clave);
  if (ex) db.prepare('UPDATE config SET valor=? WHERE clave=?').run(String(valor), clave);
  else db.prepare('INSERT INTO config (clave, valor) VALUES (?,?)').run(clave, String(valor));
}

/** Estado actual de la licencia: activa | prueba | vencida | invalida. */
function estado(db) {
  const hoyStr = hoy();
  const local = leerEstadoLocal();
  const ef = local.ultimaVez && local.ultimaVez > hoyStr ? local.ultimaVez : hoyStr;

  // Inicio de prueba: el más antiguo entre la base y el estado local.
  let inicio = leerConfig(db, 'licencia_inicio');
  if (!parsearFecha(inicio)) inicio = null;
  if (local.inicio && (!inicio || local.inicio < inicio)) inicio = local.inicio;
  if (!inicio) inicio = hoyStr;
  if (leerConfig(db, 'licencia_inicio') !== inicio) guardarConfig(db, 'licencia_inicio', inicio);
  guardarEstadoLocal({ inicio, ultimaVez: ef });

  const actual = equipoId();
  const clave = leerConfig(db, 'licencia_clave');
  if (clave && String(clave).trim()) {
    const v = verificarClave(clave, ef);
    if (v.ok) {
      const d = v.data;
      const diasRestantes = d.expira ? Math.max(0, diferenciaDias(ef, d.expira)) : null;
      return {
        estado: 'activa',
        cliente: d.cliente,
        tipo: d.tipo || 'completa',
        expira: d.expira || null,
        emitida: d.emitida || null,
        diasRestantes,
        equipo: d.equipo || null,
        equipoActual: actual,
      };
    }
    // Si había una licencia guardada pero venció, se informa como vencida.
    if (v.vencida) return { estado: 'vencida', motivo: 'licencia', vence: v.data.expira, cliente: v.data.cliente, error: v.error, equipoActual: actual };
    return { estado: 'invalida', error: v.error, equipoActual: actual };
  }

  const usados = Math.max(0, diferenciaDias(inicio, ef));
  const restantes = DIAS_PRUEBA - usados;
  const vence = sumarDias(inicio, DIAS_PRUEBA);
  if (restantes <= 0) return { estado: 'vencida', motivo: 'prueba', inicio, vence, diasRestantes: 0, diasPrueba: DIAS_PRUEBA, equipoActual: actual };
  return { estado: 'prueba', inicio, vence, diasRestantes: restantes, diasPrueba: DIAS_PRUEBA, equipoActual: actual };
}

function permitido(est) {
  return est && (est.estado === 'activa' || est.estado === 'prueba');
}

/** Valida y guarda una licencia en config. */
function activar(db, clave) {
  const v = verificarClave(clave, hoyEfectivo());
  if (!v.ok) return { ok: false, error: v.error };
  guardarConfig(db, 'licencia_clave', String(clave).trim());
  return { ok: true, estado: estado(db) };
}

module.exports = {
  PUBLIC_KEY,
  PREFIJO,
  DIAS_PRUEBA,
  verificarClave,
  estado,
  permitido,
  activar,
  sumarDias,
  hoy,
  hoyEfectivo,
  equipoId,
  normalizarEquipo,
  rutaEstado,
};
