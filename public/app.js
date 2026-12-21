// ============================================================================
// app.js · Interfaz móvil de "Abre tu cocina" (sin frameworks, sin build)
// ----------------------------------------------------------------------------
// Flujo de pantallas (E.fase):
//   inicio → trabajando → entrevista (4 pasos) → trabajando → resultados (pestañas)
//
// Ideas clave para quien estudia este archivo:
// 1. Todo el estado vive en un objeto `E` que se guarda en localStorage. Si se
//    recarga la página, la persona continúa donde iba. Con cuenta, la cocina también
//    se guarda en el servidor (subirCocina), que es quien actualiza el menú publicado.
// 2. Los campos del formulario llevan `data-p="ruta.del.dato"` y `data-t` (tipo).
//    Un solo listener de "input" escribe en E.registro con setPath(), así que
//    agregar un campo nuevo es agregar el HTML con su data-p.
// 3. Los botones llevan `data-a="accion"` y un solo listener de "click" los
//    resuelve en un switch. Buscar `case 'nombre-accion'` lleva a su lógica.
// 4. Las cuentas NO se hacen aquí: se llama a lib/costos.js. El menú y el cartel
//    se derivan siempre de E.registro con lib/esquema.js (una sola fuente de verdad).
// 5. El agente vive en el servidor (/api/agente). Este archivo solo le manda el
//    relato o el registro aprobado y muestra lo que el agente hizo.
// 6. Para usar el asistente con IA, la persona confirma su correo y deja cómo le dicen
//    y su WhatsApp (fase 'registro'). Si la IA falla,
//    NUNCA se cambia su historia por un guion: se le deja llenar su menú a mano.
// 7. Textos para la persona sin palabras técnicas ("IA", "agente", "app"): esas
//    solo aparecen en la pestaña «Por dentro», pensada para quien evalúa o estudia.
// 8. Pocas palabras en pantalla: el porqué de cada cosa va en un «?» (lib/ayudas.js) y la guía
//    paso a paso está en lib/guia.js.
// ============================================================================

import { analizarProducto, mxn, LIMITES, esNumero } from './lib/costos.js';
import {
  productoVacio, registroVacio, menuPublico, specCartel, textoCompartir, codificar, DIAS, PAGOS, NOMBRE_CANAL, MAX_PRODUCTOS, MAX_INGREDIENTES, MAX_OPCIONES, bloqueosPublicar, transferenciaLista, DESTACADOS,
} from './lib/esquema.js';
import { clabeValida, bancoDeClabe, soloDigitos } from './lib/clabe.js';
import { dibujarCartel } from './lib/cartel.js';
import { RECURSOS, listaRecursos } from './lib/recursos.js';
import { AYUDAS, duda } from './lib/ayudas.js';
import { abrirGuia, GUIAS } from './lib/guia.js';
import { acomodarFoto, cargarFotos, urlFoto } from './lib/foto.js';
import { legible } from './lib/color.js';
import { dibujarImagenMenu } from './lib/imagen-menu.js';
import { dibujarTarjetaQR } from './lib/tarjeta-qr.js';
import { abrirPuesto } from './puesto.js';
import { completarHorario, diasParaPedir, ventanaPedidos, ahoraEn, fechaLarga, fechaTexto, hora12, horasTexto, porTanda, esFecha, sumarDias, moverTanda, proximasTandas, errorTanda, CADA } from './lib/ventas.js';

// ---------------- Estado ----------------
const CLAVE = 'abre-tu-cocina:v1';
const app = document.getElementById('app');
const pie = document.getElementById('pie');
const inicial = () => ({
  fase: 'inicio', relato: '', registro: null, preguntas: [], mensaje: '', paso: 0,
  acciones: { entender: null, generar: null }, pestana: 'menu', sim: { cant: {}, jornadas: null },
  publicado: null, // { slug, url } del enlace corto
  cocinaId: null, // identificador de esta cocina en su cuenta
  nube: null, // { version, firma } de lo último que el servidor guardó
});
let E = cargar();
let servidor = { ia: false, cocinasMax: 2, modelo: '' };
// Sesión de la cuenta: { token, alias, whatsapp, correo, quedan, correoVerificado, cambioCorreo }.
// Se guarda aparte del borrador.
const CLAVE_SESION = 'abre-tu-cocina:sesion';
let sesion = (() => {
  try {
    return JSON.parse(localStorage.getItem(CLAVE_SESION)) || null;
  } catch {
    return null;
  }
})();
// Llave anónima de este celular: identifica al dueño de sus enlaces cortos aunque no se registre.
const LLAVE_DISPOSITIVO = (() => {
  let k = localStorage.getItem('abre-tu-cocina:dispositivo');
  if (!k) {
    k = crypto.randomUUID ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
    localStorage.setItem('abre-tu-cocina:dispositivo', k);
  }
  return k;
})();
function guardarSesion(s) {
  sesion = s;
  if (s) localStorage.setItem(CLAVE_SESION, JSON.stringify(s));
  else localStorage.removeItem(CLAVE_SESION);
  pintarPastilla();
}

function cargar() {
  try {
    const s = JSON.parse(localStorage.getItem(CLAVE));
    if (s?.ejemplo) return inicial(); // los ejemplos de antes ya no existen
    if (s && s.fase) return { ...inicial(), ...s, fase: s.fase === 'trabajando' ? (s.registro ? 'entrevista' : 'inicio') : s.fase };
  } catch {}
  return inicial();
}
function guardar() {
  // Las horas de venta son las de su celular, no las del servidor.
  if (E.registro?.horario) E.registro.horario.zonaHoraria ||= Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  localStorage.setItem(CLAVE, JSON.stringify(E));
  programarSubida(6000); // por si se queda a medio escribir; al salir del campo se sube enseguida
}

// ---------------- Utilidades ----------------
const h = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const val = (v) => (v === null || v === undefined ? '' : h(v));

function setPath(obj, ruta, valor) {
  const k = ruta.split('.');
  let o = obj;
  for (let i = 0; i < k.length - 1; i++) o = o[k[i]];
  o[k[k.length - 1]] = valor;
}
function getPath(obj, ruta) {
  return ruta.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2200);
}

async function copiar(texto) {
  try {
    await navigator.clipboard.writeText(texto);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = texto;
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    if (!ok) {
      // No se dice «Copiado» si no se copió: se deja el texto a la vista para copiarlo a mano.
      const v = ventana(`<h3>Cópialo a mano</h3><p class="peq">Tu celular no nos dejó copiarlo. Deja el dedo sobre el texto y elige «Copiar».</p><div class="copiable a-mano">${h(texto)}</div>`);
      getSelection().selectAllChildren(v.querySelector('.copiable'));
      return;
    }
  }
  toast('Copiado ✓');
}

/** Ventana sencilla encima de la pantalla, con su botón para cerrar. */
function ventana(html, salir = 'Cerrar') {
  const v = document.createElement('dialog');
  v.className = 'ventana';
  v.innerHTML = `${html}<form method="dialog"><button class="btn sec ancho">${salir}</button></form>`;
  v.addEventListener('close', () => v.remove());
  document.body.appendChild(v);
  v.showModal();
  return v;
}

/** Saca la llave aunque peguen el mensaje completo de WhatsApp (el campo junta los renglones: «…9P9GPara abrir»). */
const buscarLlave = (t) => (/\b[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4}/i.exec(t)?.[0] || t).trim();

function descargar(nombre, blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 1000);
}

function slugArchivo(s) {
  return (s || 'mi-cocina').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'mi-cocina';
}

// ---------------- Servidor ----------------
async function estadoServidor() {
  try {
    servidor = await (await fetch('/api/agente')).json();
  } catch {
    servidor = { ia: false };
  }
  if (sesion?.token) {
    // Refresca cuántas cocinas le quedan; si la sesión ya no existe, se olvida.
    const r = await fetch('/api/cuenta', { headers: { 'x-sesion': sesion.token } }).catch(() => null);
    if (r?.status === 401) guardarSesion(null);
    else if (r?.ok) guardarSesion({ ...sesion, ...(await r.json()) });
  }
  pintarPastilla();
}

function pintarPastilla() {
  const p = document.getElementById('pastilla-modo');
  p.className = 'pastilla' + (sesion ? ' ia' : '');
  p.textContent = sesion ? sesion.alias : 'Entrar';
  p.setAttribute('aria-label', sesion ? 'Mi cuenta' : 'Entrar a mi cuenta');
}

const usaIA = () => servidor.ia;

/** sinIA: usa las mismas cuentas y herramientas, con textos sencillos en lugar del modelo. */
async function llamarAgente(cuerpo, { sinIA = false } = {}) {
  const ejemplo = sinIA || !usaIA();
  const headers = { 'content-type': 'application/json' };
  if (sesion?.token) headers['x-sesion'] = sesion.token;
  const r = await fetch('/api/agente', { method: 'POST', headers, body: JSON.stringify({ ...cuerpo, ejemplo }) });
  const datos = await r.json().catch(() => ({ error: 'No pudimos conectarnos. Revisa tu internet.', manual: true }));
  if (!r.ok) throw Object.assign(new Error(datos.error || 'Algo falló'), { registro: datos.registro, cupo: datos.cupo, manual: datos.manual !== false });
  if (typeof datos.quedan === 'number' && sesion) guardarSesion({ ...sesion, quedan: datos.quedan });
  return datos;
}

// ---------------- Guardar en la cuenta ----------------
// Los borradores sin cuenta viven solo en este celular.
async function api(ruta, cuerpo, extra = {}) {
  const r = await fetch(ruta, {
    method: cuerpo ? 'POST' : 'GET',
    headers: { 'content-type': 'application/json', 'x-dispositivo': LLAVE_DISPOSITIVO, ...(sesion?.token ? { 'x-sesion': sesion.token } : {}) },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    ...extra,
  });
  const d = await r.json().catch(() => ({}));
  return { status: r.status, ok: r.ok, d };
}

// Un borrador en blanco no se sube: llenaría la cuenta de cocinas sin nombre.
const conAlgo = (r) => Boolean(r?.negocio.nombre.trim() || r?.productos.some((p) => p.nombre.trim()));
const seGuarda = () => Boolean(sesion?.token && E.registro && (E.cocinaId || conAlgo(E.registro)));
const hayCambios = () => seGuarda() && E.nube?.firma !== JSON.stringify(E.registro);
let relojSubida;
let subiendo = null;
function programarSubida(ms) {
  if (!hayCambios()) return;
  pintarNube('Guardando…');
  clearTimeout(relojSubida);
  relojSubida = setTimeout(subirCocina, ms);
}
function pintarNube(texto, alerta = false) {
  const n = document.getElementById('nube');
  n.textContent = texto;
  n.className = 'nube' + (alerta ? ' alerta' : '');
}

/** Sube la cocina si cambió. Devuelve true si el servidor ya tiene lo último. */
function subirCocina(opciones = {}) {
  clearTimeout(relojSubida);
  subiendo = (subiendo || Promise.resolve()).then(() => subirAhora(opciones));
  return subiendo;
}
async function subirAhora({ keepalive = false } = {}) {
  if (!seGuarda()) return false;
  if (!hayCambios()) return true;
  const e = E; // si abre otra cocina mientras sube, el resultado es de esta
  e.cocinaId ||= crypto.randomUUID ? crypto.randomUUID() : LLAVE_DISPOSITIVO.slice(0, 8) + Date.now().toString(16).padStart(24, '0');
  const firma = JSON.stringify(e.registro);
  let res;
  try {
    res = await api('/api/cocina', { id: e.cocinaId, registro: e.registro, version: e.nube?.version || 0, slug: e.publicado?.slug }, { keepalive: keepalive && firma.length < 50000 });
  } catch {
    pintarNube('Sin internet: guardado en este celular', true);
    return false;
  }
  const { status, d } = res;
  if (status === 401) {
    guardarSesion(null);
    pintarNube('Entra a tu cuenta para guardar', true);
    return false;
  }
  if (status === 409 && d.cocina) {
    ponerCocina(e, { ...d.cocina, url: d.url });
    if (E === e) {
      guardarLocal();
      pintarNube('Guardado ✓');
      render();
      toast('Esta cocina se cambió en otro celular. Te mostramos lo más nuevo.');
    }
    return false;
  }
  if (d.borrada) {
    if (E === e) {
      E = inicial();
      guardarLocal();
      pintarNube('');
      render();
      toast('Esta cocina se borró en otro celular.');
    }
    return false;
  }
  sinLugar = Boolean(d.lleno);
  if (d.limiteProductos && sesion) guardarSesion({ ...sesion, limites: { ...sesion.limites, productos: d.limiteProductos } });
  if (!res.ok) {
    pintarNube(d.error || 'No se pudo guardar', true);
    if (d.limiteProductos && avisadaProductos !== e.cocinaId && E === e) {
      avisadaProductos = e.cocinaId; // una vez por cocina, no en cada letra
      if (!document.querySelector('dialog[open]')) ventana(`<h3>Son muchos productos</h3><p>${h(d.error)}</p>`, 'Entendido');
      render({ mantenerScroll: true });
    }
    if (sinLugar && avisadaLlena !== e.cocinaId && e.fase !== 'cuenta') {
      avisadaLlena = e.cocinaId; // una vez por borrador, no en cada letra
      ventanaLleno();
    }
    return false;
  }
  e.nube = { version: d.version, firma };
  e.publicado = d.slug ? { slug: d.slug, url: d.url } : null;
  if (E !== e) return true;
  guardarLocal();
  if (d.pendientes?.length) pintarNube(`Guardado, pero tu menú sigue como estaba: ${d.pendientes[0].toLowerCase()}`, true);
  else if (hayCambios()) programarSubida(400);
  else pintarNube(d.slug ? 'Guardado ✓ Tu menú ya está al día' : 'Guardado ✓');
  return true;
}
// Cada cuenta tiene un máximo de cocinas (server/cocinas.mjs). La que no cabe se queda en este celular.
let sinLugar = false;
let avisadaLlena = '';
let avisadaProductos = '';
const porQueNoSeGuardo = () => (sinLugar ? 'Esta cocina no cabe en tu cuenta. Borra una en «Mi cuenta».' : 'Tienes cambios sin guardar. Revisa tu internet e intenta otra vez.');
function ventanaLleno(max = 2) {
  if (document.querySelector('dialog[open]')) return;
  ventana(`<h3>Ya tienes ${max} cocinas</h3><p>Es lo más que puedes tener. Borra una que ya no uses y listo.</p><button class="btn prim ancho grande" data-a="mi-cuenta" data-cierra style="margin-bottom:10px">Ver mis cocinas</button>`);
}
/** Antes de empezar otra cocina. Sin internet no estorba: el servidor lo vuelve a revisar al guardar. */
async function hayLugar() {
  if (!sesion?.token) return true;
  const { ok, d } = await api('/api/cocinas').catch(() => ({ d: {} }));
  if (!ok || d.cocinas.length < d.max) return true;
  ventanaLleno(d.max);
  return false;
}
const guardarLocal = () => localStorage.setItem(CLAVE, JSON.stringify(E));

/** Pone en `e` una cocina tal como la tiene el servidor. */
function ponerCocina(e, c) {
  Object.assign(e, { registro: c.registro, cocinaId: c.id, nube: { version: c.version, firma: JSON.stringify(c.registro) }, publicado: c.slug ? { slug: c.slug, url: c.url } : null });
}
function abrirCocina(c) {
  const e = inicial();
  ponerCocina(e, c);
  e.fase = c.slug ? 'resultados' : 'entrevista';
  E = e;
  guardarLocal();
  render();
}

// Si cierra o cambia de aplicación a medio cambio, se sube en ese momento.
document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && subirCocina({ keepalive: true }));
window.addEventListener('online', () => subirCocina());

/** Trae lo que cambió en otro lado (otro celular o su asistente), si aquí no hay nada sin guardar. */
async function traerCambios() {
  if (!sesion?.token || !E.cocinaId || !E.nube || hayCambios()) return;
  const e = E;
  const { d } = await api('/api/cocinas').catch(() => ({ d: {} }));
  const c = d.cocinas?.find((x) => x.id === e.cocinaId);
  if (E !== e || hayCambios() || !(c?.version > e.nube.version) || document.querySelector('dialog[open]')) return;
  ponerCocina(e, c);
  guardarLocal();
  if (['entrevista', 'resultados'].includes(e.fase)) render({ mantenerScroll: true });
}
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && traerCambios());

/** Da enlace corto (/m/nombre) a la cocina guardada en su cuenta. */
let publicando = null;
function publicarMenu(opciones = {}) {
  publicando ||= publicarMenuAhora(opciones).finally(() => (publicando = null));
  return publicando;
}
async function publicarMenuAhora({ silencioso = false }) {
  const menu = menuActual();
  if (!menu.productos.length) return null;
  if (enlaceListo()) return E.publicado;
  if (!sesion?.token) return null; // la pantalla le ofrece crear su cuenta
  const e = E;
  try {
    if (!(await subirCocina())) throw new Error(porQueNoSeGuardo());
    if (e.publicado) return e.publicado;
    const r = await api('/api/publicar', { cocina: e.cocinaId });
    if (r.status === 401) guardarSesion(null);
    if (!r.ok) throw new Error(r.d.error);
    e.publicado = { slug: r.d.slug, url: r.d.url };
    if (E === e) guardarLocal();
    return e.publicado;
  } catch (err) {
    if (!silencioso) toast(err.message || 'No se pudo crear tu enlace');
    return null;
  }
}

// ---------------- Derivados ----------------
function analisis() {
  return E.registro.productos.map((p) => analizarProducto(p, E.registro.meta));
}
function menuActual() {
  return menuPublico(E.registro).menu;
}
/** Enlace largo: el menú completo viaja dentro del #hash. Funciona sin servidor, pero no se muestra
 *  a nadie (espanta). Se usa para la vista previa, que no acepta pedidos. */
function enlaceLargo(menu = menuActual()) {
  return `${location.origin}/menu.html#m=${codificar(menu)}`;
}
/** ¿El enlace corto ya sirve? El servidor lo mantiene al día. Uno hecho antes de las cuentas (sin `nube`) ya no
 *  se actualiza solo: primero hay que crear la cuenta, que lo conserva. */
