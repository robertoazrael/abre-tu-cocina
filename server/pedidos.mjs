// Los pedidos de cada cocina. El cliente pide desde /m/<nombre> y el pedido se guarda aquí; su dueña
// lo ve en «Mis pedidos». WhatsApp es un aviso extra: si falla, el pedido no se pierde.
//
// Cómo avanza un pedido:
//   nuevo       llegó; ella dice si puede
//   por_pagar   sí puede y es con transferencia: el cliente ya ve la CLABE y manda su comprobante
//   confirmado  es en efectivo, o ella ya vio el dinero en su banco
//   listo → entregado · cancelado (con su motivo)
// Con `automatico`, los pedidos que llegan con la venta abierta se saltan el «nuevo».
// La CLABE solo se entrega dentro de un pedido que ella ya aceptó.
//
// Un «puesto» por cocina: { v, folio, pausado, automatico, espera, quedan, pedidos, cortes, avisos }
//   v        sube con cada cambio: la pantalla pregunta seguido y solo se vuelve a pintar si cambió
//   quedan   { 'Gordita · Queso': 3 }  0 = se acabó; si no está, no hay límite
//   pedidos  los que siguen en la lista. Al cerrar el día, los entregados pasan a `cortes`
//   cortes   resumen de cada día cerrado, SIN teléfono, dirección ni notas de los clientes
//   avisos   celulares que reciben la notificación de pedido nuevo
//
// Los precios y el total SIEMPRE se calculan aquí con el menú vigente, nunca con lo que manda el cliente.

import { leer, leerConMarca, reemplazar, guardar, borrar } from './almacen.mjs';
import { transferenciaLista } from '../public/lib/esquema.js';
import { diasParaPedir, ahoraEn, esFecha, momento } from '../public/lib/ventas.js';
import { normalizarWhatsApp } from './prospectos.mjs';
import { avisar, destinoValido } from './avisos.mjs';

const RE_SLUG = /^[a-z0-9-]{1,60}$/;
const RE_ID = /^[a-f0-9-]{20,40}$/i;
export const ESTADOS = ['nuevo', 'por_pagar', 'confirmado', 'listo', 'entregado', 'cancelado'];
const ESPERAS = [15, 30, 60, 180, 1440]; // en cuántos minutos dice que contesta
const MAX_IMAGEN = 900_000; // caracteres en base64; la foto ya viene reducida del celular
const MAX_PEDIDOS = 400;
const MAX_CORTES = 90;
const MAX_AVISOS = 5;

const falla = (mensaje, status = 400) => Object.assign(new Error(mensaje), { status });
const texto = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');
const centavos = (n) => Math.round(n * 100) / 100;
const vacio = () => ({ v: 0, folio: 0, pausado: false, automatico: false, espera: 30, quedan: {}, pedidos: [], cortes: [], avisos: [] });

/** Cambia el puesto sin pisar otro pedido que llegue en el mismo instante. `fn` modifica la copia; si devuelve false, no se guarda. */
async function tocar(cocina, fn) {
  for (let i = 0; i < 12; i++) {
    const { valor, marca } = await leerConMarca('puestos', cocina);
    const p = { ...vacio(), ...structuredClone(valor || {}) };
    if (fn(p) === false) return p;
    p.v++;
    if (await reemplazar('puestos', cocina, p, marca)) return p;
    await new Promise((r) => setTimeout(r, Math.random() * 40 * (i + 1)));
  }
  throw falla('Hay muchos pedidos al mismo tiempo. Intenta otra vez.', 429);
}

const ficha = async (slug) => (RE_SLUG.test(slug || '') ? await leer('menus', slug) : null);

/** ¿A esta cocina le llegan los pedidos? Los ejemplos y los menús viejos sin cuenta no tienen panel. */
export const recibePedidos = (f) => Boolean(f?.cocina && !f.ejemplo);

/** Nombre y precio vigentes de lo que pidió. */
function lineasDe(menu, items) {
  const cuantos = new Map();
  for (const it of (Array.isArray(items) ? items : []).slice(0, 80)) {
    const cant = Number(it?.cant);
    if (!Number.isInteger(cant) || cant < 1 || cant > 99) throw falla('Revisa las cantidades de tu pedido.');
    const p = menu.productos.find((x) => x.id === it.id);
    const op = p?.opciones?.length ? p.opciones.find((o) => o.nombre === it.opcion) : null;
    if (!p || (p.opciones?.length && !op)) throw falla('El menú cambió. Vuelve a abrirlo para ver lo que hay hoy.', 409);
    const nombre = op ? `${p.nombre} · ${op.nombre}` : p.nombre;
    const antes = cuantos.get(nombre);
    cuantos.set(nombre, { nombre, precio: centavos(p.precio + (op?.precioExtra || 0)), cant: cant + (antes?.cant || 0) });
  }
  if (!cuantos.size) throw falla('Elige al menos un producto.');
  return [...cuantos.values()].map((l) => ({ ...l, sub: centavos(l.cant * l.precio) }));
}

