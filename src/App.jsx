import React, { useState } from 'react';
import { api } from './api.js';
import Login from './pages/Login.jsx';
import CambiarClave from './pages/CambiarClave.jsx';
import Venta from './pages/Venta.jsx';
import Pedidos from './pages/Pedidos.jsx';
import Productos from './pages/Productos.jsx';
import Reporte from './pages/Reporte.jsx';
import Gestiones from './pages/Gestiones.jsx';
import Usuarios from './pages/Usuarios.jsx';
import Licencia from './pages/Licencia.jsx';

export default function App() {
  const [user, setUser] = useState(null);
  const [vista, setVista] = useState('venta');
  if (!user) return <Login onLogin={setUser} />;
  if (user.debeCambiarClave)
    return <CambiarClave onListo={() => setUser({ ...user, debeCambiarClave: false })} />;

  const admin = user.rol === 'admin';
  const salir = async () => { await api.logout(); setUser(null); setVista('venta'); };
  const Item = ({ id, children }) => (
    <button className={vista === id ? 'on' : ''} onClick={() => setVista(id)}>{children}</button>
  );

  return (
    <div className="app">
      <nav className="nav">
        <div className="marca">K'aragallitos</div>
        <Item id="venta">Nueva venta</Item>
        <Item id="pedidos">Pedidos</Item>
        {admin && <Item id="productos">Productos y precios</Item>}
        {admin && <Item id="reporte">Reporte diario</Item>}
        {admin && <Item id="gestiones">Gestiones</Item>}
        {admin && <Item id="usuarios">Usuarios</Item>}
        {admin && <Item id="licencia">Licencia</Item>}
        {admin && <button onClick={() => api.abrirCocina()}>Abrir pantalla de cocina</button>}
        <button onClick={salir}>Cerrar sesión</button>
        <div className="yo">{user.usuario} · {admin ? 'Administrador' : 'Cajero'}</div>
      </nav>
      {vista === 'venta' && <Venta onVerPedidos={() => setVista('pedidos')} />}
      {vista === 'pedidos' && <Pedidos admin={admin} />}
      {vista === 'productos' && admin && <Productos />}
      {vista === 'reporte' && admin && <Reporte />}
      {vista === 'gestiones' && admin && <Gestiones />}
      {vista === 'usuarios' && admin && <Usuarios />}
      {vista === 'licencia' && admin && <Licencia />}
    </div>
  );
}
