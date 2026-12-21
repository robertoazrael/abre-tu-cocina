// Esquema único del "registro" de la cocina. Los tres entregables salen de aquí.
// normalizarRegistro() valida y limpia cualquier entrada (del modelo o del formulario).

import { analizarProducto, esNumero } from './costos.js';
import { soloDigitos, clabeValida, bancoDeClabe } from './clabe.js';
import { esColor, legible, mezclar } from './color.js';
import { completarHorario, horasTexto, fechaTexto, apartarTexto, ahoraEn, porTanda, tandaVigente, errorTanda, fechaCorta, hora12, CADA } from './ventas.js';

export const DIAS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
export const CANALES = ['whatsapp', 'instagram', 'facebook', 'telefono', 'otro'];
export const PAGOS = ['efectivo', 'transferencia'];
// «tarjeta» ya no se ofrece (no decía cómo se cobra), pero se respeta en los menús que ya la tenían.
const PAGOS_LEIBLES = [...PAGOS, 'tarjeta'];
export const EFECTIVO = ['', 'cambio', 'exacto']; // sin decir · llevo cambio · trae el pago exacto
export const ESTILOS_CARTEL = ['calido', 'fresco', 'noche'];
export const DESTACADOS = { oferta: ['🏷️', 'Oferta'], dia: ['⭐', 'Producto del día'], temporada: ['🍂', 'De temporada'], nuevo: ['✨', 'Nuevo'] };
const foto = (v) => (/^[a-f0-9]{12}-[a-f0-9]{16}$/.test(v || '') ? v : ''); // ver server/fotos.mjs
const color = (v) => (esColor(v) ? v.toLowerCase() : '');
const destacado = (v) => (Object.hasOwn(DESTACADOS, v || '') ? v : '');
export const MAX_PRODUCTOS = 30;
export const MAX_OPCIONES = 20; // «¿De qué hay?»: una torta con muchos rellenos es UN producto con opciones
export const MAX_INGREDIENTES = 12;

function texto(v, max = 120) {
  if (typeof v !== 'string') return '';
  const t = v.replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  // Si no cabe, se corta en la última palabra completa: «…y arándanos» no queda en «…y aránda».
  // …y sin dejar colgando «y», «de», «con» ni comas al final.
  const corto = t.slice(0, max + 1).replace(/\s+\S*$/, '').replace(/(?:[\s,;:–-]+(?:y|e|o|u|de|del|con|a|al|en|la|el|los|las|para|por|sin))+[\s,;:–-]*$/i, '').replace(/[\s,;:–-]+$/, '');
  return (corto.length >= max * 0.6 ? corto : t.slice(0, max)).trim();
}
export const MAX_NOMBRE_PRODUCTO = 60;

function numero(v, { min = 0, max = 100000 } = {}) {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/[$,\s]/g, ''));
  if (!Number.isFinite(n) || n < min || n > max) return null;
  return Math.round(n * 100) / 100;
}

function slug(s, i) {
  const base = texto(s, 40)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return base || `producto-${i + 1}`;
}

function normalizarDia(d) {
  const t = texto(d, 20)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
  return DIAS.find((x) => x.normalize('NFD').replace(/[̀-ͯ]/g, '') === t) || null;
}

export function registroVacio() {
  return {
    negocio: { nombre: '', lema: '', zona: '', logo: '' },
    // abre/cierra: hora de venta · desde/hasta: fechas de temporada · los pedidos abren `diasAntes` a las `horaPedidos` y cierran `cierranAntes` días antes a las `horaCierre` (ventas.js)
    horario: { tipo: 'semanal', dias: [], horas: '', fecha: '', apartarHasta: '', abre: '', cierra: '', desde: '', hasta: '', diasAntes: null, horaPedidos: '08:00', cierranAntes: null, horaCierre: '', zonaHoraria: '', pedidosAbren: '', pedidosCierran: '', repite: '', domAbre: '', domCierra: '' },
    entrega: { recoger: true, domicilio: false, costoEnvio: null, notaEntrega: '' },
    pedido: { canal: 'whatsapp', contacto: '', anticipacion: '', pagos: ['efectivo'], efectivo: '', transferencia: { clabe: '', banco: '', titular: '' } },
    productos: [],
    meta: { modo: 'margen', porcentaje: 40 },
    textos: { anuncio: '', cierre: '', faq: [] },
    cartel: { estilo: 'calido', titular: '', color: '' },
  };
}