const enlaceListo = () => Boolean(E.publicado && E.nube);
/** Enlace para pedir: el corto si ya existe; si no, el largo. */
function enlaceMenu(menu = menuActual()) {
  return enlaceListo() ? E.publicado.url : enlaceLargo(menu);
}
/** Enlace para poner en textos que la persona copia: solo el corto. */
function enlaceTexto(menu = menuActual()) {
  const e = enlaceMenu(menu);
  return e.includes('/m/') ? e : '(aquí va tu enlace: créalo en «Compartir»)';
}
const bloqueosGenerar = () => bloqueosPublicar(E.registro);

/** Lleva a la persona al dato que falta, en lugar de dejarle un botón apagado. */
function irAlDato(campo) {
  campo = { 'horario.horas': 'horario.abre', 'horario.fecha': 'horario.desde' }[campo] || campo;
  E.fase = 'entrevista';
  E.paso = etapaDeCampo(campo);
  guardar();
  render();
  const i = campo.match(/^productos\.(\d+)\.precioManual$/)?.[1];
  const destino = i !== undefined ? document.getElementById(`precio-${i}`) : document.querySelector(`[data-p="${campo}"]`);
  if (i === undefined && destino) enfocar(`[data-p="${campo}"]`);
  else destino?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  const marco = destino?.closest('.tarjeta');
  marco?.classList.add('mira');
  setTimeout(() => marco?.classList.remove('mira'), 2600);
}

// ---------------- Router de vistas ----------------
// mantenerScroll: para cambios dentro de la misma pantalla (agregar un ingrediente, elegir un día…)
// la pantalla NO debe brincar hacia arriba: la persona pierde dónde iba.
function render({ mantenerScroll = false } = {}) {
  const y = window.scrollY;
  pie.innerHTML = '';
  if (E.fase === 'inicio') vistaInicio();
  else if (E.fase === 'trabajando') vistaTrabajando();
  else if (['registro', 'entrar', 'correo'].includes(E.fase)) vistaAcceso();
  else if (E.fase === 'cuenta') vistaCuenta();
  else if (E.fase === 'entrevista') vistaEntrevista();
  else if (E.fase === 'resultados') vistaResultados();
  else if (E.fase === 'puesto') vistaPuesto();
  ofrecerGuia();
  window.scrollTo(0, mantenerScroll ? y : 0);
}

const guiaDe = () => (E.fase === 'entrevista' ? `paso${E.paso}` : E.fase);
let relojGuia;
/** El botón «Guía» está siempre que haya una. La primera vez que entra a su cocina se abre sola. */
function ofrecerGuia() {
  const g = guiaDe();
  document.getElementById('ver-guia').hidden = !GUIAS[g];
  clearTimeout(relojGuia);
  if (!['paso0', 'resultados'].includes(g)) return;
  const vistas = (localStorage.getItem('abre-tu-cocina:guias') || '').split(' ');
  if (vistas.includes(g)) return;
  relojGuia = setTimeout(() => {
    if (guiaDe() !== g || document.querySelector('dialog[open]') || !abrirGuia(g)) return;
    localStorage.setItem('abre-tu-cocina:guias', [...vistas, g].join(' ').trim());
  }, 700);
}
document.getElementById('ver-guia').addEventListener('click', () => abrirGuia(guiaDe()) || toast('Aquí no hay nada que explicar todavía.'));

/** Lleva el cursor al campo nuevo (por ejemplo, el ingrediente recién agregado) sin mover de más la pantalla. */
function enfocar(selector) {
  const el = document.querySelector(selector);
  if (!el) return;
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block: 'center', behavior: 'smooth' });
}

// ---------------- 1. Inicio ----------------
// Portada que se entiende casi sin leer: 3 pasos con imagen y lo que te llevas.
// Las imágenes viven en /img; si falta alguna, se ve el emoji.
const PASOS_PORTADA = [
  ['cuenta', '🍲', 'Cuenta', 'qué cocinas'],
  ['revisa', '📝', 'Revisa', 'tus precios'],
  ['comparte', '📲', 'Comparte', 'por WhatsApp'],
];
const ENTREGAS = [
  ['menu', '🍔', 'Menú para pedir'],
  ['cartel', '🖼️', 'Cartel para anunciar'],
  ['costos', '🔒', 'Tus cuentas, solo para ti'],
];
const ilustracion = (nombre, emoji) => `<span class="ilus"><img src="/img/${nombre}.png" alt="" onerror="this.remove()"><span class="emo">${emoji}</span></span>`;

const VIDEO = 'uRmRh4h8dAQ'; // video de la portada en YouTube: para cambiarlo, solo esta clave

function vistaInicio() {
  app.innerHTML = `
    <section class="portada">
      <img class="puesto" src="/img/puesto.png" alt="" width="345" height="174">
      <h1>De tu cocina <span class="resalta">a WhatsApp</span></h1>
      <ol class="tres-pasos">${PASOS_PORTADA.map(([n, e, t, s]) => `<li class="p-${n}">${ilustracion('paso-' + n, e)}<b>${t}</b><small>${s}</small></li>`).join('')}</ol>
      <ul class="entregas">${ENTREGAS.map(([n, e, t]) => `<li>${ilustracion('entrega-' + n, e)}<span>${t}</span></li>`).join('')}</ul>
    </section>
    <div class="tarjeta">
      <label class="campo" for="relato"><span>¿Qué cocinas?</span></label>
      <p class="peq consejo-relato">Cuéntalo como se lo dirías a una amiga: qué vendes, qué lleva, cuánto te cuesta, en cuánto lo das y qué días. <b>Entre más le cuentes, más se llena solo tu menú</b>; luego tú revisas los detalles.</p>
      <textarea id="relato" maxlength="2500" placeholder="Ej. Hago pozole rojo los domingos. El litro me sale en 45 pesos y lo quiero dar en 90…">${h(E.relato)}</textarea>
      <div class="fila-relato"><button type="button" class="btn sec chico" id="dictar" hidden>🎤 Dictar</button><span class="peq" id="estado-dictado" aria-live="polite"></span><span class="peq"><span id="cuenta">${E.relato.length}</span>/2500</span></div>
      <div id="err"></div>
      <button class="btn prim ancho grande" data-a="entender">Arma tu menú →</button>
      <p class="centro" style="margin:12px 0 0"><button class="btn-txt" data-a="a-mano">Prefiero llenarlo yo</button></p>
      <p class="peq centro">Gratis · Sin instalar nada</p>
    </div>
    <div class="tarjeta">
      <h3>Mira cómo funciona</h3>
      <div class="video"><iframe src="https://www.youtube-nocookie.com/embed/${VIDEO}" title="Cómo funciona Abre tu cocina" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allow="encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe></div>
    </div>
    ${E.registro ? `<p style="margin-top:18px"><button class="btn sec ancho" data-a="continuar">Seguir con «${h(E.registro.negocio.nombre || 'mi borrador')}»</button></p>` : ''}
  `;
  const ta = document.getElementById('relato');
  const alCambiar = () => {
    E.relato = ta.value;
    document.getElementById('cuenta').textContent = ta.value.length;
    guardar();
  };
  ta.addEventListener('input', alCambiar);
  prepararDictado(ta, alCambiar);
}

// Dictar con el reconocimiento de voz del navegador (Chrome, Edge, Safari). Es gratis: no pasa por nuestra IA.
// En el celular el teclado ya trae micrófono; esto es sobre todo para la computadora.
let dictado = null;
function prepararDictado(ta, alCambiar) {
  const Voz = window.SpeechRecognition || window.webkitSpeechRecognition;
  const boton = document.getElementById('dictar');
  const estado = document.getElementById('estado-dictado');
  dictado?.abort(); // si se volvió a pintar la pantalla a media grabación
  dictado = null;
  if (!Voz || !boton) return;
  boton.hidden = false;
  const parar = () => dictado?.stop();
  boton.onclick = () => {
    if (dictado) return parar();
    const r = new Voz();
    r.lang = 'es-MX';
    r.continuous = true;
    r.interimResults = true;
    const base = ta.value ? ta.value.replace(/\s*$/, ' ') : '';
    let dicho = '';
    r.onresult = (ev) => {
      if (!ta.isConnected) return r.abort(); // ya se fue a otra pantalla
      let tentativo = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const t = ev.results[i][0].transcript;
        if (ev.results[i].isFinal) dicho += t.trim() + ' ';
        else tentativo += t;
      }
      ta.value = (base + dicho + tentativo).slice(0, ta.maxLength);
      alCambiar();
    };
    r.onerror = (ev) => {
      estado.textContent = ev.error === 'not-allowed' || ev.error === 'service-not-allowed' ? 'Da permiso al micrófono para dictar.' : ev.error === 'no-speech' ? 'No te escuché. Toca 🎤 y habla.' : 'No se pudo dictar. Escríbelo.';
    };
    r.onend = () => {
      dictado = null;
      boton.textContent = '🎤 Dictar';
      boton.classList.remove('grabando');
      if (!estado.textContent.startsWith('No') && !estado.textContent.startsWith('Da')) estado.textContent = '';
      ta.value = ta.value.trimEnd();
      alCambiar();
    };
    try {
      r.start();
    } catch {
      return void (estado.textContent = 'No se pudo dictar. Escríbelo.');
    }
    dictado = r;
    estado.textContent = 'Te escucho… habla con calma.';
    boton.textContent = '⏹ Ya terminé';
    boton.classList.add('grabando');
  };
}

// ---------------- 1b. Entrar y registrarse ----------------
// Todo empieza con el correo: le llega un código de 6 números y con él entra. Si ese correo no tenía
// cuenta, solo faltan su apodo y su WhatsApp. No hay contraseñas. Las fases 'entrar', 'registro' y
// 'correo' (cambiarlo desde Mi cuenta) comparten estas pantallas; `acceso.paso` dice en cuál va.
// Se guarda en la pestaña porque al ir por el código a su correo el celular puede recargar la página.
const CLAVE_ACCESO = 'abre-tu-cocina:acceso';
let acceso = (() => {
  try {
    return JSON.parse(sessionStorage.getItem(CLAVE_ACCESO)) || { paso: 'correo' };
  } catch {
    return { paso: 'correo' };
  }
})();
function irPaso(paso, cambios = {}) {
  acceso = { ...acceso, ...cambios, paso };
  guardarAcceso();
  render();
}
function guardarAcceso() {
  try {
    sessionStorage.setItem(CLAVE_ACCESO, JSON.stringify(acceso));
  } catch {}
}

const errorAcceso = (t, botones = '') => {
  const caja = document.getElementById('err');
  if (caja) caja.innerHTML = `<div class="error-caja" role="alert">${h(t)}${botones}</div>`;
};

/** Manda un formulario de acceso: un envío a la vez y el error a la vista. Devuelve la respuesta si salió bien. */
async function pedirAcceso(ruta, datos, boton) {
  if (boton?.disabled) return null;
  if (boton) boton.disabled = true;
  document.getElementById('err')?.replaceChildren();
  const r = await api(ruta, datos).catch(() => ({ d: { error: 'No pudimos conectarnos. Revisa tu internet.' } }));
  if (r.ok) return r.d;
  if (boton) boton.disabled = false;
  if (r.d.sinPase) irPaso('correo', { pase: null });
  if (r.d.conCorreo) return errorAcceso(`${r.d.error} ¿Es tuya? Entra con ella.`, '<div class="botones" style="margin-top:8px"><button type="button" class="btn prim chico" data-a="acceso-ese-correo">Mandar el código a ese correo</button></div>');
  errorAcceso(r.d.error || 'Algo falló. Intenta otra vez.', r.d.sinCorreo ? '<div class="botones" style="margin-top:8px"><button type="button" class="btn sec chico" data-a="acceso-ayuda">Pedir ayuda</button></div>' : '');
  return null;
}

function formulario(id, alEnviar) {
  const form = document.getElementById(id);
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    alEnviar(Object.fromEntries(new FormData(form)), form.querySelector('button[type=submit]'));
  });
  return form;
}

const PASOS_ACCESO = { correo: pasoCorreo, enlace: pasoEnlace, wa: pasoWhatsApp, codigo: pasoCodigo, datos: pasoDatos, ayuda: pasoAyuda, 'ayuda-lista': pasoAyudaLista, llave: pasoLlave };
function vistaAcceso() {
  if (acceso.paso === 'datos' && !acceso.pase) acceso.paso = 'correo';
  if (E.fase === 'correo' && !['correo', 'codigo'].includes(acceso.paso)) acceso.paso = 'correo';
  (PASOS_ACCESO[acceso.paso] || pasoCorreo)();
}

function pasoCorreo() {
  const cambio = E.fase === 'correo';
  const nueva = E.fase === 'registro';
  app.innerHTML = `
    <h2 style="margin-top:12px">${cambio ? 'Tu correo' : nueva ? `Antes de armar ${E._despues === 'publicar' ? 'tu enlace' : 'tu menú'}…` : 'Entra a tu cocina'}</h2>
    <p class="sub">${cambio ? 'Con él entras a tu cocina desde cualquier celular.' : nueva ? 'Es <b>gratis</b>. Así guardamos tu cocina y no la pierdes.' : 'Te mandamos un código. No necesitas contraseña.'}</p>
    <form class="tarjeta" id="form-correo" novalidate>
      <label class="campo"><span>Tu correo</span>
        <input type="email" name="correo" inputmode="email" autocomplete="email" autocapitalize="none" spellcheck="false" maxlength="120" placeholder="nombre@gmail.com" value="${h(acceso.correo || '')}"></label>
      <div id="err"></div>
      <button class="btn prim ancho grande" type="submit">Mandarme el código →</button>
    </form>
    ${cambio
      ? '<p class="centro"><button class="btn-txt" data-a="mi-cuenta">← Volver</button></p>'
      : `<p class="centro"><button class="btn-txt" data-a="acceso-wa">No me acuerdo de mi correo</button></p>
    <p class="centro"><button class="btn-txt" data-a="acceso-ayuda">Ya no puedo abrir ese correo</button></p>
    ${nueva ? '' : '<p class="centro"><button class="btn-txt" data-a="acceso-llave">Tengo una llave de antes</button></p>'}`}`;
  formulario('form-correo', async ({ correo }, boton) => {
    const d = await pedirAcceso(cambio ? '/api/cuenta/correo' : '/api/codigo', { correo }, boton);
    if (d) irPaso('codigo', { correo: d.para, para: d.para, whatsapp: '' });
  });
}

function pasoWhatsApp() {
  app.innerHTML = `
    <h2 style="margin-top:12px">¿No te acuerdas de tu correo?</h2>
    <p class="sub">Escribe el WhatsApp de tu cuenta y mandamos el código al correo que registraste.</p>
    <form class="tarjeta" id="form-wa" novalidate>
      <label class="campo"><span>Tu WhatsApp</span>
        <input type="tel" name="whatsapp" inputmode="tel" autocomplete="tel" maxlength="20" placeholder="10 dígitos" value="${h(acceso.whatsapp || '')}"></label>
      <div id="err"></div>
      <button class="btn prim ancho grande" type="submit">Mandarme el código →</button>
    </form>
    <p class="centro"><button class="btn-txt" data-a="acceso-correo">← Volver</button></p>`;
  formulario('form-wa', async ({ whatsapp }, boton) => {
    const d = await pedirAcceso('/api/codigo', { whatsapp }, boton);
    if (d) irPaso('codigo', { para: d.para, whatsapp });
  });
}

function pasoCodigo() {
  const cambio = E.fase === 'correo';
  const quien = acceso.whatsapp ? { whatsapp: acceso.whatsapp } : { correo: acceso.correo };
  app.innerHTML = `
    <h2 style="margin-top:12px">Revisa tu correo</h2>
    <p class="sub">Mandamos 6 números a <b>${h(acceso.para)}</b>.</p>
    <form class="tarjeta" id="form-codigo" novalidate>
      <label class="campo"><span>Escribe los 6 números</span>
        <input type="text" class="codigo" name="codigo" inputmode="numeric" autocomplete="one-time-code" maxlength="12" placeholder="••••••"></label>
      <div id="err"></div>
      <button class="btn prim ancho grande" type="submit">${cambio ? 'Confirmar' : 'Entrar'} →</button>
      <p class="peq centro" style="margin:12px 0 0">¿No te llega? Busca en <b>Spam</b> o correo no deseado. Si está ahí, toca <b>«No es spam»</b> y los siguientes te llegarán mejor.</p>
    </form>
    <p class="centro"><button class="btn-txt" data-a="acceso-reenviar">Mandar otro código</button> · <button class="btn-txt" data-a="acceso-correo">Cambiar el correo</button></p>
    ${cambio ? '' : '<p class="centro"><button class="btn-txt" data-a="acceso-ayuda">Ya no puedo abrir ese correo</button></p>'}`;
  const form = formulario('form-codigo', async ({ codigo }, boton) => {
    const d = await pedirAcceso(cambio ? '/api/cuenta/correo' : '/api/entrar', { ...quien, codigo }, boton);
    if (!d) return;
    if (d.nueva) return irPaso('datos', { pase: d.pase, correo: d.correo });
    olvidarAcceso();
    const { ok, ...cuenta } = d;
    guardarSesion({ ...sesion, ...cuenta });
    if (!cambio) return trasEntrar();
    toast('Listo: ya entras con ese correo');
    E.fase = 'cuenta';
    guardar();
    render();
  });
  // Con los 6 números completos entra solo; también si pega «Tu código es 123 456».
  form.codigo.addEventListener('input', () => {
    const n = form.codigo.value.replace(/\D/g, '').slice(0, 6);
    if (form.codigo.value !== n) form.codigo.value = n;
    if (n.length === 6) form.requestSubmit();
  });
  form.codigo.focus();
}

// Llegó por el botón de su correo. Entra hasta que toca «Entrar»: algunos correos abren los enlaces solos
// para revisarlos, y así no lo gastan.
function pasoEnlace() {
  app.innerHTML = `
    <h2 style="margin-top:12px">Ya casi entras</h2>
    <p class="sub">Toca el botón para abrir tu cocina aquí.</p>
    <form class="tarjeta" id="form-enlace" novalidate>
      <div id="err"></div>
      <button class="btn prim ancho grande" type="submit">Entrar a mi cocina →</button>
    </form>
    <p class="centro"><button class="btn-txt" data-a="acceso-correo">Pedir otro correo</button></p>${sesion?.token ? '<p class="centro"><button class="btn-txt" data-a="volver-cocina">← Volver a mi cocina</button></p>' : ''}`;
  formulario('form-enlace', async (_, boton) => {
    if (hayCambios() && !(await subirCocina())) return errorAcceso('Tienes cambios sin guardar. Revisa tu internet e intenta otra vez.');
    const d = await pedirAcceso('/api/entrar', { enlace: acceso.enlace }, boton);
    if (!d) return;
    olvidarAcceso();
    const { ok, ...cuenta } = d;
    // Si aquí estaba abierta otra cuenta, su cocina no se mezcla con esta.
    if (sesion?.token && sesion.correo !== cuenta.correo) E = inicial();
    guardarSesion(cuenta);
    await trasEntrar();
  });
}

