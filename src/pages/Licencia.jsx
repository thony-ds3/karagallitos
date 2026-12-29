import React, { useEffect, useState } from 'react';
import { api, msgError } from '../api.js';

const TITULO = {
  activa: '✔ Licencia activa',
  prueba: '🔑 Versión de prueba',
  vencida: '⚠ Licencia vencida',
  invalida: '✖ Licencia inválida',
};

// Estado de la licencia y activación/renovación (solo admin).
export default function Licencia() {
  const [est, setEst] = useState(null);
  const [codigo, setCodigo] = useState('');
  const [aviso, setAviso] = useState('');
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);

  useEffect(() => { api.licenciaEstado().then(setEst).catch((e) => setError(msgError(e))); }, []);

  const activar = async (e) => {
    e.preventDefault();
    if (!codigo.trim()) return setError('Pega el código de licencia completo');
    setCargando(true); setError(''); setAviso('');
    try {
      const r = await api.licenciaActivar(codigo.trim());
      if (!r.ok) { setError(r.error || 'No se pudo activar la licencia'); return; }
      setEst(r.estado);
      setCodigo('');
      if (r.estado?.estado === 'activa') setAviso('Licencia activada correctamente.');
      else setError(r.estado?.error || 'La licencia no es válida');
    } catch (err) {
      setError(msgError(err));
    } finally {
      setCargando(false);
    }
  };

  return (
    <main className="main">
      <h1 style={{ margin: 0 }}>Licencia</h1>
      {aviso && <div role="status" style={{ background: '#FFF3C4', padding: '8px 14px', borderRadius: 10 }}>{aviso}</div>}
      {error && <div className="error" role="alert">{error}</div>}
      {!est ? <p>Cargando…</p> : (
        <section className="panel" style={{ maxWidth: 760, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className={'lic-badge ' + est.estado} style={{ alignSelf: 'flex-start' }}>
            <b>{TITULO[est.estado] || est.estado}</b>
            {est.estado === 'prueba' && <span>Te quedan {est.diasRestantes} día{est.diasRestantes === 1 ? '' : 's'} de prueba (vence {est.vence})</span>}
            {est.estado === 'activa' && <span>Cliente: {est.cliente}{est.expira ? ` · vence ${est.expira}` : ' · permanente'}</span>}
            {est.estado === 'vencida' && <span>{est.motivo === 'prueba' ? `La prueba terminó el ${est.vence}` : `Venció el ${est.vence || est.expira || ''}`}</span>}
            {est.estado === 'invalida' && <span>{est.error}</span>}
          </div>
          <div className="kpis">
            <div className="kpi">Estado<b>{est.estado === 'activa' ? 'Activa' : est.estado === 'prueba' ? 'Prueba' : est.estado === 'vencida' ? 'Vencida' : 'Inválida'}</b></div>
            <div className="kpi">Cliente<b style={{ fontSize: 18 }}>{est.cliente || '—'}</b></div>
            <div className="kpi">Tipo<b style={{ fontSize: 18 }}>{est.tipo === 'full' ? 'Permanente' : est.tipo === 'anual' ? 'Anual' : (est.tipo || '—')}</b></div>
            <div className="kpi a">Vence<b style={{ fontSize: 18 }}>{est.expira || est.vence || '—'}</b></div>
          </div>
          <p style={{ margin: 0, color: 'var(--suave)', fontSize: 14 }}>
            Código de este equipo: <b style={{ fontFamily: 'Consolas, monospace', color: 'var(--tinta)' }}>{est.equipoActual || '—'}</b>
            {' · '}{est.equipo ? `Licencia ligada al equipo ${est.equipo}` : 'La licencia actual sirve en cualquier PC'}
          </p>
          {est.estado === 'prueba' && (
            <p style={{ margin: 0, color: 'var(--suave)' }}>Prueba iniciada el {est.inicio} · {est.diasPrueba} días en total. Puedes activar tu licencia en cualquier momento.</p>
          )}
          <form onSubmit={activar} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <label style={{ fontWeight: 500 }}>Activar o renovar licencia</label>
            <textarea className="input codigo-licencia" rows={4} value={codigo} onChange={(e) => setCodigo(e.target.value)} placeholder="Pega aquí el código KARA1...." />
            <div className="fila" style={{ flexWrap: 'wrap' }}>
              <button className="btn pri" disabled={cargando}>{cargando ? 'Activando…' : 'Activar licencia'}</button>
              <span style={{ color: 'var(--suave)', fontSize: 13 }}>No necesita internet. El código se firma para este producto.</span>
            </div>
          </form>
        </section>
      )}
    </main>
  );
}
