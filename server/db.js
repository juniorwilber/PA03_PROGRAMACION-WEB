// Conexión a MongoDB. Se crea UN solo cliente con pool de conexiones y se reutiliza
// en todas las peticiones (abrir una conexión por consulta es muy lento: ver benchmark E12).
import { MongoClient } from "mongodb";
import { config } from "./config.js";

let cliente = null;
let db = null;

// nombreBase permite que los scripts de medición usen la base de carga (config.baseDatosCarga)
export async function conectar(nombreBase = config.baseDatos) {
  if (db) return db;
  cliente = new MongoClient(config.mongoUri, {
    maxPoolSize: config.maxPool,
    minPoolSize: 2,
    serverSelectionTimeoutMS: 5000
  });
  await cliente.connect();
  db = cliente.db(nombreBase);
  return db;
}

export function obtenerDb() {
  if (!db) throw new Error("La base de datos no está conectada.");
  return db;
}

export function obtenerCliente() {
  return cliente;
}

export async function desconectar() {
  if (cliente) await cliente.close();
  cliente = null;
  db = null;
}
