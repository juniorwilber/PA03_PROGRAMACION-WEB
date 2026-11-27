// Reportes con el framework de agregación de MongoDB.
// Orden correcto del pipeline: $match primero (usa el índice "fecha" y descarta documentos pronto),
// luego $unwind y $group. Como el pedido guarda la categoría, no hace falta $lookup.
import { obtenerDb } from "../db.js";
import { obtenerOCalcular } from "../cache.js";

const DOS_MINUTOS = 2 * 60 * 1000;

export function desdeDias(dias) {
  const n = Math.min(Math.max(Number(dias) || 90, 1), 3650);
  return new Date(Date.now() - n * 24 * 60 * 60 * 1000);
}

export function pipelineVentasPorCategoria(desde) {
  return [
    { $match: { fecha: { $gte: desde }, estado: { $ne: "cancelado" } } },
    { $unwind: "$productos" },
    {
      $group: {
        _id: "$productos.categoria",
        unidades: { $sum: "$productos.cantidad" },
        ingresos: { $sum: { $multiply: ["$productos.precio", "$productos.cantidad"] } }
      }
    },
    { $sort: { ingresos: -1 } },
    { $project: { _id: 0, categoria: "$_id", unidades: 1, ingresos: { $round: ["$ingresos", 2] } } }
  ];
}

export function ventasPorCategoria(dias = 90) {
  return obtenerOCalcular(`reportes:categorias:${dias}`, DOS_MINUTOS, () =>
    obtenerDb().collection("pedidos").aggregate(pipelineVentasPorCategoria(desdeDias(dias))).toArray()
  );
}

export function productosMasVendidos(dias = 90, limite = 5) {
  return obtenerOCalcular(`reportes:top:${dias}:${limite}`, DOS_MINUTOS, () =>
    obtenerDb().collection("pedidos").aggregate([
      { $match: { fecha: { $gte: desdeDias(dias) }, estado: { $ne: "cancelado" } } },
      { $unwind: "$productos" },
      {
        $group: {
          _id: "$productos.productoId",
          nombre: { $first: "$productos.nombre" },
          unidades: { $sum: "$productos.cantidad" }
        }
      },
      { $sort: { unidades: -1 } },
      { $limit: Math.min(Math.max(Math.trunc(Number(limite)) || 5, 1), 20) }
    ]).toArray()
  );
}

export function resumen(dias = 90) {
  return obtenerOCalcular(`reportes:resumen:${dias}`, DOS_MINUTOS, async () => {
    const [fila] = await obtenerDb().collection("pedidos").aggregate([
      { $match: { fecha: { $gte: desdeDias(dias) }, estado: { $ne: "cancelado" } } },
      { $group: { _id: null, pedidos: { $sum: 1 }, ingresos: { $sum: "$total" } } }
    ]).toArray();
    return { pedidos: fila?.pedidos || 0, ingresos: Math.round((fila?.ingresos || 0) * 100) / 100 };
  });
}
