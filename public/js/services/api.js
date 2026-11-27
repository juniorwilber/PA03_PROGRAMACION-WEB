// Cliente de la API REST del servidor (Express + MongoDB).
// Todas las peticiones pasan por aquí: arma la URL, envía JSON y convierte los errores.

const BASE = "/api";

// Guarda cuánto tardó el servidor en la última petición (cabecera X-Response-Time)
export const ultimaMedicion = { url: "", ms: null };

async function pedir(metodo, ruta, { params, datos } = {}) {
  const url = new URL(BASE + ruta, location.origin);
  for (const [clave, valor] of Object.entries(params || {})) {
    if (valor !== undefined && valor !== null && valor !== "") url.searchParams.set(clave, valor);
  }

  let respuesta;
  try {
    respuesta = await fetch(url, {
      method: metodo,
      headers: datos ? { "Content-Type": "application/json" } : undefined,
      body: datos ? JSON.stringify(datos) : undefined
    });
  } catch {
    throw new Error("No hay conexión con el servidor. ¿Está iniciado con npm start?");
  }

  const tiempo = respuesta.headers.get("X-Response-Time");
  ultimaMedicion.url = url.pathname + url.search;
  ultimaMedicion.ms = tiempo ? parseFloat(tiempo) : null;

  if (respuesta.status === 204) return null;
  const cuerpo = await respuesta.json().catch(() => ({}));
  if (!respuesta.ok) {
    const error = new Error(cuerpo.error || `Error ${respuesta.status}`);
    error.errores = cuerpo.errores || {};
    throw error;
  }
  return cuerpo;
}

export const api = {
  get: (ruta, params) => pedir("GET", ruta, { params }),
  post: (ruta, datos) => pedir("POST", ruta, { datos }),
  put: (ruta, datos) => pedir("PUT", ruta, { datos }),
  patch: (ruta, datos) => pedir("PATCH", ruta, { datos }),
  eliminar: (ruta) => pedir("DELETE", ruta)
};
