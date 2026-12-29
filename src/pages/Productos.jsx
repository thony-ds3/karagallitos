import React, { useEffect, useState } from 'react';
import { api, bs } from '../api.js';
import PrecioInput, { precioValido } from '../components/PrecioInput.jsx';

const VACIO = { nombre: '', categoria: 'Platos', presentacion: '', precio: '', precioConRefresco: '', activo: true };

export default function Productos() {
  const [lista, setLista] = useState([]);
  const [f, setF] = useState(null); // formulario abierto
  const [error, setError] = useState('');

  const cargar = () => api.listarProductos(true).then(setLista);
  useEffect(() => { cargar(); }, []);

  const editar = (p) => setF({ id: p.id, nombre: p.nombre, categoria: p.categoria, presentacion: p.presentacion,
    precio: (p.precio_cents / 100).toFixed(2), precioConRefresco: p.precio_con_refresco_cents ? (p.precio_con_refresco_cents / 100).toFixed(2) : '', activo: !!p.activo });
  const guardar = async (e) => {
    e.preventDefault();
    if (!String(f.nombre).trim()) return setError('El nombre es obligatorio');
    if (!precioValido(f.precio)) return setError('El precio es obligatorio: solo números mayores a 0, con hasta 2 decimales');
    if (f.precioConRefresco !== '' && !precioValido(f.precioConRefresco)) return setError('El precio del combo debe ser un número mayor a 0, con hasta 2 decimales');
    if (f.precioConRefresco !== '' && parseFloat(f.precioConRefresco) <= parseFloat(f.precio)) return setError('El precio del combo (plato + refresco) debe ser mayor al precio solo');
    const r = await api.guardarProducto(f);
    if (!r.ok) return setError(r.error);
    setF(null); setError(''); cargar();
  };
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  return (
    <main className="main">
      <div className="fila" style={{ justifyContent: 'space-between' }}>
        <h1 style={{ margin: 0 }}>Productos y precios</h1>
        <div className="fila">
          <button className="btn" onClick={() => api.exportarCatalogo()}>Exportar a Excel</button>
          <button className="btn pri" onClick={() => setF(VACIO)}>+ Nuevo producto</button>
        </div>
      </div>
      {f && (
        <form className="fila" style={{ flexWrap: 'wrap', background: '#fff', padding: 16, borderRadius: 14, border: '2px solid var(--tinta)' }} onSubmit={guardar}>
          <input className="input" placeholder="Nombre" value={f.nombre} onChange={set('nombre')} />
          <select className="input" value={f.categoria} onChange={set('categoria')}><option>Platos</option><option>Refrescos</option><option>Extras</option></select>
          <input className="input" placeholder="Presentación" value={f.presentacion} onChange={set('presentacion')} />
          <PrecioInput placeholder="Precio solo (Bs)" value={f.precio} onChange={(v) => setF({ ...f, precio: v })} style={{ width: 150 }} />
          <PrecioInput placeholder="Precio combo: plato + refresco (Bs)" ariaLabel="Precio del combo, plato más refresco" value={f.precioConRefresco} onChange={(v) => setF({ ...f, precioConRefresco: v })} style={{ width: 250 }} />
          <label className="fila"><input type="checkbox" checked={f.activo} onChange={(e) => setF({ ...f, activo: e.target.checked })} /> Activo</label>
          <button className="btn pri">Guardar</button>
          <button type="button" className="btn" onClick={() => setF(null)}>Cancelar</button>
          {error && <span className="error" role="alert">{error}</span>}
        </form>
      )}
      <table>
        <thead><tr><th>Producto</th><th>Categoría</th><th>Presentación</th><th>Precio solo</th><th>Precio + refresco</th><th></th></tr></thead>
        <tbody>
          {lista.map((p) => (
            <tr key={p.id} style={{ opacity: p.activo ? 1 : 0.5 }}>
              <td><b>{p.nombre}</b></td><td>{p.categoria}</td><td>{p.presentacion}</td>
              <td>{bs(p.precio_cents)}</td><td>{p.precio_con_refresco_cents ? bs(p.precio_con_refresco_cents) : '—'}</td>
              <td><button className="btn" style={{ height: 36, color: 'var(--rojo)' }} onClick={() => editar(p)}>Editar</button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
