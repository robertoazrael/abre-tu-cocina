// «Mis pedidos»: la pantalla de quien está vendiendo. Los pedidos viven en el servidor (server/pedidos.mjs);
// aquí solo se muestran y se mandan los cambios. Se pregunta cada pocos segundos mientras está a la vista.
// Los botones usan data-pt="accion" para no mezclarse con los data-a de app.js.

import { mxn } from './lib/costos.js';
import { hora12, fechaLarga, momento, ahoraEn, porTanda, proximasTandas, tandaVigente, etapaDe, completarHorario } from './lib/ventas.js';

const CADA_MS = 8000;
const h = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const ORDEN = { nuevo: 0, por_pagar: 1, confirmado: 2, listo: 3, entregado: 4, cancelado: 5 };
// El paso anterior. Con transferencia, antes de «confirmado» está «falta su pago».
const antesDe = (p) => ({ por_pagar: 'nuevo', confirmado: p.pago === 'transferencia' ? 'por_pagar' : 'nuevo', listo: 'confirmado', entregado: 'listo', cancelado: 'nuevo' })[p.estado];
const porRevisar = (p) => Boolean(p.comprobante && !p.pagado && p.estado !== 'cancelado');
const porAtender = (p) => p.estado === 'nuevo' || porRevisar(p);
const ESPERAS = { 15: '15 minutos', 30: '30 minutos', 60: '1 hora', 180: '3 horas', 1440: '1 día' };
const activo = (p) => p.estado !== 'entregado' && p.estado !== 'cancelado';

const isoLocal = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dentroDe = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return isoLocal(d); };
function nombreDia(dia, fecha = '') {
  if (!dia) return fecha || 'Sin fecha';
  const cerca = { [dentroDe(0)]: 'Hoy', [dentroDe(1)]: 'Mañana', [dentroDe(-1)]: 'Ayer' }[dia];
  if (cerca) return cerca;
  const [a, m, d] = dia.split('-').map(Number);
  return new Date(a, m - 1, d).toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/[.,]/g, '');
}
const nuevoId = () => (crypto.randomUUID ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join(''));

let P = null; // puesto tal como lo mandó el servidor
let C = null; // { id, menu, url } cocina abierta
let X = null; // lo que presta app.js: { app, pie, api, toast, ventana, foto, cobro, ponerCobro, volver, sinSesion }
let dia = null; // grupo a la vista
let vistos = null; // pedidos y comprobantes ya vistos: si llega otro, suena
let reloj;
let pendiente = false; // llegó un cambio mientras había una ventana abierta
let audio;
let candado;

const enPantalla = () => Boolean(document.getElementById('puesto'));
const variantes = () => C.menu.productos.flatMap((p) => (p.opciones?.length ? p.opciones.map((o) => ({ id: p.id, opcion: o.nombre, nombre: `${p.nombre} · ${o.nombre}`, precio: p.precio + (o.precioExtra || 0) })) : [{ id: p.id, nombre: p.nombre, precio: p.precio }]));

export async function abrirPuesto(cocina, prestado) {
  if (C?.id !== cocina.id) { P = null; dia = null; vistos = null; }
  C = cocina;
  X = prestado;
  X.app.innerHTML = '<div id="puesto"><p class="peq" style="margin-top:24px">Buscando tus pedidos…</p></div>';
  X.pie.innerHTML = '<div class="acciones-fijas"><div class="dentro"><button class="btn sec" data-pt="volver">← Mi cocina</button><button class="btn prim" data-pt="anotar">+ Anotar pedido</button></div></div>';
  document.getElementById('puesto').addEventListener('click', tocar);
  document.getElementById('puesto').addEventListener('change', (ev) => ev.target.id === 'pt-espera' && mandar({ accion: 'espera', minutos: Number(ev.target.value) }));
  X.pie.querySelector('.dentro').addEventListener('click', tocar);
  if (P) pintar();
  await preguntar();
}

// ---------------- Datos ----------------
async function preguntar() {
  clearTimeout(reloj);
  if (!enPantalla()) return;
  const id = C.id;
  const r = await X.api(`/api/pedidos?cocina=${id}&v=${P ? P.v : -1}`).catch(() => null);
  if (!enPantalla() || C.id !== id) return;
  if (r?.status === 401) return X.sinSesion();
  if (r?.ok && !r.d.igual) recibir(r.d);
  conexion(Boolean(r?.ok));
  clearTimeout(reloj);
  reloj = setTimeout(preguntar, document.visibilityState === 'visible' ? CADA_MS : CADA_MS * 4);
}

function conexion(bien) {
  const a = document.getElementById('pt-conexion');
  if (a) a.hidden = bien;
  else if (!bien && !P) document.getElementById('puesto').innerHTML = '<div class="error-caja" style="margin-top:24px">No pudimos traer tus pedidos. Revisa tu internet: volvemos a intentar solos.</div>';
}

