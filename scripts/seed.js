// Llena las bases de datos. Los datos son siempre los mismos (generador pseudoaleatorio con semilla fija).
//
//   npm run seed         Base de la TIENDA: cada producto aparece una sola vez (los 12 reales del PA02
//                        y un producto por cada modelo del catálogo) y 30 000 pedidos.
//   npm run seed:carga   Base de CARGA para medir el rendimiento: 50 000 productos (variantes de los
//                        mismos modelos, con distinta configuración, precio y stock) y 30 000 pedidos.
//                        La usan npm run benchmark y npm run profiler -- --carga.
//   node scripts/seed.js --carga --productos=100000 --pedidos=50000 --sin-indices
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { conectar, desconectar } from "../server/db.js";
import { config } from "../server/config.js";
import { crearIndices } from "../server/indices.js";
import { generarPalabras } from "../server/util.js";

const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const [clave, valor] = a.replace(/^--/, "").split("=");
  return [clave, valor ?? true];
}));
const TOTAL_PRODUCTOS = Number(args.productos) || 50000;
const TOTAL_PEDIDOS = Number(args.pedidos) || 30000;
const LOTE = 5000;

// Generador pseudoaleatorio mulberry32: misma semilla = mismos datos en cada ejecución
let semilla = 20261126;
function azar() {
  semilla |= 0; semilla = (semilla + 0x6d2b79f5) | 0;
  let t = Math.imul(semilla ^ (semilla >>> 15), 1 | semilla);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const elegir = (lista) => lista[Math.floor(azar() * lista.length)];
const entre = (min, max) => Math.floor(min + azar() * (max - min + 1));

const CARPETA_IMAGENES = new URL("../public/img/productos/", import.meta.url);
const SIN_IMAGEN = "img/productos/sin-imagen.svg";

// Cada categoría tiene un peso (qué tan frecuente es) para que haya categorías grandes y pequeñas.
// Los productos de prueba son variantes de modelos concretos; cada modelo tiene su propia foto
// en public/img/productos/. Si la foto todavía no está, el producto se muestra con sin-imagen.svg.
// Cada modelo tiene un rango de precio realista (soles). Las características (specs) se combinan al azar
// solo cuando la foto no las muestra; si la foto o la caja indican un dato (GPU, capacidad, Hz), queda fijo.
const m = (tipo, marca, modelo, imagen, precio, specs) => ({ tipo, marca, modelo, imagen, precio, specs });
const CPU = ["Core i3", "Core i5", "Core i7", "Ryzen 5", "Ryzen 7"];
const RAM = ["8 GB", "16 GB", "32 GB"];
const CATEGORIAS = {
  Laptops: {
    peso: 22,
    modelos: [
      m("Laptop", "Lenovo", "V15 G4", "laptop-lenovo-v15.jpg", [1799, 2299], [CPU, RAM]),
      m("Laptop", "Lenovo", "IdeaPad Slim 3", "laptop-lenovo-ideapad.jpg", [2199, 2899], [CPU, RAM]),
      m("Laptop", "HP", "15", "laptop-hp-15-tactil.jpg", [2299, 2899], [CPU, RAM]),
      m("Laptop", "HP", "Pavilion 15", "laptop-hp-pavilion.jpg", [2499, 3299], [CPU, RAM]),
      m("Laptop", "Asus", "VivoBook 15", "laptop-asus-vivobook.jpg", [2099, 2799], [CPU, RAM]),
      m("Laptop", "Acer", "Aspire 5", "laptop-acer-aspire.jpg", [2199, 2899], [CPU, RAM]),
      m("Laptop", "Dell", "Inspiron 15", "laptop-dell-inspiron.jpg", [2299, 3199], [CPU, RAM]),
      m("Laptop gamer", "Lenovo", "LOQ", "laptop-lenovo-loq.jpg", [3699, 4899], [["Core i5", "Core i7", "Ryzen 7"], ["RTX 3050", "RTX 4050", "RTX 4060"]]),
      m("Laptop gamer", "Asus", "TUF Gaming F15", "laptop-asus-tuf.jpg", [3799, 4299], [["Core i5"], ["RTX 3050"], ["16 GB"]]),
      m("Laptop gamer", "Acer", "Nitro 5", "laptop-acer-nitro.jpg", [3599, 4699], [["Core i5", "Core i7", "Ryzen 7"], ["RTX 3050", "RTX 4050"]]),
      m("Laptop gamer", "HP", "Victus 15", "laptop-hp-victus.jpg", [3499, 4599], [["Core i5", "Core i7", "Ryzen 5"], ["RTX 3050", "RTX 4050"]])
    ]
  },
  Monitores: {
    peso: 16,
    modelos: [
      m("Monitor", "Teros", '22"', "monitor-teros-22.jpg", [349, 429], [["Full HD"]]),
      m("Monitor", "Advance", '27"', "monitor-advance-27.jpg", [599, 699], [["Full HD"]]),
      m("Monitor gamer", "LG", 'UltraGear 24"', "monitor-lg-ultragear.jpg", [599, 749], [["Full HD"], ["180 Hz"]]),
      m("Monitor", "AOC", '24B2XH 24"', "monitor-aoc-24.jpg", [399, 499], [["Full HD"], ["75 Hz"]]),
      m("Monitor curvo", "Samsung", 'Odyssey G5 27"', "monitor-samsung-odyssey.jpg", [999, 1299], [["2K"], ["165 Hz"]])
    ]
  },
  Mouse: {
    peso: 18,
    modelos: [
      m("Mouse inalámbrico", "Logitech", "M170", "mouse-logitech-m170.jpg", [35, 45], [["óptico"]]),
      m("Mouse gamer", "Genius", "Scorpion M700", "mouse-genius-m700.jpg", [59, 79], [["RGB"]]),
      m("Mouse gamer", "Logitech", "G203 Lightsync", "mouse-logitech-g203.jpg", [79, 99], [["RGB", "8000 DPI"]]),
      m("Mouse gamer", "Redragon", "Cobra M711", "mouse-redragon-cobra.jpg", [69, 89], [["RGB", "10000 DPI"]]),
      m("Mouse inalámbrico", "Logitech", "MX Master 3S", "mouse-logitech-mx-master.jpg", [399, 459], [["silencioso", "Bluetooth"]])
    ]
  },
  Teclados: {
    peso: 16,
    modelos: [
      m("Teclado gamer", "Halion", "Asgard RGB", "teclado-halion-asgard.jpg", [129, 159], [["español"]]),
      m("Combo teclado y mouse inalámbrico", "Teros", "TE-K", "teclado-mouse-teros.jpg", [49, 69], [["español"]]),
      m("Teclado gamer", "Redragon", "Kumara K552", "teclado-redragon-kumara.jpg", [149, 189], [["mecánico switch red"], ["español"]]),
      m("Teclado", "Logitech", "K120", "teclado-logitech-k120.jpg", [35, 45], [["USB"], ["español"]]),
      m("Combo teclado y mouse inalámbrico", "Logitech", "MK270", "combo-logitech-mk270.jpg", [99, 129], [["español"]])
    ]
  },
  "Audífonos": {
    peso: 16,
    modelos: [
      m("Audífonos inalámbricos", "Philips", "Bass+", "audifonos-philips.jpg", [109, 139], [["Bluetooth"]]),
      m("Audífonos gamer", "Teros", "TE-8171N", "audifonos-teros-gamer.jpg", [89, 109], [["con micrófono"]]),
      m("Audífonos gamer", "HyperX", "Cloud Stinger 2", "audifonos-hyperx-cloud.jpg", [179, 229], [["con micrófono"]]),
      m("Audífonos inalámbricos", "JBL", "Tune 520BT", "audifonos-jbl-tune.jpg", [169, 219], [["Bluetooth", "on-ear"]]),
      m("Audífonos inalámbricos", "Sony", "WH-CH520", "audifonos-sony-wh.jpg", [189, 239], [["Bluetooth", "on-ear"]]),
      m("Audífonos inalámbricos in-ear", "JBL", "Wave Buds", "audifonos-jbl-wave.jpg", [179, 229], [["Bluetooth", "con estuche de carga"]])
    ]
  },
  Almacenamiento: {
    peso: 7,
    modelos: [
      m("Disco SSD", "Kingston", "A400", "ssd-kingston-a400.jpg", [129, 159], [["480 GB"], ["SATA"]]),
      m("Disco SSD", "Samsung", "980", "ssd-samsung-980.jpg", [229, 279], [["500 GB"], ["NVMe M.2"]]),
      m("Disco externo", "WD", "Elements", "disco-wd-elements.jpg", [219, 269], [["1 TB"], ["USB 3.0"]]),
      m("Memoria USB", "Kingston", "DataTraveler Exodia", "usb-kingston-datatraveler.jpg", [25, 35], [["64 GB"]]),
      m("Memoria USB", "SanDisk", "Ultra Flair", "usb-sandisk-ultra.jpg", [45, 59], [["128 GB"]])
    ]
  },
  Redes: {
    peso: 3,
    modelos: [
      m("Router", "TP-Link", "Archer C6", "router-tplink-archer.jpg", [129, 159], [["doble banda", "AC1200"]]),
      m("Router", "Tenda", "AC10", "router-tenda-ac10.jpg", [109, 139], [["doble banda", "AC1200"]]),
      m("Repetidor WiFi", "TP-Link", "RE315", "repetidor-tplink-re315.jpg", [119, 149], [["doble banda", "AC1200"]]),
      m("Switch", "TP-Link", "TL-SG108", "switch-tplink-sg108.jpg", [99, 129], [["8 puertos Gigabit"]])
    ]
  },
  Impresoras: {
    peso: 2,
    modelos: [
      m("Impresora multifuncional", "Epson", "EcoTank L3250", "impresora-epson-l3250.jpg", [799, 899], [["tinta continua", "WiFi"]]),
      m("Impresora multifuncional", "Canon", "Pixma G3110", "impresora-canon-g3110.jpg", [749, 849], [["tinta continua", "WiFi"]]),
      m("Impresora láser", "Brother", "HL-1212W", "impresora-brother-hl1212w.jpg", [549, 649], [["monocromática", "WiFi"]])
    ]
  }
};

// Ruta de la foto de un modelo, o sin-imagen.svg si todavía no se agregó
const fotoDisponible = {};
for (const c of Object.values(CATEGORIAS)) {
  for (const mod of c.modelos) {
    fotoDisponible[mod.imagen] = existsSync(new URL(mod.imagen, CARPETA_IMAGENES)) ? "img/productos/" + mod.imagen : SIN_IMAGEN;
  }
}

const listaPonderada = Object.entries(CATEGORIAS).flatMap(([nombre, c]) => Array(c.peso).fill(nombre));

// Base de carga: modelo al azar (según el peso de su categoría) con una configuración al azar
function generarProducto(i) {
  const categoria = elegir(listaPonderada);
  return productoDeModelo(i, categoria, elegir(CATEGORIAS[categoria].modelos));
}

function productoDeModelo(i, categoria, mod) {
  const specs = mod.specs.map(elegir);
  const nombre = [mod.tipo, mod.marca, mod.modelo, ...specs].join(" ");
  const precio = entre(mod.precio[0], mod.precio[1]) + elegir([0, 0.9, 0.5]);
  // 8 % de los productos tienen poco stock (0 a 5 unidades)
  const stock = azar() < 0.08 ? entre(0, 5) : entre(6, 80);
  return {
    sku: "MYS-" + String(i).padStart(6, "0"),
    nombre,
    categoria,
    precio,
    stock,
    imagen: fotoDisponible[mod.imagen],
    // La descripción y las especificaciones hacen pesado el documento (por eso importa la proyección)
    descripcion: `${nombre}. Producto original de la marca ${mod.marca}, ideal para estudiar, trabajar y jugar. ` +
      `Incluye garantía de 12 meses en todas nuestras sucursales de Pichari y Kimbiri. ` +
      `Consulta disponibilidad, formas de pago y envíos a toda la provincia de La Convención. `.repeat(3),
    especificaciones: {
      marca: mod.marca, modelo: mod.modelo, tipo: mod.tipo, garantiaMeses: 12, peso: `${entre(1, 30) / 10} kg`,
      origen: elegir(["China", "Taiwán", "Corea", "México", "Vietnam"]),
      caracteristicas: specs
    },
    palabras: generarPalabras(nombre, categoria),
    creado: new Date(Date.UTC(2025, 0, 1) + i * 60000)
  };
}

const CLIENTES = ["Ana Torres", "Luis Huamán", "María Quispe", "José Ccori", "Rosa Mendoza", "Carlos Rojas",
  "Lucía Paredes", "Pedro Condori", "Elena Ramos", "Jorge Salas", "Diana Flores", "Miguel Cárdenas"];
const ESTADOS_PONDERADOS = [
  ...Array(60).fill("entregado"), ...Array(10).fill("enviado"), ...Array(10).fill("pagado"),
  ...Array(15).fill("pendiente"), ...Array(5).fill("cancelado")
];

async function insertarPorLotes(coleccion, total, generar) {
  for (let inicio = 0; inicio < total; inicio += LOTE) {
    const lote = [];
    for (let i = inicio; i < Math.min(inicio + LOTE, total); i++) lote.push(generar(i));
    // ordered: false permite que MongoDB inserte el lote en paralelo
    await coleccion.insertMany(lote, { ordered: false });
    process.stdout.write(`\r  ${coleccion.collectionName}: ${Math.min(inicio + LOTE, total)} / ${total}`);
  }
  process.stdout.write("\n");
}

async function main() {
  const carga = Boolean(args.carga);
  const db = await conectar(carga ? config.baseDatosCarga : config.baseDatos);
  const inicio = Date.now();
  console.log(`Base de datos: ${db.databaseName} (${carga ? "carga para medir el rendimiento" : "tienda"})`);

  const faltan = Object.entries(fotoDisponible).filter(([, ruta]) => ruta === SIN_IMAGEN).map(([archivo]) => archivo);
  if (faltan.length > 0) {
    console.log(`Faltan ${faltan.length} fotos en public/img/productos/ (se usará sin-imagen.svg):\n  ${faltan.join("\n  ")}`);
  }

  for (const nombre of ["productos", "pedidos", "mensajes", "sucursales"]) {
    await db.collection(nombre).drop().catch(() => {});
  }

  // 1. Sucursales
  const sucursales = JSON.parse(await readFile(new URL("../data/sucursales.json", import.meta.url), "utf8"));
  await db.collection("sucursales").insertMany(sucursales);

  // 2. Productos: primero los 12 reales de la tienda y luego los generados
  const reales = JSON.parse(await readFile(new URL("../data/productos.json", import.meta.url), "utf8"));
  const productos = db.collection("productos");
  await productos.insertMany(reales.map((p, i) => ({
    sku: "MYS-" + String(i + 1).padStart(6, "0"),
    nombre: p.nombre, categoria: p.categoria, precio: p.precio, stock: p.stock, imagen: p.imagen,
    descripcion: `${p.nombre}. Producto original con garantía de 12 meses.`,
    especificaciones: {}, palabras: generarPalabras(p.nombre, p.categoria),
    creado: new Date(Date.UTC(2026, 10, 1) + i * 60000)
  })));
  if (carga) {
    // Carga masiva SIN índices (se crean al final): insertar es más rápido así
    await insertarPorLotes(productos, TOTAL_PRODUCTOS - reales.length, (i) => generarProducto(i + reales.length + 1));
  } else {
    // Tienda: un producto por cada modelo del catálogo que no esté ya entre los 12 reales (sin repetidos)
    const fotosReales = new Set(reales.map((p) => p.imagen.split("/").pop()));
    const catalogo = Object.entries(CATEGORIAS).flatMap(([categoria, c]) =>
      c.modelos.filter((mod) => !fotosReales.has(mod.imagen)).map((mod) => [categoria, mod]));
    const nuevos = catalogo.map(([categoria, mod], i) => productoDeModelo(reales.length + 1 + i, categoria, mod));
    await productos.insertMany(nuevos);
    console.log(`  productos: ${reales.length} reales + ${nuevos.length} del catálogo = ${reales.length + nuevos.length}`);
  }

  // 3. Pedidos con los datos del producto copiados dentro (desnormalización)
  const catalogo = await productos.find({}, { projection: { nombre: 1, categoria: 1, precio: 1 } }).toArray();
  const hoy = Date.now();
  const fechas = Array.from({ length: TOTAL_PEDIDOS }, () => hoy - azar() * 365 * 24 * 3600 * 1000).sort((a, b) => a - b);
  await insertarPorLotes(db.collection("pedidos"), TOTAL_PEDIDOS, (i) => {
    const lineas = [];
    const usados = new Set();
    for (let n = entre(1, 4); n > 0; n--) {
      const p = elegir(catalogo);
      if (usados.has(p._id.toString())) continue;
      usados.add(p._id.toString());
      lineas.push({ productoId: p._id, nombre: p.nombre, categoria: p.categoria, precio: p.precio, cantidad: entre(1, 3) });
    }
    return {
      numero: i + 1,
      cliente: elegir(CLIENTES),
      productos: lineas,
      total: Math.round(lineas.reduce((s, l) => s + l.precio * l.cantidad, 0) * 100) / 100,
      estado: elegir(ESTADOS_PONDERADOS),
      fecha: new Date(fechas[i])
    };
  });

  // 4. Índices
  if (args["sin-indices"]) {
    console.log("Índices NO creados (--sin-indices). Se crearán al iniciar el servidor.");
  } else {
    const t = Date.now();
    await crearIndices(db);
    console.log(`Índices creados en ${((Date.now() - t) / 1000).toFixed(1)} s`);
  }
  console.log(`Listo en ${((Date.now() - inicio) / 1000).toFixed(1)} s`);
  await desconectar();
}

main().catch(async (error) => {
  console.error("Error al cargar los datos:", error.message);
  await desconectar();
  process.exit(1);
});
