const { app, dialog } = require('electron');
const { initDb } = require('./db');
const { registerHandlers } = require('./handlers');
const { crearVentana } = require('./windows');

app.disableHardwareAcceleration(); // evita cierres por drivers gráficos en algunas laptops

app.whenReady().then(async () => {
  try {
    await initDb();
    registerHandlers();
    const principal = crearVentana();
    principal.on('closed', () => app.quit()); // al cerrar la caja se cierra también la cocina
  } catch (e) {
    dialog.showErrorBox("K'aragallitos no pudo iniciar", String(e && e.stack ? e.stack : e));
    app.quit();
  }
});
app.on('window-all-closed', () => app.quit());