function recibir(nuevo) {
  if (P && nuevo.v < P.v) return; // una respuesta vieja que llegó tarde
  P = nuevo;
  const hay = P.pedidos.flatMap((p) => [...(p.origen === 'cliente' ? [p.id] : []), ...(p.comprobante ? [p.id + p.comprobante.cuando] : [])]);
  const recien = vistos && hay.filter((x) => !vistos.has(x));
  if (recien?.length) {
    sonar();
    X.toast(recien.some((x) => P.pedidos.some((p) => p.id === x)) ? '🧾 ¡Pedido nuevo!' : '💸 Te mandaron un comprobante');
  }
  vistos = new Set(hay);
  if (document.querySelector('dialog[open]')) pendiente = true; // no se le mueve lo que está escribiendo
  else pintar();
}

async function mandar(cambio) {
  const r = await X.api('/api/pedidos', { cocina: C.id, ...cambio }).catch(() => ({ d: { error: 'Sin internet. Intenta otra vez.' } }));
  if (r.status === 401) { X.sinSesion(); return false; }
  if (!r.ok) { X.toast(r.d.error || 'No se pudo. Intenta otra vez.'); return false; }
  recibir(r.d);
  return true;
}

// ---------------- Pantalla ----------------
function grupos() {
  const g = new Map();
  for (const p of P.pedidos) g.set(p.dia, [...(g.get(p.dia) || []), p]);
  return [...g.entries()].sort(([a], [b]) => (a < b ? -1 : 1));
}

/** En qué etapa va su venta: pedidos, preparar o entregar. */
function etapas() {
  const h0 = completarHorario(C.menu.horario);
  if (!porTanda(h0)) return '';
  const ahora = ahoraEn(h0.zonaHoraria);
  const l = proximasTandas(h0, ahora).map((t) => ({ t, e: etapaDe(t, ahora) }));
  const ver = l.filter((x, i) => !i || x.e !== 'antes');
  if (!ver.length) return '<div class="tarjeta suave"><b>Tu venta terminó.</b> Pon la siguiente fecha en «Editar datos».</div>';
  return ver.map(({ t, e }) => `<div class="pt-etapa"><div class="pt-linea">${[['pedidos', '🛒', 'Pedidos'], ['preparar', '🍳', 'Preparar'], ['entregar', '🛍️', 'Entregar']].map(([k, i, n]) => `<span ${k === e ? 'aria-current="step"' : ''}>${i}<small>${n}</small></span>`).join('')}</div>
    <b>${{ antes: `Abren el ${h(momento(t.pedidosAbren))}`, pedidos: `Cierran el ${h(momento(t.pedidosCierran))}`, preparar: `Entregas el ${h(fechaLarga(t.desde))}`, entregar: 'Toca entregar' }[e]}</b></div>`).join('');
}