/** Día y hora de entrega, contra los días que la cocina tiene abiertos en este momento. */
function cuandoDe(menu, e, modo, { aMano = false } = {}) {
  const libre = texto(e.hora, 40);
  if (aMano) return { dia: esFecha(e.dia) ? e.dia : '', hora: libre, abre: '' };
  const { dias, siguiente, entrega } = diasParaPedir(menu.horario, ahoraEn(menu.horario.zonaHoraria));
  if (!dias.length) throw falla(siguiente ? `Los pedidos abren el ${momento(siguiente.abre)}.` : entrega ? 'Ya cerraron los pedidos.' : 'Esta venta ya terminó.', 409);
  const d = dias.find((x) => x.dia === (e.dia || dias[0].dia));
  if (!d) throw falla('Ese día ya no se puede pedir. Elige otro.', 409);
  const horas = (modo === 'domicilio' && d.horasDomicilio) || d.horas;
  if (horas.length && !horas.includes(e.hora)) throw falla(e.hora ? 'Esa hora ya no está disponible. Elige otra.' : 'Elige a qué hora.', e.hora ? 409 : 400);
  return { dia: d.dia, hora: libre, abre: d.abierto ? '' : d.abre };
}

function armar(menu, e, { aMano = false } = {}) {
  const items = lineasDe(menu, e.items);
  const nombre = texto(e.nombre, 50);
  if (!nombre) throw falla(aMano ? 'Escribe el nombre del cliente.' : 'Escribe tu nombre.');
  const tel = normalizarWhatsApp(e.tel);
  if (!tel && (!aMano || e.tel)) throw falla('Revisa el WhatsApp: son 10 dígitos.');
  const modo = e.modo === 'domicilio' && menu.domicilio ? 'domicilio' : menu.recoger === false && menu.domicilio ? 'domicilio' : 'recoger';
  const dir = modo === 'domicilio' ? texto(e.dir, 120) : '';
  if (modo === 'domicilio' && !dir && !aMano) throw falla('Escribe a dónde te lo llevan.');
  const envio = modo === 'domicilio' ? menu.costoEnvio || 0 : 0;
  const pagos = menu.pagos.length ? menu.pagos : ['efectivo'];
  const pago = pagos.includes(e.pago) ? e.pago : pagos[0];
  return {
    nombre, tel, modo, dir, pago, items, envio,
    ...cuandoDe(menu, e, modo, { aMano }),
    billete: pago === 'efectivo' ? texto(String(e.billete ?? ''), 12) : '',
    notas: texto(e.notas, 200),
    total: centavos(items.reduce((s, l) => s + l.sub, 0) + envio),
  };
}

function meter(p, id, datos, origen) {
  if (p.pedidos.length >= MAX_PEDIDOS) throw falla('Esta cocina ya no puede recibir más pedidos por ahora.', 409);
  for (const l of datos.items) {
    const q = p.quedan[l.nombre];
    if (q === undefined) continue;
    if (q < l.cant) throw falla(q ? `De «${l.nombre}» solo quedan ${q}.` : `Se acabó «${l.nombre}».`, 409);
    p.quedan[l.nombre] = q - l.cant;
  }
  const ahora = new Date().toISOString();
  const pedido = { id, folio: ++p.folio, creado: ahora, cambio: ahora, estado: origen === 'cliente' ? 'nuevo' : 'confirmado', pagado: false, origen, ...datos };
  p.pedidos.push(pedido);
  return pedido;
}

// Lo que ve el cliente de su propio pedido (el id es secreto y lo hizo su celular). Sin teléfono ni dirección.
const paraCliente = ({ id, folio, estado, pagado, nombre, modo, dia, hora, abre, pago, billete, notas, items, envio, total, motivo, comprobante, pagoRechazado, aviso }) => ({ id, folio, estado, pagado, nombre, modo, dia, hora, abre, pago, billete, notas, items, envio, total, motivo: motivo || '', comprobante: Boolean(comprobante), pagoRechazado: Boolean(pagoRechazado), aviso: Boolean(aviso) });
const debeTransferir = (p) => p.pago === 'transferencia' && !p.pagado && ['por_pagar', 'confirmado', 'listo', 'entregado'].includes(p.estado);