export function productoVacio(i = 0) {
  return {
    id: `producto-${i + 1}`,
    nombre: '',
    descripcion: '',
    emoji: '',
    unidad: 'pieza',
    ingredientes: [{ nombre: '', costo: null }],
    rendimiento: null,
    empaque: null,
    otrosCostos: null,
    precioManual: null,
    foto: '',
    destacado: '',
    precioAntes: null, // solo en oferta
    opciones: [],
  };
}

// precioExtra puede ser negativo (un relleno más barato), pero el precio final siempre queda en $1 o más.
function opcionesDe(v, precio = null) {
  return lista(v, MAX_OPCIONES, (o) => {
    const n = texto(o?.nombre, MAX_NOMBRE_PRODUCTO);
    const extra = numero(o?.precioExtra, { min: -5000, max: 5000 }) ?? 0;
    return n ? { nombre: n, precioExtra: precio !== null && precio + extra < 1 ? 0 : extra } : null;
  });
}

function soloEmoji(v) {
  const t = typeof v === 'string' ? v.trim() : '';
  if (!t) return '';
  const m = t.match(/\p{Extended_Pictographic}(️|‍\p{Extended_Pictographic})*/u);
  return m ? m[0] : '';
}

const camposVenta = (h) => ({ abre: h.abre, cierra: h.cierra, desde: h.desde, hasta: h.hasta, diasAntes: h.diasAntes, horaPedidos: h.horaPedidos, cierranAntes: h.cierranAntes, horaCierre: h.horaCierre, zonaHoraria: h.zonaHoraria, pedidosAbren: h.pedidosAbren, pedidosCierran: h.pedidosCierran, repite: h.repite, domAbre: h.domAbre, domCierra: h.domCierra });