function pintar() {
  if (!enPantalla()) return;
  pendiente = false;
  const gs = grupos();
  const hoy = dentroDe(0);
  if (!gs.some(([d]) => d === dia)) dia = (gs.find(([d, l]) => d === hoy && l.some(activo)) || gs.find(([, l]) => l.some(activo)) || gs.find(([d]) => d === hoy) || gs[0])?.[0] ?? null;
  const lista = (gs.find(([d]) => d === dia)?.[1] || []).slice().sort((a, b) => porAtender(b) - porAtender(a) || ORDEN[a.estado] - ORDEN[b.estado] || (a.hora < b.hora ? -1 : a.hora > b.hora ? 1 : 0) || a.folio - b.folio);
  const validos = lista.filter((p) => p.estado !== 'cancelado');
  const total = (l) => l.reduce((s, p) => s + p.total, 0);
  const preparar = new Map();
  for (const p of lista) if (p.estado === 'confirmado') for (const i of p.items) preparar.set(i.nombre, (preparar.get(i.nombre) || 0) + i.cant);
  const faltaAceptar = lista.filter((p) => ['nuevo', 'por_pagar'].includes(p.estado)).length;
  const nuevos = P.pedidos.filter(porAtender).length;
  const limites = Object.entries(P.quedan);
  document.title = `${nuevos ? `(${nuevos}) ` : ''}Mis pedidos · ${C.menu.nombre}`;
  document.getElementById('puesto').innerHTML = `
    <h2 style="margin-top:12px">Mis pedidos</h2>
    <div class="error-caja" id="pt-conexion" hidden>Sin internet. Esto es lo último que alcanzamos a traer.</div>
    <div class="pt-abierto ${P.pausado ? 'pausa' : ''}"><div><b>${P.pausado ? '⏸️ En pausa' : '🟢 Encendido'}</b><span>${P.pausado ? 'Tus clientes ven tu menú, pero no pueden pedir.' : 'Te llegan aquí solos.'}</span></div>
      <button class="btn sec chico" data-pt="pausa">${P.pausado ? 'Volver a recibir' : 'Pausar'}</button></div>
    ${etapas()}
    ${!X.cobro && C.menu.pagos?.includes('transferencia') ? '<div class="error-caja"><b>Tus clientes no pueden transferirte.</b> Tu CLABE está incompleta, así que no les llega.<br><button class="btn-txt" data-pt="cobro">Completar mi CLABE →</button></div>' : ''}
    ${avisosHtml()}
    ${ajustesHtml()}
    ${gs.length > 1 || (gs.length === 1 && gs[0][0] !== hoy) ? `<div class="chips pt-dias">${gs.map(([d, l]) => `<button class="chip" data-pt="dia" data-v="${d}" aria-pressed="${d === dia}">${l.some(porAtender) ? '🔴 ' : ''}${h(nombreDia(d, C.menu.horario?.fecha))} · ${l.filter(activo).length}</button>`).join('')}</div>` : ''}
    ${
      lista.length
        ? `<div class="numeros pt-cuentas"><div><span>Por entregar</span><b>${lista.filter(activo).length}</b></div><div><span>Total</span><b>${mxn(total(validos))}</b></div><div class="bien"><span>Te falta cobrar</span><b>${mxn(total(validos.filter((p) => !p.pagado)))}</b></div></div>
           ${preparar.size ? `<div class="tarjeta"><h3>🍳 Para preparar</h3><ul class="pt-preparar">${[...preparar].map(([n, c]) => `<li><span>${h(n)}</span><b>${c}</b></li>`).join('')}</ul>${faltaAceptar ? `<p class="peq">No contamos ${faltaAceptar} que falta${faltaAceptar === 1 ? '' : 'n'} por aceptar o pagar.</p>` : ''}</div>` : ''}
           ${consejo(lista)}
           ${lista.map(tarjeta).join('')}
           <button class="btn ${dia > hoy ? 'sec' : 'prim'} ancho grande" data-pt="cerrar" style="margin:6px 0 16px">🌙 Cerrar ${dia === hoy ? 'el día' : h(nombreDia(dia, C.menu.horario?.fecha))}</button>`
        : `<div class="tarjeta centro"><div style="font-size:44px">🧾</div><h3>Todavía no hay pedidos</h3><p>Manda tu menú. Cuando alguien pida, su pedido aparece aquí.</p><a class="btn verde" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(`Mira el menú de ${C.menu.nombre} y haz tu pedido aquí:\n${C.url}`)}">💬 Mandar mi menú</a></div>`
    }
    <button class="btn sec ancho" data-pt="quedan">📦 Se acabó o quedan pocos${limites.length ? ` · ${limites.length}` : ''}</button>
    ${P.cortes.length ? `<div class="tarjeta" style="margin-top:14px"><h3>📒 Días cerrados</h3>${P.cortes.map((c) => `<button class="pt-corte" data-pt="corte" data-id="${c.id}"><span>${h(tituloCorte(c))}<small>${c.lista.length} pedido${c.lista.length === 1 ? '' : 's'}${c.pendiente ? ` · te deben ${mxn(c.pendiente)}` : ''}</small></span><b>${mxn(c.vendido)}</b></button>`).join('')}</div>` : ''}`;
}

// En qué paso va cada pedido. «Falta su pago» es parte de «Aceptado»: el pago se ve en la etiqueta.
const PASOS = [['📩', 'Llegó'], ['✅', 'Aceptado'], ['🍳', 'Listo'], ['🛍️', 'Entregado']];
const PASO = { nuevo: 0, por_pagar: 1, confirmado: 1, listo: 2, entregado: 3 };
function pasosDe(p) {
  const n = PASO[p.estado];
  if (n === undefined) return '';
  return `<ol class="pt-pasos" aria-label="Va en: ${PASOS[n][1]}">${PASOS.map(([i, t], k) => `<li class="${k < n ? 'hecho' : k === n ? 'ahora' : ''}"${k === n ? ' aria-current="step"' : ''}>${i}<small>${t}</small></li>`).join('')}</ol>`;
}

function tarjeta(p) {
  const b = (pt, texto, clase = 'prim', extra = '') => `<button class="btn ${clase}" data-pt="${pt}" data-id="${p.id}" ${extra}>${texto}</button>`;
  const estado = (e, texto, clase, pagado) => b('estado', texto, clase, `data-v="${e}"${pagado === undefined ? '' : ` data-pagado="${pagado}"`}`);
  const pasos = {
    nuevo: estado(p.pago === 'transferencia' && !p.pagado ? 'por_pagar' : 'confirmado', '✓ Sí puedo') + b('no-puedo', 'No puedo', 'sec'),
    por_pagar: porRevisar(p) ? '' : estado('confirmado', '✓ Ya me pagó', 'prim', true) + estado('confirmado', 'Fiárselo', 'sec'),
    confirmado: estado('listo', '🍳 Ya está listo'),
    listo: p.pagado ? estado('entregado', '🛍️ Ya lo entregué') : estado('entregado', '✓ Entregado y pagado', 'prim', true) + estado('entregado', 'Me lo debe', 'sec'),
    entregado: p.pagado ? '' : b('pagado', '💵 Ya me pagó', 'sec'),
    cancelado: '',
  }[p.estado];
  const suelto = [
    p.pago === 'transferencia' && !p.pagado && ['confirmado', 'listo'].includes(p.estado) && !p.comprobante ? `<button class="btn-txt" data-pt="pagado" data-id="${p.id}">💵 Ya me transfirió</button>` : '',
    antesDe(p) ? `<button class="btn-txt" data-pt="estado" data-id="${p.id}" data-v="${antesDe(p)}">↩ Regresar</button>` : '',
    ['por_pagar', 'confirmado', 'listo'].includes(p.estado) ? `<button class="btn-txt" data-pt="no-puedo" data-id="${p.id}">Cancelar</button>` : '',
  ].join('');
  // Arriba va lo que ella tiene que mirar: si falta aceptarlo o cobrarlo. Los pasos van en la línea.
  const etiqueta = porRevisar(p) ? ['perdida', 'Revisa su pago'] : p.estado === 'nuevo' ? ['perdida', 'Por aceptar'] : p.estado === 'cancelado' ? ['parcial', 'Cancelado'] : p.pagado ? ['completo', 'Pagado ✓'] : ['parcial', p.estado === 'por_pagar' ? 'Falta su pago' : 'Falta cobrar'];
  return `<article class="tarjeta pedido ${p.estado}">
    <div class="pt-top"><b>#${p.folio} · ${h(p.nombre)}</b><span class="estado ${etiqueta[0]}">${etiqueta[1]}</span></div>
    ${pasosDe(p)}
    <ul class="pt-items">${p.items.map((i) => `<li><b>${i.cant}</b> ${h(i.nombre)}</li>`).join('')}</ul>
    <p class="pt-datos">${p.modo === 'domicilio' ? `🛵 A domicilio${p.dir ? `: <b>${h(p.dir)}</b>` : ''}` : '🛍️ Pasa a recoger'}${p.hora ? `<br>🕐 ${h(hora12(p.hora))}` : ''}${p.notas ? `<br>📝 ${h(p.notas)}` : ''}<br>💵 <b>${mxn(p.total)}</b> · ${p.pagado ? '<b class="pt-ok">Pagado ✓</b>' : `${h(p.pago)}${p.billete ? `, paga con ${h(p.billete)}` : ''}`}</p>
    ${p.estado === 'nuevo' && p.abre ? `<p class="peq">Pidió antes de que abrieras. Le dijimos que le contestas a partir del ${h(momento(p.abre))}.</p>` : ''}
    ${porRevisar(p) ? `<div class="pt-comprobante"><b>💸 Dice que ya te transfirió ${mxn(p.total)}</b>${p.comprobante.mensaje ? `<p>«${h(p.comprobante.mensaje)}»</p>` : ''}
      ${p.comprobante.imagen ? `<button class="btn sec ancho" data-pt="foto" data-id="${p.id}">🖼️ Ver su comprobante</button>` : ''}
      <p class="peq">Abre tu banco y busca el depósito antes de decir que sí: una foto se puede editar.</p>
      <div class="pt-botones">${p.estado === 'por_pagar' ? estado('confirmado', '✓ Sí me llegó', 'prim', true) : b('pagado', '✓ Sí me llegó')}${b('no-llego', 'No me ha llegado', 'sec')}</div></div>` : ''}
    ${p.motivo ? `<p class="peq">Le dijiste: «${h(p.motivo)}»</p>` : ''}
    ${p.pagoRechazado && !p.pagado ? '<p class="peq">Le avisamos que su pago no te ha llegado.</p>' : ''}
    ${pasos ? `${p.estado === 'entregado' ? '' : '<p class="pt-sig">Siguiente paso</p>'}<div class="pt-botones">${pasos}</div>` : ''}
    ${p.tel && p.estado !== 'nuevo' && !(p.estado === 'entregado' && p.pagado) ? `<a class="btn verde chico ancho" target="_blank" rel="noopener" href="https://wa.me/${p.tel}?text=${encodeURIComponent(mensaje(p))}">💬 Avisarle a ${h(p.nombre.split(' ')[0])}</a>` : ''}
    ${suelto ? `<div class="pt-sueltos">${suelto}</div>` : ''}
  </article>`;
}

/** Para cuándo es, dicho completo: «el sábado 19 de diciembre a las 1:30 pm». */
const cuando = (p) => [p.dia && `el ${fechaLarga(p.dia)}`, p.hora && `a las ${hora12(p.hora)}`].filter(Boolean).join(' ');

function mensaje(p) {
  const lista = p.items.map((i) => `${i.cant} × ${i.nombre}`).join(', ');
  const ver = p.origen === 'cliente' ? `\nAquí ves cómo va: ${C.url}#pedido=${p.id}` : '';
  const c = X.cobro;
  const datos = c ? `\n\nPara transferir ${mxn(p.total)}:\nCLABE: ${c.clabe}\n${c.banco ? `Banco: ${c.banco}\n` : ''}A nombre de: ${c.titular}\nConcepto: Pedido ${p.folio}` : ' Te paso los datos para transferir en un momento.';
  const paga = p.pagado ? ' Ya está pagado.' : p.modo === 'domicilio' ? ` Ten listos ${mxn(p.total)}${C.menu.efectivo === 'exacto' ? ' exactos' : ''}.` : ` Acuérdate de traer ${mxn(p.total)}${C.menu.efectivo === 'exacto' ? ' exactos' : ''}.`;
  const donde = p.modo === 'domicilio' ? 'Te lo llevamos' : 'Te esperamos';
  return {
    por_pagar: p.pagoRechazado
      ? `Hola ${p.nombre}, soy ${C.menu.nombre}. Todavía no veo en mi banco el pago de tu pedido #${p.folio} (${mxn(p.total)}). ¿Me ayudas a revisarlo?${ver}`
      : `Hola ${p.nombre}, soy ${C.menu.nombre}. Sí puedo con tu pedido #${p.folio}: ${lista}. Para apartarlo, falta tu pago.${datos}\n\nMándame tu comprobante en el enlace.${ver}`,
    confirmado: `Hola ${p.nombre}, soy ${C.menu.nombre}. Tu pedido #${p.folio} está confirmado: ${lista}.${cuando(p) ? ` ${donde} ${cuando(p)}.` : ''}${p.pago === 'transferencia' && !p.pagado ? datos : paga}${ver}`,
    listo: `Hola ${p.nombre}, tu pedido #${p.folio} de ${C.menu.nombre} ya está. ${p.modo === 'domicilio' ? 'Ya te lo llevamos.' : 'Puedes pasar por él.'}${p.pagado ? '' : ` Son ${mxn(p.total)}.`}`,
    entregado: `Hola ${p.nombre}, gracias por tu pedido de ${C.menu.nombre}. Te recuerdo que quedaron pendientes ${mxn(p.total)}.${p.pago === 'transferencia' ? datos : ''}`,
    cancelado: `Hola ${p.nombre}, soy ${C.menu.nombre}. Una disculpa, esta vez no puedo con tu pedido #${p.folio}.${p.motivo ? ` ${p.motivo}.` : ''}`,
  }[p.estado] || '';
}