/** Con los datos para transferir, solo si ella ya aceptó el pedido. */
async function conDatos(cocina, pedido) {
  const r = paraCliente(pedido);
  if (!debeTransferir(pedido)) return r;
  const ped = (await leer('cocinas', cocina))?.registro.pedido;
  return { ...r, datosPago: transferenciaLista(ped) ? ped.transferencia : null };
}

/** Pedido desde el menú público. Repetir el mismo `id` (se fue la señal y volvió a tocar) no lo duplica. */
export async function recibirPedido(slug, e, sitio) {
  const f = await ficha(slug);
  if (!recibePedidos(f)) throw falla('Esta cocina recibe pedidos por mensaje.', 404);
  if (!RE_ID.test(e?.id || '')) throw falla('No se pudo leer tu pedido. Vuelve a abrir el menú.');
  let pedido;
  let repetido = false;
  const p = await tocar(f.cocina, (p) => {
    pedido = p.pedidos.find((x) => x.id === e.id);
    if ((repetido = Boolean(pedido))) return false;
    if (p.pausado) throw falla('La cocina no está recibiendo pedidos en este momento.', 409);
    const datos = armar(f.menu, e);
    if (typeof e.total === 'number' && Math.abs(e.total - datos.total) > 0.009) throw falla(`Los precios cambiaron: ahora tu pedido es de $${datos.total}. Vuelve a abrir el menú para revisarlo.`, 409);
    pedido = meter(p, e.id, datos, 'cliente');
    if (p.automatico && !pedido.abre) pedido.estado = pedido.pago === 'transferencia' ? 'por_pagar' : 'confirmado';
  });
  if (!repetido) await avisarCelulares(f.cocina, p.avisos, sitio);
  return conDatos(f.cocina, pedido);
}

/** El cliente dice que ya transfirió: foto del comprobante, mensaje o las dos cosas. */
export async function recibirComprobante(slug, id, e, sitio) {
  const f = await ficha(slug);
  if (!recibePedidos(f)) throw falla('No encontramos ese pedido.', 404);
  const mensaje = texto(e?.mensaje, 300);
  const imagen = typeof e?.imagen === 'string' ? e.imagen : '';
  if (!imagen && !mensaje) throw falla('Agrega la foto de tu comprobante o escribe un mensaje.');
  // Solo JPEG (el celular la convierte): así nunca se guarda ni se sirve otra clase de archivo.
  if (imagen && (imagen.length > MAX_IMAGEN || !/^\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(imagen))) throw falla('Esa foto no se pudo leer. Prueba con una captura de pantalla.');
  const puede = (x) => {
    if (!x) throw falla('No encontramos ese pedido.', 404);
    if (!debeTransferir(x)) throw falla(x.pagado ? 'Este pedido ya está pagado.' : 'Espera a que la cocina acepte tu pedido.', 409);
  };
  puede((await leer('puestos', f.cocina))?.pedidos.find((x) => x.id === id));
  if (imagen) await guardar('comprobantes', id, { cocina: f.cocina, imagen });
  let pedido;
  const p = await tocar(f.cocina, (p) => {
    pedido = p.pedidos.find((x) => x.id === id);
    puede(pedido);
    Object.assign(pedido, { comprobante: { cuando: new Date().toISOString(), imagen: Boolean(imagen), mensaje }, pagoRechazado: false });
  });
  await avisarCelulares(f.cocina, p.avisos, sitio);
  return conDatos(f.cocina, pedido);
}

/** El cliente quiere que su celular le avise cuando la cocina conteste. */
export async function avisarmeDe(slug, id, destino) {
  const f = await ficha(slug);
  if (!destinoValido(destino)) throw falla('Este navegador no permite avisos.');
  let pedido;
  if (recibePedidos(f)) await tocar(f.cocina, (p) => ((pedido = p.pedidos.find((x) => x.id === id)) ? void (pedido.aviso = destino) : false));
  if (!pedido) throw falla('No encontramos ese pedido.', 404);
  return conDatos(f.cocina, pedido);
}

// El pedido ya está guardado: si el aviso falla, no se le cuenta al cliente como error.
async function avisarCelulares(cocina, avisos, sitio) {
  if (!avisos.length) return;
  try {
    const muertos = await avisar(avisos, sitio);
    if (muertos.length) await tocar(cocina, (p) => void (p.avisos = p.avisos.filter((x) => !muertos.includes(x))));
  } catch (err) {
    console.error('[avisos]', err.message);
  }
}