function olvidarAcceso() {
  acceso = { paso: 'correo' };
  guardarAcceso();
}

// A cambio de usar el asistente gratis deja cómo le dicen y su WhatsApp. No pedimos nombre completo.
function pasoDatos() {
  app.innerHTML = `
    <h2 style="margin-top:12px">Ya casi. ¿Cómo te llamamos?</h2>
    <p class="sub">Tu correo <b>${h(acceso.correo)}</b> quedó confirmado ✓</p>
    <form class="tarjeta" id="form-registro" novalidate>
      <label class="campo"><span>¿Cómo te dicen?</span>
        <input type="text" name="alias" maxlength="40" autocomplete="nickname" placeholder="Ej. Doña Lupe, Tortas El Güero">
        </label>
      <label class="campo"><span>Tu WhatsApp</span>
        <input type="tel" name="whatsapp" inputmode="tel" autocomplete="tel" maxlength="20" placeholder="10 dígitos">
        <small>Aquí te escriben tus clientes.</small></label>
      <label class="casilla"><input type="checkbox" name="acepta"> <span>Leí y acepto el <a href="/privacidad" target="_blank" rel="noopener">aviso de privacidad</a> y las <a href="/terminos" target="_blank" rel="noopener">condiciones del servicio</a>.</span></label>
      <label class="casilla"><input type="checkbox" name="aceptaContacto"> Quiero que me avisen de herramientas nuevas para mi cocina.</label>
      <div id="err"></div>
      <button class="btn prim ancho grande" type="submit">Crear mi cuenta →</button>
    </form>
    <p class="centro"><button class="btn-txt" data-a="acceso-correo">Usar otro correo</button></p>`;
  formulario('form-registro', async (f, boton) => {
    const datos = { pase: acceso.pase, correo: acceso.correo, alias: f.alias, whatsapp: f.whatsapp, acepta: f.acepta === 'on', aceptaContacto: f.aceptaContacto === 'on' };
    const d = await pedirAcceso('/api/registro', datos, boton);
    if (!d) return;
    olvidarAcceso();
    const { ok, ...cuenta } = d;
    guardarSesion(cuenta);
    if (E.registro && !E.registro.pedido.contacto) E.registro.pedido.contacto = datos.whatsapp;
    avisarProspecto(datos);
    await trasEntrar();
  });
}

function pasoAyuda() {
  app.innerHTML = `
    <h2 style="margin-top:12px">Te ayudamos a entrar</h2>
    <p class="sub">Si ya no puedes abrir tu correo, lo cambiamos por otro.</p>
    <form class="tarjeta" id="form-ayuda" novalidate>
      <label class="campo"><span>El WhatsApp de tu cocina</span>
        <input type="tel" name="whatsapp" inputmode="tel" autocomplete="tel" maxlength="20" placeholder="10 dígitos" value="${h(acceso.whatsapp || '')}"></label>
      <label class="campo"><span>Un correo que sí puedas abrir</span>
        <input type="email" name="correo" inputmode="email" autocapitalize="none" spellcheck="false" maxlength="120" placeholder="nombre@gmail.com"></label>
      <label class="campo"><span>¿Qué pasó? (si quieres)</span>
        <input type="text" name="mensaje" maxlength="400" placeholder="Ej. Cambié de celular y también de número"></label>
      <div id="err"></div>
      <button class="btn prim ancho grande" type="submit">Pedir ayuda →</button>
    </form>
    <div class="tarjeta suave peq"><b>¿Tu cocina sigue abierta en otro celular?</b><br>Ahí mismo puedes cambiar tu correo, sin esperar: entra a «Mi cuenta» y toca «Cambiar mi correo».</div>
    <p class="centro"><button class="btn-txt" data-a="acceso-correo">← Volver</button></p>`;
  formulario('form-ayuda', async (f, boton) => {
    if (await pedirAcceso('/api/ayuda', f, boton)) irPaso('ayuda-lista', { correo: '', whatsapp: '' });
  });
}

function pasoAyudaLista() {
  app.innerHTML = `
    <div class="exito" style="margin-top:12px"><h2>Recibimos tu mensaje</h2><p>Te llamamos al número de tu cocina para comprobar que eres tú.</p></div>
    <div class="tarjeta"><p>Te vamos a preguntar algo de tu cocina, como tus precios o tus últimos pedidos. <b>Nunca te pediremos códigos ni datos de tu banco.</b></p>
      <p style="margin-bottom:0">Después de la llamada, tu correo nuevo empieza a servir en 24 horas. Esa espera te protege si alguien más quisiera entrar.</p></div>
    <p class="centro"><button class="btn-txt" data-a="acceso-correo">← Volver</button></p>`;
}

// Las cuentas de antes tenían una llave. Entra con ella y se le pide registrar su correo.
function pasoLlave() {
  app.innerHTML = `
    <h2 style="margin-top:12px">Entra con tu llave</h2>
    <p class="sub">Es la última vez que la necesitas: después entras con tu correo.</p>
    <form class="tarjeta" id="form-llave" novalidate>
      <label class="campo"><span>Tu llave</span>
        <input type="text" name="llave" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="600" placeholder="ABCD-EFGH-2345" value="${h(acceso.llave || '')}"></label>
      <div id="err"></div>
      <button class="btn prim ancho grande" type="submit">Entrar →</button>
    </form>
    <p class="centro"><button class="btn-txt" data-a="acceso-correo">← Volver</button></p>`;
  formulario('form-llave', async ({ llave }, boton) => {
    const d = await pedirAcceso('/api/entrar', { llave: buscarLlave(llave) }, boton);
    if (!d) return;
    const { ok, ...cuenta } = d;
    guardarSesion(cuenta);
    olvidarAcceso();
    if (!cuenta.correoVerificado) {
      acceso.correo = cuenta.correo;
      E.fase = 'correo';
      guardar();
      return render();
    }
    await trasEntrar();
  });
}

/** Copia del registro a Netlify Forms (aviso por correo al dueño del proyecto). Fuera de Netlify no hace nada. */
function avisarProspecto(d) {
  const cuerpo = new URLSearchParams({ 'form-name': 'prospecto', alias: d.alias || '', whatsapp: d.whatsapp || '', correo: d.correo || '', novedades: d.aceptaContacto ? 'sí' : 'no' });
  fetch('/', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: cuerpo }).catch(() => {});
}

/** Con la cuenta abierta sigue con lo que estaba haciendo; si no estaba en nada, se abre su cocina más reciente. */
async function trasEntrar() {
  const despues = E._despues;
  const contaba = E.fase === 'registro';
  E._despues = null;
  const borrador = E.registro?.productos.length;
  if (borrador) {
    E.fase = despues === 'publicar' || E.publicado || E.acciones.generar ? 'resultados' : 'entrevista';
    if (despues === 'publicar') E.pestana = 'menu';
    guardar();
    render();
    if (despues === 'publicar') return publicarMenu().then(() => pintarPestana());
    await subirCocina();
    return;
  }
  if (contaba && (E.relato || '').trim().length >= 10) {
    if (sesion.quedan > 0) return entender();
    E.fase = 'inicio';
    guardar();
    render();
    return mostrarSinCupo();
  }
  const { d } = await api('/api/cocinas').catch(() => ({ d: {} }));
  if (d.cocinas?.length) return abrirCocina(d.cocinas[0]);
  E.fase = 'inicio';
  guardar();
  render();
}

// ---------------- 1c. Mi cuenta ----------------
/** Aviso sobre su correo: alguien pidió cambiarlo, o todavía no lo registra. */
function tarjetaCorreo() {
  if (!sesion) return '';
  if (sesion.cambioCorreo)
    return `<div class="tarjeta aviso-correo"><h3>¿Pediste cambiar tu correo?</h3><p>Nos pidieron que tu cuenta se abra con <b>${h(sesion.cambioCorreo.correo)}</b>. Si fuiste tú, no hagas nada.</p><button class="btn prim chico" data-a="no-fui-yo">No fui yo, deténganlo</button></div>`;
  if (!sesion.correoVerificado)
    return `<div class="tarjeta aviso-correo"><h3>Registra tu correo</h3><p>Así puedes volver a entrar a tu cocina si cambias o pierdes este celular.</p><button class="btn prim chico" data-a="cambiar-correo">Registrar mi correo</button></div>`;
  return '';
}

async function vistaCuenta() {
  if (!sesion) {
    E.fase = 'entrar';
    return render();
  }
  app.innerHTML = `
    <h2 style="margin-top:12px">Mi cuenta</h2>
    ${tarjetaCorreo()}
    <div class="tarjeta"><h3>Mis cocinas</h3><div id="mis-cocinas"><p class="peq">Buscando…</p></div></div>
    <form class="tarjeta" id="form-cuenta" novalidate>
      <h3>Mis datos</h3>
      <label class="campo"><span>¿Cómo te dicen?</span><input type="text" name="alias" maxlength="40" value="${h(sesion.alias)}"></label>
      <label class="campo"><span>Tu WhatsApp</span><input type="tel" name="whatsapp" inputmode="tel" maxlength="20" value="${h((sesion.whatsapp || '').replace(/^52(?=\d{10}$)/, ''))}"><small>¿Cambiaste de número? Ponlo aquí y también cambia en tus menús.</small></label>
      <label class="casilla"><input type="checkbox" name="aceptaContacto" ${sesion.aceptaContacto ? 'checked' : ''}> Avísenme de herramientas nuevas para mi cocina.</label>
      <div id="err"></div>
      <button class="btn prim ancho" type="submit">Guardar mis datos</button>
    </form>
    <div class="tarjeta"><h3>Cómo entras</h3>
      ${sesion.correoVerificado ? `<p>Entras con tu correo <b class="correo">${h(sesion.correo)}</b></p><button class="btn sec ancho" data-a="cambiar-correo" style="margin-bottom:8px">Cambiar mi correo</button>` : ''}
      <button class="btn sec ancho" data-a="cerrar-otras">Cerrar mi cuenta en los demás celulares</button>
      <button class="btn sec ancho" data-a="salir" style="margin-top:8px">Salir en este celular</button>
    </div>
    <div class="tarjeta" id="permisos" hidden><h3>🎙️ Conectar un asistente ${duda('asistente')}</h3><p>Para anotar pedidos y cambiar precios hablando. Por ejemplo, con Muse.</p>
      <div id="de-cual"></div><div id="lista-permisos"></div>
      <label class="campo"><span>¿Cómo se llama?</span><input type="text" id="nombre-asistente" maxlength="30" value="Muse"></label>
      <button class="btn sec ancho" data-a="permiso-crear">Darle permiso</button></div>
    <p class="centro"><button class="btn-txt" data-a="volver-cocina">← Volver</button></p>`;
  document.getElementById('form-cuenta').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const f = new FormData(ev.target);
    await subirCocina();
    const r = await api('/api/cuenta', { alias: f.get('alias'), whatsapp: f.get('whatsapp'), aceptaContacto: f.get('aceptaContacto') === 'on' }).catch(() => ({ d: {} }));
    if (!r.ok) {
      document.getElementById('err').innerHTML = `<div class="error-caja">${h(r.d.error || 'No pudimos guardar. Revisa tu internet.')}</div>`;
      return;
    }
    const { ok, menusCambiados, ...cuenta } = r.d;
    guardarSesion({ ...sesion, ...cuenta });
    if (menusCambiados) {
      // El servidor cambió el número en sus cocinas: se trae la que está abierta.
      const c = (await api('/api/cocinas')).d.cocinas?.find((x) => x.id === E.cocinaId);
      if (c) ponerCocina(E, c);
      guardarLocal();
    }
    toast(menusCambiados ? 'Listo: tu número nuevo ya está en tu menú' : 'Datos guardados ✓');
    render();
  });
  if (hayCambios()) await subirCocina();
  const { ok, d } = await api('/api/cocinas').catch(() => ({ d: {} }));
  const caja = document.getElementById('mis-cocinas');
  if (!caja) return;
  misCocinas = d.cocinas || [];
  if (!ok) return void (caja.innerHTML = '<p>No pudimos traer tus cocinas. Revisa tu internet.</p>');
  const suelta = conAlgo(E.registro) && !E.nube; // la que no cupo en la cuenta
  const n = misCocinas.length;
  const cuantas = !n && !suelta ? '' : `<p>${n > d.max ? `Tienes ${n}. Ahora el máximo es ${d.max}: las tuyas siguen aquí, pero para empezar otra borra las que no uses.` : `Tienes ${n} de ${d.max}.${n === d.max ? ' Para empezar otra, borra una.' : ''}`}</p>`;
  const borrador = suelta ? `<div class="fila-cocina"><div><b>${h(E.registro.negocio.nombre || 'Sin nombre')}</b><span class="peq">Solo en este celular, sin guardar</span></div><div class="acc"><button class="btn sec chico" data-a="volver-cocina">Seguir</button><button class="btn sec chico" data-a="borrar-cocina" data-id="">Borrar</button></div></div>` : '';
  caja.innerHTML = cuantas + borrador + (n
    ? misCocinas.map((c) => `<div class="fila-cocina"><div><b>${h(c.registro.negocio.nombre || 'Sin nombre')}</b><span class="peq">${c.slug ? h(c.url.replace(/^https?:\/\//, '')) : 'Todavía sin enlace'}</span></div><div class="acc"><button class="btn sec chico" data-a="abrir-cocina" data-id="${h(c.id)}">${c.slug ? 'Abrir' : 'Seguir'}</button><button class="btn sec chico" data-a="borrar-cocina" data-id="${h(c.id)}" aria-label="Borrar ${h(c.registro.negocio.nombre || 'esta cocina')}">Borrar</button></div></div>`).join('')
    : suelta ? '' : '<p class="peq">Todavía no tienes cocinas guardadas.</p>');
  if (!misCocinas.length) return;
  document.getElementById('permisos').hidden = false;
  if (misCocinas.length > 1) document.getElementById('de-cual').innerHTML = `<label class="campo"><span>¿Para cuál cocina?</span><select id="cocina-permisos">${misCocinas.map((c) => `<option value="${h(c.id)}">${h(c.registro.negocio.nombre || 'Sin nombre')}</option>`).join('')}</select></label>`;
  pedirPermisos();
}
let misCocinas = [];
const cocinaPermisos = () => document.getElementById('cocina-permisos')?.value || misCocinas[0]?.id;
let permisosVistos = [];
function pintarPermisos(lista = []) {
  permisosVistos = lista;
  const caja = document.getElementById('lista-permisos');
  if (caja) caja.innerHTML = lista.map((p) => `<div class="fila-cocina"><div><b>${h(p.nombre)}</b><span class="peq">Con permiso desde el ${h(fechaLarga(p.creado.slice(0, 10)))}</span></div><button class="btn sec chico" data-a="permiso-quitar" data-id="${h(p.id)}">Quitar</button></div>`).join('');
}
const pedirPermisos = () => api('/api/permisos', { cocina: cocinaPermisos() }).then(({ d }) => pintarPermisos(d.permisos)).catch(() => {});

function mostrarSinCupo(msg) {
  document.getElementById('err').innerHTML = `<div class="error-caja">${h(msg || `Ya armaste tus ${servidor.cocinasMax || 2} cocinas con esta cuenta. Puedes seguir corrigiéndolas.`)}
    <div class="botones" style="margin-top:8px"><button class="btn sec chico" data-a="mi-cuenta">Ver mis cocinas</button></div></div>`;
}

// ---------------- 2. Agente trabajando ----------------
// [texto para la persona, herramienta del agente (se ve en «Por dentro»)]
const PASOS_ENTENDER = [
  ['Leyendo lo que escribiste', 'gemini'],
  ['Ordenando tus productos', 'registrar_negocio'],
  ['Sacando lo que te cuesta cada uno', 'calcular_costo'],
  ['Viendo qué nos falta saber', 'pedir_datos'],
];
const PASOS_GENERAR = [
  ['Poniendo precios', 'calcular_precios'],
  ['Escribiendo tus anuncios', 'redactar_textos'],
  ['Armando tu menú', 'armar_menu_publico'],
  ['Haciendo tu cartel', 'generar_cartel'],
];
let temporizador;
let turno = 0; // si ella decide no esperar, la respuesta que llegue tarde ya no cambia nada
function vistaTrabajando(pasos = E._pasos || PASOS_ENTENDER) {
  app.innerHTML = `
    <h2 style="margin-top:20px">${pasos === PASOS_GENERAR ? 'Preparando tu menú y tu cartel…' : 'Conociendo tu cocina…'}</h2>
    <p class="sub">Tarda unos segundos.</p>
    <div class="tarjeta"><ul class="pasos-agente">${pasos.map((p, i) => `<li data-i="${i}"><span class="giro" style="visibility:hidden"></span><span>${p[0]}</span></li>`).join('')}</ul></div>
    ${pasos === PASOS_ENTENDER ? '<div class="centro" id="sin-esperar" hidden><p>Está tardando más de lo normal.</p><button class="btn sec" data-a="no-esperar">Mejor lo lleno yo</button><p class="peq">No se pierde lo que escribiste.</p></div>' : ''}`;
  let i = 0;
  let vueltas = 0;
  const marcar = () => {
    app.querySelectorAll('.pasos-agente li').forEach((li, k) => {
      li.className = k < i ? 'hecho' : k === i ? 'activo' : '';
      const giro = li.querySelector('.giro');
      if (!giro) return; // ya tiene su ✓
      giro.style.visibility = k === i ? 'visible' : 'hidden';
      if (k < i) giro.outerHTML = '<span>✓</span>';
    });
  };
  marcar();
  clearInterval(temporizador);
  temporizador = setInterval(() => {
    if (++vueltas === 7) document.getElementById('sin-esperar')?.removeAttribute('hidden');
    if (i < pasos.length - 1) {
      i++;
      marcar();
    }
  }, 1100);
}