/** Una sola recomendación a la vez, según lo que hay hoy en su lista. Ella decide. */
function consejo(lista) {
  const debe = lista.filter((p) => activo(p) && !p.pagado);
  const grande = debe.find((p) => p.total >= 1000 || p.items.reduce((s, i) => s + i.cant, 0) >= 20);
  const alRecoger = debe.filter((p) => p.pago === 'efectivo' && p.modo === 'recoger' && p.estado !== 'nuevo');
  const suma = alRecoger.reduce((s, p) => s + p.total, 0);
  const fiado = lista.filter((p) => p.estado === 'entregado' && !p.pagado);
  const texto = grande
    ? `El pedido #${grande.folio} es grande (${mxn(grande.total)}) y todavía no está pagado. Antes de comprar los ingredientes, puedes pedirle la mitad por adelantado.`
    : alRecoger.length >= 3
      ? `${mxn(suma)} de hoy te los pagan al recoger. Si alguien no llega, esa comida se te queda: escríbeles unas horas antes para que te confirmen que sí van.`
      : fiado.length >= 2
        ? `Ya entregaste ${fiado.length} pedidos que todavía te deben. Cóbralos antes de la próxima venta: ese dinero son tus ingredientes.`
        : lista.length >= 8 && !Object.keys(P.quedan).length
          ? 'Ya llevas varios pedidos. Pon cuántos puedes hacer en «Se acabó o quedan pocos» para no prometer de más.'
          : '';
  return texto ? `<div class="tarjeta suave pt-consejo"><b>💡 Para que no pierdas</b><p>${texto.replace(/ de hoy /, dia === dentroDe(0) ? ' de hoy ' : ' ')}</p></div>` : '';
}