/** Devuelve { registro, errores } — errores describe lo que se descartó o corrigió. */
export function normalizarRegistro(raw) {
  const errores = [];
  const base = registroVacio();
  const r = raw && typeof raw === 'object' ? raw : {};

  base.negocio.nombre = texto(r.negocio?.nombre, 50);
  base.negocio.lema = texto(r.negocio?.lema, 80);
  base.negocio.zona = texto(r.negocio?.zona, 60);
  base.negocio.logo = foto(r.negocio?.logo);

  const h = r.horario || {};
  base.horario.tipo = h.tipo === 'temporada' ? 'temporada' : 'semanal';
  const dias = Array.isArray(h.dias) ? h.dias.map(normalizarDia).filter(Boolean) : [];
  base.horario.dias = DIAS.filter((d) => dias.includes(d));
  base.horario.horas = texto(h.horas, 60);
  base.horario.fecha = texto(h.fecha, 60);
  base.horario.apartarHasta = texto(h.apartarHasta, 60);
  base.horario = completarHorario({ ...base.horario, ...camposVenta(h) });

  const e = r.entrega || {};
  base.entrega.recoger = e.recoger !== false;
  base.entrega.domicilio = e.domicilio === true;
  base.entrega.costoEnvio = numero(e.costoEnvio, { max: 1000 });
  base.entrega.notaEntrega = texto(e.notaEntrega, 100);
  if (!base.entrega.recoger && !base.entrega.domicilio) base.entrega.recoger = true;

  const p = r.pedido || {};
  base.pedido.canal = CANALES.includes(p.canal) ? p.canal : 'whatsapp';
  base.pedido.contacto = texto(p.contacto, 60);
  base.pedido.anticipacion = texto(p.anticipacion, 80);
  const pagos = Array.isArray(p.pagos) ? p.pagos.filter((x) => PAGOS_LEIBLES.includes(x)) : [];
  base.pedido.pagos = pagos.length ? [...new Set(pagos)] : ['efectivo'];
  base.pedido.efectivo = EFECTIVO.includes(p.efectivo) ? p.efectivo : '';
  // Datos de cobro: PRIVADOS. Nunca van al menú público, al cartel ni al modelo de lenguaje.
  const tr = p.transferencia || {};
  const clabe = soloDigitos(tr.clabe);
  base.pedido.transferencia = { clabe, banco: texto(tr.banco, 40) || bancoDeClabe(clabe), titular: texto(tr.titular, 80) };

  const prods = Array.isArray(r.productos) ? r.productos : [];
  if (prods.length > MAX_PRODUCTOS) errores.push(`Solo se aceptan ${MAX_PRODUCTOS} productos; se ignoraron los demás.`);
  const ids = new Set();
  base.productos = prods.slice(0, MAX_PRODUCTOS).map((x, i) => {
    let id = slug(x?.id || x?.nombre, i);
    while (ids.has(id)) id = `${id}-${i + 1}`;
    ids.add(id);
    const ings = Array.isArray(x?.ingredientes) ? x.ingredientes : [];
    if (ings.length > MAX_INGREDIENTES) errores.push(`"${x?.nombre}": máximo ${MAX_INGREDIENTES} ingredientes.`);
    return {
      id,
      nombre: texto(x?.nombre, MAX_NOMBRE_PRODUCTO),
      descripcion: texto(x?.descripcion, 120),
      emoji: soloEmoji(x?.emoji),
      unidad: texto(x?.unidad, 20) || 'pieza',
      ingredientes: ings
        .slice(0, MAX_INGREDIENTES)
        .map((g) => ({ nombre: texto(g?.nombre, 40), costo: numero(g?.costo, { max: 50000 }) }))
        .filter((g) => g.nombre || g.costo !== null),
      rendimiento: numero(x?.rendimiento, { min: 0.01, max: 5000 }),
      empaque: numero(x?.empaque, { max: 1000 }),
      otrosCostos: numero(x?.otrosCostos, { max: 20000 }),
      precioManual: numero(x?.precioManual, { min: 1, max: 20000 }),
      foto: foto(x?.foto),
      destacado: destacado(x?.destacado),
      precioAntes: numero(x?.precioAntes, { min: 1, max: 20000 }),
      opciones: opcionesDe(x?.opciones),
    };
  });
  base.productos.forEach((x, i) => {
    if (!x.nombre) errores.push(`El producto ${i + 1} no tiene nombre.`);
  });

  const m = r.meta || {};
  base.meta.modo = m.modo === 'recargo' ? 'recargo' : 'margen';
  const pct = numero(m.porcentaje, { min: 0, max: 1000 });
  base.meta.porcentaje = pct ?? 40;

  const t = r.textos || {};
  base.textos.anuncio = texto(t.anuncio, 280);
  base.textos.cierre = texto(t.cierre, 120);
  base.textos.faq = (Array.isArray(t.faq) ? t.faq : [])
    .slice(0, 5)
    .map((q) => ({ p: texto(q?.p, 90), r: texto(q?.r, 200) }))
    .filter((q) => q.p && q.r);

  const c = r.cartel || {};
  base.cartel.estilo = ESTILOS_CARTEL.includes(c.estilo) ? c.estilo : 'calido';
  base.cartel.titular = texto(c.titular, 40);
  base.cartel.color = color(c.color);

  return { registro: base, errores };
}

/** Qué falta para poder publicar (no lo que falta para costear: eso lo dice costos.js). */
export function faltantesPublicacion(reg) {
  const f = [];
  if (!reg.negocio.nombre) f.push({ campo: 'negocio.nombre', motivo: 'Nombre del negocio' });
  if (!reg.productos.length) f.push({ campo: 'productos', motivo: 'Al menos un producto' });
  if (reg.horario.tipo === 'semanal' && !reg.horario.dias.length)
    f.push({ campo: 'horario.dias', motivo: 'Qué días vendes' });
  if (reg.horario.tipo === 'temporada' && !reg.horario.desde)
    f.push({ campo: 'horario.fecha', motivo: 'Para qué fecha vendes' });
  if (!reg.horario.abre || !reg.horario.cierra) f.push({ campo: 'horario.horas', motivo: 'Horario de entrega o recogida' });
  if (!contactoValido(reg.pedido)) f.push({ campo: 'pedido.contacto', motivo: 'Cómo te contactan para pedir' });
  return f;
}

