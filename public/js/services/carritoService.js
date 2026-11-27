// Servicio del carrito: agrega, quita y calcula el total.
// Respeta el stock de cada producto y guarda el carrito en localStorage.

const CLAVE = "carrito";
let carrito = JSON.parse(localStorage.getItem(CLAVE) || "[]");

function guardar() {
  localStorage.setItem(CLAVE, JSON.stringify(carrito));
}

// Devuelve una copia para que la vista no cambie el carrito directamente
export function obtenerCarrito() {
  return carrito.map((item) => ({ ...item }));
}

export function agregarProducto(producto) {
  const item = carrito.find((i) => i.id === producto.id);
  const cantidadActual = item ? item.cantidad : 0;

  if (cantidadActual >= producto.stock) {
    throw new Error(`Solo hay ${producto.stock} unidades de "${producto.nombre}".`);
  }

  if (item) {
    item.cantidad++;
  } else {
    carrito.push({
      id: producto.id,
      nombre: producto.nombre,
      precio: producto.precio,
      imagen: producto.imagen,
      stock: producto.stock,
      cantidad: 1
    });
  }
  guardar();
  return obtenerCarrito();
}

export function cambiarCantidad(id, cambio) {
  const item = carrito.find((i) => i.id === id);
  if (!item) return obtenerCarrito();

  const nueva = item.cantidad + cambio;
  if (nueva > item.stock) {
    throw new Error(`Solo hay ${item.stock} unidades disponibles.`);
  }
  if (nueva <= 0) {
    return quitarProducto(id);
  }
  item.cantidad = nueva;
  guardar();
  return obtenerCarrito();
}

export function quitarProducto(id) {
  carrito = carrito.filter((item) => item.id !== id);
  guardar();
  return obtenerCarrito();
}

export function vaciarCarrito() {
  carrito = [];
  guardar();
  return obtenerCarrito();
}

export function calcularTotal() {
  return carrito.reduce((total, item) => total + item.precio * item.cantidad, 0);
}

export function contarUnidades() {
  return carrito.reduce((total, item) => total + item.cantidad, 0);
}
