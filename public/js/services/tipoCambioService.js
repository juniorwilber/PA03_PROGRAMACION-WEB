// Servicio de tipo de cambio: consume una API real para mostrar precios en dólares
const URL_API = "https://open.er-api.com/v6/latest/USD";

export async function obtenerTipoCambio() {
  const respuesta = await fetch(URL_API);
  if (!respuesta.ok) {
    throw new Error("No se pudo obtener el tipo de cambio.");
  }
  const datos = await respuesta.json();
  if (datos.result !== "success" || !datos.rates.PEN) {
    throw new Error("La API no devolvió el tipo de cambio.");
  }
  // Cuántos soles vale 1 dólar
  return datos.rates.PEN;
}

export function convertirADolares(soles, tipoCambio) {
  return soles / tipoCambio;
}
