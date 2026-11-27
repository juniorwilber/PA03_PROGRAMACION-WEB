// Lógica de pedidos: registrar la compra descontando stock de forma segura, listar, cambiar estado y anular.
import { obtenerDb } from "../db.js";
import { invalidar } from "../cache.js";
import { aObjectId, codificarCursor, decodificarCursor, errorValidacion, noEncontrado } from "../util.js";

export const ESTADOS = ["pendiente", "pagado", "enviado", "entregado", "cancelado"];
const pedidos = () => obtenerDb().collection("pedidos");
const productos = () => obtenerDb().collection("productos");

export async function crearPedido({ productos: lineas = [], cliente = "Cliente web" } = {}) {
  if (!Array.isArray(lineas) || lineas.length === 0) {
    throw errorValidacion({ productos: "Agrega productos antes de comprar." });
  }
  if (lineas.length > 50) throw errorValidacion({ productos: "El pedido tiene demasiados productos." });

  const cantidades = new Map();
  for (const linea of lineas) {
    const cantidad = Number(linea.cantidad);
    if (!Number.isInteger(cantidad) || cantidad < 1) throw errorValidacion({ productos: "Cantidad no válida." });
    cantidades.set(String(linea.id), (cantidades.get(String(linea.id)) || 0) + cantidad);
  }

  // UNA sola consulta con $in para traer todos los productos del carrito (evita el problema N+1).
  // El precio sale de la base de datos, nunca del navegador.
  const ids = [...cantidades.keys()].map(aObjectId);
  const encontrados = await productos()
    .find({ _id: { $in: ids } }, { projection: { nombre: 1, categoria: 1, precio: 1, stock: 1 } })
    .toArray();
  if (encontrados.length !== ids.length) throw errorValidacion({ productos: "Algún producto ya no existe." });

  // Descuento atómico: solo se resta si todavía hay stock suficiente ({ stock: { $gte: cantidad } }).
  // Así dos compras al mismo tiempo no pueden dejar el stock en negativo.
  const descontados = [];
  try {
    for (const producto of encontrados) {
      const cantidad = cantidades.get(producto._id.toString());
      const { modifiedCount } = await productos().updateOne(
        { _id: producto._id, stock: { $gte: cantidad } },
        { $inc: { stock: -cantidad } }
      );
      if (modifiedCount === 0) {
        throw errorValidacion({ productos: `Ya no hay stock suficiente de "${producto.nombre}".` });
      }
      descontados.push({ _id: producto._id, cantidad });
    }
  } catch (error) {
    // Compensación: devuelve el stock de lo que sí se había descontado
    if (descontados.length > 0) {
      await productos().bulkWrite(descontados.map((d) => ({
        updateOne: { filter: { _id: d._id }, update: { $inc: { stock: d.cantidad } } }
      })));
    }
    throw error;
  }

  // Los datos del producto se copian dentro del pedido (desnormalización):
  // los reportes no necesitan $lookup y el pedido conserva el precio con el que se vendió.
  const detalle = encontrados.map((p) => ({
    productoId: p._id,
    nombre: p.nombre,
    categoria: p.categoria,
    precio: p.precio,
    cantidad: cantidades.get(p._id.toString())
  }));
  const total = Math.round(detalle.reduce((suma, d) => suma + d.precio * d.cantidad, 0) * 100) / 100;
  const ultimo = await pedidos().find({}, { projection: { numero: 1 } }).sort({ numero: -1 }).limit(1).next();

  const pedido = {
    numero: (ultimo?.numero || 0) + 1,
    cliente: String(cliente).trim().slice(0, 80) || "Cliente web",
    productos: detalle,
    total,
    estado: "pendiente",
    fecha: new Date()
  };
  const { insertedId } = await pedidos().insertOne(pedido);
  invalidar("productos:");
  invalidar("reportes:");
  return { _id: insertedId, ...pedido };
}

export async function listarPedidos({ estado = "", cursor = "", limite = 20 } = {}) {
  const condiciones = [];
  if (estado && ESTADOS.includes(estado)) condiciones.push({ estado });
  if (cursor) {
    const { p, id } = decodificarCursor(cursor);
    const fecha = new Date(p);
    condiciones.push({ $or: [{ fecha: { $lt: fecha } }, { fecha, _id: { $lt: id } }] });
  }
  const filtro = condiciones.length === 0 ? {} : condiciones.length === 1 ? condiciones[0] : { $and: condiciones };
  const lim = Math.min(Math.max(Math.trunc(Number(limite)) || 20, 1), 100);

  const docs = await pedidos()
    .find(filtro, { projection: { numero: 1, cliente: 1, total: 1, estado: 1, fecha: 1, "productos.nombre": 1, "productos.cantidad": 1 } })
    .sort({ fecha: -1, _id: -1 })
    .limit(lim + 1)
    .toArray();

  const hayMas = docs.length > lim;
  const datos = hayMas ? docs.slice(0, lim) : docs;
  const ultimo = datos[datos.length - 1];
  return {
    datos,
    siguiente: hayMas ? codificarCursor({ p: ultimo.fecha.toISOString(), id: ultimo._id.toString() }) : null
  };
}

export async function cambiarEstado(id, estado) {
  if (!ESTADOS.includes(estado)) throw errorValidacion({ estado: "Estado no válido." });
  const resultado = await pedidos().findOneAndUpdate(
    { _id: aObjectId(id) },
    { $set: { estado, actualizado: new Date() } },
    { returnDocument: "after", projection: { numero: 1, estado: 1 } }
  );
  if (!resultado) throw noEncontrado("El pedido no existe.");
  invalidar("reportes:");
  return resultado;
}

// Elimina el pedido. Si no se entregó, devuelve el stock con UNA operación bulkWrite.
export async function eliminarPedido(id) {
  const pedido = await pedidos().findOneAndDelete({ _id: aObjectId(id) });
  if (!pedido) throw noEncontrado("El pedido no existe.");
  if (pedido.estado !== "entregado" && pedido.productos.length > 0) {
    await productos().bulkWrite(pedido.productos.map((d) => ({
      updateOne: { filter: { _id: d.productoId }, update: { $inc: { stock: d.cantidad } } }
    })));
  }
  invalidar("productos:");
  invalidar("reportes:");
}
