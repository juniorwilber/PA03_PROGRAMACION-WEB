// Resume la salida de explain("executionStats") de MongoDB en pocos números fáciles de comparar.
// Sirve para find(), aggregate() y distinct(), en sus distintos formatos de salida.

function buscarClave(objeto, clave) {
  if (!objeto || typeof objeto !== "object") return undefined;
  if (clave in objeto) return objeto[clave];
  for (const valor of Object.values(objeto)) {
    const encontrado = buscarClave(valor, clave);
    if (encontrado !== undefined) return encontrado;
  }
  return undefined;
}

// Recorre el plan ganador y devuelve las etapas de arriba hacia abajo y los índices usados
function recorrerPlan(plan, etapas = [], indices = []) {
  if (!plan || typeof plan !== "object") return { etapas, indices };
  const nodo = plan.queryPlan || plan;
  if (nodo.stage) etapas.push(nodo.stage);
  if (nodo.indexName && !indices.includes(nodo.indexName)) indices.push(nodo.indexName);
  if (nodo.inputStage) recorrerPlan(nodo.inputStage, etapas, indices);
  for (const hijo of nodo.inputStages || []) recorrerPlan(hijo, etapas, indices);
  return { etapas, indices };
}

export function resumirExplain(explain) {
  const planGanador = buscarClave(explain, "winningPlan");
  const stats = buscarClave(explain, "executionStats") || {};
  const { etapas, indices } = recorrerPlan(planGanador);
  return {
    etapas,
    plan: etapas.join(" ← "),
    indices,
    usaIndice: indices.length > 0,
    escaneoCompleto: etapas.includes("COLLSCAN"),
    ordenEnMemoria: etapas.includes("SORT"),
    docsExaminados: stats.totalDocsExamined ?? null,
    clavesExaminadas: stats.totalKeysExamined ?? null,
    devueltos: stats.nReturned ?? null,
    tiempoMs: stats.executionTimeMillis ?? null
  };
}
