// Servicio de reportes y diagnóstico de rendimiento (para el panel de administración)
import { api } from "./api.js";

export function obtenerReportes(dias = 90) {
  return api.get("/reportes", { dias });
}

// Plan de ejecución (explain) de la consulta del catálogo con los filtros dados
export function explicarCatalogo(params = {}) {
  return api.get("/diagnostico/explain", params);
}

export function obtenerIndices() {
  return api.get("/diagnostico/indices");
}

export function obtenerPeticionesLentas() {
  return api.get("/diagnostico/lentas");
}
