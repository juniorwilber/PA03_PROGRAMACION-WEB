// Servidor Express: sirve la página (carpeta public) y la API REST (/api)
import express from "express";
import compression from "compression";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { config } from "./config.js";
import { conectar, desconectar } from "./db.js";
import { crearIndices } from "./indices.js";
import { rutas, peticionesLentas } from "./rutas.js";

const raiz = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const app = express();

// Comprime las respuestas con gzip (menos bytes viajan por la red)
app.use(compression());
app.use(express.json({ limit: "100kb" }));

// Mide cuánto tarda cada petición, la devuelve en la cabecera X-Response-Time
// y guarda las que superan el umbral para revisarlas en el panel de diagnóstico
app.use((req, res, next) => {
  const inicio = process.hrtime.bigint();
  const writeHead = res.writeHead;
  res.writeHead = function (...args) {
    const ms = Number(process.hrtime.bigint() - inicio) / 1e6;
    res.setHeader("X-Response-Time", ms.toFixed(1) + "ms");
    if (req.originalUrl.startsWith("/api") && ms > config.umbralLento) {
      peticionesLentas.unshift({ metodo: req.method, url: req.originalUrl, ms: Math.round(ms), fecha: new Date() });
      peticionesLentas.length = Math.min(peticionesLentas.length, 50);
      console.warn(`[lenta] ${req.method} ${req.originalUrl} ${ms.toFixed(0)} ms`);
    }
    return writeHead.apply(this, args);
  };
  next();
});

app.use("/api", rutas);
app.use("/api", (req, res) => res.status(404).json({ error: "Ruta no encontrada." }));

// Archivos estáticos con caché del navegador (las imágenes no se vuelven a descargar)
app.use(express.static(path.join(raiz, "public"), { maxAge: "1h" }));

// Manejo de errores: los de validación devuelven 400 con el detalle por campo
app.use((error, req, res, next) => {
  const estado = error.estado || (error.type === "entity.parse.failed" ? 400 : 500);
  if (estado === 500) console.error(error);
  res.status(estado).json({
    error: estado === 500 ? "Ocurrió un error en el servidor." : error.message,
    errores: error.errores
  });
});

async function iniciar() {
  try {
    const db = await conectar();
    await crearIndices(db);
  } catch (error) {
    console.error("No se pudo conectar a MongoDB en", config.mongoUri);
    console.error("¿Está iniciado el servicio de MongoDB? Detalle:", error.message);
    process.exit(1);
  }
  const servidor = app.listen(config.puerto, () => {
    console.log(`MYS Sistemas en http://localhost:${config.puerto}`);
  });
  const cerrar = async () => {
    servidor.close();
    await desconectar();
    process.exit(0);
  };
  process.on("SIGINT", cerrar);
  process.on("SIGTERM", cerrar);
}

iniciar();
