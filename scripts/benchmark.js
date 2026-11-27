// Benchmark de optimización: ejecuta cada consulta ANTES (sin índices y con el diseño original)
// y DESPUÉS (con índices y las técnicas aplicadas), y guarda los resultados en docs/.
// Uso: npm run benchmark   (antes hay que cargar los datos con npm run seed)
import { writeFile, mkdir } from "node:fs/promises";
import { MongoClient } from "mongodb";
import { config } from "../server/config.js";
import { conectar, desconectar } from "../server/db.js";
import { crearIndices, eliminarIndices } from "../server/indices.js";
import { resumirExplain } from "../server/explain.js";
import { construirConsultaCatalogo, PROYECCION_TARJETA } from "../server/servicios/productos.js";
import { pipelineVentasPorCategoria, desdeDias } from "../server/servicios/reportes.js";
import { generarPalabras } from "../server/util.js";

const RONDAS = 15;
const CALENTAMIENTO = 2;
const PROFUNDIDAD = 24000; // página 2001 del catálogo (12 productos por página)

let db;
const productos = () => db.collection("productos");
const pedidos = () => db.collection("pedidos");
const bytes = (valor) => Buffer.byteLength(JSON.stringify(valor ?? null));

// limpiar() se ejecuta después de cada ronda, fuera del tiempo medido
async function medir(fn, rondas = RONDAS, limpiar = async () => {}) {
  let resultado;
  for (let i = 0; i < CALENTAMIENTO; i++) {
    resultado = await fn();
    await limpiar();
  }
  const tiempos = [];
  for (let i = 0; i < rondas; i++) {
    const t0 = performance.now();
    resultado = await fn();
    tiempos.push(performance.now() - t0);
    await limpiar();
  }
  tiempos.sort((a, b) => a - b);
  const redondear = (n) => Math.round(n * 100) / 100;
  return {
    medianaMs: redondear(tiempos[Math.floor(tiempos.length / 2)]),
    p95Ms: redondear(tiempos[Math.min(tiempos.length - 1, Math.ceil(tiempos.length * 0.95) - 1)]),
    minMs: redondear(tiempos[0]),
    bytes: bytes(resultado),
    documentos: Array.isArray(resultado) ? resultado.length : null
  };
}

// Datos que necesitan algunos escenarios (se calculan una vez, fuera de la medición)
const contexto = {};

