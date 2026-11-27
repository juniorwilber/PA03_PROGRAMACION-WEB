// Índices de la base de datos. Cada uno existe para una consulta concreta de la aplicación.
// Regla ESR (Equality, Sort, Range): primero los campos de igualdad, luego los de orden y al final los de rango.

export const INDICES = {
  productos: [
    // Evita SKU repetidos y permite buscar un producto por su código
    { key: { sku: 1 }, name: "sku_unico", unique: true },
    // Catálogo filtrado por categoría y ordenado por precio (igualdad + orden): sin etapa SORT en memoria
    { key: { categoria: 1, precio: 1, _id: 1 }, name: "categoria_precio" },
    // Catálogo filtrado por categoría y ordenado por los más recientes
    { key: { categoria: 1, _id: -1 }, name: "categoria_recientes" },
    // Catálogo completo ordenado por precio + paginación por cursor (keyset)
    { key: { precio: 1, _id: 1 }, name: "precio_id" },
    // Búsqueda mientras se escribe: prefijo sobre las palabras normalizadas (índice multiclave)
    { key: { palabras: 1 }, name: "palabras" },
    // Búsqueda por texto completo en español (alternativa a la anterior, se compara en el benchmark)
    {
      key: { nombre: "text", categoria: "text" },
      name: "texto_nombre",
      default_language: "spanish",
      weights: { nombre: 3, categoria: 1 }
    },
    // Índice parcial: solo guarda los productos con poco stock (es mucho más pequeño)
    { key: { stock: 1 }, name: "stock_bajo", partialFilterExpression: { stock: { $lte: 5 } } }
  ],
  pedidos: [
    // Número de pedido correlativo: encontrar el último lee una sola clave
    { key: { numero: -1 }, name: "numero_unico", unique: true },
    // Listado de pedidos recientes y filtro por rango de fechas en los reportes
    // (_id desempata pedidos con la misma fecha en la paginación por cursor)
    { key: { fecha: -1, _id: -1 }, name: "fecha" },
    // Pedidos por estado, los más recientes primero
    { key: { estado: 1, fecha: -1, _id: -1 }, name: "estado_fecha" },
    // Pedidos que contienen un producto (índice multiclave sobre el arreglo)
    { key: { "productos.productoId": 1 }, name: "productos_producto" }
  ],
  mensajes: [{ key: { fecha: -1 }, name: "fecha" }]
};

export async function crearIndices(db) {
  for (const [coleccion, indices] of Object.entries(INDICES)) {
    await db.collection(coleccion).createIndexes(indices);
  }
}

// Borra todos los índices menos _id (se usa en el benchmark para medir el "antes")
export async function eliminarIndices(db) {
  for (const coleccion of Object.keys(INDICES)) {
    const existe = await db.listCollections({ name: coleccion }).hasNext();
    if (existe) await db.collection(coleccion).dropIndexes();
  }
}
