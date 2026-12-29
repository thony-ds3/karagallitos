import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api, msgError } from '../api.js';

const MIN_ALERTA = 10; // minutos de espera antes de marcar el pedido en rojo

function pitido() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const o = ctx.createOscillator(); o.frequency.value = 880; o.connect(ctx.destination);
    o.start(); o.stop(ctx.currentTime + 0.25);
  } catch (_) { /* el sonido es opcional */ }
}

// Segunda ventana: muestra los pedidos pendientes en tiempo real.
export default function Cocina() {
  const [pedidos, setPedidos] = useState([]);
  const [error, setError] = useState('');
  const [ahora, setAhora] = useState(Date.now());
  const vistos = useRef(null);

  const cargar = useCallback(() => {
    api.pedidosCocina().then((p) => {
      if (vistos.current && p.some((x) => !vistos.current.has(x.id))) pitido(); // pedido nuevo
      vistos.current = new Set(p.map((x) => x.id));
      setPedidos(p); setError('');
    }).catch((e) => setError(msgError(e).includes('Sesión') ? 'Inicia sesión en la ventana principal para ver los pedidos.' : msgError(e)));
  }, []);

  useEffect(() => {
    cargar();
    const off = api.onPedidosCambio(cargar);
    const t1 = setInterval(cargar, 10000);
    const t2 = setInterval(() => setAhora(Date.now()), 20000);
    return () => { off(); clearInterval(t1); clearInterval(t2); };
  }, [cargar]);

  const minutos = (p) => Math.max(0, Math.floor((ahora - Date.parse(`${p.fecha}T${p.hora}:00`)) / 60000));

  return (
    <div className="cocina">
      <header>
        <span className="marca">K'aragallitos · Cocina</span>
        <b>{pedidos.length} pedido{pedidos.length === 1 ? '' : 's'} pendiente{pedidos.length === 1 ? '' : 's'}</b>
      </header>
      {error && <div className="error" role="alert" style={{ fontSize: 20 }}>{error}</div>}
      {!error && !pedidos.length && <p style={{ fontSize: 22, color: 'var(--suave)' }}>Sin pedidos pendientes. Aparecerán aquí apenas se cobren.</p>}
      <div className="tarjetas">
        {pedidos.map((p) => {
          const m = minutos(p);
          return (
            <article key={p.id} className={'tarjeta' + (m >= MIN_ALERTA ? ' tarde' : '') + (p.listo ? ' listo' : '')}>
              <div className="fila" style={{ justifyContent: 'space-between' }}>
                <span className="num">{String(p.numero).padStart(4, '0')}</span>
                <span className="tiempo">{m >= MIN_ALERTA ? '⚠ ' : ''}{m} min</span>
              </div>
              <ul>{p.items.map((i, k) => <li key={k}>{i.cantidad} × {i.nombre}</li>)}</ul>
              {p.listo
                ? <b>✔ Listo · esperando entrega</b>
                : <button className="btn pri" style={{ height: 54, fontSize: 18 }} onClick={() => api.marcarListo(p.id)}>Marcar listo</button>}
            </article>
          );
        })}
      </div>
    </div>
  );
}
