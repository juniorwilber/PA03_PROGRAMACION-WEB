// Activa el Database Profiler de MongoDB para encontrar consultas lentas.
// Registra en system.profile las operaciones que tardan más de SLOWMS y muestra un resumen.
//
// Uso:
//   npm run profiler                         deja el servidor corriendo y usa la tienda durante 30 s
//   node scripts/profiler.js --segundos=60 --slowms=20
//   node scripts/profiler.js --carga --trafico --slowms=0 --salida=docs/profiler-despues.json
//        --carga        usa la base de carga (50 000 productos) en vez de la de la tienda
//        --trafico      ejecuta las mismas consultas que la tienda (catálogo, búsqueda, páginas,
//                       pedidos, reportes) en vez de esperar a que alguien navegue
//        --sin-indices  borra los índices secundarios antes (y los vuelve a crear al final)
//        --salida       guarda el resultado en un archivo JSON import { writeFile } from "node:fs/promises";
import { conectar, desconectar } from "../server/db.js";
import { config } from "../server/config.js";
import { crearIndices, eliminarIndices } from "../server/indices.js";
import { listarProductos, obtenerCategorias, productosStockBajo } from "../server/servicios/productos.js";
import { listarPedidos } from "../server/servicios/pedidos.js";
import { resumen, ventasPorCategoria, productosMasVendidos } from "../server/servicios/reportes.js";

const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const [clave, valor] = a.replace(/^--/, "").split("=");
  return [clave, valor ?? true];
}));
const SEGUNDOS = Number(args.segundos) || 30;
const SLOWMS = args.slowms !== undefined ? Number(args.slowms) : 20;

// Las consultas que hace la tienda al navegar (en el mismo orden que un usuario)
async function generarTrafico() {
  await listarProductos({});                                              // catálogo inicial
  await obtenerCategorias();                                              // filtro de categorías
  await listarProductos({ categoria: "Monitores", orden: "menor" });      // filtrar y ordenar
  await listarProductos({ q: "loq", orden: "menor" });                    // búsqueda
  let pagina = await listarProductos({ orden: "menor" });                 // "Cargar más" 5 veces
  for (let i = 0; i < 5 && pagina.siguiente; i++) {
    pagina = await listarProductos({ orden: "menor", cursor: pagina.siguiente });
  }
  await productosStockBajo(10);                                           // panel: stock bajo
  await listarPedidos({ estado: "pendiente" });                           // panel: pedidos
  await Promise.all([resumen(90), ventasPorCategoria(90), productosMasVendidos(90, 5)]); // reportes
}

// --carga mide sobre la base de carga (50 000 productos); sin él, sobre la base de la tienda
const db = await conectar(args.carga ? config.baseDatosCarga : config.baseDatos);
console.log(`Base de datos: ${db.databaseName}`);
if (args["sin-indices"]) {
  await eliminarIndices(db);
  console.log("Índices secundarios eliminados (se vuelven a crear al final).");
}
await db.command({ profile: 0 });
await db.collection("system.profile").drop().catch(() => {});
await db.command({ profile: 1, slowms: SLOWMS });

if (args.trafico) {
  console.log(`Profiler activo (operaciones de ${SLOWMS} ms o más). Ejecutando las consultas de la tienda...`);
  await generarTrafico();
} else {
  console.log(`Profiler activo (operaciones de ${SLOWMS} ms o más). Usa la tienda durante ${SEGUNDOS} s...`);
  await new Promise((r) => setTimeout(r, SEGUNDOS * 1000));
}
await db.command({ profile: 0 });

const operaciones = await db.collection("system.profile")
  .find({ ns: { $not: /system\.profile$/ }, op: { $in: ["query", "command", "getmore"] } })
  .sort({ ts: 1 })
  .toArray();

const filas = operaciones
  .filter((op) => op.command?.find || op.command?.aggregate || op.command?.distinct || op.command?.count)
  .map((op) => {
    const c = op.command;
    const tipo = c.find ? "find" : c.aggregate ? "aggregate" : c.distinct ? "distinct" : "count";
    const detalle = c.find ? (c.filter ?? {}) : c.aggregate ? (c.pipeline?.[0] ?? {}) : c.distinct ? { distinct: c.key } : (c.query ?? {});
    return {
      operacion: tipo,
      coleccion: op.ns.split(".")[1],
      ms: op.millis,
      plan: op.planSummary ?? "—",
      claves: op.keysExamined ?? 0,
      documentos: op.docsExamined ?? 0,
      devueltos: op.nreturned ?? 0,
      filtro: JSON.stringify(detalle).slice(0, 70)
    };
  });

if (filas.length === 0) {
  console.log("No hubo operaciones lentas. ¡Las consultas usan bien los índices!");
} else {
  console.table(filas);
  const total = (k) => filas.reduce((s, f) => s + f[k], 0);
  console.log(`Total: ${filas.length} operaciones, ${total("ms")} ms, ${total("documentos")} documentos examinados.`);
}

if (args.salida) {
  await writeFile(args.salida, JSON.stringify({ fecha: new Date(), slowms: SLOWMS, sinIndices: !!args["sin-indices"], operaciones: filas }, null, 2));
  console.log(`Resultado guardado en ${args.salida}`);
}
if (args["sin-indices"]) {
  await crearIndices(db);
  console.log("Índices restaurados.");
}
await desconectar();
