// Configuración del servidor. Se puede cambiar con un archivo .env (ver .env.example)
try {
  process.loadEnvFile();
} catch {
  // Sin archivo .env se usan los valores por defecto
}

export const config = {
  puerto: Number(process.env.PORT) || 3000,
  mongoUri: process.env.MONGO_URI || "mongodb://127.0.0.1:27017",
  baseDatos: process.env.DB_NAME || "mys_sistemas",
  // Base de datos de carga: 50 000 productos generados para medir el rendimiento (benchmark y profiler).
  // La tienda usa la base normal, donde cada producto aparece una sola vez.
  baseDatosCarga: process.env.DB_NAME_CARGA || (process.env.DB_NAME || "mys_sistemas") + "_carga",
  // Peticiones que tarden más que esto (ms) se registran como lentas
  umbralLento: Number(process.env.SLOW_MS) || 100,
  // Tamaño del pool de conexiones a MongoDB
  maxPool: Number(process.env.MAX_POOL) || 20
};
