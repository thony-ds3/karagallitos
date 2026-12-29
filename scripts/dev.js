/**
 * scripts/dev.js — Levanta Vite + Electron para desarrollo.
 *
 * No usa `spawn('npx', ...)`: en muchas máquinas (Windows: npx es npx.cmd,
 * y en Node 24 sin shell) spawn no lo encuentra y peta con ENOENT. Aquí se
 * lanza `node` directamente contra los entry points de los paquetes
 * instalados (node_modules/vite/bin/vite.js y node_modules/electron/cli.js),
 * que siempre existen tras `npm install`.
 */
const { spawn } = require('child_process');
const net = require('net');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const viteEntry = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
const electronCli = path.join(ROOT, 'node_modules', 'electron', 'cli.js');

if (!fs.existsSync(viteEntry)) {
  console.error('[dev] No encuentra Vite. Ejecute "npm install" primero.');
  process.exit(1);
}
if (!fs.existsSync(electronCli)) {
  console.error('[dev] No encuentra Electron. Ejecute "npm install" primero.');
  process.exit(1);
}

// 1) Vite
const vite = spawn(process.execPath, [viteEntry], { cwd: ROOT, stdio: 'inherit' });
vite.on('error', (err) => {
  console.error('[dev] No se pudo iniciar Vite:', err.message);
  process.exit(1);
});
vite.on('exit', (code) => {
  process.exit(code === null ? 1 : code);
});

// 2) Cuando Vite responde en 5173, lanzar Electron
const startedAt = Date.now();
function tryConnect() {
  const socket = net.connect(5173, '127.0.0.1');
  socket.on('connect', () => {
    socket.destroy();
    startElectron();
  });
  socket.on('error', () => {
    socket.destroy();
    if (Date.now() - startedAt > 30000) {
      console.error('[dev] Vite no arrancó en 30s. Revisá los logs arriba.');
      process.exit(1);
    }
    setTimeout(tryConnect, 500);
  });
}

function startElectron() {
  const electron = spawn(process.execPath, [electronCli, '.'], {
    cwd: ROOT,
    stdio: 'inherit',
    env: { ...process.env, DEV_SERVER: 'http://127.0.0.1:5173' },
  });
  electron.on('error', (err) => {
    console.error('[dev] No se pudo iniciar Electron:', err.message);
    vite.kill();
    process.exit(1);
  });
  electron.on('exit', (code) => {
    vite.kill();
    process.exit(code === null ? 1 : code);
  });
}

tryConnect();
