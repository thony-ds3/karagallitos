import React, { useState } from 'react';
import { api } from '../api.js';

export default function Login({ onLogin }) {
  const [usuario, setUsuario] = useState('');
  const [clave, setClave] = useState('');
  const [error, setError] = useState('');

  const enviar = async (e) => {
    e.preventDefault();
    const r = await api.login(usuario.trim(), clave);
    if (r.ok) onLogin(r.user); else setError(r.error);
  };

  return (
    <div className="login">
      <div className="izq">
        {/* Reemplazar por el logo final de los tres gallitos (SVG) */}
        <div className="marca">K'aragallitos</div>
        <div>Pollos a la brasa · Sistema de ventas</div>
      </div>
      <div className="der">
        <form onSubmit={enviar}>
          <h1 style={{ margin: 0 }}>Iniciar sesión</h1>
          <label>Usuario<input className="input" value={usuario} onChange={(e) => setUsuario(e.target.value)} autoFocus /></label>
          <label>Contraseña<input className="input" type="password" value={clave} onChange={(e) => setClave(e.target.value)} /></label>
          {error && <div className="error" role="alert">{error}</div>}
          <button className="btn pri" style={{ height: 56 }}>Ingresar</button>
        </form>
      </div>
    </div>
  );
}
