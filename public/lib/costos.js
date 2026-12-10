// Cálculos deterministas de costo y precio. Se usan igual en el navegador y en el servidor.
// Regla: nunca se inventan costos ni precios; si falta un dato, el resultado es PARCIAL.

export const LIMITES = {
  margenMin: 1, // %
  margenMax: 80, // % margen sobre venta
  recargoMin: 1, // %
  recargoMax: 400, // % recargo sobre costo
};

export function esNumero(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

function r2(n) {
  return Math.round(n * 100) / 100;
}

export function mxn(n) {
  if (!esNumero(n)) return '—';
  const entero = Math.abs(n - Math.round(n)) < 0.005;
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN',
    minimumFractionDigits: entero ? 0 : 2,
    maximumFractionDigits: entero ? 0 : 2,
  }).format(n);
}

/** Redondeo comercial hacia arriba: múltiplo de $5 desde $20, al peso entero abajo de eso. */
export function redondearPrecio(n) {
  if (!esNumero(n) || n <= 0) return null;
  if (n >= 20) return Math.ceil(n / 5) * 5;
  return Math.ceil(n);
}

/**
 * Costeo de un producto.
 * ingredientes[].costo = lo que cuesta la cantidad de ese ingrediente que usas en UNA tanda.
 * rendimiento = porciones que salen de esa tanda.
 * empaque = costo por porción (0 es válido si no usa empaque).
 * otrosCostos = gas, luz, desechables por tanda (opcional; si no se captura se advierte).
 */
export function costearProducto(p) {
  const faltantes = [];
  const advertencias = [];
  const incluido = [];
  const ingredientes = Array.isArray(p?.ingredientes) ? p.ingredientes : [];

  if (ingredientes.length === 0) faltantes.push('Ingredientes y su costo');
  let sumaIngredientes = 0;
  for (const ing of ingredientes) {
    if (esNumero(ing.costo) && ing.costo >= 0) {
      sumaIngredientes += ing.costo;
      incluido.push({ concepto: ing.nombre || 'Ingrediente', monto: r2(ing.costo), por: 'tanda' });
    } else {
      faltantes.push(`Costo de ${ing.nombre || 'un ingrediente'}`);
    }
  }

  const rendimientoOk = esNumero(p?.rendimiento) && p.rendimiento > 0;
  if (!rendimientoOk) faltantes.push('Cuántas porciones salen por tanda (rendimiento)');

  const empaqueOk = esNumero(p?.empaque) && p.empaque >= 0;
  if (!empaqueOk) faltantes.push('Costo de empaque por porción (pon 0 si no usas)');

  const otrosOk = esNumero(p?.otrosCostos) && p.otrosCostos >= 0;
  if (otrosOk && p.otrosCostos > 0) {
    incluido.push({ concepto: 'Gas, luz y otros', monto: r2(p.otrosCostos), por: 'tanda' });
  } else if (!otrosOk) {
    advertencias.push('No capturaste gas, luz ni otros gastos de la tanda; no están incluidos.');
  }
  if (empaqueOk && p.empaque > 0) incluido.push({ concepto: 'Empaque', monto: r2(p.empaque), por: 'porción' });

  const costoTanda = r2(sumaIngredientes + (otrosOk ? p.otrosCostos : 0));
  const costoUnitario = rendimientoOk ? r2(costoTanda / p.rendimiento + (empaqueOk ? p.empaque : 0)) : null;

  advertencias.push('No incluye tu tiempo, renta, comisiones ni impuestos.');

  return {
    completo: faltantes.length === 0,
    faltantes,
    advertencias,
    incluido,
    costoTanda,
    costoUnitario, // si no es completo, es un mínimo ("al menos")
  };
}

export function validarMeta(meta) {
  const modo = meta?.modo === 'recargo' ? 'recargo' : 'margen';
  const pct = Number(meta?.porcentaje);
  const min = modo === 'margen' ? LIMITES.margenMin : LIMITES.recargoMin;
  const max = modo === 'margen' ? LIMITES.margenMax : LIMITES.recargoMax;
  if (!Number.isFinite(pct) || pct < min || pct > max) {
    return { ok: false, modo, porcentaje: pct, error: `El ${modo} debe estar entre ${min}% y ${max}%.` };
  }
  return { ok: true, modo, porcentaje: pct };
}