function ajustesHtml() {
  return `<details class="tarjeta pt-ajustes" ${document.querySelector('.pt-ajustes')?.open ? 'open' : ''}><summary>⚙️ ${P.automatico ? 'Los pedidos se aceptan solos' : 'Tú aceptas cada pedido'}</summary>
    <div class="segmento" role="group" style="margin-top:10px"><button data-pt="automatico" data-v="no" aria-pressed="${!P.automatico}">Yo los acepto</button><button data-pt="automatico" data-v="si" aria-pressed="${P.automatico}">Se aceptan solos</button></div>
    <p class="peq">${P.automatico ? 'En cuanto piden, tu cliente recibe su confirmación o los datos para transferirte. Pon cuántos te quedan para que no te pidan de más.' : 'Primero ves si puedes. Así nadie te compra 20 cuando ya no tienes.'}</p>
    ${P.automatico ? '' : `<label class="campo"><span>¿En cuánto tiempo contestas?</span><select id="pt-espera">${Object.entries(ESPERAS).map(([m, t]) => `<option value="${m}" ${Number(m) === (P.espera || 30) ? 'selected' : ''}>${t}</option>`).join('')}</select><small>Se lo decimos a tu cliente cuando pide.</small></label>`}</details>`;
}

// ---------------- Avisos ----------------
const puedeAvisar = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const conAvisos = () => localStorage.getItem('abre-tu-cocina:avisos') === C.id && Notification.permission === 'granted';
function avisosHtml() {
  if (puedeAvisar() && conAvisos())
    return audio?.state === 'running' ? '<p class="peq pt-ok">🔔 Te avisamos en este celular, aunque cierres la página.</p>' : '<button class="btn sec ancho" data-pt="sonido" style="margin-bottom:14px">🔊 Encender el sonido</button>';
  if (audio?.state === 'running') return '<p class="peq">🔊 Sonido encendido. Deja esta pantalla abierta para enterarte de cada pedido.</p>';
  return `<button class="btn prim ancho grande" data-pt="avisos" style="margin-bottom:14px">🔔 Avísame cuando llegue algo</button>`;
}

