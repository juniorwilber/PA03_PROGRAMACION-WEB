// Funciones de apoyo compartidas por el servidor y los scripts
import { ObjectId } from "mongodb";

// "Audífonos Philips" -> "audifonos philips" (sin tildes y en minúsculas)
export function normalizar(texto = "") {
  return String(texto)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

// Palabras únicas del nombre y la categoría, para el índice multiclave "palabras"
export function generarPalabras(nombre, categoria) {
  const palabras = normalizar(`${nombre} ${categoria}`).split(/[^a-z0-9]+/);
  return [...new Set(palabras.filter((p) => p.length > 0))];
}

export function escaparRegex(texto) {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function aObjectId(id) {
  if (!ObjectId.isValid(id)) {
    const error = new Error("El id no es válido.");
    error.estado = 400;
    throw error;
  }
  return new ObjectId(id);
}

// El cursor de la paginación viaja como texto base64url: { p: precio, id: _id }
export function codificarCursor(objeto) {
  return Buffer.from(JSON.stringify(objeto)).toString("base64url");
}

export function decodificarCursor(texto) {
  try {
    const { p, id } = JSON.parse(Buffer.from(texto, "base64url").toString());
    return { p, id: new ObjectId(id) };
  } catch {
    const error = new Error("El cursor de paginación no es válido.");
    error.estado = 400;
    throw error;
  }
}

export function errorValidacion(errores) {
  const error = new Error("Hay datos no válidos.");
  error.estado = 400;
  error.errores = errores;
  return error;
}

export function noEncontrado(texto = "No se encontró el registro.") {
  const error = new Error(texto);
  error.estado = 404;
  return error;
}