/**
 * Margen sobre venta: precio = costo / (1 − margen).  (40% de margen ⇒ de cada $100 vendidos, $40 no son costo capturado)
 * Recargo sobre costo: precio = costo × (1 + recargo). (40% de recargo ⇒ costo $60 se vende en $84)
 */
export function precioReferencia(costoUnitario, meta) {
  const v = validarMeta(meta);
  if (!v.ok) return { ok: false, error: v.error };
  if (!esNumero(costoUnitario) || costoUnitario <= 0) return { ok: false, error: 'Sin costo unitario.' };
  const f = v.porcentaje / 100;
  const exacto = v.modo === 'margen' ? costoUnitario / (1 - f) : costoUnitario * (1 + f);
  return {
    ok: true,
    modo: v.modo,
    porcentaje: v.porcentaje,
    exacto: r2(exacto),
    redondeado: redondearPrecio(exacto),
    formula:
      v.modo === 'margen'
        ? `${mxn(costoUnitario)} ÷ (1 − ${v.porcentaje}%) = ${mxn(r2(exacto))}`
        : `${mxn(costoUnitario)} × (1 + ${v.porcentaje}%) = ${mxn(r2(exacto))}`,
  };
}

/** Análisis completo de un producto: costeo + precio sugerido + precio de venta elegido. */
export function analizarProducto(p, meta) {
  const costeo = costearProducto(p);
  const ref = esNumero(costeo.costoUnitario) ? precioReferencia(costeo.costoUnitario, meta) : null;
  const manual = esNumero(p?.precioManual) && p.precioManual > 0 ? p.precioManual : null;

  let precioVenta = null;
  let origenPrecio = null;
  if (manual) {
    precioVenta = manual;
    origenPrecio = 'manual';
  } else if (costeo.completo && ref?.ok) {
    precioVenta = ref.redondeado;
    origenPrecio = 'sugerido';
  }

  let margenReal = null;
  let recargoReal = null;
  let estadoMargen = 'sin-precio';
  if (precioVenta && esNumero(costeo.costoUnitario)) {
    if (costeo.completo) {
      margenReal = r2(((precioVenta - costeo.costoUnitario) / precioVenta) * 100);
      recargoReal = r2(((precioVenta - costeo.costoUnitario) / costeo.costoUnitario) * 100);
      estadoMargen = margenReal < 0 ? 'perdida' : 'confirmado';
    } else {
      estadoMargen = 'no-confirmado';
    }
  } else if (precioVenta) {
    estadoMargen = 'no-confirmado';
  }

  return {
    id: p?.id,
    nombre: p?.nombre,
    costeo,
    parcial: !costeo.completo,
    referencia: ref,
    precioVenta,
    origenPrecio,
    margenReal,
    recargoReal,
    estadoMargen,
  };
}

/**
 * Simulador: cantidades vendidas por jornada × jornadas.
 * Devuelve la diferencia entre ventas y costos capturados. NO es ganancia neta.
 */
export function simular(analisis, cantidades, jornadas) {
  const j = Math.max(0, Math.min(366, Math.round(Number(jornadas) || 0)));
  let ventas = 0;
  let costos = 0;
  let parcial = false;
  let sinPrecio = false;
  const filas = analisis.map((a) => {
    const q = Math.max(0, Math.min(10000, Math.round(Number(cantidades?.[a.id]) || 0)));
    const total = q * j;
    const v = a.precioVenta ? a.precioVenta * total : 0;
    const c = esNumero(a.costeo.costoUnitario) ? a.costeo.costoUnitario * total : 0;
    if (q > 0 && a.parcial) parcial = true;
    if (q > 0 && !a.precioVenta) sinPrecio = true;
    ventas += v;
    costos += c;
    return { id: a.id, nombre: a.nombre, porJornada: q, total, ventas: r2(v), costos: r2(c) };
  });
  return {
    filas,
    jornadas: j,
    ventas: r2(ventas),
    costos: r2(costos),
    diferencia: r2(ventas - costos),
    parcial,
    sinPrecio,
  };
}