/** Sin esto, el cliente arma su pedido y no tiene a quién mandarlo. */
export function contactoValido(pedido) {
  const c = texto(pedido?.contacto, 60);
  return ['whatsapp', 'telefono'].includes(pedido?.canal) ? Boolean(numeroWhatsApp(c)) : Boolean(c);
}

/** ¿Puede darle al cliente los datos para transferir? */
export function transferenciaLista(pedido) {
  const t = pedido?.transferencia;
  return Boolean(pedido?.pagos?.includes('transferencia') && clabeValida(t?.clabe) && t?.titular);
}

/**
 * Lo que IMPIDE publicar, en palabras de ella. Lo usan la pantalla y el servidor, así nunca se contradicen.
 * `campo` dice dónde se arregla.
 */
export function bloqueosPublicar(reg, { ejemplo = false } = {}) {
  const b = [];
  if (!reg.negocio.nombre?.trim()) b.push({ campo: 'negocio.nombre', texto: 'Ponle nombre a tu negocio' });
  if (!reg.productos.length) b.push({ campo: 'productos', texto: 'Agrega al menos un producto' });
  if (!ejemplo && !contactoValido(reg.pedido)) {
    const porTelefono = ['whatsapp', 'telefono'].includes(reg.pedido.canal);
    b.push({ campo: 'pedido.contacto', texto: porTelefono ? 'Pon tu número completo (10 dígitos) para que te lleguen los pedidos' : 'Pon dónde te escriben para pedir' });
  }
  if (!ejemplo) {
    // Sin días y horas no se sabe para cuándo es un pedido, y con la CLABE incompleta nadie puede pagar.
    const h = completarHorario(reg.horario);
    if (h.tipo === 'temporada' && !h.desde) b.push({ campo: 'horario.desde', texto: 'Elige qué día vendes' });
    else if (h.tipo === 'temporada' && !h.repite && (h.hasta || h.desde) < ahoraEn(h.zonaHoraria).slice(0, 10)) b.push({ campo: 'horario.desde', texto: 'La fecha de tu venta ya pasó. Pon la siguiente' });
    const mal = errorTanda(h);
    if (mal) b.push(mal);
    if (h.tipo !== 'temporada' && !h.dias?.length) b.push({ campo: 'horario.dias', texto: 'Elige qué días vendes' });
    if (!h.abre || !h.cierra) b.push({ campo: h.abre ? 'horario.cierra' : 'horario.abre', texto: 'Pon de qué hora a qué hora vendes' });
    if (reg.pedido.pagos?.includes('transferencia')) {
      const t = reg.pedido.transferencia || {};
      const n = soloDigitos(t.clabe).length;
      if (!clabeValida(t.clabe)) b.push({ campo: 'pedido.transferencia.clabe', texto: !n ? 'Pon tu CLABE para que te transfieran' : n < 18 ? `A tu CLABE le faltan números: lleva ${n} de 18` : 'Revisa tu CLABE: algún número no coincide' });
      else if (!t.titular?.trim()) b.push({ campo: 'pedido.transferencia.titular', texto: 'Pon a nombre de quién está tu cuenta' });
    }
  }
  reg.productos.forEach((p, i) => {
    if (!p.nombre?.trim()) b.push({ campo: `productos.${i}.nombre`, texto: `Ponle nombre al producto ${i + 1}` });
    else if (!analizarProducto(p, reg.meta).precioVenta) b.push({ campo: `productos.${i}.precioManual`, texto: `Falta el precio de «${p.nombre}»` });
  });
  return b;
}

/** El menú guardado, con las fechas de la tanda que toca hoy. */
export const menuAlDia = (menu) => (menu?.horario?.repite ? { ...menu, horario: tandaVigente(menu.horario, ahoraEn(menu.horario.zonaHoraria)), cuando: textoHorario(menu.horario) } : menu);

/** Texto legible de días y horario, igual para menú, cartel y anuncio. */
export const textoCuando = (reg) => textoHorario(reg.horario);

