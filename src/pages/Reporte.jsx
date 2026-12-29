import React, { useEffect, useState } from 'react';
import { api, bs, hoy } from '../api.js';

const BADGE = { Entregado: 'entregado', Anulada: 'cancelado', Cancelado: 'cancelado' };

export default function Reporte() {
  const [fecha, setFecha] = useState(hoy());
  const [r, setR] = useState(null);

  const cargar = () => api.reporteDia(fecha).then(setR);
  useEffect(() => { cargar(); }, [fecha]);
  const anular = async (id) => {
    if (window.confirm('¿Anular esta venta? No se puede deshacer.')) { await api.anularVenta(id); cargar(); }
  };
  if (!r) return <main className="main">Cargando…</main>;

  return (
    <main className="main">
      <div className="fila" style={{ justifyContent: 'space-between' }}>
        <h1 style={{ margin: 0 }}>Reporte del día</h1>
        <div className="fila">
          <input className="input" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} aria-label="Fecha del reporte" />
          <button className="btn" onClick={() => api.exportarReporte(fecha)}>Exportar Excel</button>
        </div>
      </div>
      <div className="kpis">
        <div className="kpi r">Ventas entregadas<b>{bs(r.total)}</b></div>
        <div className="kpi">Tickets entregados<b>{r.tickets}</b></div>
        <div className="kpi">Platos vendidos<b>{r.platos}</b></div>
        <div className="kpi a">Ticket promedio<b>{bs(r.promedio)}</b></div>
      </div>
      <div className="fila" style={{ color: 'var(--suave)' }}>
        <span>Devuelto por cancelaciones: <b>{bs(r.devuelto)}</b></span><span>·</span><span>Pedidos pendientes ahora: <b>{r.pendientes}</b></span>
      </div>
      <table>
        <thead><tr><th>Ticket</th><th>Hora</th><th>Detalle</th><th>Pago</th><th>Total</th><th>Estado</th><th></th></tr></thead>
        <tbody>
          {r.ventas.map((v) => (
            <tr key={v.kind + v.id} style={{ opacity: v.estado === 'Anulada' ? 0.5 : 1 }}>
              <td>{String(v.ticket).padStart(4, '0')}</td><td>{v.hora}</td><td>{v.detalle}</td><td>{v.pago}</td><td><b>{bs(v.total_cents)}</b></td>
              <td>
                <span className={'badge ' + BADGE[v.estado]}>{v.estado === 'Entregado' ? '✔ ' : '✖ '}{v.estado}</span>
                {v.estado === 'Cancelado' && <><span className="sub">Devuelto {bs(v.devuelto_cents)}</span><span className="sub">Motivo: {v.motivo}</span></>}
              </td>
              <td>{v.kind === 'venta' && !v.anulada && <button className="btn chico" style={{ color: 'var(--rojo)' }} onClick={() => anular(v.id)}>Anular</button>}</td>
            </tr>
          ))}
          {!r.ventas.length && <tr><td colSpan="7">Sin movimientos en esta fecha.</td></tr>}
        </tbody>
      </table>
    </main>
  );
}
