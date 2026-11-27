// Lógica de productos: arma las consultas optimizadas y valida los datos del CRUD.
import { obtenerDb } from "../db.js";
import { obtenerOCalcular, invalidar } from "../cache.js";
import {
  normalizar, generarPalabras, escaparRegex, aObjectId,
  codificarCursor, decodificarCursor, errorValidacion, noEncontrado
} from "../util.js";

const coleccion = () => obtenerDb().collection("productos");

// Proyección: el catálogo solo necesita estos campos (no la descripción ni las especificaciones)
export const PROYECCION_TARJETA = { sku: 1, nombre: 1, categoria: 1, precio: 1, stock: 1, imagen: 1 };

const LIMITE_MAXIMO = 48;
const ORDENES = {
  recientes: { _id: -1 },
  menor: { precio: 1, _id: 1 },
  mayor: { precio: -1, _id: -1 }
};

// Arma filtro, orden y límite del catálogo. Lo usan la API, el panel de diagnóstico y el benchmark.
export function construirConsultaCatalogo({ q = "", categoria = "", orden = "recientes", cursor = "", limite = 12 } = {}) {
  const condiciones = [];

  if (categoria && categoria !== "todas") {
    condiciones.push({ categoria });
  }

  // Búsqueda por prefijo de cada palabra: "len lo" encuentra "Lenovo LOQ".
  // Una regex anclada (^) y sensible a mayúsculas puede usar los límites del índice "palabras".
  const terminos = normalizar(q).split(/[^a-z0-9]+/).filter(Boolean).slice(0, 5);
  for (const termino of terminos) {
    condiciones.push({ palabras: { $regex: "^" + escaparRegex(termino) } });
  }

  const tipoOrden = ORDENES[orden] ? orden : "recientes";
  const sort = ORDENES[tipoOrden];

  // Paginación por cursor (keyset): en vez de saltar N documentos con skip(),
  // se continúa desde el último producto mostrado. Cuesta lo mismo en la página 1 que en la 1000.
  if (cursor) {
    const { p, id } = decodificarCursor(cursor);
    if (tipoOrden === "recientes") {
      condiciones.push({ _id: { $lt: id } });
    } else {
      const op = tipoOrden === "menor" ? "$gt" : "$lt";
      condiciones.push({ $or: [{ precio: { [op]: p } }, { precio: p, _id: { [op]: id } }] });
    }
  }

  const filtro = condiciones.length === 0 ? {} : condiciones.length === 1 ? condiciones[0] : { $and: condiciones };
  const lim = Math.min(Math.max(Math.trunc(Number(limite)) || 12, 1), LIMITE_MAXIMO);
  return { filtro, sort, limite: lim, tipoOrden, sinFiltros: condiciones.length === 0 };
}

// Filtro para contar resultados (el mismo, pero sin la condición del cursor)
function filtroParaContar(parametros) {
  return construirConsultaCatalogo({ ...parametros, cursor: "" }).filtro;
}

export async function listarProductos(parametros = {}) {
  const { filtro, sort, limite, tipoOrden } = construirConsultaCatalogo(parametros);

  // Se pide un documento extra para saber si hay otra página sin hacer otra consulta
  const docs = await coleccion()
    .find(filtro, { projection: PROYECCION_TARJETA })
    .sort(sort)
    .limit(limite + 1)
    .toArray();

  const hayMas = docs.length > limite;
  const datos = hayMas ? docs.slice(0, limite) : docs;
  const ultimo = datos[datos.length - 1];
  const siguiente = hayMas
    ? codificarCursor({ p: tipoOrden === "recientes" ? null : ultimo.precio, id: ultimo._id.toString() })
    : null;

  // El total solo se calcula en la primera página. Sin filtros se usa el conteo estimado
  // (lee los metadatos de la colección en vez de recorrer todos los documentos).
  let total;
  if (!parametros.cursor) {
    const filtroConteo = filtroParaContar(parametros);
    total = Object.keys(filtroConteo).length === 0
      ? await coleccion().estimatedDocumentCount()
      : await coleccion().countDocuments(filtroConteo);
  }

  return { datos, siguiente, total };
}