function encenderSonido() {
  try {
    audio ||= new (window.AudioContext || window.webkitAudioContext)();
    audio.resume();
  } catch {}
  mantenerPrendida();
}
async function mantenerPrendida() {
  if (!audio || document.visibilityState !== 'visible' || !enPantalla()) return;
  candado = await navigator.wakeLock?.request('screen').catch(() => null);
}
function sonar() {
  navigator.vibrate?.([300, 120, 300]);
  if (audio?.state !== 'running') return;
  [0, 0.25, 0.5].forEach((t, i) => {
    const o = audio.createOscillator();
    const g = audio.createGain();
    o.frequency.value = [660, 880, 1100][i];
    g.gain.setValueAtTime(0.5, audio.currentTime + t);
    g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + t + 0.22);
    o.connect(g).connect(audio.destination);
    o.start(audio.currentTime + t);
    o.stop(audio.currentTime + t + 0.23);
  });
}

async function activarAvisos() {
  encenderSonido(); // dentro del toque: si no, el navegador no deja sonar
  sonar();
  if (puedeAvisar()) {
    try {
      if ((await Notification.requestPermission()) === 'granted') {
        await navigator.serviceWorker.register('/sw.js');
        const reg = await navigator.serviceWorker.ready;
        const { llave } = (await X.api('/api/avisos')).d;
        const clave = Uint8Array.from(atob(llave.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
        const sus = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: clave }));
        if (await mandar({ accion: 'avisos', destino: sus.endpoint })) {
          localStorage.setItem('abre-tu-cocina:avisos', C.id);
          X.toast('Listo: te avisamos en este celular ✓');
        }
      } else X.toast('Sin permiso de avisos solo suena con esta pantalla abierta.');
    } catch {
      X.toast('Este celular no dejó activar avisos. Deja esta pantalla abierta para que suene.');
    }
  }
  pintar();
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !enPantalla()) return;
  mantenerPrendida();
  preguntar();
});
navigator.serviceWorker?.addEventListener('message', (e) => e.data === 'pedido-nuevo' && enPantalla() && preguntar());

// ---------------- Ventanas ----------------
function abrirVentana(html, alTocar, salir) {
  const v = X.ventana(html, salir);
  v.addEventListener('click', alTocar);
  v.addEventListener('close', () => pendiente && pintar());
  return v;
}

async function ventanaFoto(id) {
  const src = await X.foto(id).catch(() => null);
  if (!src) return X.toast('No pudimos abrir la foto. Intenta otra vez.');
  abrirVentana(`<h3>Su comprobante</h3><p class="peq">Revisa que sea tu cuenta, la cantidad y la fecha. Luego busca el depósito en tu banco.</p><a href="${src}" target="_blank" rel="noopener"><img src="${src}" alt="Comprobante de transferencia"></a>`, () => {}).addEventListener('close', () => URL.revokeObjectURL(src));
}

function ventanaNoPuedo(p) {
  const motivos = ['Ya no me quedan', 'No alcanzo a esa hora', 'Ese día no voy a vender', 'No recibí tu pago'];
  const v = abrirVentana(
    `<h3>¿Qué le decimos a ${h(p.nombre)}?</h3>${p.pagado ? `<p class="pt-debe">Ya te pagó ${mxn(p.total)}. Acuérdate de regresárselos.</p>` : ''}
     ${motivos.filter((m) => m !== 'No recibí tu pago' || p.estado === 'por_pagar').map((m) => `<button type="button" class="btn sec ancho" data-m="${m}" style="margin-bottom:8px">${m}</button>`).join('')}
     <button type="button" class="btn sec ancho" data-m="" style="margin-bottom:8px">Solo decirle que no puedo</button>`,
    async (ev) => {
      const b = ev.target.closest('[data-m]');
      if (b && (await mandar({ accion: 'estado', id: p.id, estado: 'cancelado', motivo: b.dataset.m }))) v.close();
    },
    '← Regresar',
  );
}

function ventanaQuedan() {
  const fila = (x) => {
    const n = P.quedan[x.nombre];
    return `<div class="pt-fila"><span>${h(x.nombre)}<small>${n === undefined ? 'Sin límite' : n === 0 ? 'Se acabó' : `Quedan ${n}`}</small></span><input type="number" inputmode="numeric" min="0" max="9999" placeholder="Quedan" value="${n || ''}" aria-label="Cuántos quedan de ${h(x.nombre)}" data-nombre="${h(x.nombre)}"><button type="button" class="btn ${n === 0 ? 'prim' : 'sec'} chico" data-q="${h(x.nombre)}">${n === 0 ? 'Ya hay' : 'Se acabó'}</button></div>`;
  };
  const cuerpo = () => variantes().map(fila).join('');
  const v = abrirVentana(`<h3>¿Qué se acabó?</h3><p class="peq">Escribe cuántos quedan y se van descontando con cada pedido. Al cerrar el día se quitan los límites.</p><div id="pt-quedan">${cuerpo()}</div>`, async (ev) => {
    const nombre = ev.target.closest('[data-q]')?.dataset.q;
    if (!nombre) return;
    if (await mandar({ accion: 'quedan', nombre, n: P.quedan[nombre] === 0 ? null : 0 })) v.querySelector('#pt-quedan').innerHTML = cuerpo();
  });
  v.addEventListener('change', async (ev) => {
    const { nombre } = ev.target.dataset;
    if (!nombre) return;
    if (await mandar({ accion: 'quedan', nombre, n: ev.target.value === '' ? null : Number(ev.target.value) })) ev.target.closest('.pt-fila').querySelector('small').textContent = ev.target.value === '' ? 'Sin límite' : ev.target.value === '0' ? 'Se acabó' : `Quedan ${ev.target.value}`;
  });
}

