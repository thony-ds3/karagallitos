import React, { useState } from 'react';
import { api } from '../api.js';

export default function CambiarClave({ onListo }) {
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [error, setError] = useState('');

  const enviar = async (e) => {
    e.preventDefault();
    if (a !== b) return setError('Las contraseñas no coinciden');
    const r = await api.cambiarClave(a);
    if (r.ok) onListo(); else setError(r.error);
  };

  return (
    <div className="login">
      <div className="der" style={{ flex: 1 }}>
        <form onSubmit={enviar}>
          <h1 style={{ margin: 0 }}>Crea tu contraseña</h1>
          <p style={{ margin: 0, color: 'var(--suave)' }}>Es tu primer ingreso. Elige una contraseña nueva para continuar.</p>
          <label>Contraseña nueva<input className="input" type="password" value={a} onChange={(e) => setA(e.target.value)} autoFocus /></label>
          <label>Repite la contraseña<input className="input" type="password" value={b} onChange={(e) => setB(e.target.value)} /></label>
          {error && <div className="error" role="alert">{error}</div>}
          <button className="btn pri" style={{ height: 56 }}>Guardar contraseña</button>
        </form>
      </div>
    </div>
  );
}
