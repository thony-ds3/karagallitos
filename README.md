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

## Licencias y versión de prueba
- La app trabaja **15 días en modo prueba** desde el primer uso. Al vencer, el login pide un código de licencia; también se puede activar o renovar desde el menú **Licencia** (solo admin).
- Los códigos se generan **sin internet** y van firmados con la clave privada del proveedor:
      node scripts/generar-licencia.js --cliente "Pollería El Buen Sabor" --tipo full
      node scripts/generar-licencia.js --cliente "Pollería El Buen Sabor" --tipo anual --dias 365
      node scripts/generar-licencia.js --cliente "Pollería El Buen Sabor" --tipo anual --expira 2027-12-31
      npm run -s licencia -- --cliente "Pollería El Buen Sabor" --tipo full
- **Por equipo (opcional):** la app muestra un *Código de este equipo* (ej. `A1B2-C3D4-E5F6`) en Login y en Licencia. Para que el código solo funcione en esa PC:
      node scripts/generar-licencia.js --cliente "Pollería El Buen Sabor" --tipo full --equipo A1B2-C3D4-E5F6
      node scripts/generar-licencia.js --cliente "Pollería El Buen Sabor" --tipo full --este-equipo
  Sin `--equipo`, la licencia sirve en cualquier PC del cliente.
- **Clave privada:** vive fuera del repositorio en `%USERPROFILE%\.karagallitos-licencias\private.pem` (o `KARA_LICENSE_PRIVATE_KEY` / `--clave-privada`). **Nunca se sube al repositorio** (`.gitignore` bloquea `*.pem`, `*.key`, `*.pfx`). Guarda una copia de seguridad en un lugar seguro (USB o gestor de contraseñas).
- **Si se pierde la clave privada o hay que rotarla:** ejecuta `npm run claves -- --forzar` (respalda la anterior como `private-anterior-AAAA...pem`), actualiza `PUBLIC_KEY` en `electron/licencia.js` (el script lo hace) y recompila con `npm run build && npm run dist`. Las licencias ya entregadas dejan de ser válidas.
- **Prueba y reloj:** el inicio de la prueba y la última fecha vista se guardan también en `%LOCALAPPDATA%\Karagallitos\licencia-estado.json`, fuera de la base de datos. Borrar `%APPDATA%\karagallitos` no reinicia la prueba, y retrasar el reloj no alarga la vigencia (es una medida disuasoria, no una protección absoluta).
- El código de equipo es un hash del nombre del equipo, sistema, arquitectura y placas de red. Si cambias de PC o de placa, pide una licencia nueva.

## Datos
SQLite (sql.js, sin compilar) en `%APPDATA%/karagallitos/data/karagallitos.db`, con respaldo diario en `respaldos/`.
