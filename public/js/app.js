// Aplicación Vue de la tienda: muestra los datos y llama a la capa de servicio
import { listarProductos, obtenerCategorias } from "./services/productoService.js";
import { ultimaMedicion } from "./services/api.js";
import { obtenerSucursales } from "./services/sucursalService.js";
import * as carritoService from "./services/carritoService.js";
import { registrarPedido } from "./services/pedidoService.js";
import { validarMensaje, enviarMensaje } from "./services/contactoService.js";
import { obtenerTipoCambio, convertirADolares } from "./services/tipoCambioService.js";

const { createApp } = Vue;

function formularioVacio() {
  return { nombre: "", correo: "", telefono: "", asunto: "", mensaje: "" };
}

createApp({
  data() {
    return {
      productos: [],
      categorias: [],
      cargandoProductos: true,
      cargandoMas: false,
      errorProductos: "",
      siguiente: null,
      totalProductos: 0,
      tiempoConsulta: null,
      texto: "",
      categoria: "todas",
      orden: "recientes",
      esperaBusqueda: null,
      peticionActual: 0,

      sucursales: [],
      cargandoSucursales: true,

      carrito: carritoService.obtenerCarrito(),
      comprando: false,

      moneda: "PEN",
      tipoCambio: null,

      formulario: formularioVacio(),
      errores: {},
      intentoEnviar: false,
      enviando: false,

      aviso: { texto: "", tipo: "ok", visible: false },
      temporizador: null
    };
  },

  computed: {
    filtros() {
      return { q: this.texto.trim(), categoria: this.categoria, orden: this.orden };
    },
    totalCarrito() {
      return this.carrito.reduce((total, item) => total + item.precio * item.cantidad, 0);
    },
    unidadesCarrito() {
      return this.carrito.reduce((total, item) => total + item.cantidad, 0);
    }
  },

  watch: {
    // Búsqueda con "debounce": espera 300 ms a que el usuario deje de escribir
    // antes de consultar al servidor (evita una petición por cada tecla)
    texto() {
      clearTimeout(this.esperaBusqueda);
      this.esperaBusqueda = setTimeout(() => this.cargarProductos(), 300);
    },
    categoria() {
      this.cargarProductos();
    },
    orden() {
      this.cargarProductos();
    },

    // Si ya se intentó enviar, se vuelve a validar mientras el usuario escribe
    formulario: {
      deep: true,
      handler() {
        if (this.intentoEnviar) {
          this.errores = validarMensaje(this.formulario);
        }
      }
    }
  },

  methods: {
    precio(soles) {
      if (this.moneda === "USD" && this.tipoCambio) {
        return "US$ " + convertirADolares(soles, this.tipoCambio).toFixed(2);
      }
      return "S/ " + soles.toFixed(2);
    },

    // Primera página del catálogo con los filtros actuales
    async cargarProductos() {
      const numero = ++this.peticionActual;
      this.cargandoProductos = true;
      this.errorProductos = "";
      try {
        const respuesta = await listarProductos(this.filtros);
        // Si el usuario cambió los filtros mientras esperaba, se ignora la respuesta vieja
        if (numero !== this.peticionActual) return;
        this.productos = respuesta.datos;
        this.siguiente = respuesta.siguiente;
        this.totalProductos = respuesta.total;
        this.tiempoConsulta = ultimaMedicion.ms;
      } catch (error) {
        if (numero === this.peticionActual) this.errorProductos = error.message;
      } finally {
        if (numero === this.peticionActual) this.cargandoProductos = false;
      }
    },

    // Siguiente página: se pide con el cursor que devolvió el servidor (paginación keyset)
    async cargarMas() {
      if (!this.siguiente || this.cargandoMas) return;
      this.cargandoMas = true;
      try {
        const respuesta = await listarProductos({ ...this.filtros, cursor: this.siguiente });
        this.productos.push(...respuesta.datos);
        this.siguiente = respuesta.siguiente;
        this.tiempoConsulta = ultimaMedicion.ms;
      } catch (error) {
        this.mostrarAviso(error.message, "error");
      } finally {
        this.cargandoMas = false;
      }
    },

    async cargarCategorias() {
      try {
        this.categorias = await obtenerCategorias();
      } catch {
        this.categorias = [];
      }
    },

    async cargarSucursales() {
      try {
        this.sucursales = await obtenerSucursales();
      } catch (error) {
        this.mostrarAviso(error.message, "error");
      } finally {
        this.cargandoSucursales = false;
      }
    },

    async cargarTipoCambio() {
      try {
        this.tipoCambio = await obtenerTipoCambio();
      } catch (error) {
        // Si la API no responde, los precios se quedan en soles
        this.tipoCambio = null;
      }
    },

    limpiarFiltros() {
      this.texto = "";
      this.categoria = "todas";
      this.orden = "recientes";
    },

    agregar(producto) {
      try {
        this.carrito = carritoService.agregarProducto(producto);
        this.mostrarAviso(`Se agregó "${producto.nombre}" al carrito.`);
      } catch (error) {
        this.mostrarAviso(error.message, "error");
      }
    },

    cambiarCantidad(item, cambio) {
      try {
        this.carrito = carritoService.cambiarCantidad(item.id, cambio);
      } catch (error) {
        this.mostrarAviso(error.message, "error");
      }
    },

    quitar(item) {
      this.carrito = carritoService.quitarProducto(item.id);
      this.mostrarAviso("Producto eliminado del carrito.");
    },

    vaciar() {
      if (this.carrito.length === 0) {
        this.mostrarAviso("El carrito ya está vacío.", "error");
        return;
      }
      if (confirm("¿Seguro que deseas vaciar el carrito?")) {
        this.carrito = carritoService.vaciarCarrito();
        this.mostrarAviso("Se vació el carrito.");
      }
    },

    async comprar() {
      this.comprando = true;
      try {
        const pedido = await registrarPedido();
        this.carrito = carritoService.obtenerCarrito();
        bootstrap.Modal.getOrCreateInstance(document.getElementById("modalCarrito")).hide();
        this.mostrarAviso(`¡Gracias por tu compra! Pedido N.° ${pedido.numero} por ${this.precio(pedido.total)}.`);
        this.cargarProductos(); // el stock cambió
      } catch (error) {
        const detalle = error.errores?.productos;
        this.mostrarAviso(detalle || error.message, "error");
      } finally {
        this.comprando = false;
      }
    },

    async enviarFormulario() {
      this.intentoEnviar = true;
      this.errores = validarMensaje(this.formulario);
      if (Object.keys(this.errores).length > 0) {
        this.mostrarAviso("Revisa los campos marcados en rojo.", "error");
        return;
      }

      this.enviando = true;
      try {
        const registro = await enviarMensaje(this.formulario);
        this.mostrarAviso(`Gracias, ${registro.nombre}. Tu mensaje fue enviado correctamente.`);
        this.formulario = formularioVacio();
        this.intentoEnviar = false;
        this.errores = {};
      } catch (error) {
        // Errores de validación que detectó el servidor
        if (error.errores && Object.keys(error.errores).length > 0) this.errores = error.errores;
        this.mostrarAviso(error.message, "error");
      } finally {
        this.enviando = false;
      }
    },

    mostrarAviso(texto, tipo = "ok") {
      this.aviso = { texto, tipo, visible: true };
      clearTimeout(this.temporizador);
      this.temporizador = setTimeout(() => {
        this.aviso.visible = false;
      }, 3000);
    },

    cerrarMenu() {
      const menu = document.getElementById("menu");
      if (menu.classList.contains("show")) {
        bootstrap.Collapse.getOrCreateInstance(menu).hide();
      }
    }
  },

  mounted() {
    this.cargarProductos();
    this.cargarCategorias();
    this.cargarSucursales();
    this.cargarTipoCambio();
  }
}).mount("#app");