/** Si se repite, dice las fechas de la tanda que toca: por eso el servidor lo vuelve a escribir al abrir el menú. */
export function textoHorario(h0, ahora = ahoraEn(h0.zonaHoraria)) {
  const h = tandaVigente(h0, ahora);
  if (porTanda(h)) {
    const ini = fechaCorta(h.pedidosAbren.slice(0, 10));
    const fin = fechaCorta(h.pedidosCierran.slice(0, 10));
    const pide = ini === fin ? `Pide el ${fin}` : `Pide del ${ini.slice(-6) === fin.slice(-6) ? Number(h.pedidosAbren.slice(8, 10)) : ini} al ${fin}`;
    const dia = fechaTexto(h);
    return [pide, `Entrega ${/^\d+( de [a-z]+)? al /.test(dia) ? 'del ' : /^\d/.test(dia) ? 'el ' : ''}${dia}`, horasTexto(h), CADA[h.repite]].filter(Boolean).join(' · ');
  }
  if (h.tipo === 'temporada') {
    const fecha = fechaTexto(h);
    const partes = [fecha && `${/^\d+ al /.test(fecha) ? 'Del' : 'Para el'} ${fecha}`, horasTexto(h), apartarTexto(h) && `Aparta antes del ${apartarTexto(h)}`];
    return partes.filter(Boolean).join(' · ');
  }
  const d = h.dias;
  let dias = '';
  if (d.length === 7) dias = 'Todos los días';
  else if (d.length === 1) dias = cap(d[0]);
  else if (d.length > 1) dias = cap(d.slice(0, -1).join(', ')) + ' y ' + d[d.length - 1];
  // Si deja de recibir antes de la venta, el cliente tiene que saberlo.
  const c = h.horaCierre;
  const n = h.cierranAntes;
  const pide = !c ? '' : n > 0 ? `Pide hasta ${n} día${n > 1 ? 's' : ''} antes${c === '23:59' ? '' : `, ${hora12(c)}`}` : `Pide antes de la${/^(01|13):/.test(c) ? '' : 's'} ${hora12(c)}`;
  return [dias, horasTexto(h), pide].filter(Boolean).join(' · ');
}

export function textoEntrega(reg) {
  const e = reg.entrega;
  const partes = [];
  if (e.recoger) partes.push('Pasa a recoger');
  if (e.domicilio) partes.push(esNumero(e.costoEnvio) && e.costoEnvio > 0 ? `Envío a domicilio (+$${e.costoEnvio})` : 'Envío a domicilio');
  return partes.join(' · ');
}

export const NOMBRE_CANAL = {
  whatsapp: 'WhatsApp',
  instagram: 'Instagram',
  facebook: 'Facebook',
  telefono: 'Teléfono',
  otro: 'Mensaje',
};

