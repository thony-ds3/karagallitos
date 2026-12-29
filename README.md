# K'aragallitos · Sistema POS local

## Instalar y probar
    npm install
    npm run dev          # abre la app en modo desarrollo

Usuario inicial: `admin` / `admin123` (pide cambiar la clave en el primer ingreso).

## Generar el instalador de Windows
    npm run dist
Queda en `release\Karagallitos-Setup-1.0.0.exe` (Vite usa `dist`, el instalador usa `release`).
Opcional: coloca `build/icon.ico` para el ícono de la app.

## Instalar en otra computadora
Windows 10/11 de 64 bits. No hace falta instalar Node, Python ni nada más: solo ejecutar el instalador.
Los datos quedan en `%APPDATA%\karagallitos` (aparte del programa): reinstalar o actualizar no los borra.

## Flujo de un pedido
1. El cajero cobra en **Nueva venta** -> se imprime el ticket y se crea el pedido **pendiente**.
   Todavía NO cuenta como venta.
2. La **pantalla de cocina** (segunda ventana, menú "Abrir pantalla de cocina") lo muestra al instante;
   cocina puede marcarlo "listo".
3. Al **entregarlo** (botón en "Pedidos") recién se registra como venta y entra a reportes y gestiones.
4. Si se **cancela**, queda visible como cancelado, con el dinero devuelto y el motivo. No cuenta como venta.

## Permisos
| | Cajero | Administrador |
|---|---|---|
| Cobrar (crear pedidos) | Sí | Sí |
| Ver pedidos y sus estados (pendiente / entregado / cancelado) | Pendientes + los de hoy | Todos, con filtros por fecha y estado |
| Entregar o cancelar pedidos | Sí | Sí |
| Reporte diario, Gestiones, Productos, Usuarios, pantalla de cocina, anular ventas | No | Sí |

Los permisos se validan en el backend (`electron/handlers.js`), no solo en pantalla.

## Reglas de precios
- Solo dígitos y un separador decimal (`.` o `,`), máximo 2 decimales. Sin negativos, signos ni letras (también al pegar).
- El precio es obligatorio y mayor a 0. El precio del combo (plato + refresco) es opcional y debe ser mayor al precio solo.
- El monto devuelto al cancelar sigue la misma regla (puede ser 0) y no puede superar lo pagado.
- Se valida en pantalla y otra vez en el backend. Los nombres de producto no tienen restricción de caracteres.

## Combo
Los platos con "precio combo" muestran el botón **+ Combo (con refresco)** en Nueva venta. El combo cobra el precio
registrado en "Precio combo: plato + refresco" (siempre leído de la base de datos) y cuenta como 1 plato + 1 refresco.

## Excel de Gestiones
Botones en Gestiones: gestión completa, un mes o un rango de fechas. Hojas: Resumen, Semanas, Detalle de ventas,
Productos, Cancelaciones y Anuladas (las anuladas no suman a ningún total).

## Gestiones
Gestión (año) -> mes -> semanas. Semanas: 1-7, 8-14, 15-21, 22-28 y 29-fin de mes.
Incluye consulta "desde / hasta" con unidades vendidas, tickets y dinero ingresado.

## Datos
SQLite (sql.js, sin compilar) en `%APPDATA%/karagallitos/data/karagallitos.db`, con respaldo diario en `respaldos/`.
