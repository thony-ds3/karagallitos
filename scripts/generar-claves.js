#!/usr/bin/env node
/**
 * scripts/generar-claves.js — Genera un par de claves Ed25519 nuevo para las
 * licencias de K'aragallitos y actualiza la constante PUBLIC_KEY de
 * electron/licencia.js. La clave privada se guarda FUERA del repositorio.
 *
 * Uso:
 *   node scripts/generar-claves.js             # crea la clave si no existe
 *   node scripts/generar-claves.js --forzar    # rota la clave (respalda la anterior)
 *   node scripts/generar-claves.js --clave-privada "D:\seguro\private.pem"
 *
 * Importante: al rotar la clave, las licencias ya entregadas dejan de ser
 * válidas. Hay que recompilar la app (`npm run build` y `npm run dist`) para
 * que la nueva clave pública quede dentro del instalador.
 */
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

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

function main() {
  const args = parseArgs(process.argv.slice(2));
  const forzar = !!args.forzar;
  const rutaPrivada = args['clave-privada']
    ? path.resolve(String(args['clave-privada']))
    : process.env.KARA_LICENSE_PRIVATE_KEY || path.join(os.homedir(), '.karagallitos-licencias', 'private.pem');
  const archivoLicencia = path.join(__dirname, '..', 'electron', 'licencia.js');
  if (!fs.existsSync(archivoLicencia)) {
    console.error(`No se encontró electron/licencia.js en: ${archivoLicencia}`);
    process.exit(1);
  }

  let respaldo = null;
  if (fs.existsSync(rutaPrivada)) {
    if (!forzar) {
      console.error(`Ya existe una clave privada en: ${rutaPrivada}`);
      console.error('Si quieres conservarla, no hagas nada. Para rotarla (las licencias ya entregadas dejarán de funcionar) agrega --forzar.');
      process.exit(1);
    }
    const sello = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
    respaldo = path.join(path.dirname(rutaPrivada), `private-anterior-${sello}.pem`);
    fs.copyFileSync(rutaPrivada, respaldo);
  }

  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const privPem = privateKey.export({ type: 'pkcs8', format: 'pem' });
  const pubPem = publicKey.export({ type: 'spki', format: 'pem' }).trim();

  fs.mkdirSync(path.dirname(rutaPrivada), { recursive: true });
  fs.writeFileSync(rutaPrivada, privPem, { mode: 0o600 });

  const src = fs.readFileSync(archivoLicencia, 'utf8');
  const bloque = 'const PUBLIC_KEY = `' + pubPem + '`;';
  const re = /const PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----[\s\S]*?-----END PUBLIC KEY-----`;/;
  if (!re.test(src)) {
    console.error('No se encontró la constante PUBLIC_KEY en electron/licencia.js');
    process.exit(1);
  }
  fs.writeFileSync(archivoLicencia, src.replace(re, bloque));

  console.log('Par de claves nuevo generado.');
  console.log(`Clave privada (NO subir al repositorio): ${rutaPrivada}`);
  if (respaldo) console.log(`Copia de la clave privada anterior: ${respaldo}`);
  console.log('Clave pública actualizada en electron/licencia.js:');
  console.log(pubPem);
  console.log('\nSiguientes pasos:');
  console.log('  1) Guarda la clave privada en un lugar seguro (USB / gestor de contraseñas).');
  console.log('  2) Recompila la app: npm run build && npm run dist');
  console.log('  3) Genera licencias nuevas con: npm run -s licencia -- --cliente "..." --tipo full');
}

main();
