// Servicio de contacto: valida en el navegador (respuesta inmediata) y el servidor vuelve a validar
import { api } from "./api.js";

const formatoCorreo = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const formatoCelular = /^9[0-9]{8}$/;

// Devuelve un objeto con los errores; si está vacío, los datos son válidos
export function validarMensaje(datos) {
  const errores = {};

  if (datos.nombre.trim().length < 3) {
    errores.nombre = "Escribe tu nombre (mínimo 3 letras).";
  }
  if (!formatoCorreo.test(datos.correo.trim())) {
    errores.correo = "Escribe un correo válido.";
  }
  if (!formatoCelular.test(datos.telefono.trim())) {
    errores.telefono = "El celular debe tener 9 dígitos y empezar con 9.";
  }
  if (datos.asunto === "") {
    errores.asunto = "Selecciona un asunto.";
  }
  if (datos.mensaje.trim().length < 10) {
    errores.mensaje = "El mensaje debe tener al menos 10 caracteres.";
  }
  return errores;
}

export async function enviarMensaje(datos) {
  const errores = validarMensaje(datos);
  if (Object.keys(errores).length > 0) {
    throw new Error("Revisa los campos marcados en rojo.");
  }
  return api.post("/mensajes", datos);
}

export function listarMensajes(limite = 20) {
  return api.get("/mensajes", { limite });
}
