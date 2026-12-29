const { BrowserWindow } = require('electron');
const path = require('path');

const enDesarrollo = () => process.env.NODE_ENV === 'development';

// Crea una ventana de la app; "hash" permite abrir una pantalla concreta (ej. 'cocina')
function crearVentana({ hash = '', ...opciones } = {}) {
  const win = new BrowserWindow({
    width: 1280, height: 720, minWidth: 1100, minHeight: 650,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
    ...opciones,
  });
  win.setMenuBarVisibility(false);
  if (enDesarrollo()) win.loadURL('http://localhost:5173/' + (hash ? '#' + hash : ''));
  else win.loadFile(path.join(__dirname, '../dist/index.html'), hash ? { hash } : undefined);
  return win;
}

let cocina = null;
// Segunda ventana (para el monitor o TV de la cocina). Solo una a la vez.
function abrirCocina() {
  if (cocina && !cocina.isDestroyed()) { cocina.focus(); return cocina; }
  cocina = crearVentana({ hash: 'cocina', width: 1100, height: 700, title: "Cocina · K'aragallitos" });
  cocina.on('closed', () => { cocina = null; });
  return cocina;
}

module.exports = { crearVentana, abrirCocina };
