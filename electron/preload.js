const { contextBridge, ipcRenderer } = require('electron');
const call = (canal) => (...args) => ipcRenderer.invoke(canal, ...args);

contextBridge.exposeInMainWorld('api', {
  // sesión
  login: call('auth:login'),
  logout: call('auth:logout'),
  cambiarClave: call('auth:cambiarClave'),
  // productos
  listarProductos: call('productos:listar'),
  guardarProducto: call('productos:guardar'),
  // pedidos (se pagan primero y se registran como venta al entregarse)
  crearPedido: call('pedidos:crear'),
  listarPedidos: call('pedidos:listar'),
  entregarPedido: call('pedidos:entregar'),
  cancelarPedido: call('pedidos:cancelar'),
  marcarListo: call('pedidos:listo'),
  pedidosCocina: call('pedidos:cocina'),
  abrirCocina: call('cocina:abrir'),
  onPedidosCambio: (cb) => {
    const h = () => cb();
    ipcRenderer.on('pedidos:cambio', h);
    return () => ipcRenderer.removeListener('pedidos:cambio', h);
  },
  // ventas y reportes
  anularVenta: call('ventas:anular'),
  reporteDia: call('reportes:dia'),
  exportarReporte: call('reportes:exportar'),
  exportarCatalogo: call('catalogo:exportar'),
  imprimirTicket: call('ticket:imprimir'),
  // gestiones
  gestionResumen: call('gestion:resumen'),
  gestionSemanas: call('gestion:semanas'),
  gestionRango: call('gestion:rango'),
  exportarGestion: call('gestion:exportar'),
  // usuarios
  listarUsuarios: call('usuarios:listar'),
  guardarUsuario: call('usuarios:guardar'),
  // licencia
  licenciaEstado: call('licencia:estado'),
  licenciaActivar: call('licencia:activar'),
});
