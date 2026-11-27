# Resultados del benchmark de optimización

Generado: 2026-11-27T06:44:20.728Z · MongoDB 9.0.8 · Node.js v26.13.1
Datos: 50,000 productos y 30,000 pedidos · mediana de 15 ejecuciones (tras 2 de calentamiento)

| # | Escenario | Antes (ms) | Después (ms) | Mejora | Docs examinados antes → después | Plan antes → después | Datos transferidos antes → después |
|---|---|---:|---:|---:|---|---|---|
| E1 | Carga inicial del catálogo | 814.71 | 1.78 | **457.7x** | — | — | 46.5 MB → 2.7 KB |
| E2 | Filtrar por categoría y ordenar por precio | 31.51 | 1.44 | **21.9x** | 50000 → 13 | PROJECTION_SIMPLE ← SORT ← COLLSCAN → LIMIT ← PROJECTION_SIMPLE ← FETCH ← IXSCAN | 2.4 KB → 2.4 KB |
| E3 | Búsqueda por nombre ("loq") | 47.01 | 5.97 | **7.9x** | 50000 → 960 | PROJECTION_SIMPLE ← SORT ← COLLSCAN → PROJECTION_SIMPLE ← SORT ← FETCH ← IXSCAN | 2.6 KB → 2.6 KB |
| E4 | Búsqueda con índice de texto ($text, alternativa) | 1.87 | 1.06 | **1.8x** | 427 → 13 | LIMIT ← PROJECTION_SIMPLE ← COLLSCAN → LIMIT ← PROJECTION_SIMPLE ← TEXT_MATCH ← FETCH ← OR ← IXSCAN ← IXSCAN | 2.7 KB → 2.7 KB |
| E5 | Paginación profunda (página 2001) | 135.45 | 1.53 | **88.5x** | 50000 → 13 | PROJECTION_SIMPLE ← SKIP ← SORT ← COLLSCAN → SUBPLAN ← LIMIT ← PROJECTION_SIMPLE ← FETCH ← SORT_MERGE ← IXSCAN ← IXSCAN | 2.7 KB → 2.7 KB |
| E6 | Contar el total de productos | 15.83 | 0.78 | **20.3x** | — | — | 5 B → 5 B |
| E7 | Lista de categorías | 34.61 | 0.91 | **38x** | 50000 → 0 | COLLSCAN → PROJECTION_COVERED ← DISTINCT_SCAN | 93 B → 93 B |
| E8 | Productos con stock bajo (≤ 5) | 28.72 | 1.32 | **21.8x** | 50000 → 20 | PROJECTION_SIMPLE ← SORT ← COLLSCAN → LIMIT ← PROJECTION_SIMPLE ← FETCH ← IXSCAN | 4.0 KB → 4.0 KB |
| E9 | Reporte de ventas por categoría (90 días) | 1316.48 | 51.63 | **25.5x** | 30000 → 6993 | PROJECTION_SIMPLE ← COLLSCAN → PROJECTION_SIMPLE ← FETCH ← IXSCAN | 447 B → 495 B |
| E10 | Stock actual de los productos de los últimos 20 pedidos | 73.81 | 2.2 | **33.6x** | — | — | 48.5 KB → 5.0 KB |
| E11 | Pedidos pendientes más recientes | 20.05 | 0.85 | **23.6x** | 30000 → 20 | PROJECTION_SIMPLE ← SORT ← COLLSCAN → LIMIT ← PROJECTION_SIMPLE ← FETCH ← IXSCAN | 2.4 KB → 2.4 KB |
| E12 | Abrir conexión por consulta vs. pool de conexiones | 6.3 | 0.55 | **11.5x** | — | — | 399 B → 399 B |
| E13 | Costo de escritura: insertar 2 000 productos | 28.13 | 117.14 | 0.2x ⚠️ | — | — | 4 B → 4 B |

⚠️ E13 muestra el costo de los índices en las escrituras (es esperado que sea más lento).

## Detalle por escenario

### E1. Carga inicial del catálogo

- **Desafío:** La versión anterior descargaba TODOS los productos con todos sus campos y filtraba en el navegador.
- **Técnica aplicada:** Paginación (limit) + proyección de solo 5 campos
- **Antes:** `find({}) completo` — mediana 814.71 ms, p95 973.43 ms
- **Después:** `find({}, proyección).sort({_id:-1}).limit(13)` — mediana 1.78 ms, p95 4.49 ms