const escenarios = [
  {
    id: "E1", titulo: "Carga inicial del catálogo",
    desafio: "La versión anterior descargaba TODOS los productos con todos sus campos y filtraba en el navegador.",
    tecnica: "Paginación (limit) + proyección de solo 5 campos", rondas: 5,
    antes: { descripcion: "find({}) completo", ejecutar: () => productos().find({}).toArray() },
    despues: {
      descripcion: "find({}, proyección).sort({_id:-1}).limit(13)",
      ejecutar: () => {
        const q = construirConsultaCatalogo({});
        return productos().find(q.filtro, { projection: PROYECCION_TARJETA }).sort(q.sort).limit(q.limite + 1).toArray();
      }
    }
  },
  {
    id: "E2", titulo: "Filtrar por categoría y ordenar por precio",
    desafio: "Sin índice MongoDB recorre toda la colección (COLLSCAN) y ordena en memoria (SORT).",
    tecnica: "Índice compuesto { categoria, precio, _id } siguiendo la regla ESR",
    consulta: () => {
      const q = construirConsultaCatalogo({ categoria: "Monitores", orden: "menor" });
      return productos().find(q.filtro, { projection: PROYECCION_TARJETA }).sort(q.sort).limit(q.limite + 1);
    }
  },
  {
    id: "E3", titulo: "Búsqueda por nombre (\"loq\")",
    desafio: "Una regex sin ancla y sin distinguir mayúsculas (/loq/i) no puede usar índices y revisa cada nombre.",
    tecnica: "Arreglo de palabras normalizadas + índice multiclave + regex anclada (^loq)",
    antes: {
      descripcion: "find({ nombre: /loq/i }).sort({ precio: 1 })",
      cursor: () => productos().find({ nombre: { $regex: "loq", $options: "i" } }, { projection: PROYECCION_TARJETA }).sort({ precio: 1, _id: 1 }).limit(13)
    },
    despues: {
      descripcion: "find({ palabras: /^loq/ }).sort({ precio: 1 })",
      cursor: () => {
        const q = construirConsultaCatalogo({ q: "loq", orden: "menor" });
        return productos().find(q.filtro, { projection: PROYECCION_TARJETA }).sort(q.sort).limit(q.limite + 1);
      }
    }
  },
  {
    id: "E4", titulo: "Búsqueda con índice de texto ($text, alternativa)",
    desafio: "Comparar la regex original con el índice de texto en español de MongoDB.",
    tecnica: "Índice de texto { nombre: text, categoria: text } con idioma español",
    antes: {
      descripcion: "find({ nombre: /mx master/i })",
      cursor: () => productos().find({ nombre: { $regex: "mx master", $options: "i" } }, { projection: PROYECCION_TARJETA }).limit(13)
    },
    despues: {
      descripcion: "find({ $text: { $search: '\"mx master\"' } })",
      cursor: () => productos().find({ $text: { $search: "\"mx master\"" } }, { projection: PROYECCION_TARJETA }).limit(13)
    }
  },
  {
    id: "E5", titulo: `Paginación profunda (página ${PROFUNDIDAD / 12 + 1})`,
    desafio: "skip(N) obliga a recorrer y descartar N documentos: cada página es más lenta que la anterior.",
    tecnica: "Paginación por cursor (keyset) sobre el índice { precio, _id }",
    antes: {
      descripcion: `sort({ precio: 1 }).skip(${PROFUNDIDAD}).limit(13)`,
      cursor: () => productos().find({}, { projection: PROYECCION_TARJETA }).sort({ precio: 1, _id: 1 }).skip(PROFUNDIDAD).limit(13)
    },
    despues: {
      descripcion: "find({ $or: [precio > p, (precio = p y _id > id)] }).limit(13)",
      cursor: () => {
        const q = construirConsultaCatalogo({ orden: "menor", cursor: contexto.cursorProfundo });
        return productos().find(q.filtro, { projection: PROYECCION_TARJETA }).sort(q.sort).limit(q.limite + 1);
      }
    }
  },
  {
    id: "E6", titulo: "Contar el total de productos",
    desafio: "countDocuments({}) recorre todos los documentos solo para contarlos.",
    tecnica: "estimatedDocumentCount() lee el contador de los metadatos de la colección",
    antes: { descripcion: "countDocuments({})", ejecutar: () => productos().countDocuments({}) },
    despues: { descripcion: "estimatedDocumentCount()", ejecutar: () => productos().estimatedDocumentCount() }
  },
  {
    id: "E7", titulo: "Lista de categorías",
    desafio: "Obtener los valores distintos de categoría recorre toda la colección.",
    // Se mide solo el efecto del índice. En la aplicación además se guarda en caché 10 minutos,
    // pero medir la caché daría ~0 ms y no compararía consultas.
    tecnica: "distinct() sobre índice (DISTINCT_SCAN); en la aplicación, además, caché en memoria de 10 minutos",
    antes: { descripcion: "distinct('categoria') sin índice", ejecutar: () => productos().distinct("categoria"), explainDistinct: true },
    despues: { descripcion: "distinct('categoria') con índice", ejecutar: () => productos().distinct("categoria"), explainDistinct: true }
  },
  {
    id: "E8", titulo: "Productos con stock bajo (≤ 5)",
    desafio: "Un índice normal sobre stock guardaría los 50 000 productos aunque solo interesan ~8 %.",
    tecnica: "Índice parcial { stock } con partialFilterExpression { stock ≤ 5 }",
    consulta: () => productos().find({ stock: { $lte: 5 } }, { projection: PROYECCION_TARJETA }).sort({ stock: 1 }).limit(20)
  },
  {
    id: "E9", titulo: "Reporte de ventas por categoría (90 días)",
    desafio: "Unir cada línea de pedido con su producto ($lookup) y filtrar al final procesa todos los pedidos.",
    tecnica: "Desnormalización (categoría dentro del pedido) + $match al inicio, que usa el índice { estado, fecha }",
    antes: {
      descripcion: "$unwind → $lookup productos → $match fecha → $group",
      pipeline: () => [
        { $unwind: "$productos" },
        { $lookup: { from: "productos", localField: "productos.productoId", foreignField: "_id", as: "prod" } },
        { $unwind: "$prod" },
        { $match: { fecha: { $gte: desdeDias(90) }, estado: { $ne: "cancelado" } } },
        { $group: { _id: "$prod.categoria", unidades: { $sum: "$productos.cantidad" }, ingresos: { $sum: { $multiply: ["$prod.precio", "$productos.cantidad"] } } } },
        { $sort: { ingresos: -1 } }
      ]
    },
    despues: { descripcion: "$match fecha (índice) → $unwind → $group", pipeline: () => pipelineVentasPorCategoria(desdeDias(90)) }
  },
  {
    id: "E10", titulo: "Stock actual de los productos de los últimos 20 pedidos",
    desafio: "Problema N+1: una consulta por los pedidos y luego una consulta más por cada producto.",
    tecnica: "Una sola consulta con $in + proyección (y pedidos ordenados con el índice fecha)",
    antes: {
      descripcion: "1 consulta de pedidos + 1 findOne por cada línea",
      ejecutar: async () => {
        const lista = await pedidos().find({}).sort({ fecha: -1, _id: -1 }).limit(20).toArray();
        const resultado = [];
        for (const pedido of lista) {
          for (const linea of pedido.productos) {
            resultado.push(await productos().findOne({ _id: linea.productoId }));
          }
        }
        return resultado;
      }
    },
    despues: {
      descripcion: "1 consulta de pedidos + 1 consulta { _id: { $in: ids } }",
      ejecutar: async () => {
        const lista = await pedidos().find({}, { projection: { "productos.productoId": 1 } }).sort({ fecha: -1, _id: -1 }).limit(20).toArray();
        const ids = lista.flatMap((p) => p.productos.map((l) => l.productoId));
        return productos().find({ _id: { $in: ids } }, { projection: { nombre: 1, stock: 1 } }).toArray();
      }
    }
  },
  {
    id: "E11", titulo: "Pedidos pendientes más recientes",
    desafio: "Filtrar por estado y ordenar por fecha sin índice obliga a revisar y ordenar todos los pedidos.",
    tecnica: "Índice compuesto { estado, fecha, _id } (igualdad + orden)",
    consulta: () => pedidos().find({ estado: "pendiente" }, { projection: { numero: 1, cliente: 1, total: 1, fecha: 1 } }).sort({ fecha: -1, _id: -1 }).limit(20)
  },
  {
    id: "E12", titulo: "Abrir conexión por consulta vs. pool de conexiones",
    desafio: "Conectarse a MongoDB en cada petición repite el saludo TCP y la autenticación cada vez.",
    tecnica: "Un solo MongoClient con pool (maxPoolSize 20) reutilizado por toda la aplicación", rondas: 10,
    antes: {
      descripcion: "new MongoClient → connect → findOne → close",
      ejecutar: async () => {
        const cliente = new MongoClient(config.mongoUri);
        await cliente.connect();
        const doc = await cliente.db(config.baseDatosCarga).collection("productos").findOne({ _id: contexto.idEjemplo });
        await cliente.close();
        return doc;
      }
    },
    despues: { descripcion: "findOne con el cliente compartido", ejecutar: () => productos().findOne({ _id: contexto.idEjemplo }) }
  },
  {
    id: "E13", titulo: "Costo de escritura: insertar 2 000 productos",
    desafio: "Cada índice hay que actualizarlo en cada inserción: los índices aceleran lecturas pero encarecen escrituras.",
    tecnica: "Compromiso (trade-off): solo se crean índices que usa alguna consulta", rondas: 5, compromiso: true,
    limpiar: () => productos().deleteMany({ categoria: "Pruebas" }),
    antes: { descripcion: "insertMany(2000) sin índices", ejecutar: () => insertarLote() },
    despues: { descripcion: "insertMany(2000) con 7 índices", ejecutar: () => insertarLote() }
  }
];

