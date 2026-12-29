/**
 * utils.js — Helpers del frontend (formatos, validación de precio en
 * pantalla, cálculo de semanas). El backend vuelve a validar todo.
 */

export const PRECIO_RE = /^\d{1,7}(\.\d{1,2})?$/;

/**
 * Sanitiza un texto de precio al pegar o escribir: solo dígitos y UN
 * separador decimal (. o ,), máximo 2 decimales y 7 enteros.
 * Normaliza el separador a '.'.
 */
export function sanitizarPrecio(texto) {
  const t = String(texto ?? '');
  let out = '';
  let sawSep = false;
  let decimals = 0;
  let intCount = 0;
  let pastInt = false;
  for (const ch of t) {
    if (ch >= '0' && ch <= '9') {
      if (pastInt) decimals += 1;
      else intCount += 1;
      out += ch;
    } else if ((ch === '.' || ch === ',') && !sawSep) {
      sawSep = true;
      pastInt = true;
      out += '.';
    }
  }
  const [intPart, decPartRaw] = out.split('.');
  const intPart2 = intPart.slice(0, 7);
  const decPart = decPartRaw !== undefined ? decPartRaw.slice(0, 2) : undefined;
  let result = intPart2;
  if (decPart !== undefined && decPart !== '') result += '.' + decPart;
  return result;
}

/** Valida un texto de precio (misma regla que el backend). */
export function validarPrecioTexto(texto, { obligatorio = true } = {}) {
  const raw = String(texto ?? '').trim();
  if (raw === '') {
    return obligatorio ? { ok: false, error: 'Obligatorio' } : { ok: true, cents: null };
  }
  const normalizado = raw.replace(',', '.');
  if (!PRECIO_RE.test(normalizado)) {
    return { ok: false, error: 'Número inválido' };
  }
  const cents = Math.round(parseFloat(normalizado) * 100);
  if (cents <= 0) return { ok: false, error: 'Mayor que 0' };
  return { ok: true, cents };
}

export function formatBs(cents) {
  const n = (Number(cents) || 0) / 100;
  return `Bs ${n.toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatBsCents(cents) {
  return `Bs ${(Number(cents) || 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function hoy() {
  const d = new Date();
  return fmtFecha(d);
}

export function fmtFecha(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function fmtHora(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}`;
}

/**
 * Semanas del mes: 1-7, 8-14, 15-21, 22-28, 29-fin.
 */
export function semanasDelMes(anio, mes) {
  const dias = new Date(anio, mes, 0).getDate();
  const nombres = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const out = [];
  for (const [inicio, fin] of [[1, 7], [8, 14], [15, 21], [22, 28]]) {
    if (inicio <= dias) {
      const realFin = Math.min(fin, dias);
      out.push({
        inicio: `${anio}-${String(mes).padStart(2, '0')}-${String(inicio).padStart(2, '0')}`,
        fin: `${anio}-${String(mes).padStart(2, '0')}-${String(realFin).padStart(2, '0')}`,
        etiqueta: `${inicio}–${realFin} ${nombres[mes - 1]}`,
      });
    }
  }
  if (dias >= 29) {
    out.push({
      inicio: `${anio}-${String(mes).padStart(2, '0')}-29`,
      fin: `${anio}-${String(mes).padStart(2, '0')}-${String(dias).padStart(2, '0')}`,
      etiqueta: `29–${dias} ${nombres[mes - 1]}`,
    });
  }
  return out;
}

export function rangoMes(anio, mes) {
  const dias = new Date(anio, mes, 0).getDate();
  return {
    desde: `${anio}-${String(mes).padStart(2, '0')}-01`,
    hasta: `${anio}-${String(mes).padStart(2, '0')}-${String(dias).padStart(2, '0')}`,
  };
}

export const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Augusto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
