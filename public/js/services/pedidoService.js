// Servicio de pedidos: el servidor calcula el total con los precios de la base de datos
// y descuenta el stock de forma atómica.
import { api } from "./api.js";
import { obtenerCarrito, vaciarCarrito } from "./carritoService.js";

export async function registrarPedido() {
  const carrito = obtenerCarrito();
  if (carrito.length === 0) {
    throw new Error("Agrega productos antes de comprar.");
  }
  const pedido = await api.post("/pedidos", {
    productos: carrito.map((item) => ({ id: item.id, cantidad: item.cantidad }))
  });
  vaciarCarrito();
  return pedido;
}

export function listarPedidos(params = {}) {
  return api.get("/pedidos", params);
}

export function cambiarEstado(id, estado) {
  return api.patch(`/pedidos/${id}`, { estado });
}

export function eliminarPedido(id) {
  return api.eliminar(`/pedidos/${id}`);
}