let loteNumero = 0;
async function insertarLote() {
  loteNumero++;
  const docs = Array.from({ length: 2000 }, (_, i) => {
    const nombre = `Producto de prueba ${loteNumero}-${i}`;
    return {
      sku: `BENCH-${loteNumero}-${i}`, nombre, categoria: "Pruebas", precio: 10 + i, stock: i % 10,
      imagen: "", descripcion: "x".repeat(400), palabras: generarPalabras(nombre, "Pruebas"), creado: new Date()
    };
  });
  const r = await productos().insertMany(docs, { ordered: false });
  return r.insertedCount;
}

async function explicar(escenario, fase) {
  const def = escenario.consulta ? { cursor: escenario.consulta } : escenario[fase];
  if (def.cursor) return resumirExplain(await def.cursor().explain("executionStats"));
  if (def.pipeline) return resumirExplain(await pedidos().aggregate(def.pipeline()).explain("executionStats"));
  if (def.explainDistinct) {
    return resumirExplain(await db.command({ explain: { distinct: "productos", key: "categoria" }, verbosity: "executionStats" }));
  }
  return null;
}

async function ejecutarFase(fase) {
  const resultados = {};
  for (const e of escenarios) {
    const def = e.consulta ? { cursor: e.consulta } : e[fase];
    const fn = def.ejecutar || (def.cursor ? () => def.cursor().toArray() : () => pedidos().aggregate(def.pipeline()).toArray());
    process.stdout.write(`  ${e.id} ${e.titulo}... `);
    const medicion = await medir(fn, e.rondas, e.limpiar);
    const plan = await explicar(e, fase);
    resultados[e.id] = { descripcion: def.descripcion || "misma consulta", ...medicion, plan };
    console.log(`${medicion.medianaMs} ms`);
  }
  return resultados;
}

