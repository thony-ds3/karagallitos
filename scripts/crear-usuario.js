#!/usr/bin/env node
/**
 * scripts/crear-usuario.js — Crea o restablece un usuario de acceso en la
 * base local de K'aragallitos, sin Electron.
 *
 * Uso (desde la carpeta del proyecto):
 *   npm run crear-usuario -- --usuario dueno --clave dueno1234 --rol admin
 *   npm run crear-usuario -- --usuario cajero1 --clave cajero123 --rol cajero
 *
 * Opciones:
 *   --usuario <nombre>     obligatorio; 3 a 20 caracteres [a-z0-9_.]
 *   --clave <clave>        obligatorio; mínimo 6 caracteres
 *   --rol <admin|cajero>   obligatorio
 *   --inactivo             crear/actualizar como inactivo (default: activo)
 *   --sin-cambio-obligatorio   skip del “debe cambiar la clave al entrar”
 *   --data <ruta>          carpeta "karagallitos" donde está la base
 *                          (default: %APPDATA%\karagallitos o ~/.config)
 *
 * Si el usuario ya existe: se restablece la clave (y, si se indica, el rol).
 * La contraseña se encripta con bcryptjs; el script nunca guarda la clave
 * en claro en la base.
 */
const path = require('path');
const os = require('os');

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) {
        out[key] = true;
      } else {
        out[key] = next;
        i += 1;
      }
    }
  }
  return out;
}

function dataRoot() {
  const appData =
    process.env.KARAGALLITOS_DATA ||
    (process.env.APPDATA
      ? process.env.APPDATA
      : path.join(os.homedir(), '.config'));
  return path.join(appData, 'karagallitos');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  const v = require('../electron/validaciones');
  const dbw = require('../electron/db');
  const bcrypt = require('bcryptjs');

  if (!args.usuario || !args.clave || !args.rol) {
    console.error('Uso: npm run crear-usuario -- --usuario <nombre> --clave <clave> --rol <admin|cajero> [--inactivo] [--sin-cambio-obligatorio] [--data <ruta>]');
    process.exit(1);
  }

  const usuario = v.nombreUsuario(args.usuario);
  const clave = v.claveFija(args.clave);
  const rol = v.rolValido(args.rol);
  const activo = !args.inactivo;
  const debeCambiar = !args['sin-cambio-obligatorio'];

  const root = args.data ? path.resolve(args.data) : dataRoot();
  await dbw.initDatabase(root);

  const existe = dbw.get('SELECT * FROM usuarios WHERE usuario = ?', usuario);

  if (existe) {
    // No dejar sin admin activo al último administrador.
    if (existe.rol === 'admin' && existe.activo === 1 && rol !== 'admin') {
      const otros = dbw.get(
        "SELECT COUNT(*) AS c FROM usuarios WHERE rol = 'admin' AND activo = 1 AND id != ?",
        existe.id
      ).c;
      if (otros === 0) {
        console.error('No se puede quitar el rol admin al último administrador activo.');
        process.exit(1);
      }
    }
    dbw.run(
      'UPDATE usuarios SET clave_hash = ?, rol = ?, activo = ?, debe_cambiar_clave = ?, intentos = 0, bloqueado_hasta = NULL WHERE id = ?',
      bcrypt.hashSync(clave, 10),
      rol,
      activo ? 1 : 0,
      debeCambiar ? 1 : 0,
      existe.id
    );
    console.log(`✓ Usuario "${usuario}" restablecido. Rol: ${rol}. ${debeCambiar ? 'Debe cambiar la contraseña en su próximo ingreso.' : 'Sin cambio obligatorio.'}`);
  } else {
    dbw.run(
      'INSERT INTO usuarios (usuario, clave_hash, rol, activo, debe_cambiar_clave) VALUES (?, ?, ?, ?, ?)',
      usuario,
      bcrypt.hashSync(clave, 10),
      rol,
      activo ? 1 : 0,
      debeCambiar ? 1 : 0
    );
    console.log(`✓ Usuario "${usuario}" creado. Rol: ${rol}. ${debeCambiar ? 'Debe cambiar la contraseña en su próximo ingreso.' : 'Sin cambio obligatorio.'}`);
  }
  console.log(`Base: ${dbw.getDbPath()}`);
  dbw.closeDatabase();
}

main().catch((err) => {
  console.error('✗ Error:', err.message);
  process.exit(1);
});
