import React, { useEffect, useState } from 'react';
import { api, bs, msgError } from '../api.js';

const CATS = ['Platos', 'Refrescos', 'Extras'];

export default function Venta({ onVerPedidos }) {
  const [productos, setProductos] = useState([]);
  const [cat, setCat] = useState('Platos');
  const [carrito, setCarrito] = useState([]); // [{ p, combo, cantidad }]
  const [pago, setPago] = useState('Efectivo');
  const [msg, setMsg] = useState('');

  useEffect(() => { api.listarProductos().then(setProductos).catch((e) => setMsg(msgError(e))); }, []);

  const clave = (x) => `${x.p.id}-${x.combo ? 'c' : 's'}`;
  const precio = (x) => (x.combo ? x.p.precio_con_refresco_cents : x.p.precio_cents);
  const nombre = (x) => (x.combo ? `Combo: ${x.p.nombre} + refresco` : x.p.nombre);

  // Un mismo plato puede estar como suelto y como combo: son líneas distintas
  const agregar = (p, combo = false) => setCarrito((c) => {
    const nuevo = { p, combo, cantidad: 1 };
    const i = c.findIndex((x) => clave(x) === clave(nuevo));
    if (i < 0) return [...c, nuevo];
    return c.map((x, k) => (k === i ? { ...x, cantidad: x.cantidad + 1 } : x));
  });
  const quitar = (k) => setCarrito((c) => c.flatMap((x) => (clave(x) !== k ? [x] : x.cantidad > 1 ? [{ ...x, cantidad: x.cantidad - 1 }] : [])));
  const total = carrito.reduce((s, x) => s + precio(x) * x.cantidad, 0);

  const cobrar = async () => {
    const r = await api.crearPedido({ items: carrito.map((x) => ({ productoId: x.p.id, cantidad: x.cantidad, combo: x.combo })), pago });
    if (!r.ok) return setMsg(r.error);
    await api.imprimirTicket(r.id);
    setMsg(`Pagado · Pedido Nº ${String(r.numero).padStart(4, '0')} pendiente de entrega`);
    setCarrito([]);
  };

  return (
    <>
      <main className="main">
        <div className="fila">{CATS.map((c) => <button key={c} className={'chip' + (cat === c ? ' on' : '')} onClick={() => setCat(c)}>{c}</button>)}</div>
        <div className="grid">
          {productos.filter((p) => p.categoria === cat).map((p) => (
            <div key={p.id} className="card" style={{ height: 'auto', minHeight: 120, gap: 8 }}>
              <button onClick={() => agregar(p)} style={{ all: 'unset', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 8 }} aria-label={`Agregar ${p.nombre}, ${bs(p.precio_cents)}`}>
                <b style={{ fontSize: 19 }}>{p.nombre}</b>
                <span className="precio">{bs(p.precio_cents)}</span>
              </button>
              {p.precio_con_refresco_cents > 0 && (
                <button className="combo-btn" onClick={() => agregar(p, true)}
                  aria-label={`Agregar combo ${p.nombre} más refresco, ${bs(p.precio_con_refresco_cents)}`}>
                  <span className="t">Combo<small>con refresco</small></span>
                  <span className="p">{bs(p.precio_con_refresco_cents)}</span>
                </button>
              )}
            </div>
          ))}
        </div>
        {!productos.length && <p>Aún no hay productos. El administrador puede crearlos en “Productos y precios”.</p>}
      </main>
      <aside className="lateral">
        <h2 style={{ margin: 0 }}>Pedido actual</h2>
        {carrito.map((x) => (
          <div className="linea" key={clave(x)}>
            <span>{x.cantidad} × {nombre(x)}</span>
            <span><b>{bs(x.cantidad * precio(x))}</b> <button aria-label={`Quitar ${nombre(x)}`} onClick={() => quitar(clave(x))} style={{ border: 0, background: 'none', color: 'var(--rojo)', fontWeight: 700 }}>−</button></span>
          </div>
        ))}
        <div style={{ marginTop: 'auto' }} className="linea"><span>Total</span><span className="total">{bs(total)}</span></div>
        <div className="fila">{['Efectivo', 'QR'].map((m) => <button key={m} className="btn" style={{ flex: 1, background: pago === m ? 'var(--amarillo)' : '#fff' }} onClick={() => setPago(m)}>{m}</button>)}</div>
        <button className="btn pri" style={{ height: 60 }} disabled={!carrito.length} onClick={cobrar}>Cobrar e imprimir ticket</button>
        <button className="btn" style={{ border: 0, color: 'var(--rojo)' }} onClick={() => setCarrito([])}>Cancelar pedido</button>
        {msg && <div role="status">{msg} <button className="btn" style={{ height: 34, marginLeft: 6 }} onClick={onVerPedidos}>Ver pedidos</button></div>}
      </aside>
    </>
  );
}
