// Base de datos SQLite en JavaScript puro (sql.js): no necesita compilar nada.
// Expone la misma interfaz que usaba better-sqlite3 (prepare/get/all/run/transaction/exec),
// y guarda el archivo en disco después de cada escritura.
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const initSqlJs = require('sql.js');

let db;

function wrap(raw, file) {
  let depth = 0;

  const save = () => {
    if (depth > 0) return; // dentro de una transacción se guarda al confirmar
    const data = raw.export();
    raw.run('PRAGMA foreign_keys = ON'); // export() reinicia este pragma
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, Buffer.from(data));
    fs.renameSync(tmp, file);
  };

  const withStmt = (sql, params, fn) => {
    const st = raw.prepare(sql);
    try { st.bind(params); return fn(st); } finally { st.free(); }
  };

  return {
    exec(sql) { raw.exec(sql); save(); },
    prepare(sql) {
      return {
        get: (...p) => withStmt(sql, p, (st) => (st.step() ? st.getAsObject() : undefined)),
        all: (...p) => withStmt(sql, p, (st) => { const rows = []; while (st.step()) rows.push(st.getAsObject()); return rows; }),
        run: (...p) => {
          withStmt(sql, p, (st) => { st.step(); });
          const changes = raw.getRowsModified();
          const lastInsertRowid = raw.exec('SELECT last_insert_rowid()')[0].values[0][0];
          save();
          return { changes, lastInsertRowid };
        },
      };
    },
    transaction(fn) {
      return (...args) => {
        if (depth > 0) return fn(...args);
        raw.run('BEGIN');
        depth++;
        try {
          const r = fn(...args);
          raw.run('COMMIT');
          depth--;
          save();
          return r;
        } catch (e) {
          depth--;
          try { raw.run('ROLLBACK'); } catch (_) { /* ya revertida */ }
          throw e;
        }
      };
    },
  };
}