async function entender() {
  const relato = (E.relato || '').trim();
  if (relato.length < 10) {
    document.getElementById('err').innerHTML = '<div class="error-caja">Cuéntanos un poco más: qué cocinas, cuándo quieres vender y, si sabes, cuánto te cuesta.</div>';
    return;
  }
  // Con IA hace falta el registro ligero.
  if (usaIA() && !sesion?.token) {
    E.fase = 'registro';
    guardar();
    return render();
  }
  E.fase = 'trabajando';
  E._pasos = PASOS_ENTENDER;
  vistaTrabajando(PASOS_ENTENDER);
  const mio = ++turno;
  try {
    if (!E.pendiente && !(await hayLugar())) {
      if (mio !== turno) return;
      E.fase = 'inicio';
      guardar();
      return render();
    }
    const r = await llamarAgente({ accion: 'entender', relato });
    if (mio !== turno) return;
    // Si venía de un intento fallido, es la misma cocina; si no, es una nueva.
    if (!E.pendiente) Object.assign(E, { publicado: null, cocinaId: null, nube: null });
    E.pendiente = false;
    E.registro = r.registro;
    if (!E.registro.pedido.contacto && sesion?.whatsapp) E.registro.pedido.contacto = sesion.whatsapp.replace(/^52(?=\d{10}$)/, '');
    E.preguntas = r.preguntas || [];
    E.mensaje = r.mensaje || '';
    E.acciones = { entender: { modo: r.modo, modelo: r.modelo, tokens: r.tokens, lista: r.acciones, intentos: r.intentos }, generar: null };
    E.paso = 0;
    E.fase = 'entrevista';
    E.sim = { cant: {}, jornadas: null };
    guardar();
  } catch (e) {
    if (mio !== turno) return;
    if (e.registro) {
      // La sesión caducó o no existe: pedir el registro y seguir.
      guardarSesion(null);
      E.fase = 'registro';
      guardar();
      return render();
    }
    if (e.cupo) {
      E.fase = 'inicio';
      render();
      return mostrarSinCupo(e.message);
    }
    // La IA no respondió: NO se cambia su historia por un guion. Se queda su texto
    // y llena su menú a mano en los mismos 4 pasos.
    llenarConRelato();
    guardar();
    render();
    return;
  } finally {
    if (mio === turno) clearInterval(temporizador);
  }
  render();
}

/** La ayuda falló o tardó: llena a mano, con su texto a la vista en cada paso y opción de intentar otra vez. */
function llenarConRelato() {
  const { cocinaId, nube, publicado } = E;
  empezarAMano();
  if (E.pendiente) Object.assign(E, { cocinaId, nube, publicado });
  E.pendiente = true;
}

/** El otro camino: llenar todo a mano, con un producto en blanco listo para escribir. */
function empezarAMano() {
  const registro = registroVacio();
  registro.productos.push(productoVacio(0));
  if (sesion?.whatsapp) registro.pedido.contacto = sesion.whatsapp.replace(/^52(?=\d{10}$)/, '');
  Object.assign(E, { registro, preguntas: [], mensaje: '', acciones: { entender: null, generar: null }, paso: 0, fase: 'entrevista', publicado: null, cocinaId: null, nube: null, sim: { cant: {}, jornadas: null } });
}

async function generar() {
  const bloqueos = bloqueosGenerar();
  if (bloqueos.length) {
    toast(bloqueos[0].texto);
    return irAlDato(bloqueos[0].campo);
  }
  E.fase = 'trabajando';
  E._pasos = PASOS_GENERAR;
  vistaTrabajando(PASOS_GENERAR);
  try {
    let r;
    try {
      r = await llamarAgente({ accion: 'generar', registro: E.registro });
    } catch (e) {
      // Si la IA falla al escribir los anuncios, usamos textos sencillos hechos con SUS datos
      // (mismas herramientas y cuentas). Aquí no se inventa nada: el registro ya lo aprobó ella.
      if (!usaIA()) throw e;
      r = await llamarAgente({ accion: 'generar', registro: E.registro }, { sinIA: true });
      r.mensaje = 'Listo. Te escribimos textos sencillos; puedes cambiarlos cuando quieras.';
    }
    E.registro = r.registro;
    E.acciones.generar = { modo: r.modo, modelo: r.modelo, tokens: r.tokens, lista: r.acciones, intentos: r.intentos, mensaje: r.mensaje };
    E.fase = 'resultados';
    E.pestana = 'menu';
    E.pendiente = false;
    guardar();
    await publicarMenu({ silencioso: true });
  } catch (e) {
    E.fase = 'entrevista';
    render();
    toast(e.message);
    return;
  } finally {
    clearInterval(temporizador);
  }
  render();
}

// ---------------- 3. Entrevista ----------------
const ETAPAS = ['Tu negocio', 'Tus productos', 'Cuándo y cómo', 'Tu precio'];
function etapaDeCampo(campo = '') {
  if (campo.startsWith('negocio')) return 0;
  if (campo.endsWith('.precioManual')) return 3;
  if (campo.startsWith('productos')) return 1;
  if (campo.startsWith('meta') || campo.includes('precio')) return 3;
  return 2;
}

function vistaEntrevista() {
  const r = E.registro;
  const paso = E.paso;
  const burbuja = E.pendiente
    ? `<div class="burbuja"><span class="quien">✦ Lo que nos contaste</span>«${h(E.relato.trim())}»<p class="peq" style="margin:8px 0">No alcanzamos a leerlo, pero no se perdió.</p><button class="btn sec chico" data-a="reintentar">Que lo lean otra vez</button></div>`
    : paso === 0 && E.mensaje ? `<div class="burbuja"><span class="quien">✦ Tu ayudante</span>${h(E.mensaje)}</div>` : '';
  let cuerpo = '';
  if (paso === 0) cuerpo = pasoNegocio(r);
  if (paso === 1) cuerpo = pasoProductos(r);
  if (paso === 2) cuerpo = pasoCuando(r);
  if (paso === 3) cuerpo = pasoPrecio(r);
  app.innerHTML = `
    <div class="progreso">${ETAPAS.map((_, i) => `<span class="${i <= paso ? 'on' : ''}"></span>`).join('')}</div>
    <div class="etapa">Paso ${paso + 1} de 4</div>
    <h2>${ETAPAS[paso]}</h2>
    <p class="sub">✎ Todo lo puedes cambiar después.</p>
    ${burbuja}
    ${cuerpo}
    ${JURADO && E.acciones.entender ? '<p><button class="btn-txt" data-a="ver-log">⚙️ Por dentro (jurado)</button></p>' : ''}`;
  pintarPieEntrevista();
  actualizarDerivados();
}

/** Cada pregunta del ayudante aparece junto al campo donde se contesta, no en una lista aparte. */
function preguntasDe(...inicios) {
  const lista = E.preguntas.filter((q) => inicios.some((i) => q.campo === i || q.campo.startsWith(i + '.')));
  if (!lista.length) return '';
  return `<div class="burbuja chica"><span class="quien">✦ Me falta saber</span><ul>${lista.map((q) => `<li>${h(q.pregunta)}${q.ejemplo ? ` <em>Ej. ${h(q.ejemplo)}</em>` : ''}</li>`).join('')}</ul></div>`;
}

function pintarPieEntrevista() {
  const ultimo = E.paso === 3;
  pie.innerHTML = `<div class="acciones-fijas">
    <div class="aviso-gen" id="aviso-gen"></div>
    <div class="dentro">
      <button class="btn sec" data-a="atras">${E.paso === 0 ? 'Inicio' : '← Atrás'}</button>
      ${ultimo ? `<button class="btn prim" data-a="generar">${E.publicado || E.acciones.generar ? 'Ver mi menú' : 'Armar mi menú'} →</button>` : `<button class="btn prim" data-a="siguiente">Siguiente →</button>`}
    </div></div>`;
}

const campo = (ruta, etiqueta, { tipo = 'text', ayuda = '', q = '', ph = '', falta = false, dinero = false, max = 80, min = '' } = {}) => {
  const v = getPath(E.registro, ruta);
  const input = `<input type="${tipo === 'n' ? 'number' : tipo === 'clabe' ? 'text' : tipo}" ${tipo === 'clabe' ? 'inputmode="numeric" autocomplete="off" ' : ''}${tipo === 'n' ? 'inputmode="decimal" step="any" min="0"' : `maxlength="${max}"`}${min ? ` min="${min}"` : ''} data-p="${ruta}" data-t="${tipo === 'n' ? 'n' : 's'}" value="${val(v)}" placeholder="${h(ph)}">`;
  return `<label class="campo ${falta && (v === null || v === '' || v === undefined) ? 'falta' : ''}"><span>${etiqueta}${q ? duda(q) : ''}</span>${dinero ? `<div class="dinero">${input}</div>` : input}${ayuda ? `<small>${ayuda}</small>` : ''}</label>`;
};

function pasoNegocio(r) {
  return `<div class="tarjeta">
    ${preguntasDe('negocio')}
    ${campo('negocio.nombre', 'Nombre de tu negocio', { ph: 'Ej. Patio Burger', falta: true, max: 50 })}
    ${campo('negocio.lema', 'Frase corta (opcional)', { ph: 'Ej. Receta de la abuela', max: 80 })}
    ${campo('negocio.zona', 'Colonia o ciudad', { ph: 'Ej. Centro, Mérida', max: 60, ayuda: '🔒 Sin calle ni número.' })}
  </div>
  ${tarjetaMarca(r)}`;
}

// ---- Fotos, logo y color ----
/** Botón para poner o cambiar una foto. `cual`: el número de producto, o «logo». */
function botonFoto(cual, id) {
  const cara = id ? `<img src="${urlFoto(id)}" alt="">` : `<span>${cual === 'logo' ? '🖼️' : '📷'}</span>`;
  const texto = id ? 'Cambiar' : cual === 'logo' ? 'Subir logo' : 'Foto';
  if (!sesion) return `<button type="button" class="poner-foto" data-a="foto-sin-cuenta">${cara}<b>${texto}</b></button>`;
  return `<label class="poner-foto">${cara}<b>${texto}</b><input type="file" accept="image/*" data-foto="${cual}"></label>`;
}
const COLORES = { '': 'Azul de siempre', '#c83146': 'Rojo', '#b3541e': 'Barro', '#1f7a4d': 'Verde', '#0e7490': 'Turquesa', '#7a3e9d': 'Morado', '#a8325e': 'Rosa', '#5b3a29': 'Café' };
function tarjetaMarca(r) {
  const c = r.cartel.color;
  const lista = [...new Set([...(E.coloresLogo || []), ...(c ? [c] : []), ...Object.keys(COLORES)])];
  return `<div class="tarjeta" id="marca"><h3>Tu logo y tu color ${duda('marca')}</h3>
    <div class="marca-fila">${botonFoto('logo', r.negocio.logo)}${r.negocio.logo ? '<button class="btn-txt" data-a="quitar-foto" data-v="logo">Quitar logo</button>' : '<span class="peq">Si no tienes, no hace falta.</span>'}</div>
    <div class="colores" role="group" aria-label="Tu color">${lista.map((x) => `<button data-a="color" data-v="${x}" style="background:${x ? legible(x) : '#1645B9'}" aria-pressed="${c === x}" aria-label="${COLORES[x] || 'Color de tu logo'}"></button>`).join('')}
      <label class="otro-color" title="Otro color">🎨<input type="color" data-color value="${c || '#1645B9'}" aria-label="Otro color"></label></div>
  </div>`;
}

let subiendoFoto = false;
async function ponerFotoDe(cual, archivo) {
  if (subiendoFoto || !archivo) return;
  subiendoFoto = true;
  const e = E;
  const idProd = cual === 'logo' ? null : e.registro.productos[cual]?.id;
  try {
    const r = await acomodarFoto(archivo, ventana, { logo: cual === 'logo' });
    if (!r) return;
    toast('Subiendo…');
    if (!(await subirCocina())) throw new Error(conAlgo(e.registro) ? 'No pudimos guardar. Revisa tu internet.' : 'Primero escribe el nombre de tu negocio.');
    const { ok, d } = await api('/api/foto', { cocina: e.cocinaId, imagen: r.imagen });
    if (!ok) throw new Error(d.error || 'No se pudo subir. Revisa tu internet.');
    // Se busca otra vez: mientras subía pudo mover o quitar productos.
    if (cual === 'logo') {
      e.registro.negocio.logo = d.foto;
      e.coloresLogo = r.colores;
      // Se escoge uno que se lea tal cual; oscurecer un amarillo lo vuelve otro color.
      if (!e.registro.cartel.color) e.registro.cartel.color = r.colores.find((c) => legible(c) === c) || '';
    } else {
      const p = e.registro.productos.find((x) => x.id === idProd);
      if (p) p.foto = d.foto;
    }
    if (E !== e) return;
    guardar();
    programarSubida(300);
    render({ mantenerScroll: true });
    toast('Lista tu foto ✓');
  } catch (err) {
    toast(err.message === 'Failed to fetch' ? 'No se pudo subir. Revisa tu internet.' : err.message);
  } finally {
    subiendoFoto = false;
  }
}

/** Productos por cocina que caben en su cuenta (server/limites.mjs). MAX_PRODUCTOS es el tope de todos. */
const maxProductos = () => Math.min(MAX_PRODUCTOS, sesion?.limites?.productos || servidor.limites?.productos || MAX_PRODUCTOS);

function avisoProductos(r) {
  const max = maxProductos();
  const n = r.productos.length;
  if (n < max) return '';
  const guardada = Boolean(E.nube?.version);
  const que = n === max ? `Llegaste a los ${max} productos que permite tu cuenta gratis en cada cocina.` : guardada ? `Tu cuenta gratis permite ${max} productos por cocina. Los que ya tenías se quedan, pero no puedes agregar más.` : `Tu cuenta gratis permite ${max} productos por cocina. Tienes ${n}: quita ${n - max} para poder guardar.`;
  return `<div class="${n > max && !guardada ? 'error-caja limite' : 'aviso-productos'}" role="status"><p>${h(que)}</p></div>`;
}

function pasoProductos(r) {
  return `${r.productos.map((p, i) => tarjetaProducto(p, i)).join('')}
    ${r.productos.length < maxProductos() ? `<button class="btn sec ancho" data-a="agregar-producto">+ Agregar producto</button>` : avisoProductos(r)}`;
}

function tarjetaProducto(p, i) {
  const b = `productos.${i}`;
  return `<div class="tarjeta">
    ${preguntasDe(b)}
    <div class="producto-cab">
      ${botonFoto(i, p.foto)}
      <label class="campo" style="flex:1"><span>Producto ${i + 1}</span><input type="text" data-p="${b}.nombre" data-t="s" value="${val(p.nombre)}" maxlength="60" placeholder="Ej. Pozole rojo"></label>
    </div>
    ${p.foto ? `<p style="margin:0 0 8px"><button class="btn-txt" data-a="quitar-foto" data-v="${i}">Quitar foto</button> ${duda('foto')}</p>` : `<div class="fila"><label class="campo emoji-in"><span>Dibujo</span><input type="text" data-p="${b}.emoji" data-t="s" value="${val(p.emoji)}" maxlength="8" placeholder="🍽️"></label><p class="peq" style="flex:4;align-self:center">Sale mientras no tengas foto. ${duda('foto')}</p></div>`}
    ${campo(`${b}.descripcion`, 'Descripción (opcional)', { max: 120, ph: 'Una línea que antoje' })}
    <div class="campo destacar"><span>¿Lo destacamos? ${duda('destacado')}</span><div class="chips">${[['', ['', 'Ninguno']], ...Object.entries(DESTACADOS)].map(([k, t]) => `<button class="chip" data-a="destacar" data-i="${i}" data-v="${k}" aria-pressed="${(p.destacado || '') === k}">${t.join(' ').trim()}</button>`).join('')}</div></div>
    ${p.destacado === 'oferta' ? campo(`${b}.precioAntes`, 'Precio de antes', { tipo: 'n', dinero: true, falta: true, ph: 'Ej. 130', ayuda: 'El precio de oferta va en el paso 4.' }) : ''}
    <label class="campo"><span>Se vende por</span><select data-p="${b}.unidad" data-t="s">${['pieza', 'orden', 'litro', 'medio litro', 'docena', 'kilo', 'vaso', 'porción'].map((u) => `<option ${p.unidad === u ? 'selected' : ''}>${u}</option>`).join('')}</select></label>
    <details class="opciones" ${p.opciones?.length ? 'open' : ''}>
      <summary>🫔 ¿Tienes de varios sabores? ${duda('opciones')}</summary>
      ${(p.opciones || []).map((o, k) => `
        <div class="ing">
          <input type="text" data-p="${b}.opciones.${k}.nombre" data-t="s" value="${val(o.nombre)}" maxlength="60" placeholder="Ej. De queso">
          <button class="quitar" data-a="quitar-op" data-i="${i}" data-k="${k}" aria-label="Quitar">×</button>
        </div>`).join('')}
      ${(p.opciones || []).length < MAX_OPCIONES ? `<button class="btn-txt" data-a="agregar-op" data-i="${i}">+ Agregar uno</button>` : ''}
    </details>
    <details class="tanda" id="tanda-${i}" ${p.ingredientes.length || p.rendimiento !== null || E._costo === i ? 'open' : ''}>
      <summary>🧺 ¿Cuánto te cuesta hacerlo? ${duda('costo')}</summary>
      <p style="margin:6px 0 10px">Opcional. Lo que gastas cada vez que cocinas:</p>
      ${p.ingredientes.map((g, k) => `
        <div class="ing">
          <input type="text" data-p="${b}.ingredientes.${k}.nombre" data-t="s" value="${val(g.nombre)}" maxlength="40" placeholder="Ingrediente">
          <div class="dinero"><input type="number" inputmode="decimal" step="any" min="0" data-p="${b}.ingredientes.${k}.costo" data-t="n" value="${val(g.costo)}" placeholder="¿?" class="${g.costo === null ? 'falta' : ''}"></div>
          <button class="quitar" data-a="quitar-ing" data-i="${i}" data-k="${k}" aria-label="Quitar">×</button>
        </div>`).join('')}
      ${p.ingredientes.length < MAX_INGREDIENTES ? `<button class="btn-txt" data-a="agregar-ing" data-i="${i}">+ Ingrediente</button>` : ''}
      <div class="fila" style="margin-top:8px">
        ${campo(`${b}.rendimiento`, `¿Cuántas ${p.unidad === 'pieza' ? 'piezas' : 'porciones'} salen?`, { tipo: 'n', falta: true, ph: 'Ej. 10' })}
        ${campo(`${b}.otrosCostos`, 'Gas y luz', { tipo: 'n', dinero: true, ph: 'Opcional' })}
      </div>
      ${campo(`${b}.empaque`, `Empaque por ${p.unidad || 'pieza'}`, { tipo: 'n', dinero: true, falta: true, ph: '0 si no usas', ayuda: 'Caja, bolsa, vaso, servilleta…' })}
      <div class="mini" id="mini-${i}"></div>
    </details>
    ${E.registro.productos.length > 1 ? `<button class="btn-txt" data-a="quitar-producto" data-i="${i}" style="margin-top:6px">Quitar este producto</button>` : ''}
  </div>`;
}

