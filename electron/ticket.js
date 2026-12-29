/**
 * ticket.js — HTML del ticket de 80 mm (interno, NO es factura fiscal).
 * Se imprime desde una ventana oculta con @page size 80mm.
 * `config` = { direccion, telefono } del negocio (vea Configuración);
 * si no llega, se muestran los marcadores [DIRECCIÓN] · [TELÉFONO].
 */
function buildTicketHtml(pedido, config) {
  const lineas = (pedido.items || [])
    .map((it) => {
      const nombre = it.combo === 1 ? `Combo: ${it.nombre}` : it.nombre;
      return `${nombre} x${it.cantidad}  Bs ${(it.precio_cents * it.cantidad / 100).toFixed(2)}`;
    })
    .join('<br/>');

  const direccion = (config && config.direccion) || '[DIRECCIÓN]';
  const telefono = (config && config.telefono) || '[TELÉFONO]';

  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8"/>
<style>
  @page { size: 80mm auto; margin: 4mm; }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { font-family: "Segoe UI", Arial, sans-serif; font-size: 12px; color: #000; }
  .centrado { text-align: center; }
  .marca { font-size: 22px; font-weight: bold; letter-spacing: 1px; }
  .sub { font-size: 11px; margin-top: 2px; }
  .marcadores { font-size: 10px; margin: 6px 0; color: #444; }
  .pedido-num { font-size: 26px; font-weight: bold; text-align: center; margin: 8px 0 2px; }
  .pedido-lbl { text-align: center; font-size: 10px; }
  .datos { font-size: 10px; text-align: center; margin: 6px 0; }
  hr { border: 0; border-top: 1px dashed #000; margin: 6px 0; }
  .linea { font-size: 12px; margin: 1px 0; }
  .total { font-size: 15px; font-weight: bold; text-align: right; margin-top: 6px; }
  .pie { font-size: 10px; text-align: center; margin-top: 8px; }
</style>
</head>
<body>
  <div class="centrado marca">K'ARAGALLITOS</div>
  <div class="centrado sub">Pollos a la brasa</div>
  <div class="centrado marcadores">${direccion} · ${telefono}</div>
  <hr/>
  <div class="pedido-num">PEDIDO Nº ${pedido.numero}</div>
  <div class="pedido-lbl">FECHA: ${pedido.fecha} · ${pedido.hora}</div>
  <div class="datos">CAJERO: ${pedido.usuario}</div>
  <hr/>
  ${lineas}
  <hr/>
  <div class="total">TOTAL: Bs ${(pedido.total_cents / 100).toFixed(2)}</div>
  <div class="total">PAGO: ${pedido.pago}</div>
  <hr/>
  <div class="pie">Presente este ticket para retirar su pedido</div>
</body>
</html>`;
}

module.exports = { buildTicketHtml };
