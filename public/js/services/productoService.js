// Servicio de productos: el filtrado, el orden y la paginación los hace el servidor con índices.
// El navegador solo recibe la página que va a mostrar (12 productos), no todo el catálogo.
import { api } from "./api.js";

const conId = (p) => ({ ...p, id: p._id });

// params: { q, categoria, orden, cursor, limite } -> { datos, siguiente, total }
export async function listarProductos(params = {}) {
  const respuesta = await api.get("/productos", params);
  return { ...respuesta, datos: respuesta.datos.map(conId) };
}

export function obtenerCategorias() {
  return api.get("/productos/categorias");
}

export async function obtenerProducto(id) {
  return conId(await api.get(`/productos/${id}`));
}

export async function crearProducto(datos) {
  return conId(await api.post("/productos", datos));
}

export async function actualizarProducto(id, datos) {
  return conId(await api.put(`/productos/${id}`, datos));
}

export function eliminarProducto(id) {
  return api.eliminar(`/productos/${id}`);
}

export async function productosStockBajo(limite = 10) {
  return (await api.get("/productos/stock-bajo", { limite })).map(conId);
}
