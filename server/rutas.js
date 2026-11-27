// Rutas de la API REST
import { Router } from "express";
import { obtenerDb } from "./db.js";
import { obtenerOCalcular, estadoCache } from "./cache.js";
import { resumirExplain } from "./explain.js";
import { INDICES } from "./indices.js";
import * as productos from "./servicios/productos.js";
import * as pedidos from "./servicios/pedidos.js";
import * as reportes from "./servicios/reportes.js";
import * as mensajes from "./servicios/mensajes.js";

export const peticionesLentas = [];
export const rutas = Router();

// ---------- Productos (CRUD) ----------
rutas.get("/productos", async (req, res) => {
  res.json(await productos.listarProductos(req.query));
});

rutas.get("/productos/categorias", async (req, res) => {
  res.json(await productos.obtenerCategorias());
});

rutas.get("/productos/stock-bajo", async (req, res) => {
  res.json(await productos.productosStockBajo(req.query.limite));
});

rutas.get("/productos/:id", async (req, res) => {
  res.json(await productos.obtenerProducto(req.params.id));
});

rutas.post("/productos", async (req, res) => {
  res.status(201).json(await productos.crearProducto(req.body));
});

rutas.put("/productos/:id", async (req, res) => {
  res.json(await productos.actualizarProducto(req.params.id, req.body));
});

rutas.delete("/productos/:id", async (req, res) => {
  await productos.eliminarProducto(req.params.id);
  res.status(204).end();
});

// ---------- Pedidos (CRUD) ----------
rutas.get("/pedidos", async (req, res) => {
  res.json(await pedidos.listarPedidos(req.query));
});

rutas.post("/pedidos", async (req, res) => {
  res.status(201).json(await pedidos.crearPedido(req.body));
});

rutas.patch("/pedidos/:id", async (req, res) => {
  res.json(await pedidos.cambiarEstado(req.params.id, req.body?.estado));
});

rutas.delete("/pedidos/:id", async (req, res) => {
  await pedidos.eliminarPedido(req.params.id);
  res.status(204).end();
});

// ---------- Sucursales y mensajes ----------
rutas.get("/sucursales", async (req, res) => {
  const datos = await obtenerOCalcular("sucursales", 60 * 60 * 1000, () =>
    obtenerDb().collection("sucursales").find({}, { projection: { _id: 0 } }).sort({ id: 1 }).toArray()
  );
  res.json(datos);
});

rutas.post("/mensajes", async (req, res) => {
  res.status(201).json(await mensajes.crearMensaje(req.body));
});

rutas.get("/mensajes", async (req, res) => {
  res.json(await mensajes.listarMensajes(req.query.limite));
});

// ---------- Reportes (agregaciones) ----------
rutas.get("/reportes", async (req, res) => {
  const dias = Number(req.query.dias) || 90;
  const [resumen, categorias, top] = await Promise.all([
    reportes.resumen(dias),
    reportes.ventasPorCategoria(dias),
    reportes.productosMasVendidos(dias, 5)
  ]);
  res.json({ dias, resumen, categorias, top });
});

// ---------- Diagnóstico de rendimiento ----------
// Plan de ejecución de la consulta del catálogo con los mismos filtros que usa la tienda
rutas.get("/diagnostico/explain", async (req, res) => {
  const { filtro, sort } = productos.construirConsultaCatalogo(req.query);
  const explain = await productos.explicarCatalogo(req.query);
  res.json({ filtro, sort, resumen: resumirExplain(explain) });
});

// Índices de cada colección, cuántas veces se usaron ($indexStats) y cuánto ocupan
rutas.get("/diagnostico/indices", async (req, res) => {
  const db = obtenerDb();
  const resultado = [];
  for (const nombre of Object.keys(INDICES)) {
    const col = db.collection(nombre);
    const [uso, tamanos] = await Promise.all([
      col.aggregate([{ $indexStats: {} }]).toArray(),
      col.aggregate([{ $collStats: { storageStats: {} } }]).toArray()
    ]);
    const storage = tamanos[0]?.storageStats || {};
    resultado.push({
      coleccion: nombre,
      documentos: storage.count ?? null,
      tamanoDatosKB: Math.round((storage.size || 0) / 1024),
      indices: uso.map((i) => ({
        nombre: i.name,
        campos: i.key,
        usos: Number(i.accesses?.ops ?? 0),
        tamanoKB: Math.round((storage.indexSizes?.[i.name] || 0) / 1024)
      }))
    });
  }
  res.json(resultado);
});

rutas.get("/diagnostico/lentas", (req, res) => {
  res.json({ peticiones: peticionesLentas, cache: estadoCache() });
});