async function initDb(dirOverride) {
  // Carpeta fija %APPDATA%\karagallitos (igual en desarrollo y en el programa instalado)
  const base = dirOverride || path.join(require('electron').app.getPath('appData'), 'karagallitos');
  const dir = path.join(base, 'data');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'karagallitos.db');
  backupDaily(file, dir);

  const wasm = path.join(path.dirname(require.resolve('sql.js')), 'sql-wasm.wasm');
  const SQL = await initSqlJs({ wasmBinary: fs.readFileSync(wasm) });
  const raw = fs.existsSync(file) ? new SQL.Database(fs.readFileSync(file)) : new SQL.Database();
  raw.run('PRAGMA foreign_keys = ON');
  db = wrap(raw, file);

  db.exec(`
    CREATE TABLE IF NOT EXISTS usuarios (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      usuario TEXT UNIQUE NOT NULL,
      clave_hash TEXT NOT NULL,
      rol TEXT NOT NULL CHECK (rol IN ('admin','cajero')),
      activo INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS productos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nombre TEXT NOT NULL,
      categoria TEXT NOT NULL CHECK (categoria IN ('Platos','Refrescos','Extras')),
      presentacion TEXT DEFAULT '',
      precio_cents INTEGER NOT NULL,
      precio_con_refresco_cents INTEGER,
      activo INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS ventas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ticket INTEGER UNIQUE NOT NULL,
      fecha TEXT NOT NULL,
      hora TEXT NOT NULL,
      usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
      pago TEXT NOT NULL,
      total_cents INTEGER NOT NULL,
      anulada INTEGER NOT NULL DEFAULT 0,
      anulada_por INTEGER,
      anulada_en TEXT
    );
    CREATE TABLE IF NOT EXISTS venta_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      venta_id INTEGER NOT NULL REFERENCES ventas(id),
      producto_id INTEGER,
      nombre TEXT NOT NULL,
      cantidad INTEGER NOT NULL,
      precio_cents INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_ventas_fecha ON ventas(fecha);
    CREATE TABLE IF NOT EXISTS pedidos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      numero INTEGER UNIQUE NOT NULL,
      fecha TEXT NOT NULL,
      hora TEXT NOT NULL,
      usuario_id INTEGER NOT NULL REFERENCES usuarios(id),
      pago TEXT NOT NULL,
      total_cents INTEGER NOT NULL,
      estado TEXT NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente','entregado','cancelado')),
      listo INTEGER NOT NULL DEFAULT 0,
      devuelto_cents INTEGER NOT NULL DEFAULT 0,
      motivo TEXT DEFAULT '',
      entregado_en TEXT,
      entregado_por INTEGER,
      cancelado_en TEXT,
      cancelado_por INTEGER,
      venta_id INTEGER
    );
    CREATE TABLE IF NOT EXISTS pedido_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      pedido_id INTEGER NOT NULL REFERENCES pedidos(id),
      producto_id INTEGER,
      nombre TEXT NOT NULL,
      cantidad INTEGER NOT NULL,
      precio_cents INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_pedidos_estado ON pedidos(estado);
    CREATE TABLE IF NOT EXISTS auditoria (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      fecha TEXT NOT NULL,
      hora TEXT NOT NULL,
      usuario_id INTEGER,
      usuario TEXT NOT NULL,
      accion TEXT NOT NULL,
      detalle TEXT DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS idx_auditoria_fecha ON auditoria(fecha);
    CREATE TABLE IF NOT EXISTS config (
      clave TEXT PRIMARY KEY,
      valor TEXT DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS gastos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      fecha TEXT NOT NULL,
      hora TEXT NOT NULL,
      descripcion TEXT NOT NULL,
      monto_cents INTEGER NOT NULL,
      metodo TEXT NOT NULL DEFAULT 'Efectivo' CHECK (metodo IN ('Efectivo','QR')),
      usuario_id INTEGER,
      usuario TEXT DEFAULT '',
      creado_en TEXT DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS idx_gastos_fecha ON gastos(fecha);
    CREATE TABLE IF NOT EXISTS cierres_caja (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      fecha TEXT UNIQUE NOT NULL,
      fondo_inicial_cents INTEGER NOT NULL DEFAULT 0,
      ingresos_efectivo_cents INTEGER NOT NULL DEFAULT 0,
      devoluciones_efectivo_cents INTEGER NOT NULL DEFAULT 0,
      gastos_efectivo_cents INTEGER NOT NULL DEFAULT 0,
      esperado_efectivo_cents INTEGER NOT NULL DEFAULT 0,
      contado_efectivo_cents INTEGER NOT NULL DEFAULT 0,
      diferencia_cents INTEGER NOT NULL DEFAULT 0,
      ingresos_qr_cents INTEGER NOT NULL DEFAULT 0,
      devoluciones_qr_cents INTEGER NOT NULL DEFAULT 0,
      gastos_qr_cents INTEGER NOT NULL DEFAULT 0,
      observacion TEXT DEFAULT '',
      usuario TEXT DEFAULT '',
      creado_en TEXT DEFAULT '',
      actualizado_en TEXT DEFAULT ''
    );
  `);

  // Migración: columnas de seguridad (también actualiza bases creadas antes)
  const cols = db.prepare('PRAGMA table_info(usuarios)').all().map((c) => c.name);
  if (!cols.includes('debe_cambiar_clave')) {
    db.exec('ALTER TABLE usuarios ADD COLUMN debe_cambiar_clave INTEGER NOT NULL DEFAULT 0');
    db.exec("UPDATE usuarios SET debe_cambiar_clave=1 WHERE usuario='admin'");
  }
  if (!cols.includes('intentos')) db.exec('ALTER TABLE usuarios ADD COLUMN intentos INTEGER NOT NULL DEFAULT 0');
  if (!cols.includes('bloqueado_hasta')) db.exec('ALTER TABLE usuarios ADD COLUMN bloqueado_hasta TEXT');

  // Migración: marca de combo (plato + refresco) en las líneas de pedido y de venta
  for (const t of ['pedido_items', 'venta_items']) {
    const c = db.prepare(`PRAGMA table_info(${t})`).all().map((x) => x.name);
    if (!c.includes('combo')) db.exec(`ALTER TABLE ${t} ADD COLUMN combo INTEGER NOT NULL DEFAULT 0`);
  }

  // Usuario inicial: obligado a cambiar la clave en el primer ingreso
  if (!db.prepare('SELECT 1 AS x FROM usuarios').get()) {
    db.prepare('INSERT INTO usuarios (usuario, clave_hash, rol, debe_cambiar_clave) VALUES (?,?,?,1)')
      .run('admin', bcrypt.hashSync('admin123', 10), 'admin');
  }
  return db;
}

// Copia diaria de la base de datos (conserva las últimas 30)
function backupDaily(file, dir) {
  if (!fs.existsSync(file)) return;
  const bdir = path.join(dir, 'respaldos');
  fs.mkdirSync(bdir, { recursive: true });
  const hoy = new Date().toLocaleDateString('sv-SE');
  const dest = path.join(bdir, `karagallitos_${hoy}.db`);
  if (!fs.existsSync(dest)) fs.copyFileSync(file, dest);
  const viejos = fs.readdirSync(bdir).sort().slice(0, -30);
  viejos.forEach((f) => fs.unlinkSync(path.join(bdir, f)));
}

const getDb = () => db;
module.exports = { initDb, getDb };
