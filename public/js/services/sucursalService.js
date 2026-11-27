// Servicio de sucursales: obtiene las tiendas y arma su enlace a Google Maps
import { api } from "./api.js";

export async function obtenerSucursales() {
  const sucursales = await api.get("/sucursales");
  return sucursales.map((sucursal) => {
    const lugar = `${sucursal.direccion}, ${sucursal.distrito}, La Convención, Cusco`;
    return {
      ...sucursal,
      lugar,
      mapa: "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(lugar)
    };
  });
}
