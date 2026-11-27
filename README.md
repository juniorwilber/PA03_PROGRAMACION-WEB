# MYS Sistemas

Página web para **MYS Sistemas**, una tienda de tecnología de Pichari y Kimbiri (Cusco). Es la tercera versión del proyecto del curso de Programación Web de la Universidad Continental: ahora tiene un servidor con **Express** y una base de datos **MongoDB**, un **CRUD** completo y **consultas optimizadas**.

![Vista previa de la página](public/img/vista-previa.png)

## ¿Qué se puede hacer?

**Tienda**
- Ver el catálogo, buscar por nombre, filtrar por categoría y ordenar por precio.
- Ver los precios en soles o en dólares, con el tipo de cambio del día.
- Armar un carrito y comprar. El servidor calcula el total y descuenta el stock.
- Ver las sucursales en Google Maps y mandar un mensaje de contacto.

**Panel de administración** (`/admin.html`)
- Crear, ver, editar y eliminar productos.
- Ver los pedidos, cambiar su estado y eliminarlos.
- Ver los mensajes, los reportes de ventas y el rendimiento de las consultas.

La compra es de prueba, no se cobra nada.

## ¿Cómo está organizado?

```
server/            servidor Express, conexión a MongoDB, índices y API REST
server/servicios/  lógica de productos, pedidos, reportes y mensajes
public/            tienda y panel de administración (la vista)
scripts/           carga de datos y medición de las consultas
data/              datos de la tienda
```

## ¿Con qué está hecha?

Node.js, Express, MongoDB, Vue.js 3 y Bootstrap 5.

## Para abrirla en tu computadora

Necesitas **Node.js** y **MongoDB**.

```powershell
npm install
npm run seed
npm start
```

Luego abre http://localhost:3000.

Para medir las consultas antes y después de optimizarlas: `npm run seed:carga` y luego `npm run benchmark`.

---

Hecho por **Wilber Quichua Puelles** · Programación Web · NRC 39409 · Universidad Continental