function cap(s) {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

/** Foto y destacado, solo si los tiene. El precio de antes se muestra nada más si de verdad bajó. */
function extras(p, precio) {
  const antes = destacado(p?.destacado) === 'oferta' ? numero(p.precioAntes, { max: 50000 }) : null;
  return { ...(foto(p?.foto) ? { foto: p.foto } : {}), ...(destacado(p?.destacado) ? { destacado: p.destacado } : {}), ...(antes > precio ? { precioAntes: antes } : {}) };
}
/** Logo y color del negocio, ya ajustado para que se lea. */
function marca(logo, c) {
  const a = legible(color(c));
  return { ...(foto(logo) ? { logo } : {}), ...(a ? { color: a, colorSuave: mezclar(a, '#ffffff', 0.86) } : {}) };
}

/**
 * Menú PÚBLICO: solo lo que el cliente debe ver. Sin costos, sin ingredientes con precio,
 * sin margen, sin domicilio. Productos sin precio de venta no se publican.
 */
export function menuPublico(reg) {
  const productos = [];
  const omitidos = [];
  for (const p of reg.productos) {
    const a = analizarProducto(p, reg.meta);
    if (!a.precioVenta) {
      omitidos.push(p.nombre || p.id);
      continue;
    }
    productos.push({
      id: p.id,
      nombre: p.nombre,
      descripcion: p.descripcion,
      emoji: p.emoji,
      unidad: p.unidad,
      precio: a.precioVenta,
      categoria: '',
      disponible: true,
      opciones: opcionesDe(p.opciones, a.precioVenta),
      ...extras(p, a.precioVenta),
    });
  }
  productos.sort((a, b) => Boolean(b.destacado) - Boolean(a.destacado)); // lo destacado va primero
  return {
    menu: {
      formato: FORMATO_MENU,
      v: 2,
      moneda: 'MXN',
      nombre: reg.negocio.nombre,
      lema: reg.negocio.lema,
      zona: reg.negocio.zona,
      cuando: textoCuando(reg),
      tipo: reg.horario.tipo,
      horario: completarHorario(reg.horario),
      entrega: textoEntrega(reg),
      recoger: reg.entrega.recoger,
      domicilio: reg.entrega.domicilio,
      costoEnvio: reg.entrega.costoEnvio,
      notaEntrega: reg.entrega.notaEntrega,
      canal: reg.pedido.canal,
      contacto: reg.pedido.contacto,
      // Por tanda, las fechas las dice el periodo: un «Aparta antes del 12 de septiembre» viejo lo contradice.
      anticipacion: porTanda(reg.horario) && /\d+ de (ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic)/i.test(reg.pedido.anticipacion) ? '' : reg.pedido.anticipacion,
      pagos: reg.pedido.pagos,
      efectivo: reg.pedido.pagos.includes('efectivo') ? reg.pedido.efectivo || '' : '',
      productos,
      faq: reg.textos.faq,
      estilo: reg.cartel.estilo,
      ...marca(reg.negocio.logo, reg.cartel.color),
    },
    omitidos,
  };
}

// --- Formato JSON del menú público ---
// Es el "contrato" que leerá cualquier otra herramienta (por ejemplo, un asistente que atienda
// pedidos por WhatsApp). Está documentado en docs/menu-json.md. Reglas:
//  - Solo campos públicos: nunca costos, ingredientes con precio, margen ni domicilio.
//  - Campos flexibles (categoria, opciones) para negocios distintos: pozole por litro, tamales
//    por pieza, aguas por vaso, hamburguesas con extras…
//  - sanitizarMenu() reconstruye el objeto campo por campo: lo que no está en la lista se descarta.

export const FORMATO_MENU = 'abre-tu-cocina/menu';
export const MAX_PRODUCTOS_MENU = 30;

function lista(v, max, fn) {
  return (Array.isArray(v) ? v : []).slice(0, max).map(fn).filter(Boolean);
}

/** Los mismos campos de venta, ya validados. */
function camposPublicos(h) {
  return camposVenta(completarHorario(h));
}

export function sanitizarMenu(raw) {
  const m = raw && typeof raw === 'object' ? raw : {};
  const productos = lista(m.productos, MAX_PRODUCTOS_MENU, (p, i) => {
    const precio = numero(p?.precio, { min: 0.5, max: 50000 });
    const nombre = texto(p?.nombre, 60);
    if (!nombre || precio === null) return null;
    return {
      id: slug(p?.id || nombre, i),
      nombre,
      descripcion: texto(p?.descripcion, 160),
      emoji: soloEmoji(p?.emoji),
      unidad: texto(p?.unidad, 20) || 'pieza',
      precio,
      categoria: texto(p?.categoria, 40),
      disponible: p?.disponible !== false,
      opciones: opcionesDe(p?.opciones, precio),
      ...extras(p, precio),
    };
  });
  const h = m.horario || {};
  return {
    formato: FORMATO_MENU,
    v: 2,
    moneda: 'MXN',
    nombre: texto(m.nombre, 50),
    lema: texto(m.lema, 80),
    zona: texto(m.zona, 60),
    cuando: texto(m.cuando, 160),
    tipo: m.tipo === 'temporada' ? 'temporada' : 'semanal',
    horario: {
      tipo: h.tipo === 'temporada' ? 'temporada' : 'semanal',
      dias: lista(h.dias, 7, normalizarDia),
      horas: texto(h.horas, 60),
      fecha: texto(h.fecha, 60),
      apartarHasta: texto(h.apartarHasta, 60),
      ...camposPublicos(h),
    },
    entrega: texto(m.entrega, 120),
    recoger: m.recoger !== false,
    domicilio: m.domicilio === true,
    costoEnvio: numero(m.costoEnvio, { max: 1000 }),
    notaEntrega: texto(m.notaEntrega, 100),
    canal: CANALES.includes(m.canal) ? m.canal : 'whatsapp',
    contacto: texto(m.contacto, 60),
    anticipacion: texto(m.anticipacion, 80),
    pagos: lista(m.pagos, 3, (x) => (PAGOS_LEIBLES.includes(x) ? x : null)),
    efectivo: EFECTIVO.includes(m.efectivo) ? m.efectivo : '',
    productos,
    faq: lista(m.faq, 5, (q) => (q?.p && q?.r ? { p: texto(q.p, 90), r: texto(q.r, 200) } : null)),
    estilo: ESTILOS_CARTEL.includes(m.estilo) ? m.estilo : 'calido',
    ...marca(m.logo, m.color),
  };
}

export function slugNegocio(nombre) {
  return slug(nombre, 0).slice(0, 40) || 'mi-cocina';
}

// --- Enlace autocontenido: el menú público viaja en el #hash (abre en incógnito, sin servidor) ---

export function codificar(obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodificar(s) {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '==='.slice((b64.length + 3) % 4));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes));
}

