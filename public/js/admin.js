// Panel de administración: CRUD de productos y pedidos, reportes y diagnóstico de rendimiento
import * as productoService from "./services/productoService.js";
import * as pedidoService from "./services/pedidoService.js";
import { listarMensajes } from "./services/contactoService.js";
import * as diagnostico from "./services/diagnosticoService.js";
import { ultimaMedicion } from "./services/api.js";

const { createApp } = Vue;

const IMAGENES = [
  "img/productos/sin-imagen.svg",
  "img/productos/laptop-lenovo-v15.jpg", "img/productos/laptop-hp-15-tactil.jpg",
  "img/productos/laptop-hp-pavilion.jpg", "img/productos/laptop-lenovo-loq.jpg",
  "img/productos/monitor-teros-22.jpg", "img/productos/monitor-advance-27.jpg",
  "img/productos/mouse-logitech-m170.jpg", "img/productos/mouse-genius-m700.jpg",
  "img/productos/teclado-halion-asgard.jpg", "img/productos/teclado-mouse-teros.jpg",
  "img/productos/audifonos-philips.jpg", "img/productos/audifonos-teros-gamer.jpg",
  ...["laptop-lenovo-ideapad", "laptop-asus-vivobook", "laptop-acer-aspire", "laptop-dell-inspiron",
    "laptop-asus-tuf", "laptop-acer-nitro", "laptop-hp-victus", "monitor-lg-ultragear", "monitor-aoc-24",
    "monitor-samsung-odyssey", "mouse-logitech-g203", "mouse-redragon-cobra", "mouse-logitech-mx-master",
    "teclado-redragon-kumara", "teclado-logitech-k120", "combo-logitech-mk270", "audifonos-hyperx-cloud",
    "audifonos-jbl-tune", "audifonos-sony-wh", "audifonos-jbl-wave", "ssd-kingston-a400", "ssd-samsung-980",
    "disco-wd-elements", "usb-kingston-datatraveler", "usb-sandisk-ultra", "router-tplink-archer",
    "router-tenda-ac10", "repetidor-tplink-re315", "switch-tplink-sg108", "impresora-epson-l3250",
    "impresora-canon-g3110", "impresora-brother-hl1212w"].map((n) => `img/productos/${n}.jpg`)
];

function productoVacio() {
  return { nombre: "", categoria: "", precio: null, stock: 0, imagen: IMAGENES[0], descripcion: "" };
}

