// Caché en memoria con tiempo de vida (TTL) para datos que casi no cambian:
// categorías, sucursales y reportes. Se invalida cuando se modifica un producto o pedido.
const almacen = new Map();
const estadisticas = { aciertos: 0, fallos: 0 };

export async function obtenerOCalcular(clave, ttlMs, calcular) {
  const guardado = almacen.get(clave);
  if (guardado && guardado.expira > Date.now()) {
    estadisticas.aciertos++;
    return guardado.valor;
  }
  estadisticas.fallos++;
  const valor = await calcular();
  almacen.set(clave, { valor, expira: Date.now() + ttlMs });
  return valor;
}

// Borra las claves que empiezan con el prefijo, por ejemplo invalidar("productos:")
export function invalidar(prefijo) {
  for (const clave of almacen.keys()) {
    if (clave.startsWith(prefijo)) almacen.delete(clave);
  }
}

export function estadoCache() {
  return { claves: [...almacen.keys()], ...estadisticas };
}