/** Número para wa.me solo si parece teléfono (10+ dígitos). */
export function numeroWhatsApp(contacto) {
  const d = String(contacto || '').replace(/\D/g, '');
  if (d.length < 10 || d.length > 15) return null;
  return d.length === 10 ? `52${d}` : d;
}

/** Especificación del cartel: SIEMPRE derivada del menú público (mismos precios y horarios). */
export function specCartel(menu, cartel = {}) {
  return {
    tamano: 1080,
    estilo: ESTILOS_CARTEL.includes(cartel.estilo) ? cartel.estilo : 'calido',
    titular: cartel.titular || 'Hecho en casa',
    nombre: menu.nombre,
    lema: menu.lema,
    zona: menu.zona,
    // En el cartel caben 3; los demás se anuncian como «y N más».
    lineas: menu.productos.slice(0, 3).map((p) => ({ emoji: p.emoji, nombre: p.nombre, precio: p.precio, unidad: p.unidad, foto: p.foto, destacado: p.destacado, precioAntes: p.precioAntes })),
    logo: menu.logo,
    color: menu.color,
    colorSuave: menu.colorSuave,
    mas: Math.max(0, menu.productos.length - 3),
    cuando: menu.cuando,
    entrega: menu.entrega,
    contacto: menu.contacto,
    canal: menu.canal,
  };
}

function precioTexto(n) {
  return '$' + (Number.isInteger(n) ? n : n.toFixed(2));
}

/** Texto listo para pegar en WhatsApp / Instagram, con los mismos precios del menú. */
export function textoCompartir(menu, textos = {}, enlace = '') {
  const l = [];
  l.push(`*${menu.nombre}*${menu.lema ? ' — ' + menu.lema : ''}`);
  if (textos.anuncio) l.push(textos.anuncio);
  l.push('');
  for (const p of menu.productos) l.push(`${p.emoji || '•'} ${p.nombre} — ${precioTexto(p.precio)}${p.unidad && p.unidad !== 'pieza' ? ' el ' + p.unidad : ''}${p.opciones?.length ? ` (${p.opciones.map((o) => o.nombre + (o.precioExtra ? ' $' + (p.precio + o.precioExtra) : '')).join(', ')})` : ''}${p.destacado ? ` ${DESTACADOS[p.destacado].join(' ')}${p.precioAntes ? `, antes ${precioTexto(p.precioAntes)}` : ''}` : ''}`);
  l.push('');
  if (menu.cuando) l.push(`🗓️ ${menu.cuando}`);
  if (menu.entrega) l.push(`🛍️ ${menu.entrega}`);
  if (menu.contacto) l.push(`📲 Pide por ${NOMBRE_CANAL[menu.canal] || 'mensaje'}: ${menu.contacto}`);
  if (menu.pagos?.length) l.push(`💵 Pago: ${menu.pagos.join(' o ')}`);
  if (textos.cierre) l.push('', textos.cierre);
  if (enlace) l.push('', `Menú y pedidos: ${enlace}`);
  return l.join('\n');
}