### E2. Filtrar por categoría y ordenar por precio

- **Desafío:** Sin índice MongoDB recorre toda la colección (COLLSCAN) y ordena en memoria (SORT).
- **Técnica aplicada:** Índice compuesto { categoria, precio, _id } siguiendo la regla ESR
- **Antes:** `misma consulta` — mediana 31.51 ms, p95 38.23 ms
- **Después:** `misma consulta` — mediana 1.44 ms, p95 31.56 ms
- **Plan antes:** PROJECTION_SIMPLE ← SORT ← COLLSCAN · claves 0 · documentos 50000 · devueltos 13
- **Plan después:** LIMIT ← PROJECTION_SIMPLE ← FETCH ← IXSCAN · índice categoria_precio · claves 13 · documentos 13 · devueltos 13

### E3. Búsqueda por nombre ("loq")

- **Desafío:** Una regex sin ancla y sin distinguir mayúsculas (/loq/i) no puede usar índices y revisa cada nombre.
- **Técnica aplicada:** Arreglo de palabras normalizadas + índice multiclave + regex anclada (^loq)
- **Antes:** `find({ nombre: /loq/i }).sort({ precio: 1 })` — mediana 47.01 ms, p95 53.05 ms
- **Después:** `find({ palabras: /^loq/ }).sort({ precio: 1 })` — mediana 5.97 ms, p95 23.84 ms
- **Plan antes:** PROJECTION_SIMPLE ← SORT ← COLLSCAN · claves 0 · documentos 50000 · devueltos 13
- **Plan después:** PROJECTION_SIMPLE ← SORT ← FETCH ← IXSCAN · índice palabras · claves 961 · documentos 960 · devueltos 13

### E4. Búsqueda con índice de texto ($text, alternativa)

- **Desafío:** Comparar la regex original con el índice de texto en español de MongoDB.
- **Técnica aplicada:** Índice de texto { nombre: text, categoria: text } con idioma español
- **Antes:** `find({ nombre: /mx master/i })` — mediana 1.87 ms, p95 12.33 ms
- **Después:** `find({ $text: { $search: '"mx master"' } })` — mediana 1.06 ms, p95 3.03 ms
- **Plan antes:** LIMIT ← PROJECTION_SIMPLE ← COLLSCAN · claves 0 · documentos 427 · devueltos 13
- **Plan después:** LIMIT ← PROJECTION_SIMPLE ← TEXT_MATCH ← FETCH ← OR ← IXSCAN ← IXSCAN · índice texto_nombre · claves 13 · documentos 13 · devueltos 13

### E5. Paginación profunda (página 2001)

- **Desafío:** skip(N) obliga a recorrer y descartar N documentos: cada página es más lenta que la anterior.
- **Técnica aplicada:** Paginación por cursor (keyset) sobre el índice { precio, _id }
- **Antes:** `sort({ precio: 1 }).skip(24000).limit(13)` — mediana 135.45 ms, p95 271.12 ms
- **Después:** `find({ $or: [precio > p, (precio = p y _id > id)] }).limit(13)` — mediana 1.53 ms, p95 12.39 ms
- **Plan antes:** PROJECTION_SIMPLE ← SKIP ← SORT ← COLLSCAN · claves 0 · documentos 50000 · devueltos 13
- **Plan después:** SUBPLAN ← LIMIT ← PROJECTION_SIMPLE ← FETCH ← SORT_MERGE ← IXSCAN ← IXSCAN · índice precio_id · claves 13 · documentos 13 · devueltos 13

### E6. Contar el total de productos

- **Desafío:** countDocuments({}) recorre todos los documentos solo para contarlos.
- **Técnica aplicada:** estimatedDocumentCount() lee el contador de los metadatos de la colección
- **Antes:** `countDocuments({})` — mediana 15.83 ms, p95 28.64 ms
- **Después:** `estimatedDocumentCount()` — mediana 0.78 ms, p95 10.98 ms

### E7. Lista de categorías

- **Desafío:** Obtener los valores distintos de categoría recorre toda la colección.
- **Técnica aplicada:** distinct() sobre índice (DISTINCT_SCAN); en la aplicación, además, caché en memoria de 10 minutos
- **Antes:** `distinct('categoria') sin índice` — mediana 34.61 ms, p95 50.72 ms
- **Después:** `distinct('categoria') con índice` — mediana 0.91 ms, p95 15.32 ms
- **Plan antes:** COLLSCAN · claves 0 · documentos 50000 · devueltos 50000
- **Plan después:** PROJECTION_COVERED ← DISTINCT_SCAN · índice categoria_recientes · claves 8 · documentos 0 · devueltos 8