const ANTES = { 0: 'El mismo día', 1: '1 día antes', 2: '2 días antes', 3: '3 días antes', 4: '4 días antes', 6: '6 días antes', 8: '8 días antes', 15: '15 días antes', 30: '1 mes antes', 60: '2 meses antes' };
const CIERRAN = { fin: 'Al terminar la venta', 0: 'El mismo día', 1: '1 día antes', 2: '2 días antes', 3: '3 días antes', 5: '5 días antes', 7: 'Una semana antes' };
/** Hasta cuándo acepta pedidos: al terminar la venta, o un día y una hora para que le dé tiempo de preparar. */
function elegirCierre(h0) {
  const v = h0.horaCierre ? String(h0.cierranAntes) : 'fin';
  const claves = ['fin', ...[...new Set([...Object.keys(CIERRAN).filter((k) => k !== 'fin'), ...(v === 'fin' ? [] : [v])])].sort((a, b) => a - b)];
  return `<div class="fila"><label class="campo"><span>Dejas de recibir</span><select data-cierre>${claves.map((k) => `<option value="${k}" ${k === v ? 'selected' : ''}>${CIERRAN[k] || `${k} días antes`}</option>`).join('')}</select></label>${v === 'fin' ? '' : campo('horario.horaCierre', 'Cierras a las', { tipo: 'time' })}</div>`;
}
function ponerCierre(h0, v) {
  const n = v === 'fin' ? 0 : Number(v);
  // Se propone una hora y ella la mueve: el mismo día, 2 horas antes de entregar.
  const dosAntes = h0.abre > '02:00' ? `${String(Number(h0.abre.slice(0, 2)) - 2).padStart(2, '0')}${h0.abre.slice(2)}` : '12:00';
  Object.assign(h0, { cierranAntes: n, horaCierre: v === 'fin' ? '' : n ? '20:00' : dosAntes });
}
/** Lista de opciones; si el dato guardado no está entre ellas (lo dijo hablando), se agrega. */
function elegir(ruta, etiqueta, textos) {
  const v = getPath(E.registro, ruta);
  const n = Number(v);
  const claves = [...new Set([...Object.keys(textos).map(Number), n])].sort((x, y) => x - y);
  return `<label class="campo"><span>${etiqueta}</span><select data-p="${ruta}" data-t="n">${claves.map((k) => `<option value="${k}" ${k === n ? 'selected' : ''}>${textos[k] || `${k} días antes`}</option>`).join('')}</select></label>`;
}

// El año solo estorba si la fecha está cerca.
const diaClaro = (d) => (Date.parse(d) - Date.now() < 200 * 864e5 ? fechaLarga(d).replace(/ de \d{4}$/, '') : fechaLarga(d));
const cuandoCorto = (v) => `${diaClaro(v.slice(0, 10))}, ${hora12(v.slice(11)).replace('11:59 pm', 'medianoche')}`;
/** Las tres etapas de su venta, y las siguientes si se repite. */
function resumenTanda(h0) {
  const mal = errorTanda(h0);
  if (mal) return `⚠️ <b>${mal.texto}.</b>`;
  if (!h0.desde) return 'Elige tus fechas.';
  if (!porTanda(h0)) return 'Pon cuándo abren y cierran tus pedidos.';
  if (!h0.abre || !h0.cierra) return 'Pon a qué hora entregas.';
  const l = proximasTandas(h0, ahoraEn(h0.zonaHoraria));
  if (!l.length) return '⚠️ <b>Esa fecha ya pasó.</b> Pon la siguiente.';
  const t = l[0];
  return `<b>Así queda tu venta</b>
    <ul class="etapas"><li><span>🛒</span><div><b>Te piden</b>${cuandoCorto(t.pedidosAbren)}<br>a ${cuandoCorto(t.pedidosCierran)}</div></li>
    <li><span>🍳</span><div><b>Preparas</b>Ya no entran pedidos</div></li>
    <li><span>🛍️</span><div><b>Entregas</b>${diaClaro(t.desde)}${t.hasta ? ` al ${diaClaro(t.hasta)}` : ''}<br>${horasTexto(t)}</div></li></ul>
    ${l[1] ? `<p>🔁 Siguiente entrega: <b>${diaClaro(l[1].desde)}</b></p>` : ''}`;
}
/** Venta con fecha que todavía no tiene su periodo de pedidos: se propone el que ya usaba. */
function proponerTanda(h0, hoy) {
  if (h0.tipo !== 'temporada' || porTanda(h0) || h0.pedidosAbren || h0.pedidosCierran) return;
  if (h0.desde && h0.abre && h0.cierra) {
    Object.assign(h0, { pedidosAbren: ventanaPedidos(h0, h0.desde).abre, pedidosCierran: ventanaPedidos(h0, h0.hasta || h0.desde).cierra });
  } else if (!h0.desde) {
    // Primera vez: un ejemplo completo que solo hay que mover.
    Object.assign(h0, { desde: sumarDias(hoy, 6), pedidosAbren: `${sumarDias(hoy, 1)}T09:00`, pedidosCierran: `${sumarDias(hoy, 4)}T20:00`, abre: h0.abre || '10:00', cierra: h0.cierra || '18:00' });
  }
}
function tarjetaTanda(r, hoy, ocasion) {
  const h0 = r.horario;
  const hayDos = r.entrega.recoger && r.entrega.domicilio;
  return `<div class="paso-tanda"><h4><span>🛒</span> Te piden</h4>
      ${campo('horario.pedidosAbren', 'Desde', { tipo: 'datetime-local', falta: true })}
      ${campo('horario.pedidosCierran', 'Hasta', { tipo: 'datetime-local', falta: true })}</div>
    <div class="paso-tanda"><h4><span>🛍️</span> Entregas</h4>
      <div class="fila">${campo('horario.desde', 'Día', { tipo: 'date', falta: true, min: hoy })}${campo('horario.hasta', 'Último día', { tipo: 'date', min: hoy, ayuda: 'Si son varios' })}</div>
      <div class="fila">${campo('horario.abre', hayDos ? 'Recogen desde' : 'Desde las', { tipo: 'time', falta: true })}${campo('horario.cierra', 'Hasta las', { tipo: 'time', falta: true })}</div>
      ${hayDos ? `<div class="fila">${campo('horario.domAbre', '🛵 Repartes desde', { tipo: 'time' })}${campo('horario.domCierra', 'Hasta las', { tipo: 'time' })}</div><p class="peq">Vacío: mismo horario.</p>` : ''}</div>
    <div class="paso-tanda"><h4><span>🔁</span> ¿Se repite?</h4>
      <div class="chips">${[['', 'No'], ...Object.entries(CADA)].map(([k, t]) => `<button class="chip" data-a="repite" data-v="${k}" aria-pressed="${(h0.repite || '') === k}">${t}</button>`).join('')}</div></div>
    <label class="campo"><span>¿Qué se celebra? (opcional)</span><input type="text" data-p="horario.fecha" data-t="s" maxlength="40" value="${val(ocasion)}" placeholder="Ej. Día de Muertos"></label>`;
}

/** Con su próxima venta como ejemplo, para que vea qué significa lo que eligió. */
function resumenVenta(horario) {
  const h0 = completarHorario(horario);
  if (h0.tipo === 'temporada') return resumenTanda(h0);
  if (!h0.abre || !h0.cierra) return 'Pon de qué hora a qué hora vendes.';
  const ahora = ahoraEn(h0.zonaHoraria);
  const { dias, siguiente } = diasParaPedir(h0, ahora);
  const dia = dias[0]?.dia || siguiente?.dia;
  if (!dia) return 'Elige qué días vendes.';
  const v = ventanaPedidos(h0, dia);
  const mal = errorTanda(h0);
  if (mal) return `⚠️ <b>${mal.texto}.</b>`;
  return `<b>Tu próxima venta</b>
    <ul class="etapas"><li><span>🛒</span><div><b>Te piden</b>${cuandoCorto(v.abre)}<br>a ${cuandoCorto(v.cierra)}</div></li>
    ${v.cierra < `${dia}T${h0.abre}` ? '<li><span>🍳</span><div><b>Preparas</b>Ya no entran pedidos</div></li>' : ''}
    <li><span>🛍️</span><div><b>Entregas</b>${diaClaro(dia)}<br>${horasTexto(h0)}</div></li></ul>`;
}

