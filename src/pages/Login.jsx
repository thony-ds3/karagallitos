import React, { useEffect, useState } from 'react';
import { api, msgError } from '../api.js';
import logo from '../assets/logo-karagallitos.png';

const ETIQUETA_LIC = {
  activa: '✔ Licencia activa',
  prueba: '🔑 Versión de prueba',
  vencida: '⚠ Licencia vencida',
  invalida: '✖ Licencia inválida',
};

export default function Login({ onLogin }) {
  const [usuario, setUsuario] = useState('');
  const [clave, setClave] = useState('');
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [lic, setLic] = useState(null);
  const [codigo, setCodigo] = useState('');
  const [activando, setActivando] = useState(false);

  useEffect(() => { api.licenciaEstado().then(setLic).catch(() => {}); }, []);

  const bloqueada = !!lic && (lic.estado === 'vencida' || lic.estado === 'invalida');

  const enviar = async (e) => {
    e.preventDefault();
    setAviso('');
    const r = await api.login(usuario.trim(), clave);
    if (r.ok) onLogin(r.user);
    else {
      if (r.licencia) setLic(r.licencia);
      setError(r.error);
    }
  };

  const activar = async (e) => {
    e.preventDefault();
    if (!codigo.trim()) return setError('Pega el código de licencia completo');
    setActivando(true); setError(''); setAviso('');
    try {
      const r = await api.licenciaActivar(codigo.trim());
      if (!r.ok) return setError(r.error || 'No se pudo activar la licencia');
      setLic(r.estado);
      setCodigo('');
      if (r.estado?.estado === 'activa') setAviso('Licencia activada. Ya puedes iniciar sesión.');
      else setError(r.estado?.error || 'La licencia no es válida');
    } catch (err) {
      setError(msgError(err));
    } finally {
      setActivando(false);
    }
  };

  const detalleLic = () => {
    if (!lic) return '';
    if (lic.estado === 'prueba') return `Te quedan ${lic.diasRestantes} día${lic.diasRestantes === 1 ? '' : 's'} de prueba (vence ${lic.vence})`;
    if (lic.estado === 'activa') return `Cliente: ${lic.cliente}${lic.expira ? ` · vence ${lic.expira}` : ' · permanente'}`;
    if (lic.estado === 'vencida') return lic.motivo === 'prueba' ? `La prueba terminó el ${lic.vence}` : `Venció el ${lic.vence || lic.expira || ''}`;
    return lic.error || '';
  };

  return (
    <div className="login">
      <div className="izq">
        <div className="logo-login">
          <img src={logo} alt="K'aragallitos" />
        </div>
        <div className="subtitulo-login">Pollos a la brasa · Sistema de ventas</div>
        {lic && (
          <div className={'lic-badge ' + lic.estado}>
            <b>{ETIQUETA_LIC[lic.estado] || 'Licencia'}</b>
            {detalleLic() && <span>{detalleLic()}</span>}
          </div>
        )}
      </div>
      <div className="der">
        {bloqueada ? (
          <form onSubmit={activar}>
            <h1 style={{ margin: 0 }}>Activar licencia</h1>
            <p style={{ margin: 0, color: 'var(--suave)' }}>
              {lic.estado === 'vencida' && lic.motivo === 'prueba'
                ? 'El período de prueba gratuito terminó.'
                : 'La licencia guardada no es válida o está vencida.'}{' '}
              Ingresa tu código de licencia para continuar usando el sistema.
            </p>
            <label>Código de licencia
              <textarea className="input codigo-licencia" rows={4} value={codigo} onChange={(e) => setCodigo(e.target.value)} placeholder="KARA1...." autoFocus />
            </label>
            {error && <div className="error" role="alert">{error}</div>}
            <button className="btn pri" style={{ height: 56 }} disabled={activando}>{activando ? 'Activando…' : 'Activar licencia'}</button>
            <p style={{ margin: 0, color: 'var(--suave)', fontSize: 13 }}>
              Código de este equipo: <b style={{ fontFamily: 'Consolas, monospace', color: 'var(--tinta)' }}>{lic.equipoActual || '—'}</b>
            </p>
            <p style={{ margin: 0, color: 'var(--suave)', fontSize: 13 }}>Pide el código a tu proveedor (indícale este código de equipo si la licencia es por PC). La activación no necesita internet.</p>
          </form>
        ) : (
          <form onSubmit={enviar}>
            <h1 style={{ margin: 0 }}>Iniciar sesión</h1>
            <label>Usuario<input className="input" value={usuario} onChange={(e) => setUsuario(e.target.value)} autoFocus /></label>
            <label>Contraseña<input className="input" type="password" value={clave} onChange={(e) => setClave(e.target.value)} /></label>
            {aviso && <div role="status" style={{ color: '#14532D', fontWeight: 500 }}>{aviso}</div>}
            {error && <div className="error" role="alert">{error}</div>}
            <button className="btn pri" style={{ height: 56 }}>Ingresar</button>
          </form>
        )}
      </div>
    </div>
  );
}