export async function explicarCatalogo(parametros = {}) {
  const { filtro, sort, limite } = construirConsultaCatalogo(parametros);
  return coleccion()
    .find(filtro, { projection: PROYECCION_TARJETA })
    .sort(sort)
    .limit(limite + 1)
    .explain("executionStats");
}

// distinct() con el índice categoria_precio usa DISTINCT_SCAN, y además se guarda en caché 10 min
export function obtenerCategorias() {
  return obtenerOCalcular("productos:categorias", 10 * 60 * 1000, async () => {
    const categorias = await coleccion().distinct("categoria");
    return categorias.sort((a, b) => a.localeCompare(b, "es"));
  });
}

export async function obtenerProducto(id) {
  const producto = await coleccion().findOne({ _id: aObjectId(id) }, { projection: { palabras: 0 } });
  if (!producto) throw noEncontrado("El producto no existe.");
  return producto;
}

export function validarProducto(datos) {
  const errores = {};
  const nombre = String(datos.nombre ?? "").trim();
  const categoria = String(datos.categoria ?? "").trim();
  const precio = Number(datos.precio);
  const stock = Number(datos.stock);

  if (nombre.length < 3 || nombre.length > 120) errores.nombre = "El nombre debe tener entre 3 y 120 caracteres.";
  if (categoria.length < 3 || categoria.length > 40) errores.categoria = "La categoría debe tener entre 3 y 40 caracteres.";
  if (!Number.isFinite(precio) || precio <= 0 || precio > 100000) errores.precio = "El precio debe ser mayor que 0.";
  if (!Number.isInteger(stock) || stock < 0 || stock > 100000) errores.stock = "El stock debe ser un número entero desde 0.";
  if (Object.keys(errores).length > 0) throw errorValidacion(errores);

  return {
    nombre,
    categoria,
    precio: Math.round(precio * 100) / 100,
    stock,
    imagen: String(datos.imagen ?? "").trim() || "img/productos/sin-imagen.svg",
    descripcion: String(datos.descripcion ?? "").trim().slice(0, 2000),
    palabras: generarPalabras(nombre, categoria)
  };
}

async function siguienteSku() {
  // Usa el índice sku_unico: lee solo una clave para encontrar el último SKU
  const ultimo = await coleccion().find({}, { projection: { sku: 1 } }).sort({ sku: -1 }).limit(1).next();
  const numero = ultimo ? Number(ultimo.sku.split("-")[1]) + 1 : 1;
  return "MYS-" + String(numero).padStart(6, "0");
}

export async function crearProducto(datos) {
  const producto = { ...validarProducto(datos), sku: await siguienteSku(), creado: new Date() };
  const { insertedId } = await coleccion().insertOne(producto);
  invalidar("productos:");
  invalidar("reportes:");
  const { palabras, ...resto } = producto;
  return { _id: insertedId, ...resto };
}

export async function actualizarProducto(id, datos) {
  const cambios = { ...validarProducto(datos), actualizado: new Date() };
  const resultado = await coleccion().findOneAndUpdate(
    { _id: aObjectId(id) },
    { $set: cambios },
    { returnDocument: "after", projection: { palabras: 0 } }
  );
  if (!resultado) throw noEncontrado("El producto no existe.");
  invalidar("productos:");
  invalidar("reportes:");
  return resultado;
}

export async function eliminarProducto(id) {
  const { deletedCount } = await coleccion().deleteOne({ _id: aObjectId(id) });
  if (deletedCount === 0) throw noEncontrado("El producto no existe.");
  invalidar("productos:");
  invalidar("reportes:");
}

// Productos con poco stock: la condición stock <= 5 coincide con el índice parcial "stock_bajo"
export function productosStockBajo(limite = 20) {
  const lim = Math.min(Math.max(Math.trunc(Number(limite)) || 20, 1), 100);
  return coleccion()
    .find({ stock: { $lte: 5 } }, { projection: PROYECCION_TARJETA })
    .sort({ stock: 1 })
    .limit(lim)
    .toArray();
}