function pasoCuando(r) {
  r.horario = completarHorario(r.horario);
  const temp = r.horario.tipo === 'temporada';
  // El nombre de la ocasión («Día de Muertos») es aparte de la fecha: «1 de noviembre» ya sale del calendario.
  const ocasion = /\d/.test(r.horario.fecha) ? '' : r.horario.fecha;
  const hoy = ahoraEn(r.horario.zonaHoraria).slice(0, 10);
  proponerTanda(r.horario, hoy);
  return `<div class="tarjeta">
    <h3>¿Cuándo vendes? ${temp ? duda('tanda') : ''}</h3>
    ${preguntasDe('horario')}
    <div class="segmento" role="group">
      <button data-a="tipo" data-v="semanal" aria-pressed="${!temp}">📅 Días fijos</button>
      <button data-a="tipo" data-v="temporada" aria-pressed="${temp}">📦 Por pedido</button>
    </div>
    <p class="peq">${temp ? 'Juntas pedidos, preparas y entregas.' : 'Vendes los mismos días cada semana.'}</p>
    ${
      temp
        ? tarjetaTanda(r, hoy, ocasion)
        : `<label class="campo ${r.horario.dias.length ? '' : 'falta'}"><span>¿Qué días vendes?</span><div class="chips">${DIAS.map((d) => `<button class="chip" data-a="dia" data-v="${d}" aria-pressed="${r.horario.dias.includes(d)}">${d.slice(0, 3)}</button>`).join('')}</div></label>`
    }
    ${temp ? '<div class="tarjeta suave" id="resumen-venta"></div></div>' : `<div class="fila">${campo('horario.abre', 'Empiezas a las', { tipo: 'time', falta: true })}${campo('horario.cierra', 'Terminas a las', { tipo: 'time', falta: true })}</div>
    <button class="btn-txt" data-a="siempre">Vendo todos los días, a toda hora</button>
  </div>
  <div class="tarjeta">
    <h3>¿Desde cuándo te pueden pedir? ${duda('ventana')}</h3>
    <div class="fila">${elegir('horario.diasAntes', 'Empiezas a recibir', ANTES)}${campo('horario.horaPedidos', 'A partir de las', { tipo: 'time' })}</div>
    ${elegirCierre(r.horario)}
    <div class="tarjeta suave" id="resumen-venta"></div>
  </div>`}
  <div class="tarjeta" id="entrega">
    <h3>¿Cómo entregas?</h3>
    ${preguntasDe('entrega')}
    <label class="modo" style="margin:0 0 8px"><input type="checkbox" data-p="entrega.recoger" data-t="b" ${r.entrega.recoger ? 'checked' : ''}> Pasan a recoger</label>
    <label class="modo" style="margin:0 0 10px"><input type="checkbox" data-p="entrega.domicilio" data-t="b" ${r.entrega.domicilio ? 'checked' : ''}> Llevo a domicilio</label>
    <div class="fila">
      ${campo('entrega.costoEnvio', 'Costo de envío', { tipo: 'n', dinero: true, ph: 'Opcional' })}
      ${campo('entrega.notaEntrega', 'Nota', { ph: 'Ej. Solo zonas cercanas', max: 100 })}
    </div>
  </div>
  <div class="tarjeta">
    <h3>¿Cómo te piden?</h3>
    ${preguntasDe('pedido.contacto', 'pedido.canal', 'pedido.anticipacion')}
    <label class="campo"><span>Canal</span><select data-p="pedido.canal" data-t="s">${Object.entries(NOMBRE_CANAL).map(([k, v]) => `<option value="${k}" ${r.pedido.canal === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    ${campo('pedido.contacto', 'Número o usuario', { tipo: 'tel', ph: 'Ej. 999 000 0000', falta: true, max: 60, ayuda: 'Sale en tu menú y tu cartel.' })}
    ${campo('pedido.anticipacion', 'Reglas para pedir (opcional)', { ph: 'Ej. Pide con 1 día de anticipación', max: 80 })}
  </div>
  ${tarjetaCobro(r)}`;
}

/** Cómo le pagan. Los datos de transferencia son privados: solo los ve quien confirma un pedido. */
function tarjetaCobro(r) {
  const ped = r.pedido;
  const formas = [...PAGOS, ...ped.pagos.filter((p) => !PAGOS.includes(p))]; // «tarjeta» solo si ya la tenía
  return `<div class="tarjeta" id="cobro">
    <h3>¿Cómo te pagan?</h3>
    ${preguntasDe('pedido.pagos')}
    <div class="chips">${formas.map((p) => `<button class="chip" data-a="pago" data-v="${p}" aria-pressed="${ped.pagos.includes(p)}">${p}</button>`).join('')}</div>
    ${
      ped.pagos.includes('efectivo')
        ? `<div class="campo" style="margin-top:14px"><span>En efectivo</span><div class="segmento" role="group">
            <button data-a="efectivo" data-v="cambio" aria-pressed="${ped.efectivo === 'cambio'}">Llevo cambio</button>
            <button data-a="efectivo" data-v="exacto" aria-pressed="${ped.efectivo === 'exacto'}">Que traigan exacto</button></div></div>`
        : ''
    }
    ${
      ped.pagos.includes('transferencia')
        ? `<div class="cobro"><b>Para que te transfieran</b>
            ${campo('pedido.transferencia.clabe', 'Tu CLABE (18 números)', { tipo: 'clabe', q: 'clabe', ph: 'La encuentras en la app de tu banco', max: 24, falta: true })}
            <div class="peq" id="clabe-estado"></div>
            ${campo('pedido.transferencia.banco', 'Banco', { ph: 'Ej. BBVA', max: 40 })}
            ${campo('pedido.transferencia.titular', 'A nombre de quién está la cuenta', { ph: 'Como aparece en tu banco', max: 80, falta: true })}
            <p class="peq">🔒 Nunca sale en tu menú.</p></div>`
        : ''
    }
  </div>`;
}

function controlMeta(r) {
  const margen = r.meta.modo === 'margen';
  const max = margen ? LIMITES.margenMax : LIMITES.recargoMax;
  return `<details class="tarjeta"><summary>¿Quieres ganarle más o menos?</summary>
    <p class="peq" id="expl-meta" style="margin-top:10px"></p>
    <div class="fila" style="align-items:center">
      <input class="rango" type="range" min="1" max="${max}" step="1" data-p="meta.porcentaje" data-t="n" value="${r.meta.porcentaje}" style="flex:3" aria-label="Cuánto ganarle">
      <label class="campo" style="flex:1;margin:0"><input type="number" inputmode="numeric" min="1" max="${max}" data-p="meta.porcentaje" data-t="n" value="${r.meta.porcentaje}" id="pct"></label>
      <b>%</b>
    </div>
    <p class="peq" style="margin:14px 0 6px">¿Cómo haces tus cuentas?</p>
    <div class="segmento" role="group">
      <button data-a="modo-meta" data-v="margen" aria-pressed="${margen}">Parte de la venta</button>
      <button data-a="modo-meta" data-v="recargo" aria-pressed="${!margen}">Le sumo al costo</button>
    </div>
  </details>`;
}

function tarjetaPrecio(p, i, detalle = false) {
  return `<div class="tarjeta precio-card" id="precio-${i}">
    <div class="top"><h3>${h(p.emoji)} ${h(p.nombre || 'Producto ' + (i + 1))}</h3><span id="estado-${i}"></span></div>
    <div id="calc-${i}"></div>
    <label class="campo" style="margin-top:12px"><span id="manual-et-${i}">¿Prefieres otro precio?</span>
      <div class="dinero"><input type="number" inputmode="decimal" step="any" min="1" data-p="productos.${i}.precioManual" data-t="n" value="${val(p.precioManual)}" id="manual-${i}"></div></label>
    ${
      p.opciones?.some((o) => o.nombre)
        ? `<div class="finales"><b>Precio de cada uno</b>${p.opciones.map((o, k) => (o.nombre ? `<label><span>${h(o.nombre)}</span><div class="dinero"><input type="number" inputmode="decimal" step="any" min="1" data-final="${i}.${k}"></div></label>` : '')).join('')}</div>`
        : ''
    }
    <details class="como" ${detalle ? 'open' : ''}><summary>¿De dónde salió?</summary><div id="como-${i}"></div></details>
    ${detalle ? `<div id="desglose-${i}"></div>` : ''}
  </div>`;
}

// Primero lo que ella quiere saber (cuánto cuesta, a cuánto venderlo); las cuentas, si las pide.
function pasoPrecio(r) {
  return `${r.productos.map((p, i) => tarjetaPrecio(p, i)).join('')}${controlMeta(r)}`;
}

const unidadDe = (a) => E.registro.productos.find((x) => x.id === a.id)?.unidad || 'porción';

function htmlCalc(a, i) {
  const c = a.costeo;
  const numeros = (...pares) => `<div class="numeros">${pares.map(([t, v, clase = '']) => `<div class="${clase}"><span>${t}</span><b>${v}</b></div>`).join('')}</div>`;
  if (a.estadoMargen === 'perdida')
    return `${numeros(['Te cuesta', mxn(c.costoUnitario)], ['La vendes en', mxn(a.precioVenta), 'mal'])}<p class="nota mal">Con ese precio pierdes ${mxn(c.costoUnitario - a.precioVenta)} por ${h(unidadDe(a))}.</p>`;
  if (!a.parcial)
    return `${numeros(['Te cuesta', mxn(c.costoUnitario)], [a.origenPrecio === 'manual' ? 'La vendes en' : 'Véndela en', mxn(a.precioVenta), 'bien'])}<p class="nota">Te quedan <b>${mxn(a.precioVenta - c.costoUnitario)}</b> por ${h(unidadDe(a))} para tu tiempo y lo demás.</p>`;
  // Falta algún costo: se dice cuál y se ofrecen las dos salidas.
  const falta = `Falta: ${c.faltantes.map((f) => h(f[0].toLowerCase() + f.slice(1))).join(', ')}.`;
  if (a.precioVenta) return `${numeros(['La vendes en', mxn(a.precioVenta), 'bien'])}<p class="nota">✓ Con esto ya puedes publicar.</p><button class="btn-txt" data-a="completar-costo" data-i="${i}">¿Quieres saber cuánto te queda? Pon lo que gastas (opcional)</button>`;
  return `<p class="nota alerta"><b>Todavía sin precio.</b> Si ya sabes a cuánto la vendes, escríbelo. Si no, te ayudamos a calcularlo.</p>
    <div class="botones"><button class="btn prim chico" data-a="poner-precio" data-i="${i}">Poner mi precio</button><button class="btn sec chico" data-a="completar-costo" data-i="${i}">Ayúdame a calcular</button></div><p class="peq">Para calcularlo. ${falta}</p>`;
}

function htmlComo(a) {
  const c = a.costeo;
  const cu = esNumero(c.costoUnitario) ? mxn(c.costoUnitario) : '—';
  let s = `<table class="desglose">
    <tr><td>Costo por ${h(unidadDe(a))}${a.parcial ? ' (al menos)' : ''}</td><td><b>${cu}</b></td></tr>
    <tr><td>Precio sugerido${a.parcial ? ' (con lo que sabemos)' : ''}</td><td>${a.referencia?.ok ? mxn(a.referencia.redondeado) : '—'}</td></tr></table>`;
  if (a.referencia?.ok) s += `<div class="formula">${h(a.referencia.formula)} → redondeo ${mxn(a.referencia.redondeado)}</div>`;
  if (a.estadoMargen === 'confirmado') s += `<div class="peq">De cada venta te queda el <b>${a.margenReal}%</b>. Le sumaste <b>${a.recargoReal}%</b> al costo.</div>`;
  return s + `<p class="peq">Faltan tu tiempo, la renta y los impuestos. ${duda('precio')}</p>`;
}

function htmlEstado(a) {
  if (a.estadoMargen === 'perdida') return '<span class="estado perdida">Pérdida</span>';
  return a.parcial && !a.precioVenta ? '<span class="estado parcial">Falta el precio</span>' : '<span class="estado completo">Listo</span>';
}

function htmlDesglose(a) {
  const c = a.costeo;
  const p = E.registro.productos.find((x) => x.id === a.id);
  const filas = c.incluido.map((x) => `<tr><td>${h(x.concepto)} <span class="peq">/ ${x.por}</span></td><td>${mxn(x.monto)}</td></tr>`).join('');
  return `<details open><summary class="peq" style="cursor:pointer;font-weight:700">Desglose de la tanda</summary>
    <table class="desglose">${filas}
      <tr class="total"><td>Costo de la tanda</td><td>${mxn(c.costoTanda)}</td></tr>
      <tr><td>Rinde</td><td>${esNumero(p.rendimiento) ? p.rendimiento + ' ' + h(p.unidad) : '—'}</td></tr>
    </table>
    ${c.faltantes.length ? `<b class="peq" style="color:var(--alerta)">Datos que faltan</b><ul class="lista-falta">${c.faltantes.map((f) => `<li>${h(f)}</li>`).join('')}</ul>` : ''}
    <ul class="peq" style="padding-left:18px;margin:6px 0">${c.advertencias.map((f) => `<li>${h(f)}</li>`).join('')}</ul>
  </details>`;
}

function actualizarDerivados() {
  if (!E.registro) return;
  const as = analisis();
  as.forEach((a, i) => {
    const mini = document.getElementById(`mini-${i}`);
    if (mini) {
      mini.className = 'mini ' + (a.parcial ? 'parcial' : 'ok');
      mini.textContent = a.parcial
        ? `${esNumero(a.costeo.costoUnitario) ? `Llevas ${mxn(a.costeo.costoUnitario)}. ` : ''}Para saber cuánto te cuesta falta: ${a.costeo.faltantes.join('; ').toLowerCase()}`
        : `Te cuesta ${mxn(a.costeo.costoUnitario)} cada ${E.registro.productos[i].unidad || 'pieza'} ✓`;
    }
    const calc = document.getElementById(`calc-${i}`);
    if (calc) calc.innerHTML = htmlCalc(a, i);
    const como = document.getElementById(`como-${i}`);
    if (como) como.innerHTML = htmlComo(a);
    const et = document.getElementById(`manual-et-${i}`);
    if (et) et.textContent = a.parcial ? 'Tu precio' : '¿Prefieres otro precio?';
    const est = document.getElementById(`estado-${i}`);
    if (est) est.innerHTML = htmlEstado(a);
    const des = document.getElementById(`desglose-${i}`);
    if (des) des.innerHTML = htmlDesglose(a);
    document.querySelectorAll(`[data-final^="${i}."]`).forEach((el) => {
      const extra = E.registro.productos[i].opciones[el.dataset.final.split('.')[1]]?.precioExtra || 0;
      if (el !== document.activeElement) el.value = a.precioVenta ? a.precioVenta + extra : '';
      el.placeholder = a.precioVenta ? String(a.precioVenta) : 'Precio';
    });
    const man = document.getElementById(`manual-${i}`);
    if (man) man.placeholder = a.referencia?.ok ? (a.parcial ? `Más de ${a.referencia.redondeado}` : `Sugerido: ${a.referencia.redondeado}`) : 'Escribe tu precio';
  });
  const expl = document.getElementById('expl-meta');
  if (expl) {
    const m = E.registro.meta;
    expl.innerHTML =
      m.modo === 'margen'
        ? `De cada $100 que vendas, te quedan <b>$${m.porcentaje}</b> después de ingredientes y empaque.`
        : `A lo que te cuesta le sumas <b>${m.porcentaje}%</b>. Si te cuesta $60, la vendes en $${Math.round(60 * (1 + m.porcentaje / 100))}.`;
  }
  if (E.fase === 'entrevista' && E.paso === 3) {
    const b = bloqueosGenerar()[0];
    const av = document.getElementById('aviso-gen');
    if (av) av.innerHTML = b ? `<button class="btn-txt" data-a="ir-al-dato" data-v="${b.campo}">${h(b.texto)} →</button>` : '';
  }
  const rv = document.getElementById('resumen-venta');
  if (rv) rv.innerHTML = resumenVenta(E.registro.horario);
  const ce = document.getElementById('clabe-estado');
  if (ce) {
    const d = soloDigitos(E.registro.pedido.transferencia?.clabe);
    const bien = clabeValida(d);
    ce.style.color = d.length === 18 && !bien ? '#b42318' : '';
    ce.textContent = !d ? '' : d.length < 18 ? `Llevas ${d.length} de 18 dígitos` : bien ? `✓ CLABE completa${bancoDeClabe(d) ? ' · ' + bancoDeClabe(d) : ''}` : 'Algún número no coincide. Cópiala otra vez de tu banco.';
  }
  if (E.fase === 'resultados') actualizarResultadosVivos();
}

// ---------------- 4. Resultados ----------------
// La pestaña «Por dentro» (registro técnico del agente) solo aparece con ?jurado en la dirección:
// es para quien evalúa o estudia el proyecto, no para quien cocina.
const JURADO = (() => {
  if (new URLSearchParams(location.search).has('jurado')) sessionStorage.setItem('atc-jurado', '1');
  return sessionStorage.getItem('atc-jurado') === '1';
})();
const PESTANAS_TODAS = [
  ['menu', '📲 Compartir'],
  ['cartel', '🖼️ Cartel'],
  ['ficha', '🔒 Costos'],
  ['sim', '📈 ¿Y si vendo…?'],
  ['publicar', '📣 Consejos'],
  ['agente', '⚙️ Por dentro'],
];
const PESTANAS = PESTANAS_TODAS.filter(([k]) => k !== 'agente' || JURADO);

function vistaResultados() {
  if (!PESTANAS.some(([k]) => k === E.pestana)) E.pestana = 'menu';
  app.innerHTML = `
    <div class="exito"><h2>¡${h(E.registro.negocio.nombre)} ya puede vender!</h2><p>${'Manda tu menú y empieza a recibir pedidos.'}</p></div>
    ${tarjetaFalta()}
    ${tarjetaPedidos()}
    ${tarjetaCorreo()}
    <nav class="pestanas" role="tablist">${PESTANAS.map(([k, t]) => `<button role="tab" data-a="pestana" data-v="${k}" aria-selected="${E.pestana === k}">${t}</button>`).join('')}</nav>
    <section id="panel"></section>`;
  pie.innerHTML = `<div class="acciones-fijas"><div class="dentro"><button class="btn sec" data-a="editar">✎ Editar datos</button><button class="btn sec" data-a="nuevo">Empezar otra</button></div></div>`;
  pintarPestana();
}

function pintarPestana() {
  const panel = document.getElementById('panel');
  const menu = menuActual();
  const f = { menu: tabMenu, cartel: tabCartel, ficha: tabFicha, sim: tabSim, publicar: tabPublicar, agente: tabAgente }[E.pestana];
  panel.innerHTML = f(menu);
  if (E.pestana === 'cartel') redibujarCartel();
  if (E.pestana === 'ficha' || E.pestana === 'sim') actualizarDerivados();
  if (E.pestana === 'sim') recalcularSim();
  // El enlace corto se crea (o se actualiza) solo; al terminar se vuelve a pintar la pestaña.
  if (E.pestana === 'menu' && !enlaceListo() && sesion) {
    publicarMenu({ silencioso: true }).then((p) => {
      if (E.pestana !== 'menu') return;
      if (p) return pintarPestana();
      const aviso = document.getElementById('creando-enlace');
      if (aviso) aviso.innerHTML = 'No pudimos crear tu enlace. Revisa tu internet y <button class="btn-txt" data-a="reintentar-enlace">vuelve a intentar</button>.';
    });
  }
}

function actualizarResultadosVivos() {
  // Cambios en la ficha (costos, meta, precio manual) se reflejan en menú y cartel al cambiar de pestaña.
  guardar();
}

// Compartir es el final natural: WhatsApp → imagen del menú → PDF → tarjeta con QR.
// El enlace corto se crea solo (con o sin registro). Nunca se muestra ni se manda el enlace largo.
function tabMenu(menu) {
  const enlace = enlaceMenu(menu);
  const corto = enlace.includes('/m/');
  const textoWA = `Mira el menú de ${menu.nombre} y haz tu pedido aquí:\n${enlace}`;
  if (!corto && !sesion)
    return `<div class="tarjeta"><h3>Tu menú está listo</h3><p>Crea tu cuenta gratis y te damos tu enlace para mandarlo por WhatsApp. Ahí mismo te hacen los pedidos.</p>
      <button class="btn prim ancho grande" data-a="crear-cuenta">Crear mi cuenta gratis →</button>
      <p class="centro" style="margin:12px 0 0"><button class="btn-txt" data-a="ir-entrar">Ya tengo cuenta</button></p></div>
      <p class="peq">Así lo verán tus clientes:</p>
      <iframe class="vista-menu" src="${h(enlaceLargo(menu))}" title="Vista previa del menú"></iframe>`;
  const listo = (html) => (corto ? html : html.replace('<a ', '<a aria-disabled="true" ').replace('<button ', '<button disabled '));
  return `<div class="tarjeta">
    <div class="cab-compartir"><img src="/img/compartir-moviles.png" alt="" width="84" height="85"><div><h3>Comparte tu menú</h3><p>Tus clientes piden desde ahí.</p></div></div>
    <div class="compartir">
      ${listo(corto ? `<a class="btn verde grande" href="https://wa.me/?text=${encodeURIComponent(textoWA)}" target="_blank" rel="noopener">💬 Mandar por WhatsApp</a>` : '<button class="btn verde grande">💬 Mandar por WhatsApp</button>')}
      <button class="btn sec" data-a="imagen-menu">🖼️ Guardar imagen</button>
      <button class="btn sec" data-a="pdf-menu">🖨️ Imprimir</button>
      ${listo('<button class="btn sec" data-a="ver-qr">🔳 Tarjeta con código QR</button>')}
    </div>
    ${
      corto
        ? `<div class="enlace" style="margin-top:12px"><input type="text" readonly value="${h(enlace)}" id="enlace"><button class="btn verde chico" data-a="copiar-enlace">Copiar</button></div>
           <p class="peq">Si cambias algo, este enlace se actualiza solo.</p>`
        : `<p class="peq" style="margin-top:12px" id="creando-enlace"><span class="giro" style="display:inline-block;vertical-align:middle"></span> Creando tu enlace…</p>`
    }
    <div id="hoja-qr"></div>
  </div>
  <p class="peq">Así lo ven tus clientes:</p>
  <iframe class="vista-menu" src="${h(enlaceLargo(menu))}" title="Vista previa del menú"></iframe>`;
}

async function imagenMenu() {
  const menu = menuActual();
  return dibujarImagenMenu(document.createElement('canvas'), menu, enlaceMenu(menu), await cargarFotos(menu));
}

function tabCartel(menu) {
  const texto = textoCompartir(menu, E.registro.textos, enlaceTexto(menu));
  return `<div class="tarjeta">
    <h3>Tu cartel para WhatsApp y redes</h3>
    <canvas class="cartel" id="lienzo" width="1080" height="1080"></canvas>
    <div class="segmento" style="margin-top:12px" role="group">${['calido', 'fresco', 'noche'].map((s) => `<button data-a="estilo" data-v="${s}" aria-pressed="${E.registro.cartel.estilo === s}">${{ calido: 'Cálido', fresco: 'Fresco', noche: 'Noche' }[s]}</button>`).join('')}</div>
    <label class="campo"><span>Frase grande</span><input type="text" maxlength="32" data-p="cartel.titular" data-t="s" value="${val(E.registro.cartel.titular)}" id="titular"></label>
    <div class="botones"><button class="btn prim chico" data-a="bajar-cartel">⬇ Guardar cartel</button>${navigator.canShare ? '<button class="btn sec chico" data-a="compartir-cartel">Compartir…</button>' : ''}</div>
  </div>
  <div class="tarjeta">
    <h3>Texto para acompañar tu cartel</h3>
    <div class="copiable" id="texto-compartir">${h(texto)}</div>
    <div class="botones"><button class="btn verde chico" data-a="copiar-texto">Copiar texto</button></div>
  </div>`;
}

function tabFicha() {
  return `<p>🔒 <b>Esto solo lo ves tú.</b> ${duda('precio')}</p>
    ${controlMeta(E.registro)}
    ${E.registro.productos.map((p, i) => tarjetaPrecio(p, i, true)).join('')}
    <p class="centro"><button class="btn sec ancho" data-a="editar-productos">✎ Cambiar ingredientes y costos</button></p>`;
}

function tabSim() {
  const r = E.registro;
  const temp = r.horario.tipo === 'temporada';
  const jornadasDef = temp ? 1 : Math.max(1, r.horario.dias.length) * 4;
  if (E.sim.jornadas == null) E.sim.jornadas = jornadasDef;
  return `<div class="tarjeta">
    <h3>¿Y si vendo…?</h3>
    <p>${temp ? h(fechaTexto(completarHorario(r.horario))) : 'En un mes.'} Cambia los números y mira cuánto te queda.</p>
    ${r.productos.map((p) => `<div class="sim-fila"><span>${h(p.emoji)} ${h(p.nombre)} <span class="peq">${temp ? 'en total' : 'cada día'}</span></span><input type="number" inputmode="numeric" min="0" data-sim="${h(p.id)}" value="${E.sim.cant[p.id] ?? (temp ? 40 : 15)}"></div>`).join('')}
    <div class="sim-fila"><span>Días de venta ${temp ? '' : '<span class="peq">(al mes)</span>'}</span><input type="number" inputmode="numeric" min="0" max="366" data-sim="__jornadas" value="${E.sim.jornadas}"></div>
  </div>
  <div class="tarjeta" id="sim-res"></div>`;
}

function recalcularSim() {
  const caja = document.getElementById('sim-res');
  if (!caja) return;
  const as = analisis();
  const cant = {};
  for (const p of E.registro.productos) cant[p.id] = E.sim.cant[p.id] ?? (E.registro.horario.tipo === 'temporada' ? 40 : 15);
  // simular() vive en costos.js; import dinámico para no cargarlo antes de tiempo
  import('./lib/costos.js').then(({ simular }) => {
    const s = simular(as, cant, E.sim.jornadas);
    caja.innerHTML = `
      <div class="peq">Ventas</div><div class="cifra" style="color:var(--tinta)">${mxn(s.ventas)}</div>
      <div class="peq" style="margin-top:6px">Lo que gastas</div><div style="font-weight:800;font-size:20px">− ${mxn(s.costos)}</div>
      <div class="peq" style="margin-top:6px">Te quedan</div><div class="cifra">${mxn(s.diferencia)}</div>
      <table class="desglose">${s.filas.map((f) => `<tr><td>${h(f.nombre)} × ${f.total}</td><td>${mxn(f.ventas)}</td></tr>`).join('')}</table>
      ${s.parcial ? '<div class="error-caja" style="background:var(--alerta-bg);color:var(--alerta)"><b>Te falta poner algunos gastos.</b> En realidad te queda menos.</div>' : ''}
      <p class="peq">De ahí salen tu tiempo, la renta y los impuestos.</p>`;
  });
}

/** Su menú ya estaba publicado y le falta un dato nuevo: se le dice aquí, con el botón para ponerlo. */
function tarjetaFalta() {
  const b = bloqueosGenerar();
  return b.length ? `<div class="error-caja"><b>Te falta un dato para recibir pedidos bien</b>${b.slice(0, 3).map((x) => `<br><button class="btn-txt" data-a="ir-al-dato" data-v="${x.campo}">${h(x.texto)} →</button>`).join('')}</div>` : '';
}

/** Entrada grande a «Mis pedidos», arriba de todo lo demás. El número se busca aparte. */
function tarjetaPedidos() {
  if (!sesion || !E.publicado) return '';
  api('/api/pedidos').then(({ d }) => {
    const n = d.cocinas?.find((c) => c.id === E.cocinaId);
    const t = document.getElementById('cuantos-pedidos');
    if (n && t) t.textContent = n.nuevos ? `🔴 ${n.nuevos} por contestar` : n.activos ? `${n.activos} por entregar` : 'Aquí te llegan. Por ahora no hay.';
  }).catch(() => {});
  return `<button class="btn prim entrada-pedidos" data-a="ver-pedidos"><span>🧾</span><span>Mis pedidos<small id="cuantos-pedidos">Aquí te llegan</small></span></button>`;
}

function vistaPuesto() {
  if (!sesion || !E.registro || !E.publicado) {
    E.fase = E.registro ? 'resultados' : 'inicio';
    return render();
  }
  const salirA = (fase) => {
    E.fase = fase;
    guardar();
    render();
  };
  abrirPuesto({ id: E.cocinaId, menu: menuActual(), url: E.publicado.url }, {
    app, pie, api, toast, ventana,
    cobro: transferenciaLista(E.registro.pedido) ? E.registro.pedido.transferencia : null,
    ponerCobro: () => irAlDato('pedido.transferencia.clabe'),
    foto: async (id) => {
      const r = await fetch(`/api/comprobante?cocina=${E.cocinaId}&id=${id}`, { headers: { 'x-sesion': sesion.token } });
      return r.ok ? URL.createObjectURL(await r.blob()) : null;
    },
    volver: () => salirA('resultados'),
    sinSesion: () => {
      guardarSesion(null);
      salirA('entrar');
    },
  });
}

/** Llegó desde la notificación: abre la cocina que tiene pedidos sin confirmar. */
async function irAPedidos() {
  if (!sesion) {
    E.fase = 'entrar';
    return render();
  }
  const { d } = await api('/api/pedidos').catch(() => ({ d: {} }));
  const conNuevos = d.cocinas?.filter((c) => c.nuevos) || [];
  const id = conNuevos.some((c) => c.id === E.cocinaId) ? E.cocinaId : conNuevos[0]?.id || E.cocinaId;
  if (id && id !== E.cocinaId) {
    await subirCocina();
    const c = (await api('/api/cocinas').catch(() => ({ d: {} }))).d.cocinas?.find((x) => x.id === id);
    if (c) abrirCocina(c);
  }
  if (document.getElementById('puesto')) return;
  E.fase = 'puesto';
  guardar();
  render();
}

const TEMPORADAS = [
  ['6 de enero', 'Rosca de Reyes'],
  ['2 de febrero', 'Tamales y atole'],
  ['Cuaresma', 'Capirotada, pescado'],
  ['10 de mayo', 'Pasteles, comida para mamá'],
  ['15 de septiembre', 'Pozole, tostadas, chiles en nogada'],
  ['2 de noviembre', 'Pan de muerto, mucbipollo'],
  ['12 de diciembre', 'Buñuelos, tamales'],
  ['24 y 31 de diciembre', 'Bacalao, romeritos, pierna'],
];

function tabPublicar(menu) {
  const enlace = enlaceTexto(menu);
  const t = E.registro.textos;
  const bienvenida = `¡Hola! Gracias por escribir a ${menu.nombre} 😊 Aquí está nuestro menú: ${enlace}\nDime qué se te antoja y a qué hora, y te lo aparto.`;
  const bio = `${menu.productos.map((p) => p.emoji).join('')} ${menu.nombre}${menu.lema ? ' · ' + menu.lema : ''}\n🗓️ ${menu.cuando}\n📲 Pedidos 👇`;
  const faq = (t.faq || []).map((q) => `${q.p}\n${q.r}`).join('\n\n');
  return `
  <details class="tarjeta" open>
    <summary><span class="ico">💬</span> WhatsApp Business</summary>
    <ol class="pasos-guia" style="margin-top:12px">
      <li>Descarga <b>WhatsApp Business</b> (gratis) y regístralo con el número que usarás para pedidos.</li>
      <li>En <b>Herramientas → Perfil</b> pon el nombre <b>${h(menu.nombre)}</b> y tu horario: ${h(menu.cuando)}.</li>
      <li>En <b>Mensaje de bienvenida</b> pega este texto:<div class="copiable" style="margin-top:6px">${h(bienvenida)}</div><button class="btn-txt" data-a="copiar" data-txt="${h(bienvenida)}">Copiar</button></li>
      <li>En <b>Respuestas rápidas</b> guarda tus preguntas frecuentes:<div class="copiable" style="margin-top:6px">${h(faq || 'Genera tus entregables para obtenerlas.')}</div><button class="btn-txt" data-a="copiar" data-txt="${h(faq)}">Copiar</button></li>
      <li>Sube tu <b>cartel a tu Estado</b> el día anterior y el mismo día por la mañana.</li>
    </ol>
    ${listaRecursos(RECURSOS.whatsapp)}
  </details>
  <details class="tarjeta">
    <summary><span class="ico">📸</span> Instagram</summary>
    <ol class="pasos-guia" style="margin-top:12px">
      <li>Crea una cuenta con el nombre de tu negocio y cámbiala a <b>cuenta profesional → Restaurante</b>.</li>
      <li>Pega esta biografía y pon el enlace de tu menú en «Enlaces»:<div class="copiable" style="margin-top:6px">${h(bio)}</div><button class="btn-txt" data-a="copiar" data-txt="${h(bio)}">Copiar</button></li>
      <li>Publica tu cartel (ya es cuadrado) con el texto de la pestaña «Cartel».</li>
      <li>Sube una <b>historia</b> mientras cocinas: el vapor, la olla, las manos. Eso vende más que cualquier anuncio.</li>
    </ol>
  </details>
  <details class="tarjeta">
    <summary><span class="ico">👥</span> Facebook</summary>
    <ol class="pasos-guia" style="margin-top:12px">
      <li>Publica tu cartel en tu perfil: tus conocidos son tus primeros clientes.</li>
      <li>Compártelo en los <b>grupos de tu colonia o ciudad</b> que permitan ventas (lee sus reglas).</li>
      <li>Cuando tengas clientes que repiten, crea una <b>página</b> para tu negocio y pide que dejen su recomendación.</li>
    </ol>
  </details>
  <details class="tarjeta">
    <summary><span class="ico">💸</span> ¿Y si pago publicidad?</summary>
    <ol class="pasos-guia" style="margin-top:12px">
      <li><b>Primero lo gratis:</b> tus estados de WhatsApp, tu perfil y los grupos de tu colonia. Si nadie repite con eso, un anuncio no lo arregla.</li>
      <li><b>Empieza chico:</b> un anuncio de pocos días, con presupuesto diario bajo y solo para personas a pocos kilómetros de tu cocina. Usa tu cartel como imagen.</li>
      <li><b>Haz cuentas:</b> si gastas $100 en anuncios, ¿cuántos pedidos extra necesitas para recuperarlos? Usa el simulador: con tu diferencia por pieza sabes cuántas piezas pagan el anuncio.</li>
      <li><b>Pide recomendaciones:</b> a cada cliente contento pídele que comparta tu menú o te deje una recomendación en tu página. Es la publicidad que más confianza da.</li>
    </ol>
    ${listaRecursos(RECURSOS.publicidad)}
  </details>
  <details class="tarjeta">
    <summary><span class="ico">🧼</span> Antes de vender</summary>
    <ul style="padding-left:18px;margin-top:12px">
      <li><b>Higiene:</b> la norma mexicana de prácticas de higiene para alimentos es la <b>NOM-251-SSA1-2009</b>. Lo básico: cabello recogido, manos limpias, superficies desinfectadas, frío para lo que se echa a perder.</li>
      <li><b>Permisos:</b> cada municipio pide cosas distintas para vender comida. Pregunta en tu ayuntamiento antes de crecer.</li>
      <li><b>Impuestos:</b> cuando tus ventas sean constantes, puedes darte de alta en el SAT; el Régimen Simplificado de Confianza (RESICO) es una opción para personas con ingresos bajos. Consulta a un contador.</li>
      <li><b>Empieza chico:</b> vende primero a conocidos, anota cuánto vendiste y ajusta tu precio con la pestaña de costos.</li>
    </ul>
    ${listaRecursos(RECURSOS.formal)}
    <p class="peq">Información general, no asesoría legal ni fiscal.</p>
  </details>
  <details class="tarjeta">
    <summary><span class="ico">🗓️</span> Fechas que venden en México</summary>
    <div class="temporadas" style="margin-top:12px">${TEMPORADAS.map(([f, c]) => `<div><b>${f}</b>${c}</div>`).join('')}</div>
    <p class="peq">¿Solo cocinas en fechas especiales? Elige «Por pedido» al editar.</p>
  </details>`;
}

function tabAgente() {
  const bloque = (titulo, d) =>
    !d
      ? ''
      : `<div class="tarjeta"><h3>${titulo}</h3>
        <p class="peq">Motor: <b>${d.modo === 'gemini' ? 'Gemini · ' + h(d.modelo) : 'Ejemplo fijo (un guion en lugar del modelo; mismas herramientas)'}</b>${d.tokens ? ` · ${d.tokens} tokens` : ''} · ${d.lista.length} llamadas a herramientas${
          d.intentos?.some((x) => !x.ok) ? `<br>Respaldo: ${d.intentos.map((x) => `${h(x.modelo)} ${x.ok ? '✓' : x.status}`).join(' → ')}` : ''
        }</p>
        <ul class="log">${d.lista
          .map(
            (a) => `<li class="${a.ok ? '' : 'error'}"><span class="h">${a.ok ? '✓' : '⚠'} ${h(a.herramienta)}</span> <span class="peq">vuelta ${h(a.vuelta)}${a.forzada ? ' · ejecutada por el código como respaldo' : ''}</span>
          <code>→ ${h(a.entrada)}</code><code>← ${h(a.salida)}</code></li>`,
          )
          .join('')}</ul></div>`;
  if (!E.acciones.entender && !E.acciones.generar) return '<div class="burbuja">Esta cocina se llenó a mano: no hay registro del asistente.</div>';
  return `<div class="burbuja"><span class="quien">Cómo funciona por dentro</span>Un agente de IA (Gemini) convierte el relato en datos, decide qué herramienta usar y vuelve a intentar si el servidor rechaza algo. Las cuentas las hace el código, no la IA, y todo sale de un mismo registro validado. Abajo está cada llamada a herramienta.</div>
    ${bloque('1 · Entender tu relato', E.acciones.entender)}
    ${bloque('2 · Generar tus entregables', E.acciones.generar)}`;
}

// ---------------- Eventos ----------------
app.addEventListener('input', (ev) => {
  const el = ev.target;
  if (el.dataset.sim) {
    const n = Math.max(0, Number(el.value) || 0);
    if (el.dataset.sim === '__jornadas') E.sim.jornadas = n;
    else E.sim.cant[el.dataset.sim] = n;
    guardar();
    return recalcularSim();
  }
  if (el.dataset.final) {
    // Ella escribe el precio final de cada relleno; se guarda la diferencia con el precio del producto.
    const [i, k] = el.dataset.final.split('.').map(Number);
    const p = E.registro.productos[i];
    const v = Number(el.value);
    const base = analisis()[i].precioVenta;
    if (!base && v >= 1) {
      p.precioManual = v; // el primero que escribe queda como precio del producto
      const man = document.getElementById(`manual-${i}`);
      if (man) man.value = v;
    }
    p.opciones[k].precioExtra = base && v >= 1 ? Math.round((v - base) * 100) / 100 : 0;
    guardar();
    return actualizarDerivados();
  }
  if (!el.dataset.p) return;
  let v;
  if (el.dataset.t === 'b') v = el.checked;
  else if (el.dataset.t === 'n') v = el.value === '' ? null : Number(el.value);
  else v = el.value;
  if (el.dataset.p === 'pedido.transferencia.clabe') {
    v = soloDigitos(v);
    const banco = bancoDeClabe(v);
    const campoBanco = document.querySelector('[data-p="pedido.transferencia.banco"]');
    if (banco && campoBanco && campoBanco.value !== banco) setPath(E.registro, 'pedido.transferencia.banco', (campoBanco.value = banco));
  }
  if (el.dataset.t === 'n' && v !== null && !Number.isFinite(v)) return;
  // Si mueve el día de entrega, sus pedidos y el último día se mueven igual.
  const antes = E.registro.horario;
  if (el.dataset.p === 'horario.desde' && porTanda(antes) && esFecha(v) && v >= '2000') {
    const n = Math.round((Date.parse(v) - Date.parse(antes.desde)) / 864e5);
    const m = moverTanda(antes, n);
    for (const k of ['hasta', 'pedidosAbren', 'pedidosCierran']) {
      antes[k] = m[k];
      const otro = document.querySelector(`[data-p="horario.${k}"]`);
      if (otro) otro.value = m[k];
    }
  }
  setPath(E.registro, el.dataset.p, v);
  // Lo que elige aquí manda sobre lo que había dictado.
  if (['horario.abre', 'horario.cierra'].includes(el.dataset.p)) E.registro.horario.horas = '';
  // sincroniza rango ↔ número
  if (el.dataset.p === 'meta.porcentaje') document.querySelectorAll('[data-p="meta.porcentaje"]').forEach((x) => x !== el && (x.value = v ?? ''));
  if (el.dataset.p.endsWith('.costo')) el.classList.toggle('falta', v === null);
  if (el.dataset.p.startsWith('cartel.') && E.pestana === 'cartel') {
    redibujarCartel();
  }
  guardar();
  actualizarDerivados();
});

// Al salir de un campo, se guarda enseguida (mientras escribe no: «1», «13», «135» no son tres precios).
app.addEventListener('change', (ev) => {
  const el = ev.target;
  if (el.dataset?.foto) {
    const archivo = el.files[0];
    el.value = ''; // para poder escoger la misma otra vez
    return void ponerFotoDe(el.dataset.foto, archivo);
  }
  if (el.dataset?.cierre !== undefined) {
    ponerCierre(E.registro.horario, el.value);
    guardar();
    render({ mantenerScroll: true });
  }
  if (el.id === 'cocina-permisos') return void pedirPermisos();
  if (el.dataset?.color !== undefined) {
    E.registro.cartel.color = el.value;
    guardar();
    render({ mantenerScroll: true });
  }
  programarSubida(300);
  // Recoger y domicilio pueden tener horarios distintos: aparecen o se quitan sus campos.
  if (['entrega.recoger', 'entrega.domicilio'].includes(ev.target.dataset?.p) && E.registro?.horario.tipo === 'temporada') render({ mantenerScroll: true });
});

let fotosCartel = new Map();
let turnoCartel = 0;
function redibujarCartel() {
  const menu = menuActual();
  const spec = specCartel(menu, E.registro.cartel);
  dibujarCartel(document.getElementById('lienzo'), spec, fotosCartel);
  if (menu.logo || menu.productos.some((p) => p.foto)) {
    // Primero sale sin fotos; en cuanto cargan se pintan. Solo cuenta el último cambio.
    const mio = ++turnoCartel;
    cargarFotos(menu).then((f) => {
      fotosCartel = f;
      const lienzo = document.getElementById('lienzo');
      if (mio === turnoCartel && lienzo) dibujarCartel(lienzo, spec, f);
    });
  }
  const t = document.getElementById('texto-compartir');
  if (t) t.textContent = textoCompartir(menu, E.registro.textos, enlaceTexto(menu));
}

document.addEventListener('click', async (ev) => {
  const el = ev.target.closest('[data-a]');
  if (!el) return;
  const a = el.dataset.a;
  const r = E.registro;
  if (el.tagName !== 'INPUT') ev.preventDefault();
  if (el.dataset.cierra !== undefined) el.closest('dialog')?.close();
  switch (a) {
    case 'duda':
      return void ventana(`<h3>${AYUDAS[el.dataset.v][0]}</h3>${AYUDAS[el.dataset.v][1]}`, 'Entendido');
    case 'entender':
      return entender();
    case 'ir-registro':
      E.fase = 'registro';
      break;
    case 'ir-entrar':
      olvidarAcceso();
      E.fase = 'entrar';
      break;
    case 'crear-cuenta':
      E._despues = 'publicar';
      E.fase = 'registro';
      break;
    case 'no-esperar':
      turno++;
      clearInterval(temporizador);
      llenarConRelato();
      break;
    case 'reintentar':
      if (conAlgo(r) && !confirm('Vamos a llenar tu menú con lo que nos contaste. Se cambia lo que ya escribiste aquí. ¿Seguimos?')) return;
      return entender();
    case 'a-mano':
      if (!(await hayLugar())) return;
      E.pendiente = false;
      empezarAMano();
      break;
    case 'ir-al-dato':
      return irAlDato(el.dataset.v);
    case 'poner-precio':
      return enfocar(`#manual-${el.dataset.i}`);
    case 'completar-costo': {
      const i = Number(el.dataset.i);
      E.fase = 'entrevista';
      E.paso = 1;
      E._costo = i; // abre «¿Cuánto te cuesta hacerlo?» de este producto
      guardar();
      render();
      const k = r.productos[i].ingredientes.findIndex((g) => g.costo === null);
      const b = `productos.${i}`;
      const dato = !r.productos[i].ingredientes.length ? null : k >= 0 ? `${b}.ingredientes.${k}.costo` : r.productos[i].rendimiento === null ? `${b}.rendimiento` : `${b}.empaque`;
      return dato ? enfocar(`[data-p="${dato}"]`) : document.querySelector(`[data-a="agregar-ing"][data-i="${i}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
    case 'ver-pedidos':
      E.fase = 'puesto';
      break;
    case 'mi-cuenta':
      olvidarAcceso();
      E.fase = 'cuenta';
      break;
    case 'cambiar-correo':
      olvidarAcceso();
      if (!sesion.correoVerificado) acceso.correo = sesion.correo;
      E.fase = 'correo';
      break;
    case 'acceso-correo':
      return irPaso('correo', { whatsapp: '' });
    case 'acceso-wa':
      return irPaso('wa');
    case 'acceso-ese-correo': {
      const whatsapp = document.querySelector('#form-registro [name=whatsapp]').value;
      const d = await pedirAcceso('/api/codigo', { whatsapp }, el);
      return d && irPaso('codigo', { para: d.para, whatsapp });
    }
    case 'acceso-ayuda':
      return irPaso('ayuda');
    case 'acceso-llave':
      return irPaso('llave');
    case 'acceso-reenviar': {
      const quien = acceso.whatsapp ? { whatsapp: acceso.whatsapp } : { correo: acceso.correo };
      if (await pedirAcceso(E.fase === 'correo' ? '/api/cuenta/correo' : '/api/codigo', quien, el)) {
        toast('Te mandamos otro código. El anterior ya no sirve.');
        setTimeout(() => (el.disabled = false), 30000);
      }
      return;
    }
    case 'no-fui-yo': {
      const x = await api('/api/cuenta/no-fui-yo', {}).catch(() => ({ d: {} }));
      if (!x.ok) return toast('No se pudo. Revisa tu internet e intenta otra vez.');
      const { ok, ...cuenta } = x.d;
      guardarSesion({ ...sesion, ...cuenta });
      toast('Listo: tu correo no va a cambiar');
      return render({ mantenerScroll: true });
    }
    case 'cerrar-otras': {
      const x = await api('/api/cuenta/cerrar-otras', {}).catch(() => ({}));
      return toast(x.ok ? 'Listo: tu cuenta solo quedó abierta aquí' : 'No se pudo. Revisa tu internet.');
    }
    case 'salir': {
      if (!sesion.correoVerificado) return toast('Primero registra tu correo: sin él no podrías volver a entrar.');
      if (!confirm(`¿Salir en este celular? Para volver a entrar te mandamos un código a ${sesion.correo}.`)) return;
      if (hayCambios() && !(await subirCocina())) return toast(porQueNoSeGuardo());
      await api('/api/cuenta/salir', {}).catch(() => {});
      guardarSesion(null);
      E = inicial();
      pintarNube('');
      break;
    }
    case 'abrir-cocina': {
      const c = misCocinas.find((x) => x.id === el.dataset.id);
      if (!c) return;
      if (c.id === E.cocinaId) {
        E.fase = E.publicado ? 'resultados' : 'entrevista';
        break;
      }
      if (hayCambios() && !(await subirCocina())) return toast(porQueNoSeGuardo());
      return abrirCocina(c);
    }
    case 'borrar-cocina': {
      const id = el.dataset.id;
      const c = id ? misCocinas.find((x) => x.id === id) : { registro: r };
      if (!c) return;
      const nombre = c.registro.negocio.nombre || 'Sin nombre';
      if (!confirm(`¿Borrar «${nombre}»? ${c.slug ? 'Se borran su menú, sus fotos y sus pedidos, y su enlace y su código QR dejan de servir.' : 'Se borra todo lo que escribiste en ella.'} No se puede recuperar.`)) return;
      if (id) {
        await subiendo; // que un guardado a medias no llegue después
        let x = await api('/api/cocina/borrar', { id }).catch(() => ({ d: {} }));
        if (x.d.activos) {
          if (!confirm(`«${nombre}» tiene ${x.d.activos === 1 ? '1 pedido' : `${x.d.activos} pedidos`} sin entregar. Si la borras, ya no los vas a ver. ¿Borrarla de todos modos?`)) return;
          x = await api('/api/cocina/borrar', { id, conPedidos: true }).catch(() => ({ d: {} }));
        }
        if (!x.ok) return toast(x.d.error || 'No se pudo borrar. Revisa tu internet.');
      }
      if (!id || id === E.cocinaId) {
        clearTimeout(relojSubida);
        E = { ...inicial(), fase: 'cuenta' };
        guardarLocal();
        pintarNube('');
      }
      sinLugar = false;
      toast(`Se borró «${nombre}»`);
      return render({ mantenerScroll: true });
    }
    case 'volver-cocina':
      E.fase = !E.registro ? 'inicio' : E.publicado || E.acciones.generar ? 'resultados' : 'entrevista';
      break;
    case 'reintentar-enlace':
      await publicarMenu();
      return pintarPestana();
    case 'imagen-menu': {
      const c = await imagenMenu();
      return c.toBlob(async (b) => {
        const f = new File([b], `menu-${slugArchivo(r.negocio.nombre)}.png`, { type: 'image/png' });
        if (navigator.canShare?.({ files: [f] })) await navigator.share({ files: [f] }).catch(() => descargar(f.name, b));
        else descargar(f.name, b);
      }, 'image/png');
    }
    case 'pdf-menu': {
      const w = window.open('', '_blank'); // antes de esperar las fotos: si no, el celular la bloquea
      if (!w) return toast('Permite ventanas emergentes para imprimir');
      const url = (await imagenMenu()).toDataURL('image/png');
      w.document.write(`<!doctype html><title>Menú · ${h(r.negocio.nombre)}</title><style>@page{margin:10mm}body{margin:0;text-align:center}img{max-width:100%;max-height:96vh}</style><img src="${url}" onload="setTimeout(()=>print(),200)">`);
      w.document.close();
      return;
    }
    case 'ver-qr': {
      // Tarjeta con QR: nombre, qué vende, el QR, el enlace y el WhatsApp de la cocina.
      const menu = menuActual();
      const caja = document.getElementById('hoja-qr');
      const c = dibujarTarjetaQR(document.createElement('canvas'), menu, enlaceMenu(menu), await cargarFotos(menu));
      if (!c) {
        caja.innerHTML = '<div class="error-caja">Todavía estamos creando tu enlace. Intenta en unos segundos.</div>';
        return;
      }
      c.className = 'tarjeta-qr';
      caja.innerHTML = '<p class="peq" style="margin-top:12px">Pégala donde te vean. La escanean y te piden.</p>';
      caja.appendChild(c);
      caja.insertAdjacentHTML('beforeend', '<div class="botones"><button class="btn prim chico" data-a="bajar-qr">⬇ Guardar tarjeta</button><button class="btn sec chico" data-a="imprimir-qr">🖨️ Imprimir</button></div>');
      c.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    case 'bajar-qr':
      return document.querySelector('#hoja-qr canvas').toBlob(async (b) => {
        const f = new File([b], `tarjeta-qr-${slugArchivo(r.negocio.nombre)}.png`, { type: 'image/png' });
        if (navigator.canShare?.({ files: [f] })) await navigator.share({ files: [f] }).catch(() => descargar(f.name, b));
        else descargar(f.name, b);
      }, 'image/png');
    case 'imprimir-qr': {
      const url = document.querySelector('#hoja-qr canvas').toDataURL('image/png');
      const w = window.open('', '_blank');
      if (!w) return toast('Permite ventanas emergentes para imprimir');
      w.document.write(`<!doctype html><title>Tarjeta · ${h(r.negocio.nombre)}</title><style>@page{margin:10mm}body{margin:0;text-align:center}img{max-width:100%;max-height:96vh}</style><img src="${url}" onload="setTimeout(()=>print(),200)">`);
      w.document.close();
      return;
    }
    case 'continuar':
      E.fase = E.publicado || E.acciones.generar ? 'resultados' : 'entrevista';
      return render();
    case 'siguiente':
      E.paso = Math.min(3, E.paso + 1);
      guardar();
      return render();
    case 'atras':
      if (E.paso === 0) E.fase = 'inicio';
      else E.paso--;
      guardar();
      return render();
    case 'generar':
      return generar();
    case 'agregar-producto':
      if (r.productos.length >= maxProductos()) return;
      r.productos.push({ ...productoVacio(r.productos.length), id: `producto-${Date.now().toString(36)}` });
      break;
    case 'quitar-producto':
      r.productos.splice(Number(el.dataset.i), 1);
      break;
    case 'agregar-ing':
      r.productos[el.dataset.i].ingredientes.push({ nombre: '', costo: null });
      break;
    case 'quitar-ing':
      r.productos[el.dataset.i].ingredientes.splice(Number(el.dataset.k), 1);
      break;
    case 'agregar-op':
      (r.productos[el.dataset.i].opciones ||= []).push({ nombre: '', precioExtra: 0 });
      break;
    case 'quitar-op':
      r.productos[el.dataset.i].opciones.splice(Number(el.dataset.k), 1);
      break;
    case 'efectivo':
      r.pedido.efectivo = r.pedido.efectivo === el.dataset.v ? '' : el.dataset.v;
      break;
    case 'tipo':
      Object.assign(r.horario, { tipo: el.dataset.v, diasAntes: null, cierranAntes: null, horaCierre: '' });
      break;
    case 'destacar': {
      const p = r.productos[el.dataset.i];
      p.destacado = el.dataset.v;
      // Se propone su precio de ahora como el «de antes»: solo le falta bajarlo.
      p.precioAntes = p.destacado === 'oferta' ? p.precioAntes ?? analisis()[el.dataset.i].precioVenta ?? null : null;
      break;
    }
    case 'color':
      r.cartel.color = el.dataset.v;
      break;
    case 'quitar-foto':
      if (el.dataset.v === 'logo') r.negocio.logo = '';
      else r.productos[el.dataset.v].foto = '';
      break;
    case 'foto-sin-cuenta':
      return void ventana('<h3>Guarda tus fotos</h3><p>Crea tu cuenta gratis y tus fotos quedan guardadas. No se pierde lo que llevas.</p><button class="btn prim ancho grande" data-a="ir-registro" data-cierra style="margin-bottom:10px">Crear mi cuenta</button>', 'Ahora no');
    case 'permiso-crear': {
      const nombre = document.getElementById('nombre-asistente').value.trim() || 'Mi asistente';
      if (permisosVistos.some((p) => p.nombre.toLowerCase() === nombre.toLowerCase()) && !confirm(`${nombre} ya tiene una llave. Si creas otra, la de ahora deja de servir y tendrás que pegar la nueva en ${nombre}. ¿Crear otra?`)) return;
      const x = await api('/api/permisos', { cocina: cocinaPermisos(), accion: 'crear', nombre: document.getElementById('nombre-asistente').value }).catch(() => ({ d: {} }));
      if (!x.ok) return toast(x.d.error || 'No se pudo. Revisa tu internet.');
      pintarPermisos(x.d.permisos);
      const dir = `${location.origin}/api/v1/openapi.json`;
      ventana(`<h3>Conecta tu asistente</h3><ol class="pasos-guia">
        <li>En tu asistente, agrega una conexión con esta dirección:<div class="copiable">${h(dir)}</div><button class="btn sec chico" data-a="copiar" data-txt="${h(dir)}">Copiar dirección</button></li>
        <li>En el espacio para la <b>clave secreta</b>, pega esta llave:<div class="copiable llave">${h(x.d.llave)}</div><button class="btn prim chico" data-a="copiar" data-txt="${h(x.d.llave)}">Copiar llave</button></li>
        <li>Pruébalo. Dile: «¿Qué pedidos tengo?»</li></ol>
        <p><b>Cópiala ahora:</b> no la volvemos a mostrar. Ponla solo en la clave secreta, no en el chat.</p>`, 'Ya la copié');
      return;
    }
    case 'permiso-quitar': {
      if (!confirm('¿Quitarle el permiso? Deja de funcionar en este momento.')) return;
      const x = await api('/api/permisos', { cocina: cocinaPermisos(), accion: 'quitar', id: el.dataset.id }).catch(() => ({ d: {} }));
      if (!x.ok) return toast(x.d.error || 'No se pudo. Revisa tu internet.');
      return pintarPermisos(x.d.permisos);
    }
    case 'repite':
      r.horario.repite = el.dataset.v;
      break;
    case 'siempre':
      Object.assign(r.horario, { dias: [...DIAS], abre: '00:00', cierra: '23:59', horas: '' });
      break;
    case 'dia': {
      const d = el.dataset.v;
      r.horario.dias = r.horario.dias.includes(d) ? r.horario.dias.filter((x) => x !== d) : DIAS.filter((x) => x === d || r.horario.dias.includes(x));
      break;
    }
    case 'pago': {
      const p = el.dataset.v;
      r.pedido.pagos = r.pedido.pagos.includes(p) ? r.pedido.pagos.filter((x) => x !== p) : [...r.pedido.pagos, p];
      if (!r.pedido.pagos.length) r.pedido.pagos = ['efectivo'];
      r.pedido.transferencia ||= { clabe: '', banco: '', titular: '' };
      break;
    }
    case 'modo-meta':
      r.meta.modo = el.dataset.v;
      r.meta.porcentaje = Math.min(r.meta.porcentaje, r.meta.modo === 'margen' ? LIMITES.margenMax : LIMITES.recargoMax);
      break;
    case 'ver-log':
      E.fase = 'resultados';
      E.pestana = 'agente';
      if (!E.acciones.generar) {
        // Aún no hay resultados: muestra solo el registro del agente en un panel temporal
        E.fase = 'entrevista';
        app.insertAdjacentHTML('beforeend', `<div id="log-temp">${tabAgente()}</div>`);
        document.getElementById('log-temp').scrollIntoView({ behavior: 'smooth' });
        return;
      }
      break;
    case 'pestana':
      E.pestana = el.dataset.v;
      guardar();
      document.querySelectorAll('.pestanas button').forEach((b) => b.setAttribute('aria-selected', b.dataset.v === E.pestana));
      return pintarPestana();
    case 'editar':
      E.fase = 'entrevista';
      E.paso = 0;
      break;
    case 'editar-productos':
      E.fase = 'entrevista';
      E.paso = 1;
      break;
    case 'nuevo':
      if (!(await hayLugar())) return;
      if (!confirm(seGuarda() ? '¿Empezar otra cocina? Esta queda guardada en tu cuenta.' : '¿Empezar otra cocina? Se borrará este borrador de este celular.')) return;
      if (hayCambios() && !(await subirCocina())) return toast(porQueNoSeGuardo());
      E = inicial();
      pintarNube('');
      break;
    case 'estilo':
      r.cartel.estilo = el.dataset.v;
      guardar();
      document.querySelectorAll('[data-a="estilo"]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === r.cartel.estilo));
      return redibujarCartel();
    case 'copiar-enlace':
      return copiar(document.getElementById('enlace').value);
    case 'copiar-texto':
      return copiar(document.getElementById('texto-compartir').textContent);
    case 'copiar':
      return copiar(el.dataset.txt || '');

    case 'bajar-cartel':
      return document.getElementById('lienzo').toBlob((b) => {
        const nombre = `cartel-${slugArchivo(r.negocio.nombre)}.png`;
        descargar(nombre, b);
        // La página no puede saber dónde lo puso el celular: se dice el nombre y se deja la imagen a la mano.
        const src = URL.createObjectURL(b);
        ventana(`<h3>Tu cartel</h3><p>Búscalo en Descargas con el nombre <b>${h(nombre)}</b>.</p><p class="peq">¿No lo encuentras? Deja el dedo sobre la imagen y elige guardarla.</p><img src="${src}" alt="Tu cartel">`).addEventListener('close', () => URL.revokeObjectURL(src));
      }, 'image/png');
    case 'compartir-cartel':
      return document.getElementById('lienzo').toBlob(async (b) => {
        const f = new File([b], `cartel-${slugArchivo(r.negocio.nombre)}.png`, { type: 'image/png' });
        if (navigator.canShare({ files: [f] })) await navigator.share({ files: [f], text: document.getElementById('texto-compartir').textContent }).catch(() => {});
        else descargar(f.name, b);
      });
    default:
      return;
  }
  guardar();
  programarSubida(300);
  const abiertos = [...document.querySelectorAll('details.tarjeta')].map((x) => x.open);
  const enLugar = ['efectivo', 'agregar-op', 'quitar-op', 'agregar-ing', 'quitar-ing', 'agregar-producto', 'quitar-producto', 'tipo', 'dia', 'repite', 'pago', 'modo-meta', 'destacar', 'color', 'quitar-foto'];
  render({ mantenerScroll: enLugar.includes(a) });
  if (a === 'modo-meta') document.querySelectorAll('details.tarjeta').forEach((x, i) => (x.open = abiertos[i]));
  if (a === 'agregar-op') enfocar(`[data-p="productos.${el.dataset.i}.opciones.${r.productos[el.dataset.i].opciones.length - 1}.nombre"]`);
  if (a === 'agregar-ing') {
    const i = Number(el.dataset.i);
    enfocar(`[data-p="productos.${i}.ingredientes.${r.productos[i].ingredientes.length - 1}.nombre"]`);
  }
  if (a === 'agregar-producto') enfocar(`[data-p="productos.${r.productos.length - 1}.nombre"]`);
});

document.getElementById('ir-inicio').addEventListener('click', (e) => {
  e.preventDefault();
  if (E.fase === 'trabajando') return;
  E.fase = 'inicio';
  guardar();
  render();
});
document.getElementById('pastilla-modo').addEventListener('click', () => {
  if (E.fase === 'trabajando') return;
  E.fase = sesion ? 'cuenta' : 'entrar';
  guardar();
  render();
});

// ---------------- Arranque ----------------
await estadoServidor();
// Enlace que ella misma se mandó por WhatsApp: (cuentas de antes) se llena la llave, pero entra hasta que toca «Entrar».
const conLlave = new URLSearchParams(location.hash.slice(1)).get('llave');
if (location.hash === '#pedidos') {
  history.replaceState(null, '', location.pathname + location.search);
  if (sesion) E.fase = 'trabajando';
}
const conEnlace = new URLSearchParams(location.hash.slice(1)).get('entrar');
addEventListener('hashchange', () => location.hash.startsWith('#entrar=') && location.reload());
if (conEnlace) {
  history.replaceState(null, '', location.pathname + location.search);
  acceso = { paso: 'enlace', enlace: conEnlace };
  guardarAcceso();
  if (E.fase !== 'registro') E.fase = 'entrar';
}
if (conLlave) {
  history.replaceState(null, '', location.pathname + location.search);
  acceso = { paso: 'llave', llave: conLlave.slice(0, 20) };
  E.fase = 'entrar';
}
const esperandoEntrar = () => ['registro', 'entrar'].includes(E.fase) && !['enlace', 'llave'].includes(acceso.paso);
if (E.fase === 'trabajando') {
  E.fase = 'resultados';
  await irAPedidos();
} else if (sesion && esperandoEntrar()) {
  olvidarAcceso();
  await trasEntrar();
} else {
  render();
  traerCambios();
}
// Pidió el correo aquí y tocó el botón en otra pestaña de este mismo navegador: esta página entra sola.
// Solo ve lo que este navegador ya guardó; si entró en otro celular o en otra app, aquí no pasa nada.
function revisarSiYaEntro() {
  if (document.visibilityState !== 'visible' || sesion || !esperandoEntrar() || !localStorage.getItem(CLAVE_SESION)) return;
  olvidarAcceso();
  location.reload();
}
document.addEventListener('visibilitychange', revisarSiYaEntro);
addEventListener('pageshow', revisarSiYaEntro);
addEventListener('storage', (e) => e.key === CLAVE_SESION && setTimeout(revisarSiYaEntro, 2000)); // deja que la otra termine de abrir
navigator.serviceWorker?.addEventListener('message', (e) => e.data === 'ver-pedidos' && irAPedidos());
programarSubida(300); // borradores hechos antes de tener cuenta o sin internet
