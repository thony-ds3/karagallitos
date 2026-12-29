import React, { useCallback, useEffect, useState } from 'react';
import { api, bs, hoy, msgError } from '../api.js';
import PrecioInput, { precioValido } from '../components/PrecioInput.jsx';

const ESTADOS = [['', 'Todos'], ['pendiente', 'Pendientes'], ['entregado', 'Entregados'], ['cancelado', 'Cancelados']];

function Estado({ p }) {
  if (p.estado === 'pendiente')
    return (<><span className="badge pendiente">⏳ Pendiente</span>{p.listo ? <span className="sub"><b>Listo para entregar</b></span> : null}</>);
  if (p.estado === 'entregado') return <span className="badge entregado">✔ Entregado</span>;
  return (
    <>
      <span className="badge cancelado">✖ Cancelado</span>
      <span className="sub">Devuelto {bs(p.devuelto_cents)} de {bs(p.total_cents)}</span>
      <span className="sub">Motivo: {p.motivo}</span>
    </>
  );
}

// Admin: ve todos los pedidos (con filtros). Cajero: pendientes + los de hoy.
export default function Pedidos({ admin }) {
  const [lista, setLista] = useState([]);
  const [fecha, setFecha] = useState(hoy());
  const [estado, setEstado] = useState('');
  const [canc, setCanc] = useState(null); // { p, devuelto, motivo }
  const [error, setError] = useState('');

  const cargar = useCallback(() => {
    api.listarPedidos({ fecha: admin ? fecha : '', estado }).then(setLista).catch((e) => setError(msgError(e)));
  }, [admin, fecha, estado]);

  useEffect(() => {
    cargar();
    const off = api.onPedidosCambio(cargar); // tiempo real
    const t = setInterval(cargar, 15000);    // respaldo por si se pierde un aviso
    return () => { off(); clearInterval(t); };
  }, [cargar]);

  const entregar = async (p) => {
    const r = await api.entregarPedido(p.id);
    setError(r.ok ? '' : r.error); cargar();
  };
  const confirmarCancelacion = async (e) => {
    e.preventDefault();
    if (!precioValido(canc.devuelto, true)) return setError('El monto devuelto debe ser un número positivo, con hasta 2 decimales');
    const r = await api.cancelarPedido(canc.p.id, { devuelto: canc.devuelto, motivo: canc.motivo });
    if (!r.ok) return setError(r.error);
    setCanc(null); setError(''); cargar();
  };

  return (
    <main className="main">
      <div className="fila" style={{ justifyContent: 'space-between' }}>
        <h1 style={{ margin: 0 }}>{admin ? 'Todos los pedidos' : 'Pedidos'}</h1>
        <div className="fila">
          {admin && <input className="input" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} aria-label="Fecha" />}
          {admin && <button className="btn" onClick={() => setFecha('')}>Ver todas las fechas</button>}
        </div>
      </div>
      <div className="tabs" role="tablist">
        {ESTADOS.map(([v, t]) => <button key={v} className={'chip' + (estado === v ? ' on' : '')} onClick={() => setEstado(v)}>{t}</button>)}
      </div>
      {!admin && <div style={{ color: 'var(--suave)', fontSize: 14 }}>Se muestran los pedidos pendientes y los de hoy. El pedido pasa a ventas cuando lo marcas como entregado.</div>}
      {error && <div className="error" role="alert">{error}</div>}

      {canc && (
        <form className="panel fila" style={{ flexWrap: 'wrap' }} onSubmit={confirmarCancelacion}>
          <b>Cancelar pedido {String(canc.p.numero).padStart(4, '0')} (pagó {bs(canc.p.total_cents)})</b>
          <label className="fila">Devolver Bs
            <PrecioInput style={{ width: 110 }} ariaLabel="Monto devuelto en bolivianos" value={canc.devuelto} onChange={(v) => setCanc({ ...canc, devuelto: v })} />
          </label>
          <input className="input" style={{ flex: 1, minWidth: 220 }} placeholder="Motivo de la cancelación" value={canc.motivo} onChange={(e) => setCanc({ ...canc, motivo: e.target.value })} autoFocus />
          <button className="btn rojo">Confirmar cancelación</button>
          <button type="button" className="btn" onClick={() => setCanc(null)}>Volver</button>
        </form>
      )}

      <table>
        <thead><tr><th>Pedido</th><th>Hora</th><th>Detalle</th>{admin && <th>Cajero</th>}<th>Pago</th><th>Total</th><th>Estado</th><th></th></tr></thead>
        <tbody>
          {lista.map((p) => (
            <tr key={p.id}>
              <td><b>{String(p.numero).padStart(4, '0')}</b>{admin && <span className="sub">{p.fecha}</span>}</td>
              <td>{p.hora}</td><td>{p.detalle}</td>{admin && <td>{p.usuario}</td>}
              <td>{p.pago}</td><td><b>{bs(p.total_cents)}</b></td>
              <td><Estado p={p} /></td>
              <td>
                {p.estado === 'pendiente' && (
                  <div className="fila">
                    <button className="btn pri chico" onClick={() => entregar(p)}>Entregar</button>
                    <button className="btn chico" style={{ color: 'var(--rojo)' }} onClick={() => { setError(''); setCanc({ p, devuelto: (p.total_cents / 100).toFixed(2), motivo: '' }); }}>Cancelar</button>
                  </div>
                )}
              </td>
            </tr>
          ))}
          {!lista.length && <tr><td colSpan={admin ? 8 : 7}>No hay pedidos para mostrar.</td></tr>}
        </tbody>
      </table>
    </main>
  );
}
