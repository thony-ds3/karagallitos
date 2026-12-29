import React, { useEffect, useState } from 'react';
import { api } from '../api.js';

const VACIO = { usuario: '', rol: 'cajero', clave: '', activo: true };

export default function Usuarios() {
  const [lista, setLista] = useState([]);
  const [f, setF] = useState(null);
  const [error, setError] = useState('');

  const cargar = () => api.listarUsuarios().then(setLista);
  useEffect(() => { cargar(); }, []);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const guardar = async (e) => {
    e.preventDefault();
    const r = await api.guardarUsuario(f);
    if (!r.ok) return setError(r.error);
    setF(null); setError(''); cargar();
  };

  return (
    <main className="main">
      <div className="fila" style={{ justifyContent: 'space-between' }}>
        <h1 style={{ margin: 0 }}>Usuarios</h1>
        <button className="btn pri" onClick={() => { setF(VACIO); setError(''); }}>+ Nuevo usuario</button>
      </div>
      {f && (
        <form className="fila" style={{ flexWrap: 'wrap', background: '#fff', padding: 16, borderRadius: 14, border: '2px solid var(--tinta)' }} onSubmit={guardar}>
          <input className="input" placeholder="Usuario" value={f.usuario} onChange={set('usuario')} />
          <select className="input" value={f.rol} onChange={set('rol')}><option value="cajero">Cajero</option><option value="admin">Administrador</option></select>
          <input className="input" type="password" placeholder={f.id ? 'Nueva clave (opcional)' : 'Contraseña inicial'} value={f.clave} onChange={set('clave')} />
          <label className="fila"><input type="checkbox" checked={f.activo} onChange={(e) => setF({ ...f, activo: e.target.checked })} /> Activo</label>
          <button className="btn pri">Guardar</button>
          <button type="button" className="btn" onClick={() => setF(null)}>Cancelar</button>
          {error && <span className="error" role="alert">{error}</span>}
        </form>
      )}
      <table>
        <thead><tr><th>Usuario</th><th>Rol</th><th>Estado</th><th></th></tr></thead>
        <tbody>
          {lista.map((u) => (
            <tr key={u.id} style={{ opacity: u.activo ? 1 : 0.5 }}>
              <td><b>{u.usuario}</b></td>
              <td>{u.rol === 'admin' ? 'Administrador' : 'Cajero'}</td>
              <td>{u.activo ? 'Activo' : 'Desactivado'}</td>
              <td><button className="btn" style={{ height: 36, color: 'var(--rojo)' }} onClick={() => { setF({ id: u.id, usuario: u.usuario, rol: u.rol, clave: '', activo: !!u.activo }); setError(''); }}>Editar</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      <p style={{ color: 'var(--suave)', margin: 0 }}>Cuando restableces una clave, el usuario deberá cambiarla en su próximo ingreso.</p>
    </main>
  );
}
