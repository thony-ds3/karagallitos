import React, { useEffect, useState } from 'react';
import { api, bs, hoy, MESES, msgError } from '../api.js';

const Fila = ({ r, onClick }) => (
  <tr>
    <td>{onClick ? <button className="btn chico" onClick={onClick}>{r.nombre}</button> : <b>{r.nombre}</b>}</td>
    <td>{r.unidades}</td><td>{r.tickets}</td><td><b>{bs(r.total)}</b></td><td>{r.devuelto ? bs(r.devuelto) : '—'}</td>
  </tr>
);
const Cabecera = ({ primera }) => <thead><tr><th>{primera}</th><th>Unidades vendidas</th><th>Ventas (tickets)</th><th>Dinero ingresado</th><th>Devuelto</th></tr></thead>;

// Gestión (año) → mes → semanas del mes, más consulta "desde / hasta"
export default function Gestiones() {
  const [anio, setAnio] = useState(new Date().getFullYear());
  const [res, setRes] = useState(null);
  const [mes, setMes] = useState(null);
  const [sem, setSem] = useState(null);
  const [desde, setDesde] = useState(hoy().slice(0, 8) + '01');
  const [hasta, setHasta] = useState(hoy());
  const [rango, setRango] = useState(null);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');

  useEffect(() => { setMes(null); api.gestionResumen(anio).then(setRes).catch((e) => setError(msgError(e))); }, [anio]);
  useEffect(() => { if (mes) api.gestionSemanas(anio, mes).then(setSem).catch((e) => setError(msgError(e))); }, [anio, mes]);

  const consultar = async (e) => {
    e.preventDefault();
    const r = await api.gestionRango(desde, hasta);
    if (!r.ok) { setError(r.error); setRango(null); } else { setError(''); setRango(r); }
  };

  const descargar = async (opciones) => {
    setAviso(''); setError('');
    try {
      const r = await api.exportarGestion(opciones);
      if (r.ok) setAviso(`Excel guardado en: ${r.filePath}`); else if (r.error) setError(r.error);
    } catch (e) { setError(msgError(e)); }
  };

  const anios = Array.from(new Set([new Date().getFullYear(), ...(res?.anios || []).map(Number)])).sort((a, b) => b - a);
  const totalAnio = (res?.meses || []).reduce((s, m) => ({ total: s.total + m.total, tickets: s.tickets + m.tickets, unidades: s.unidades + m.unidades }), { total: 0, tickets: 0, unidades: 0 });

  return (
    <main className="main">
      <div className="fila" style={{ justifyContent: 'space-between' }}>
        <h1 style={{ margin: 0 }}>Gestión {anio}</h1>
        <div className="fila">
          <label className="fila">Gestión
            <select className="input" value={anio} onChange={(e) => setAnio(Number(e.target.value))}>{anios.map((a) => <option key={a}>{a}</option>)}</select>
          </label>
          <button className="btn pri" onClick={() => descargar({ tipo: 'anio', anio })}>⬇ Descargar Excel de {anio}</button>
        </div>
      </div>
      {aviso && <div role="status" style={{ background: '#FFF3C4', padding: '8px 14px', borderRadius: 10 }}>{aviso}</div>}
      {error && <div className="error" role="alert">{error}</div>}

      <section className="panel">
        <h2 style={{ marginTop: 0 }}>Consultar ventas de una fecha a otra</h2>
        <form className="fila" style={{ flexWrap: 'wrap' }} onSubmit={consultar}>
          <label className="fila">Desde <input className="input" type="date" value={desde} onChange={(e) => setDesde(e.target.value)} /></label>
          <label className="fila">Hasta <input className="input" type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} /></label>
          <button className="btn pri">Consultar</button>
          <button type="button" className="btn" onClick={() => descargar({ tipo: 'rango', desde, hasta })}>⬇ Excel de este rango</button>
        </form>
        {rango && (
          <>
            <div className="kpis" style={{ marginTop: 14 }}>
              <div className="kpi">Unidades vendidas<b>{rango.unidades}</b></div>
              <div className="kpi">Ventas (tickets)<b>{rango.tickets}</b></div>
              <div className="kpi r">Dinero ingresado<b>{bs(rango.total)}</b></div>
              <div className="kpi a">Devuelto por cancelaciones<b>{bs(rango.devuelto)}</b></div>
            </div>
            <div className="fila" style={{ alignItems: 'flex-start', marginTop: 14 }}>
              <table style={{ flex: 1 }}><thead><tr><th>Día</th><th>Tickets</th><th>Total</th></tr></thead>
                <tbody>{rango.porDia.map((d) => <tr key={d.fecha}><td>{d.fecha}</td><td>{d.tickets}</td><td>{bs(d.total)}</td></tr>)}
                  {!rango.porDia.length && <tr><td colSpan="3">Sin ventas en ese rango.</td></tr>}</tbody></table>
              <table style={{ flex: 1 }}><thead><tr><th>Producto</th><th>Cantidad</th><th>Importe</th></tr></thead>
                <tbody>{rango.productos.map((p) => <tr key={p.nombre}><td>{p.nombre}</td><td>{p.cantidad}</td><td>{bs(p.total)}</td></tr>)}</tbody></table>
            </div>
          </>
        )}
      </section>

      <section>
        <h2 style={{ margin: '0 0 8px' }}>{mes ? `${MESES[mes - 1]} ${anio} · por semanas` : `Meses de ${anio}`}</h2>
        {mes && (
          <div className="fila" style={{ marginBottom: 8 }}>
            <button className="btn chico" onClick={() => { setMes(null); setSem(null); }}>← Volver a los meses</button>
            <button className="btn chico" onClick={() => descargar({ tipo: 'mes', anio, mes })}>⬇ Excel de {MESES[mes - 1]}</button>
          </div>
        )}
        <table>
          {!mes && <>
            <Cabecera primera="Mes" />
            <tbody>
              {(res?.meses || []).map((m) => <Fila key={m.mes} r={{ ...m, nombre: MESES[m.mes - 1] }} onClick={() => setMes(m.mes)} />)}
              <tr style={{ background: 'var(--crema)' }}><td><b>Total {anio}</b></td><td><b>{totalAnio.unidades}</b></td><td><b>{totalAnio.tickets}</b></td><td><b>{bs(totalAnio.total)}</b></td><td></td></tr>
            </tbody></>}
          {mes && sem && <>
            <Cabecera primera="Semana" />
            <tbody>{sem.semanas.map((s) => <Fila key={s.semana} r={{ ...s, nombre: `Semana ${s.semana} (${s.desde.slice(8)}–${s.hasta.slice(8)})` }} />)}</tbody></>}
        </table>
        <p style={{ color: 'var(--suave)', fontSize: 13 }}>Solo cuentan los pedidos entregados. Semanas: 1 a 7, 8 a 14, 15 a 21, 22 a 28 y 29 al fin de mes.</p>
      </section>
    </main>
  );
}
