// Toma capturas de la tienda y del panel, y prueba el CRUD de productos desde la interfaz.
// Uso: npm run prueba:interfaz   (con el servidor corriendo; usa Microsoft Edge instalado)
//      node scripts/pruebas-interfaz.cjs docs/capturas
const { chromium } = require("playwright-core");
const path = require("path");

const BASE = "http://localhost:3000";
const salida = process.argv[2] || "docs/capturas";
const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const verificar = (cond, msg) => { console.log((cond ? "OK    " : "FALLA ") + msg); if (!cond) process.exitCode = 1; };

(async () => {
  const navegador = await chromium.launch({ executablePath: EDGE, headless: true });
  const pagina = await navegador.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1.5 });
  const errores = [];
  pagina.on("pageerror", (e) => errores.push(e.message));
  pagina.on("dialog", (d) => d.accept());
  const foto = (nombre, opciones = {}) => pagina.screenshot({ path: path.join(salida, nombre), ...opciones });

  // 1. Tienda: catálogo
  await pagina.goto(BASE, { waitUntil: "networkidle" });
  await pagina.locator("#productos").scrollIntoViewIfNeeded();
  await pagina.evaluate(() => window.scrollTo(0, document.querySelector("#productos").offsetTop - 70));
  await esperar(800);
  await foto("fig-tienda.png");

  // 2. Tienda: búsqueda mientras se escribe
  await pagina.fill("input[placeholder^='Buscar producto']", "redragon");
  await esperar(1200);
  const tarjetas = await pagina.locator(".producto .card-title, .producto h3, .producto h5").allTextContents();
  verificar(tarjetas.length > 0 && tarjetas.every((t) => /redragon/i.test(t)), `búsqueda "redragon" devuelve solo productos Redragon (${tarjetas.length})`);
  await foto("fig-tienda-busqueda.png");

  // 3. Panel: productos
  await pagina.goto(BASE + "/admin.html", { waitUntil: "networkidle" });
  await esperar(600);
  await foto("fig-admin-productos.png");

  // 4. CRUD desde la interfaz: crear
  await pagina.click("text=Nuevo producto");
  await esperar(500);
  await pagina.fill("#p-nombre", "Mouse inalámbrico Logitech M170 (prueba CRUD)");
  await pagina.fill("#p-categoria", "Mouse");
  await pagina.fill("#p-precio", "39.90");
  await pagina.fill("#p-stock", "15");
  await pagina.selectOption("#p-imagen", "img/productos/mouse-logitech-m170.jpg");
  await pagina.fill("#p-descripcion", "Producto creado desde el panel para probar el CRUD.");
  await esperar(300);
  await foto("fig-admin-crud.png");
  await pagina.click("#modalProducto button[type=submit]");
  await esperar(1200);
  let fila = pagina.locator("tbody tr", { hasText: "(prueba CRUD)" }).first();
  verificar(await fila.count() === 1, "crear: el producto aparece en la tabla");

  // Validación: nombre vacío
  await pagina.click("text=Nuevo producto");
  await esperar(400);
  await pagina.click("#modalProducto button[type=submit]");
  await esperar(800);
  verificar(await pagina.locator("#p-nombre.is-invalid").count() === 1, "validación: el servidor rechaza un producto sin nombre");
  await pagina.click("#modalProducto .btn-close");
  await esperar(500);

  // Editar
  await fila.locator("button[title=Editar]").click();
  await esperar(700);
  await pagina.fill("#p-precio", "35.50");
  await pagina.click("#modalProducto button[type=submit]");
  await esperar(1200);
  fila = pagina.locator("tbody tr", { hasText: "(prueba CRUD)" }).first();
  verificar((await fila.textContent()).includes("35.50"), "editar: el precio cambió a S/ 35.50");

  // Eliminar
  await fila.locator("button[title=Eliminar]").click();
  await esperar(1200);
  verificar(await pagina.locator("tbody tr", { hasText: "(prueba CRUD)" }).count() === 0, "eliminar: el producto ya no está en la tabla");

  // 5. Pedidos
  await pagina.click("button.nav-link:has-text('Pedidos')");
  await esperar(1200);
  await foto("fig-admin-pedidos.png");

  // 6. Reportes
  await pagina.click("button.nav-link:has-text('Reportes')");
  await esperar(1500);
  await foto("fig-admin-reportes.png");

  // 7. Rendimiento: explain de la consulta del catálogo
  await pagina.click("button.nav-link:has-text('Rendimiento')");
  await esperar(1500);
  const selects = pagina.locator("section select");
  await selects.nth(0).selectOption("Monitores");
  await selects.nth(1).selectOption("menor");
  await pagina.click("button:has-text('Analizar')");
  await esperar(1200);
  await pagina.locator("section:visible .panel").nth(0).screenshot({ path: path.join(salida, "fig-admin-explain.png") });
  await pagina.locator("section:visible .panel").nth(1).screenshot({ path: path.join(salida, "fig-admin-indices.png") });

  verificar(errores.length === 0, "sin errores de JavaScript" + (errores.length ? ": " + errores.join(" | ") : ""));
  await navegador.close();
})();