async function main() {
  // Se mide sobre la base de carga (50 000 productos), no sobre la de la tienda
  db = await conectar(config.baseDatosCarga);
  console.log(`Base de datos de carga: ${config.baseDatosCarga}`);
  const total = await productos().estimatedDocumentCount();
  const totalPedidos = await pedidos().estimatedDocumentCount();
  if (total < 1000) {
    console.error("Primero carga los datos de carga con: npm run seed:carga");
    process.exit(1);
  }
  const info = await db.admin().serverInfo();
  contexto.idEjemplo = (await productos().findOne({}, { projection: { _id: 1 } }))._id;

  console.log("\nANTES: sin índices secundarios");
  await eliminarIndices(db);
  const antes = await ejecutarFase("antes");

  console.log("\nDESPUÉS: con índices y técnicas de optimización");
  await crearIndices(db);
  const ultimo = await productos().find({}, { projection: { precio: 1 } }).sort({ precio: 1, _id: 1 }).skip(PROFUNDIDAD - 1).limit(1).next();
  contexto.cursorProfundo = Buffer.from(JSON.stringify({ p: ultimo.precio, id: ultimo._id.toString() })).toString("base64url");
  const despues = await ejecutarFase("despues");

  const filas = escenarios.map((e) => {
    const a = antes[e.id];
    const d = despues[e.id];
    return {
      id: e.id, titulo: e.titulo, desafio: e.desafio, tecnica: e.tecnica, compromiso: !!e.compromiso,
      antes: a, despues: d,
      mejora: Math.round((a.medianaMs / Math.max(d.medianaMs, 0.01)) * 10) / 10
    };
  });

  const salida = {
    fecha: new Date().toISOString(),
    entorno: { mongodb: info.version, node: process.version, productos: total, pedidos: totalPedidos, rondas: RONDAS },
    resultados: filas
  };
  await mkdir(new URL("../docs/", import.meta.url), { recursive: true });
  await writeFile(new URL("../docs/resultados.json", import.meta.url), JSON.stringify(salida, null, 2));
  await writeFile(new URL("../docs/resultados.md", import.meta.url), aMarkdown(salida));

  console.log("\nResumen (mediana en ms):");
  console.table(filas.map((f) => ({
    id: f.id, escenario: f.titulo, antes: f.antes.medianaMs, despues: f.despues.medianaMs,
    mejora: f.compromiso ? `${f.mejora}x (trade-off)` : `${f.mejora}x`,
    docsAntes: f.antes.plan?.docsExaminados ?? "—", docsDespues: f.despues.plan?.docsExaminados ?? "—"
  })));
  console.log("Resultados guardados en docs/resultados.md y docs/resultados.json");
  await desconectar();
}