export async function verPedido(slug, id) {
  const f = await ficha(slug);
  const p = recibePedidos(f) ? await leer('puestos', f.cocina) : null;
  const pedido = p?.pedidos.find((x) => x.id === id);
  if (pedido) return conDatos(f.cocina, pedido);
  return p?.cortes.some((c) => c.lista.some((x) => x.id === id)) ? { id, estado: 'entregado', cerrado: true } : null;
}

/** Lo que el menú necesita saber al abrirse: si hay pausa, qué se acabó y para qué días y horas se puede pedir. */
export async function estadoPuesto(slug) {
  const f = await ficha(slug);
  if (!recibePedidos(f)) return null;
  const p = await leer('puestos', f.cocina);
  return { pausado: Boolean(p?.pausado), espera: p?.espera || 30, quedan: p?.quedan || {}, ...diasParaPedir(f.menu.horario, ahoraEn(f.menu.horario.zonaHoraria)) };
}

// ---------- Panel de la dueña ----------

const paraElla = ({ avisos, pedidos, ...p }) => ({ ...p, hayAvisos: avisos.length > 0, pedidos: pedidos.map(({ aviso, ...x }) => ({ ...x, leAvisamos: Boolean(aviso) })) });
// Lo que espera una respuesta de ella: un pedido nuevo o un comprobante por revisar.
const porAtender = (x) => x.estado === 'nuevo' || Boolean(x.comprobante && !x.pagado && x.estado !== 'cancelado');

async function suya(s, id) {
  const c = RE_ID.test(id || '') ? await leer('cocinas', id) : null;
  if (c?.dueno !== s.clave) throw falla('No encontramos esa cocina en tu cuenta.', 404);
  return c;
}

/** Cuántos pedidos por atender tiene en cada una de sus cocinas. */
export async function pendientesPorCocina(s) {
  return Promise.all(
    (s.prospecto.cocinasIds || []).map(async (id) => {
      const p = await leer('puestos', id);
      return { id, nuevos: p?.pedidos.filter(porAtender).length || 0, activos: p?.pedidos.filter((x) => !['entregado', 'cancelado'].includes(x.estado)).length || 0 };
    }),
  );
}

/** Foto del comprobante, solo para la dueña de ese pedido. */
export async function verComprobante(s, cocina, id) {
  await suya(s, cocina);
  const c = RE_ID.test(id || '') ? await leer('comprobantes', id) : null;
  return c?.cocina === cocina ? Buffer.from(c.imagen, 'base64') : null;
}

export async function verPuesto(s, cocina, v = -1) {
  await suya(s, cocina);
  const p = { ...vacio(), ...(await leer('puestos', cocina)) };
  return p.v === v ? { igual: true, v } : paraElla(p);
}

const sumar = (l) => centavos(l.reduce((t, x) => t + x.total, 0));
function cuentas(corte) {
  const pagados = corte.lista.filter((x) => x.pagado);
  return { ...corte, vendido: sumar(corte.lista), cobrado: sumar(pagados), pendiente: sumar(corte.lista.filter((x) => !x.pagado)), efectivo: sumar(pagados.filter((x) => x.pago === 'efectivo')), transferencia: sumar(pagados.filter((x) => x.pago === 'transferencia')) };
}

/** Cierra un día: los entregados pasan al corte; los que falten por entregar se quedan en la lista. */
function cerrar(p, { dia = '', todos = false }, etiqueta) {
  const delDia = p.pedidos.filter((x) => x.dia === dia);
  if (todos) for (const x of delDia) if (!['entregado', 'cancelado'].includes(x.estado)) Object.assign(x, { estado: 'entregado', pagado: true });
  const hechos = delDia.filter((x) => x.estado === 'entregado');
  if (!hechos.length) throw falla('Todavía no hay pedidos entregados para cerrar.');
  const productos = new Map();
  for (const l of hechos.flatMap((x) => x.items)) {
    const y = productos.get(l.nombre) || { nombre: l.nombre, cant: 0, total: 0 };
    productos.set(l.nombre, { ...y, cant: y.cant + l.cant, total: centavos(y.total + l.sub) });
  }
  p.cortes.unshift(
    cuentas({
      id: `c${p.v + 1}`,
      dia,
      etiqueta,
      cerrado: new Date().toISOString(),
      cancelados: delDia.filter((x) => x.estado === 'cancelado').length,
      productos: [...productos.values()].sort((a, b) => b.cant - a.cant),
      lista: hechos.map(({ id, folio, nombre, total, pagado, pago }) => ({ id, folio, nombre, total, pagado, pago })),
    }),
  );
  p.cortes = p.cortes.slice(0, MAX_CORTES);
  p.pedidos = p.pedidos.filter((x) => x.dia !== dia || !['entregado', 'cancelado'].includes(x.estado));
  p.quedan = {};
}

