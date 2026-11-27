// Mensajes del formulario de contacto: validación en el servidor y registro
import { obtenerDb } from "../db.js";
import { errorValidacion } from "../util.js";

const formatoCorreo = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const formatoCelular = /^9[0-9]{8}$/;
const ASUNTOS = ["consulta", "pedido", "garantia", "otro"];

export function validarMensaje(datos = {}) {
  const errores = {};
  const limpio = {
    nombre: String(datos.nombre ?? "").trim(),
    correo: String(datos.correo ?? "").trim(),
    telefono: String(datos.telefono ?? "").trim(),
    asunto: String(datos.asunto ?? ""),
    mensaje: String(datos.mensaje ?? "").trim()
  };
  if (limpio.nombre.length < 3) errores.nombre = "Escribe tu nombre (mínimo 3 letras).";
  if (!formatoCorreo.test(limpio.correo)) errores.correo = "Escribe un correo válido.";
  if (!formatoCelular.test(limpio.telefono)) errores.telefono = "El celular debe tener 9 dígitos y empezar con 9.";
  if (!ASUNTOS.includes(limpio.asunto)) errores.asunto = "Selecciona un asunto.";
  if (limpio.mensaje.length < 10 || limpio.mensaje.length > 2000) errores.mensaje = "El mensaje debe tener entre 10 y 2000 caracteres.";
  if (Object.keys(errores).length > 0) throw errorValidacion(errores);
  return limpio;
}

export async function crearMensaje(datos) {
  const mensaje = { ...validarMensaje(datos), fecha: new Date() };
  const { insertedId } = await obtenerDb().collection("mensajes").insertOne(mensaje);
  return { _id: insertedId, ...mensaje };
}

export function listarMensajes(limite = 20) {
  return obtenerDb().collection("mensajes")
    .find({}, { projection: { nombre: 1, correo: 1, asunto: 1, mensaje: 1, fecha: 1 } })
    .sort({ fecha: -1 })
    .limit(Math.min(Math.max(Math.trunc(Number(limite)) || 20, 1), 100))
    .toArray();
}