function formatoBytes(n) {
  if (n >= 1024 * 1024) return (n / 1024 / 1024).toFixed(1) + " MB";
  if (n >= 1024) return (n / 1024).toFixed(1) + " KB";
  return n + " B";
}

function aMarkdown({ fecha, entorno, resultados }) {
  const l = [];
  l.push("# Resultados del benchmark de optimización", "");
  l.push(`Generado: ${fecha} · MongoDB ${entorno.mongodb} · Node.js ${entorno.node}`);
  l.push(`Datos: ${entorno.productos.toLocaleString("es-PE")} productos y ${entorno.pedidos.toLocaleString("es-PE")} pedidos · mediana de ${entorno.rondas} ejecuciones (tras 2 de calentamiento)`, "");
  l.push("| # | Escenario | Antes (ms) | Después (ms) | Mejora | Docs examinados antes → después | Plan antes → después | Datos transferidos antes → después |");
  l.push("|---|---|---:|---:|---:|---|---|---|");
  for (const r of resultados) {
    const docs = r.antes.plan ? `${r.antes.plan.docsExaminados} → ${r.despues.plan?.docsExaminados}` : "—";
    const plan = r.antes.plan ? `${r.antes.plan.plan} → ${r.despues.plan?.plan}` : "—";
    const mejora = r.compromiso ? `${r.mejora}x ⚠️` : `**${r.mejora}x**`;
    l.push(`| ${r.id} | ${r.titulo} | ${r.antes.medianaMs} | ${r.despues.medianaMs} | ${mejora} | ${docs} | ${plan} | ${formatoBytes(r.antes.bytes)} → ${formatoBytes(r.despues.bytes)} |`);
  }
  l.push("", "⚠️ E13 muestra el costo de los índices en las escrituras (es esperado que sea más lento).", "");
  l.push("## Detalle por escenario", "");
  for (const r of resultados) {
    l.push(`### ${r.id}. ${r.titulo}`, "");
    l.push(`- **Desafío:** ${r.desafio}`);
    l.push(`- **Técnica aplicada:** ${r.tecnica}`);
    l.push(`- **Antes:** \`${r.antes.descripcion}\` — mediana ${r.antes.medianaMs} ms, p95 ${r.antes.p95Ms} ms`);
    l.push(`- **Después:** \`${r.despues.descripcion}\` — mediana ${r.despues.medianaMs} ms, p95 ${r.despues.p95Ms} ms`);
    if (r.antes.plan) {
      l.push(`- **Plan antes:** ${r.antes.plan.plan} · claves ${r.antes.plan.clavesExaminadas} · documentos ${r.antes.plan.docsExaminados} · devueltos ${r.antes.plan.devueltos}`);
      l.push(`- **Plan después:** ${r.despues.plan.plan} · índice ${r.despues.plan.indices.join(", ") || "ninguno"} · claves ${r.despues.plan.clavesExaminadas} · documentos ${r.despues.plan.docsExaminados} · devueltos ${r.despues.plan.devueltos}`);
    }
    l.push("");
  }
  return l.join("\n");
}

main().catch(async (error) => {
  console.error(error);
  await desconectar();
  process.exit(1);
});
