import { useEffect, useState } from 'react';
import { api } from '../api';
import { useToast } from '../components/Toast';

/**
 * Configuración del negocio: dirección y teléfono que aparecen en el
 * ticket. Solo admin. Si no se guardan, el ticket muestra los marcadores
 * [DIRECCIÓN] · [TELÉFONO].
 */
export default function Configuracion() {
  const toast = useToast();
  const [direccion, setDireccion] = useState('');
  const [telefono, setTelefono] = useState('');
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);

  const load = async () => {
    setCargando(true);
    try {
      const cfg = await api.configObtener();
      setDireccion(cfg.direccion || '');
      setTelefono(cfg.telefono || '');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => { load(); }, []);

  const guardar = async () => {
    setError('');
    if (!direccion.trim()) {
      setError('La dirección es obligatoria');
      return;
    }
    setGuardando(true);
    try {
      await api.configGuardar({ direccion, telefono });
      toast('Configuración guardada', 'ok');
    } catch (err) {
      setError(err.message);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="panel" style={{ maxWidth: 640 }}>
      <h2>⚙️ Configuración del negocio</h2>
      <div className="muted mb">
        La dirección y el teléfono aparecen en el ticket impreso. Si quedan
        en blanco, el ticket muestra los marcadores <code>[DIRECCIÓN] · [TELÉFONO]</code>.
      </div>

      {cargando ? (
        <div className="muted">Cargando…</div>
      ) : (
        <>
          <div className="form-grid">
            <div className="field" style={{ gridColumn: '1 / -1' }}>
              <label htmlFor="direccion">Dirección del local</label>
              <input
                id="direccion"
                type="text"
                value={direccion}
                onChange={(e) => setDireccion(e.target.value)}
                maxLength={120}
                placeholder="Av. Mariscal Santa Cruz 123"
              />
            </div>
            <div className="field" style={{ gridColumn: '1 / -1' }}>
              <label htmlFor="telefono">Teléfono / WhatsApp</label>
              <input
                id="telefono"
                type="text"
                value={telefono}
                onChange={(e) => setTelefono(e.target.value)}
                maxLength={40}
                placeholder="+591 70000000"
              />
            </div>
          </div>

          <div className="preview-ticket mt">
            <strong>Vista previa del ticket:</strong>
            <div className="preview-line">
              K'ARAGALLITOS · Pollos a la brasa · {direccion || '[DIRECCIÓN]'} · {telefono || '[TELÉFONO]'}
            </div>
          </div>

          {error && <div className="error-box mt" role="alert">{error}</div>}

          <button type="button" className="btn btn-amarillo mt" onClick={guardar} disabled={guardando}>
            {guardando ? 'Guardando…' : 'Guardar configuración'}
          </button>
        </>
      )}
    </div>
  );
}
