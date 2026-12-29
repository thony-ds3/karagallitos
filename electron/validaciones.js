/**
 * validaciones.js — Reglas de negocio de validación (usadas en backend;
 * el frontend replica las de precio en la pantalla, pero el backend siempre
 * vuelve a validar — nunca se confía solo en la pantalla).
 */

const PRECIO_RE = /^\d{1,7}(\.\d{1,2})?$/;
const USUARIO_RE = /^[a-z0-9_.]{3,20}$/;

/**
 * Valida el FORMATO de un texto de precio: UN separador decimal (. o ,),
 * hasta 2 decimales y 7 enteros. Sin negativos, signos ni letras.
 * Opcional: vacío -> null (si obligatorio, error).
 */
function parsePrecio(texto, obligatorio = true, label = 'precio') {
  const raw = texto === null || texto === undefined ? '' : String(texto).trim();
  if (raw === '') {
    if (obligatorio) throw new Error(`El ${label} es obligatorio`);
    return null;
  }
  const normalizado = raw.replace(',', '.');
  if (!PRECIO_RE.test(normalizado)) {
    throw new Error(
      'Precio inválido: solo números, un separador decimal (. o ,) y hasta 2 decimales'
    );
  }
  return Math.round(parseFloat(normalizado) * 100);
}

/** Precio: obligatorio y mayor que 0. */
function precioCents(texto, { obligatorio = true } = {}) {
  const cents = parsePrecio(texto, obligatorio);
  if (cents !== null && cents <= 0) throw new Error('El precio debe ser mayor que 0');
  return cents;
}

/** Monto devuelto: misma regla de formato que precio, pero puede ser 0. */
function montoDevueltoCents(texto, pagadoCents) {
  const cents = parsePrecio(texto, true, 'monto devuelto');
  if (cents > pagadoCents) {
    throw new Error('El monto devuelto no puede superar lo pagado');
  }
  return cents;
}

/** Nombre de producto: obligatorio, hasta 60 caracteres, sin restricción de caracteres. */
function nombreProducto(texto) {
  const raw = texto === null || texto === undefined ? '' : String(texto).trim();
  if (raw === '') throw new Error('El nombre del producto es obligatorio');
  if (raw.length > 60) throw new Error('El nombre del producto máximo 60 caracteres');
  return raw;
}

/** Usuario: 3 a 20 caracteres [a-z0-9_.] */
function nombreUsuario(texto) {
  const raw = texto === null || texto === undefined ? '' : String(texto).trim();
  if (!USUARIO_RE.test(raw)) {
    throw new Error('Usuario inválido: 3 a 20 caracteres (minúsculas, números, _, .)');
  }
  return raw;
}

/** Motivo de cancelación: 3 a 200 caracteres. */
function motivoCancelacion(texto) {
  const raw = texto === null || texto === undefined ? '' : String(texto).trim();
  if (raw.length < 3) throw new Error('El motivo debe tener al menos 3 caracteres');
  if (raw.length > 200) throw new Error('El motivo máximo 200 caracteres');
  return raw;
}

/** Nueva contraseña: mínimo 6 caracteres, no puede ser la inicial. */
function claveNueva(texto) {
  const raw = texto === null || texto === undefined ? '' : String(texto);
  if (raw.length < 6) throw new Error('La contraseña nueva debe tener al menos 6 caracteres');
  if (raw === 'admin123') throw new Error('La contraseña nueva no puede ser la contraseña inicial');
  return raw;
}

/** Clave fija para nuevos usuarios / restablecimiento (mínimo 6). */
function claveFija(texto) {
  const raw = texto === null || texto === undefined ? '' : String(texto);
  if (raw.length < 6) throw new Error('La contraseña debe tener al menos 6 caracteres');
  return raw;
}

/** Cantidad: entero entre 1 y 999. */
function cantidad(texto) {
  const n = Number(texto);
  if (!Number.isInteger(n) || n < 1 || n > 999) {
    throw new Error('Cantidad inválida (entero entre 1 y 999)');
  }
  return n;
}

function rolValido(rol) {
  if (rol !== 'admin' && rol !== 'cajero') throw new Error('Rol inválido');
  return rol;
}

module.exports = {
  PRECIO_RE,
  precioCents,
  montoDevueltoCents,
  nombreProducto,
  nombreUsuario,
  motivoCancelacion,
  claveNueva,
  claveFija,
  cantidad,
  rolValido,
};