createApp({
  data() {
    return {
      pestanas: [
        { id: "productos", nombre: "Productos", icono: "bi-box-seam" },
        { id: "pedidos", nombre: "Pedidos", icono: "bi-receipt" },
        { id: "mensajes", nombre: "Mensajes", icono: "bi-envelope" },
        { id: "reportes", nombre: "Reportes", icono: "bi-bar-chart" },
        { id: "rendimiento", nombre: "Rendimiento", icono: "bi-speedometer2" }
      ],
      pestana: "productos",
      categorias: [],
      imagenes: IMAGENES,
      cargandoMas: false,

      // Productos
      productos: [],
      filtroProductos: { q: "", categoria: "todas", orden: "recientes" },
      siguienteProductos: null,
      totalProductos: 0,
      tiempoProductos: null,
      cargandoProductos: false,
      esperaBusqueda: null,
      formProducto: productoVacio(),
      erroresProducto: {},
      editandoId: null,
      guardando: false,

      // Pedidos
      pedidos: [],
      estados: ["pendiente", "pagado", "enviado", "entregado", "cancelado"],
      filtroEstado: "",
      siguientePedidos: null,
      tiempoPedidos: null,
      cargandoPedidos: false,

      mensajes: [],

      // Reportes
      diasReporte: 90,
      reportes: null,
      stockBajo: [],

      // Rendimiento
      filtroExplain: { q: "", categoria: "todas", orden: "menor" },
      explain: null,
      indices: [],
      lentas: null,

      aviso: { texto: "", tipo: "ok", visible: false },
      temporizador: null
    };
  },

  watch: {
    "filtroProductos.q"() {
      clearTimeout(this.esperaBusqueda);
      this.esperaBusqueda = setTimeout(() => this.cargarProductos(), 300);
    },
    "filtroProductos.categoria"() { this.cargarProductos(); },
    "filtroProductos.orden"() { this.cargarProductos(); },
    filtroEstado() { this.cargarPedidos(); },
    diasReporte() { this.cargarReportes(); }
  },

  methods: {
    cambiarPestana(id) {
      this.pestana = id;
      if (id === "pedidos" && this.pedidos.length === 0) this.cargarPedidos();
      if (id === "mensajes") this.cargarMensajes();
      if (id === "reportes") this.cargarReportes();
      if (id === "rendimiento") {
        this.analizar();
        this.cargarIndices();
      }
    },

    fecha(valor) {
      return new Date(valor).toLocaleString("es-PE", { dateStyle: "short", timeStyle: "short" });
    },

    // ---------- Productos ----------
    async cargarCategorias() {
      this.categorias = await productoService.obtenerCategorias().catch(() => []);
    },

    async cargarProductos(mas = false) {
      if (mas) this.cargandoMas = true; else this.cargandoProductos = true;
      try {
        const params = { ...this.filtroProductos, limite: 20, cursor: mas ? this.siguienteProductos : "" };
        const r = await productoService.listarProductos(params);
        this.productos = mas ? [...this.productos, ...r.datos] : r.datos;
        this.siguienteProductos = r.siguiente;
        if (!mas) this.totalProductos = r.total;
        this.tiempoProductos = ultimaMedicion.ms;
      } catch (error) {
        this.mostrarAviso(error.message, "error");
      } finally {
        this.cargandoProductos = false;
        this.cargandoMas = false;
      }
    },

    modalProducto() {
      return bootstrap.Modal.getOrCreateInstance(document.getElementById("modalProducto"));
    },

    nuevoProducto() {
      this.editandoId = null;
      this.formProducto = productoVacio();
      this.erroresProducto = {};
      this.modalProducto().show();
    },

    async editarProducto(p) {
      try {
        // Se pide el documento completo (la lista solo trae los campos de la proyección)
        const completo = await productoService.obtenerProducto(p.id);
        this.editandoId = p.id;
        this.formProducto = {
          nombre: completo.nombre, categoria: completo.categoria, precio: completo.precio,
          stock: completo.stock, imagen: completo.imagen, descripcion: completo.descripcion || ""
        };
        this.erroresProducto = {};
        this.modalProducto().show();
      } catch (error) {
        this.mostrarAviso(error.message, "error");
      }
    },

    async guardarProducto() {
      this.guardando = true;
      this.erroresProducto = {};
      try {
        if (this.editandoId) {
          const actualizado = await productoService.actualizarProducto(this.editandoId, this.formProducto);
          const i = this.productos.findIndex((p) => p.id === this.editandoId);
          if (i >= 0) this.productos[i] = actualizado;
          this.mostrarAviso("Producto actualizado.");
        } else {
          const creado = await productoService.crearProducto(this.formProducto);
          this.productos.unshift(creado);
          this.totalProductos++;
          this.mostrarAviso(`Producto creado con el código ${creado.sku}.`);
        }
        this.modalProducto().hide();
        this.cargarCategorias();
      } catch (error) {
        this.erroresProducto = error.errores || {};
        this.mostrarAviso(error.message, "error");
      } finally {
        this.guardando = false;
      }
    },

    async borrarProducto(p) {
      if (!confirm(`¿Eliminar "${p.nombre}"? Esta acción no se puede deshacer.`)) return;
      try {
        await productoService.eliminarProducto(p.id);
        this.productos = this.productos.filter((x) => x.id !== p.id);
        this.totalProductos--;
        this.mostrarAviso("Producto eliminado.");
      } catch (error) {
        this.mostrarAviso(error.message, "error");
      }
    },

    // ---------- Pedidos ----------
    async cargarPedidos(mas = false) {
      if (mas) this.cargandoMas = true; else this.cargandoPedidos = true;
      try {
        const r = await pedidoService.listarPedidos({ estado: this.filtroEstado, cursor: mas ? this.siguientePedidos : "" });
        this.pedidos = mas ? [...this.pedidos, ...r.datos] : r.datos;
        this.siguientePedidos = r.siguiente;
        this.tiempoPedidos = ultimaMedicion.ms;
      } catch (error) {
        this.mostrarAviso(error.message, "error");
      } finally {
        this.cargandoPedidos = false;
        this.cargandoMas = false;
      }
    },

    async actualizarEstado(pedido, estado) {
      try {
        await pedidoService.cambiarEstado(pedido._id, estado);
        pedido.estado = estado;
        this.mostrarAviso(`Pedido N.° ${pedido.numero}: ${estado}.`);
      } catch (error) {
        this.mostrarAviso(error.message, "error");
      }
    },

    async borrarPedido(pedido) {
      const aviso = pedido.estado === "entregado" ? "" : " Se devolverá el stock de sus productos.";
      if (!confirm(`¿Eliminar el pedido N.° ${pedido.numero}?${aviso}`)) return;
      try {
        await pedidoService.eliminarPedido(pedido._id);
        this.pedidos = this.pedidos.filter((p) => p._id !== pedido._id);
        this.mostrarAviso("Pedido eliminado.");
      } catch (error) {
        this.mostrarAviso(error.message, "error");
      }
    },

    async cargarMensajes() {
      this.mensajes = await listarMensajes(50).catch(() => []);
    },

    // ---------- Reportes ----------
    async cargarReportes() {
      this.reportes = null;
      try {
        const [reportes, stockBajo] = await Promise.all([
          diagnostico.obtenerReportes(this.diasReporte),
          productoService.productosStockBajo(10)
        ]);
        this.reportes = reportes;
        this.stockBajo = stockBajo;
      } catch (error) {
        this.mostrarAviso(error.message, "error");
      }
    },

    // ---------- Rendimiento ----------
    async analizar() {
      try {
        this.explain = await diagnostico.explicarCatalogo(this.filtroExplain);
        this.lentas = await diagnostico.obtenerPeticionesLentas();
      } catch (error) {
        this.mostrarAviso(error.message, "error");
      }
    },

    async cargarIndices() {
      this.indices = await diagnostico.obtenerIndices().catch(() => []);
    },

    mostrarAviso(texto, tipo = "ok") {
      this.aviso = { texto, tipo, visible: true };
      clearTimeout(this.temporizador);
      this.temporizador = setTimeout(() => { this.aviso.visible = false; }, 3000);
    }
  },

  mounted() {
    this.cargarCategorias();
    this.cargarProductos();
  }
}).mount("#admin");