function ventanaAnotar() {
  const id = nuevoId();
  const vs = variantes();
  const cant = vs.map(() => 0);
  const domicilio = C.menu.domicilio && C.menu.recoger !== false;
  const v = abrirVentana(
    `<h3>Anotar un pedido</h3><p class="peq">Para quien te pide en persona, por llamada o por mensaje.</p>
     ${vs.map((x, i) => `<div class="pt-fila"><span>${h(x.nombre)}<small>${mxn(x.precio)}</small></span><div class="pt-cant"><button type="button" data-c="${i}" data-d="-1" aria-label="Quitar">−</button><b id="pt-c${i}">0</b><button type="button" data-c="${i}" data-d="1" aria-label="Agregar">+</button></div></div>`).join('')}
     <label class="campo" style="margin-top:12px"><span>¿Quién pide?</span><input type="text" id="pt-nombre" maxlength="50"></label>
     <label class="campo"><span>Su WhatsApp (opcional)</span><input type="tel" inputmode="tel" id="pt-tel" maxlength="20"></label>
     ${domicilio ? '<label class="campo"><span>Dirección, si es a domicilio</span><input type="text" id="pt-dir" maxlength="120" placeholder="Vacío si pasa a recoger"></label>' : ''}
     <div class="fila"><label class="campo"><span>¿Para qué día?</span><input type="date" id="pt-dia" value="${(C.menu.tipo === 'temporada' && tandaVigente(C.menu.horario, ahoraEn(C.menu.horario.zonaHoraria)).desde) || dentroDe(0)}" min="${dentroDe(-1)}"></label><label class="campo"><span>¿A qué hora?</span><input type="time" id="pt-hora"></label></div>
     ${C.menu.pagos?.length > 1 ? `<label class="campo"><span>¿Cómo paga?</span><select id="pt-pago">${C.menu.pagos.map((x) => `<option value="${h(x)}">${h(x[0].toUpperCase() + x.slice(1))}</option>`).join('')}</select></label>` : ''}
     <p class="falta-pt" id="pt-err" role="alert"></p>
     <button type="button" class="btn prim ancho grande" id="pt-guardar" style="margin-bottom:8px">Guardar · $0</button>`,
    async (ev) => {
      const b = ev.target.closest('[data-c]');
      if (b) {
        const i = Number(b.dataset.c);
        cant[i] = Math.max(0, Math.min(99, cant[i] + Number(b.dataset.d)));
        v.querySelector(`#pt-c${i}`).textContent = cant[i];
        v.querySelector('#pt-err').textContent = '';
        v.querySelector('#pt-guardar').textContent = `Guardar · ${mxn(vs.reduce((s, x, k) => s + x.precio * cant[k], 0))}`;
      }
      if (ev.target.id !== 'pt-guardar') return;
      const valor = (c) => v.querySelector(`#pt-${c}`)?.value.trim() || '';
      const items = vs.map((x, i) => ({ id: x.id, opcion: x.opcion, cant: cant[i] })).filter((x) => x.cant);
      const error = !items.length ? 'Agrega al menos un producto con +.' : !valor('nombre') ? 'Escribe quién pide.' : '';
      v.querySelector('#pt-err').textContent = error;
      if (error) return;
      ev.target.disabled = true;
      if (await mandar({ accion: 'anotar', id, items, nombre: valor('nombre'), tel: valor('tel'), dir: valor('dir'), modo: valor('dir') ? 'domicilio' : 'recoger', dia: valor('dia'), hora: valor('hora'), pago: valor('pago') })) {
        dia = valor('dia');
        pendiente = true;
        v.close();
        X.toast('Pedido anotado ✓');
      } else ev.target.disabled = false;
    },
    '← No guardar',
  );
}