### E8. Productos con stock bajo (≤ 5)

- **Desafío:** Un índice normal sobre stock guardaría los 50 000 productos aunque solo interesan ~8 %.
- **Técnica aplicada:** Índice parcial { stock } con partialFilterExpression { stock ≤ 5 }
- **Antes:** `misma consulta` — mediana 28.72 ms, p95 58.63 ms
- **Después:** `misma consulta` — mediana 1.32 ms, p95 32.68 ms
- **Plan antes:** PROJECTION_SIMPLE ← SORT ← COLLSCAN · claves 0 · documentos 50000 · devueltos 20
- **Plan después:** LIMIT ← PROJECTION_SIMPLE ← FETCH ← IXSCAN · índice stock_bajo · claves 20 · documentos 20 · devueltos 20

### E9. Reporte de ventas por categoría (90 días)

- **Desafío:** Unir cada línea de pedido con su producto ($lookup) y filtrar al final procesa todos los pedidos.
- **Técnica aplicada:** Desnormalización (categoría dentro del pedido) + $match al inicio, que usa el índice { estado, fecha }
- **Antes:** `$unwind → $lookup productos → $match fecha → $group` — mediana 1316.48 ms, p95 1603.59 ms
- **Después:** `$match fecha (índice) → $unwind → $group` — mediana 51.63 ms, p95 76.75 ms
- **Plan antes:** PROJECTION_SIMPLE ← COLLSCAN · claves 0 · documentos 30000 · devueltos 6993
- **Plan después:** PROJECTION_SIMPLE ← FETCH ← IXSCAN · índice estado_fecha · claves 6998 · documentos 6993 · devueltos 6993

### E10. Stock actual de los productos de los últimos 20 pedidos

- **Desafío:** Problema N+1: una consulta por los pedidos y luego una consulta más por cada producto.
- **Técnica aplicada:** Una sola consulta con $in + proyección (y pedidos ordenados con el índice fecha)
- **Antes:** `1 consulta de pedidos + 1 findOne por cada línea` — mediana 73.81 ms, p95 173.9 ms
- **Después:** `1 consulta de pedidos + 1 consulta { _id: { $in: ids } }` — mediana 2.2 ms, p95 4.47 ms

### E11. Pedidos pendientes más recientes

- **Desafío:** Filtrar por estado y ordenar por fecha sin índice obliga a revisar y ordenar todos los pedidos.
- **Técnica aplicada:** Índice compuesto { estado, fecha, _id } (igualdad + orden)
- **Antes:** `misma consulta` — mediana 20.05 ms, p95 22.44 ms
- **Después:** `misma consulta` — mediana 0.85 ms, p95 3.86 ms
- **Plan antes:** PROJECTION_SIMPLE ← SORT ← COLLSCAN · claves 0 · documentos 30000 · devueltos 20
- **Plan después:** LIMIT ← PROJECTION_SIMPLE ← FETCH ← IXSCAN · índice estado_fecha · claves 20 · documentos 20 · devueltos 20

### E12. Abrir conexión por consulta vs. pool de conexiones

- **Desafío:** Conectarse a MongoDB en cada petición repite el saludo TCP y la autenticación cada vez.
- **Técnica aplicada:** Un solo MongoClient con pool (maxPoolSize 20) reutilizado por toda la aplicación
- **Antes:** `new MongoClient → connect → findOne → close` — mediana 6.3 ms, p95 7.57 ms
- **Después:** `findOne con el cliente compartido` — mediana 0.55 ms, p95 0.91 ms

### E13. Costo de escritura: insertar 2 000 productos

- **Desafío:** Cada índice hay que actualizarlo en cada inserción: los índices aceleran lecturas pero encarecen escrituras.
- **Técnica aplicada:** Compromiso (trade-off): solo se crean índices que usa alguna consulta
- **Antes:** `insertMany(2000) sin índices` — mediana 28.13 ms, p95 29.66 ms
- **Después:** `insertMany(2000) con 7 índices` — mediana 117.14 ms, p95 196.12 ms
