import React from 'react';

// Deja solo dígitos y UN separador decimal (se acepta . o ,), con máximo 2 decimales y 7 enteros.
// Se aplica también al pegar texto. No permite negativos, signos ni letras.
export const limpiarPrecio = (v) => {
  let s = String(v).replace(/[^\d.,]/g, '').replace(/,/g, '.');
  const i = s.indexOf('.');
  if (i >= 0) s = s.slice(0, i + 1) + s.slice(i + 1).replace(/\./g, '').slice(0, 2);
  const [ent, dec] = s.split('.');
  return (ent || (dec !== undefined ? '0' : '')).slice(0, 7) + (dec !== undefined ? '.' + dec : '');
};

// Un precio válido: mayor que 0 (o 0 si permitirCero) y con 1 o 2 decimales como máximo
export const precioValido = (v, permitirCero = false) => {
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(String(v).trim())) return false;
  return permitirCero || parseFloat(v) > 0;
};

export default function PrecioInput({ value, onChange, placeholder, ariaLabel, style, ...resto }) {
  return (
    <input
      className="input" type="text" inputMode="decimal" autoComplete="off"
      placeholder={placeholder} aria-label={ariaLabel || placeholder} style={style}
      value={value}
      onChange={(e) => onChange(limpiarPrecio(e.target.value))}
      onKeyDown={(e) => { if (['-', '+', 'e', 'E'].includes(e.key)) e.preventDefault(); }}
      {...resto}
    />
  );
}