export async function accionPuesto(s, e, sitio) {
  const c = await suya(s, e?.cocina);
  const menu = c.slug ? (await leer('menus', c.slug))?.menu : null;
  let avisarA = null;
  let antes = [];
  const p = await tocar(c.id, (p) => {
    const pedido = p.pedidos.find((x) => x.id === e.id);
    antes = p.pedidos.map((x) => x.id);
    avisarA = null;
    const pide = () => pedido || (() => { throw falla('Ese pedido ya no está en la lista.', 404); })();
    switch (e.accion) {
      case 'estado': {
        if (!ESTADOS.includes(e.estado)) throw falla('Estado no válido.');
        const x = pide();
        // Al cancelar, lo que había apartado vuelve a estar disponible (y al revés si se arrepiente).
        const signo = (e.estado === 'cancelado') - (x.estado === 'cancelado');
        for (const l of x.items) if (signo && p.quedan[l.nombre] !== undefined) p.quedan[l.nombre] = Math.max(0, p.quedan[l.nombre] + signo * l.cant);
        const avanza = e.estado !== x.estado && ESTADOS.indexOf(e.estado) > ESTADOS.indexOf(x.estado);
        Object.assign(x, { estado: e.estado, cambio: new Date().toISOString(), motivo: e.estado === 'cancelado' ? texto(e.motivo, 120) : '' });
        if (typeof e.pagado === 'boolean') x.pagado = e.pagado;
        if (x.pagado) x.pagoRechazado = false;
        if (avanza) avisarA = x.aviso; // si ella solo se regresa un paso, no se le manda nada al cliente
        return;
      }
      case 'pago-no-llega': {
        const x = pide();
        Object.assign(x, { pagoRechazado: true, comprobante: null });
        avisarA = x.aviso;
        return;
      }
      case 'pagado': {
        if (e.corte) {
          const i = p.cortes.findIndex((k) => k.id === e.corte);
          const x = p.cortes[i]?.lista.find((y) => y.id === e.id);
          if (!x) throw falla('Ese pedido ya no está en la lista.', 404);
          x.pagado = e.pagado === true;
          p.cortes[i] = cuentas(p.cortes[i]);
        } else {
          const x = pide();
          x.pagado = e.pagado === true;
          avisarA = x.aviso;
        }
        return;
      }
      case 'anotar':
        if (!menu) throw falla('Primero publica tu menú.');
        if (!RE_ID.test(e.id || '')) throw falla('No se pudo anotar. Intenta otra vez.');
        if (pedido) return false;
        return void meter(p, e.id, armar(menu, e, { aMano: true }), 'cocina');
      case 'quedan': {
        const nombre = texto(e.nombre, 130);
        if (!menu?.productos.some((x) => (x.opciones?.length ? x.opciones.some((o) => `${x.nombre} · ${o.nombre}` === nombre) : x.nombre === nombre))) throw falla('Ese producto ya no está en tu menú.', 404);
        if (e.n === null) delete p.quedan[nombre];
        else if (Number.isInteger(e.n) && e.n >= 0 && e.n <= 9999) p.quedan[nombre] = e.n;
        else throw falla('Escribe cuántos quedan, con número.');
        return;
      }
      case 'pausa':
        return void (p.pausado = e.pausado === true);
      case 'automatico':
        return void (p.automatico = e.automatico === true);
      case 'espera':
        if (!ESPERAS.includes(e.minutos)) throw falla('Elige en cuánto contestas.');
        return void (p.espera = e.minutos);
      case 'cerrar':
        return cerrar(p, e, !e.dia && menu?.horario.fecha ? menu.horario.fecha : '');
      case 'avisos':
        if (!destinoValido(e.destino)) throw falla('Este navegador no permite avisos.');
        p.avisos = [...p.avisos.filter((x) => x !== e.destino), ...(e.quitar ? [] : [e.destino])].slice(-MAX_AVISOS);
        return;
      default:
        throw falla('Acción no válida.');
    }
  });
  if (avisarA) await avisar([avisarA], sitio).catch((err) => console.error('[avisos]', err.message));
  // Al cerrar el día, los comprobantes de lo que ya salió de la lista se borran.
  if (e.accion === 'cerrar') {
    const quedan = new Set(p.pedidos.map((x) => x.id));
    await Promise.all(antes.filter((id) => !quedan.has(id)).map((id) => borrar('comprobantes', id)));
  }
  return paraElla(p);
}
