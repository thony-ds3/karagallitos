// Único punto de contacto con el backend (Electron). Si cambia el canal, solo se toca aquí.
export const api = window.api;
export const bs = (cents) => 'Bs ' + (cents / 100).toFixed(2);
export const hoy = () => new Date().toLocaleDateString('sv-SE');
export const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
export const msgError = (e) => String(e?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