function ventanaCerrar() {
  const lista = P.pedidos.filter((p) => p.dia === dia);
  const faltan = lista.filter(activo);
  const cerrar = async (todos) => {
    if (await mandar({ accion: 'cerrar', dia, todos })) {
      v.close();
      ventanaCorte(P.cortes[0].id, true);
    }
  };
  const v = abrirVentana(
    faltan.length
      ? `<h3>${faltan.length === 1 ? 'Queda 1 pedido' : `Quedan ${faltan.length} pedidos`} sin entregar</h3><p>${faltan.slice(0, 6).map((p) => `#${p.folio} ${h(p.nombre)}`).join(', ')}${faltan.length > 6 ? '…' : ''}</p>
         <button type="button" class="btn prim ancho" data-k="todos" style="margin-bottom:8px">Ya entregué todo y me pagaron</button>
         ${lista.some((p) => p.estado === 'entregado') ? '<button type="button" class="btn sec ancho" data-k="solo" style="margin-bottom:8px">Dejar pendiente y cerrar lo demás</button>' : ''}`
      : '<h3>¿Cerramos?</h3><p>Guardamos tus cuentas y tu lista queda limpia para la próxima venta.</p><button type="button" class="btn prim ancho" data-k="solo" style="margin-bottom:8px">🌙 Sí, cerrar</button>',
    (ev) => {
      const k = ev.target.closest('[data-k]');
      if (k) cerrar(k.dataset.k === 'todos');
    },
    '← Todavía no',
  );
}

const tituloCorte = (c) => (c.dia ? nombreDia(c.dia) : c.etiqueta || new Date(c.cerrado).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' }));
function ventanaCorte(id, recien = false) {
  const cuerpo = () => {
    const c = P.cortes.find((x) => x.id === id);
    const envios = c.vendido - c.productos.reduce((s, x) => s + x.total, 0);
    return `<h3>${recien ? '🌙 ¡Buen trabajo!' : h(tituloCorte(c))}</h3>
      <div class="numeros"><div class="bien"><span>Vendiste</span><b>${mxn(c.vendido)}</b></div><div><span>Te pagaron</span><b>${mxn(c.cobrado)}</b></div></div>
      <p>${c.lista.length} pedido${c.lista.length === 1 ? '' : 's'}${c.cancelados ? ` · ${c.cancelados} cancelado${c.cancelados === 1 ? '' : 's'}` : ''}<br>Efectivo ${mxn(c.efectivo)} · Transferencia ${mxn(c.transferencia)}${c.pendiente ? `<br><b class="pt-debe">Te deben ${mxn(c.pendiente)}</b>` : ''}</p>
      <ul class="pt-preparar">${c.productos.map((x) => `<li><span>${x.cant} × ${h(x.nombre)}</span><b>${mxn(x.total)}</b></li>`).join('')}${envios > 0 ? `<li><span>Envíos</span><b>${mxn(envios)}</b></li>` : ''}</ul>
      ${c.lista.filter((x) => !x.pagado).map((x) => `<div class="pt-fila"><span>#${x.folio} ${h(x.nombre)}<small>Debe ${mxn(x.total)}</small></span><button type="button" class="btn sec chico" data-debe="${x.id}">Ya me pagó</button></div>`).join('')}`;
  };
  const v = abrirVentana(`<div id="pt-corte">${cuerpo()}</div>`, async (ev) => {
    const b = ev.target.closest('[data-debe]');
    if (b && (await mandar({ accion: 'pagado', corte: id, id: b.dataset.debe, pagado: true }))) v.querySelector('#pt-corte').innerHTML = cuerpo();
  });
}

// ---------------- Botones ----------------
async function tocar(ev) {
  const b = ev.target.closest('[data-pt]');
  if (!b) return;
  const { id, v } = b.dataset;
  if (b.dataset.pt !== 'volver' && !P) return;
  switch (b.dataset.pt) {
    case 'volver':
      clearTimeout(reloj);
      candado?.release().catch(() => {});
      document.title = 'Abre tu cocina';
      return X.volver();
    case 'dia':
      dia = v;
      return pintar();
    case 'avisos':
      return activarAvisos();
    case 'sonido':
      encenderSonido();
      sonar();
      return setTimeout(pintar, 200);
    case 'cobro':
      clearTimeout(reloj);
      return X.ponerCobro();
    case 'automatico':
      return mandar({ accion: 'automatico', automatico: v === 'si' });
    case 'foto':
      return ventanaFoto(id);
    case 'no-puedo':
      return ventanaNoPuedo(P.pedidos.find((x) => x.id === id));
    case 'no-llego':
      return mandar({ accion: 'pago-no-llega', id });
    case 'pausa':
      return mandar({ accion: 'pausa', pausado: !P.pausado });
    case 'quedan':
      return ventanaQuedan();
    case 'anotar':
      return ventanaAnotar();
    case 'cerrar':
      return ventanaCerrar();
    case 'corte':
      return ventanaCorte(id);
    case 'pagado':
      return mandar({ accion: 'pagado', id, pagado: true });
    case 'estado': {
      const p = P.pedidos.find((x) => x.id === id);
      // No se le impide, pero si es para otro día se le pregunta: no vaya a avisarle al cliente antes de tiempo.
      if (['listo', 'entregado'].includes(v) && p.estado !== 'entregado' && p.dia && p.dia > dentroDe(0)) {
        const para = `Este pedido es para el ${fechaLarga(p.dia)}${p.hora ? ` a las ${hora12(p.hora)}` : ''}, todavía no es el día.`;
        if (!confirm(v === 'listo' ? `${para} ¿Seguro que ya está listo? ${p.nombre} va a ver que ya puede ${p.modo === 'domicilio' ? 'recibirlo' : 'pasar por él'}.` : `${para} ¿Seguro que ya lo entregaste?`)) return;
      }
      b.disabled = true;
      // Al regresar un pedido entregado se borra también el «pagado» que se puso en ese mismo botón.
      const pagado = b.dataset.pagado === 'true' ? true : (p.estado === 'entregado' && v === 'listo' && p.pago === 'efectivo') || v === 'por_pagar' ? false : undefined;
      if (!(await mandar({ accion: 'estado', id, estado: v, pagado }))) b.disabled = false;
    }
  }
}
