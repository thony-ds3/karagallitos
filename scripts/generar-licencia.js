#!/usr/bin/env node
/**
 * scripts/generar-licencia.js — Genera códigos de licencia firmados para
 * K'aragallitos. La clave privada NO está en el repositorio.
 *
 * Uso:
 *   node scripts/generar-licencia.js --cliente "Pollería El Buen Sabor" --tipo full
 *   node scripts/generar-licencia.js --cliente "Pollería El Buen Sabor" --tipo anual --dias 365
 *   node scripts/generar-licencia.js --cliente "Pollería El Buen Sabor" --tipo full --este-equipo
 *
 * Opciones:
 *   --cliente <texto>       obligatorio (nombre del negocio o cliente)
 *   --tipo <full|anual>     full = permanente (default), anual = con vencimiento
 *   --expira <YYYY-MM-DD>   fecha de vencimiento (opcional)
 *   --dias <n>              para --tipo anual sin --expira (default 365)
 *   --equipo <código>       liga la licencia a un equipo (código XXXX-XXXX-XXXX
 *                           que muestra la app en Login/Licencia)
 *   --este-equipo           atajo: liga la licencia a este mismo equipo
 *   --clave-privada <ruta>  por defecto ~/.karagallitos-licencias/private.pem
 *                           (o variable de entorno KARA_LICENSE_PRIVATE_KEY)
 *
 * La clave privada NUNCA se sube al repositorio. Para rotarla usa
 * `npm run claves -- --forzar` (ver scripts/generar-claves.js).
 */
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { equipoId, normalizarEquipo } = require('../electron/licencia');

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) out[key] = true;
      else { out[key] = next; i += 1; }
    }
  }
  return out;
}

const pad = (n) => String(n).padStart(2, '0');
const fechaAISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parsearFecha = (s) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.getFullYear() === Number(m[1]) && d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[3]) ? d : null;
};

function main() {
  const args = parseArgs(process.argv.slice(2));
  const cliente = String(args.cliente || '').trim();
  if (!cliente) {
    console.error('Uso: node scripts/generar-licencia.js --cliente "<nombre>" [--tipo full|anual] [--dias 365 | --expira YYYY-MM-DD] [--equipo <código> | --este-equipo] [--clave-privada ruta]');
    process.exit(1);
  }
  const tipo = String(args.tipo || 'full').toLowerCase();
  if (!['full', 'anual'].includes(tipo)) {
    console.error('--tipo debe ser "full" o "anual"');
    process.exit(1);
  }

  const hoy = new Date();
  const hoyStr = fechaAISO(hoy);
  let expira = null;
  if (args.expira) {
    if (!parsearFecha(args.expira)) { console.error('--expira debe tener formato YYYY-MM-DD'); process.exit(1); }
    expira = String(args.expira);
  } else if (tipo === 'anual') {
    const dias = Number(args.dias || 365);
    if (!Number.isFinite(dias) || dias <= 0) { console.error('--dias debe ser un número mayor a 0'); process.exit(1); }
    const d = new Date(hoy);
    d.setDate(d.getDate() + Math.floor(dias));
    expira = fechaAISO(d);
  }
  if (expira && expira < hoyStr) {
    console.error('La fecha de vencimiento no puede ser anterior a hoy');
    process.exit(1);
  }

  let equipo = null;
  if (args['este-equipo'] || args.equipo === true) {
    equipo = equipoId();
  } else if (args.equipo) {
    equipo = normalizarEquipo(args.equipo);
    if (!equipo) {
      console.error('--equipo debe tener 12 caracteres hexadecimales (formato XXXX-XXXX-XXXX)');
      process.exit(1);
    }
  }

  const rutaPrivada = args['clave-privada']
    ? path.resolve(String(args['clave-privada']))
    : process.env.KARA_LICENSE_PRIVATE_KEY || path.join(os.homedir(), '.karagallitos-licencias', 'private.pem');
  if (!fs.existsSync(rutaPrivada)) {
    console.error(`No se encontró la clave privada en: ${rutaPrivada}`);
    console.error('Colócala ahí o indícala con --clave-privada / KARA_LICENSE_PRIVATE_KEY.');
    process.exit(1);
  }
  const privateKey = fs.readFileSync(rutaPrivada, 'utf8');

  const data = { v: 1, cliente, tipo, expira, emitida: hoyStr };
  if (equipo) data.equipo = equipo;
  const payload = Buffer.from(JSON.stringify(data), 'utf8').toString('base64url');
  let firma;
  try {
    firma = crypto.sign(null, Buffer.from(payload), privateKey).toString('base64url');
  } catch (err) {
    console.error('No se pudo firmar con la clave privada:', err.message);
    process.exit(1);
  }
  const clave = `KARA1.${payload}.${firma}`;
  console.error(`Licencia generada para "${cliente}" (${tipo}${expira ? `, vence ${expira}` : ', permanente'}${equipo ? `, equipo ${equipo}` : ', cualquier equipo'})`);
  console.log(clave);
}

main();
