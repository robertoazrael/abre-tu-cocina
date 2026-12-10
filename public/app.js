// ============================================================================
// app.js · Interfaz móvil de "Abre tu cocina" (sin frameworks, sin build)
// ----------------------------------------------------------------------------
// Flujo de pantallas (E.fase):
//   inicio → trabajando → entrevista (4 pasos) → trabajando → resultados (pestañas)
//
// Ideas clave para quien estudia este archivo:
// 1. Todo el estado vive en un objeto `E` que se guarda en localStorage. Si se
//    recarga la página, la persona continúa donde iba.
// 2. Los campos del formulario llevan `data-p="ruta.del.dato"` y `data-t` (tipo).
//    Un solo listener de "input" escribe en E.registro con setPath(), así que
//    agregar un campo nuevo es agregar el HTML con su data-p.
// 3. Los botones llevan `data-a="accion"` y un solo listener de "click" los
//    resuelve en un switch. Buscar `case 'nombre-accion'` lleva a su lógica.
// 4. Las cuentas NO se hacen aquí: se llama a lib/costos.js. El menú y el cartel
//    se derivan siempre de E.registro con lib/esquema.js (una sola fuente de verdad).
// 5. El agente vive en el servidor (/api/agente). Este archivo solo le manda el
//    relato o el registro aprobado y muestra lo que el agente hizo.
// ============================================================================

import { analizarProducto, mxn, LIMITES, esNumero } from './lib/costos.js';
import {
  productoVacio, menuPublico, specCartel, textoCompartir, codificar, DIAS, PAGOS, NOMBRE_CANAL, MAX_PRODUCTOS, MAX_INGREDIENTES,
} from './lib/esquema.js';
import { EJEMPLOS } from './lib/ejemplos.js';
import { dibujarCartel } from './lib/cartel.js';
import { RECURSOS, listaRecursos } from './lib/recursos.js';

// ---------------- Estado ----------------
const CLAVE = 'abre-tu-cocina:v1';
const app = document.getElementById('app');
const pie = document.getElementById('pie');
const inicial = () => ({
  fase: 'inicio', relato: '', registro: null, preguntas: [], mensaje: '', paso: 0,
  acciones: { entender: null, generar: null }, pestana: 'menu', sim: { cant: {}, jornadas: null }, usarIA: true,
});
let E = cargar();
let servidor = { gemini: false, requiereCodigo: false, modelo: '' };
let codigoDemo = sessionStorage.getItem('atc-codigo') || '';

function cargar() {
  try {
    const s = JSON.parse(localStorage.getItem(CLAVE));
    if (s && s.fase) return { ...inicial(), ...s, fase: s.fase === 'trabajando' ? (s.registro ? 'entrevista' : 'inicio') : s.fase };
  } catch {}
  return inicial();
}
function guardar() {
  localStorage.setItem(CLAVE, JSON.stringify(E));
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
    document.execCommand('copy');
    ta.remove();
  }
  toast('Copiado ✓');
}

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
  const q = new URLSearchParams(location.search);
  if (q.get('codigo')) {
    codigoDemo = q.get('codigo').slice(0, 64);
    sessionStorage.setItem('atc-codigo', codigoDemo);
    history.replaceState(null, '', location.pathname + location.hash);
  }
  try {
    const r = await fetch('/api/agente');
    servidor = await r.json();
  } catch {
    servidor = { gemini: false };
  }
  if (!servidor.gemini || (servidor.requiereCodigo && !codigoDemo)) E.usarIA = false;
  pintarPastilla();
}

function pintarPastilla() {
  const p = document.getElementById('pastilla-modo');
  const ia = servidor.gemini && E.usarIA;
  p.className = 'pastilla ' + (ia ? 'ia' : 'ej');
  p.textContent = ia ? '✦ Agente con Gemini' : 'Modo de ejemplo';
  p.title = ia ? `Modelo: ${servidor.modelo}` : 'Sin IA: un guion fijo sustituye al modelo; las herramientas sí se ejecutan.';
}

async function llamarAgente(cuerpo) {
  const ejemplo = !(servidor.gemini && E.usarIA);
  const headers = { 'content-type': 'application/json' };
  if (codigoDemo) headers['x-codigo-demo'] = codigoDemo;
  const r = await fetch('/api/agente', { method: 'POST', headers, body: JSON.stringify({ ...cuerpo, ejemplo }) });
  const datos = await r.json().catch(() => ({ error: 'Respuesta inválida del servidor.' }));
  if (!r.ok) throw Object.assign(new Error(datos.error || 'Error'), { codigo: datos.codigo, puedeEjemplo: datos.puedeEjemplo && !ejemplo });
  return datos;
}

// ---------------- Derivados ----------------
function analisis() {
  return E.registro.productos.map((p) => analizarProducto(p, E.registro.meta));
}
function menuActual() {
  return menuPublico(E.registro).menu;
}
function enlaceMenu(menu = menuActual()) {
  return `${location.origin}/menu.html#m=${codificar(menu)}`;
}
function bloqueosGenerar() {
  const b = [];
  const r = E.registro;
  if (!r.negocio.nombre) b.push('Ponle nombre a tu negocio');
  if (!r.productos.length) b.push('Agrega al menos un producto');
  r.productos.forEach((p, i) => {
    if (!p.nombre) b.push(`Ponle nombre al producto ${i + 1}`);
    const a = analizarProducto(p, r.meta);
    if (!a.precioVenta) b.push(`Pon precio a «${p.nombre || 'producto ' + (i + 1)}» o completa su costo`);
  });
  return b;
}

// ---------------- Router de vistas ----------------
function render() {
  pie.innerHTML = '';
  if (E.fase === 'inicio') vistaInicio();
  else if (E.fase === 'trabajando') vistaTrabajando();
  else if (E.fase === 'entrevista') vistaEntrevista();
  else if (E.fase === 'resultados') vistaResultados();
  window.scrollTo(0, 0);
}

// ---------------- 1. Inicio ----------------
function vistaInicio() {
  app.innerHTML = `
    <h1>Tu sazón ya es un negocio.</h1>
    <p class="sub">¿Tu mamá hace el mejor pozole de la colonia? ¿Tu tía, unos tamales que todos piden? No necesitas abrir un restaurante. Cuéntanos qué cocinas y te armamos <b>menú, cartel y cuentas claras</b> para empezar a vender desde tu casa.</p>
    <div class="tarjeta">
      <label class="campo" for="relato"><span>Cuéntanos con tus palabras</span></label>
      <textarea id="relato" maxlength="1200" placeholder="Ej. Quiero vender hamburguesas gourmet los viernes y sábados…">${h(E.relato)}</textarea>
      <div class="peq" style="text-align:right"><span id="cuenta">${E.relato.length}</span>/1200</div>
      <p class="peq" style="margin:6px 0 8px">¿No sabes qué escribir? Toca un ejemplo:</p>
      <div class="chips">${EJEMPLOS.map((e) => `<button class="chip ej" data-a="ejemplo" data-id="${e.id}">${h(e.etiqueta)}</button>`).join('')}</div>
      <div id="err"></div>
      <button class="btn prim ancho" style="margin-top:14px" data-a="entender">Armar mi cocina →</button>
      ${
        servidor.gemini
          ? `<label class="modo"><input type="checkbox" data-a="toggle-ia" ${E.usarIA ? 'checked' : ''}> Usar el agente con IA (Gemini). Desmárcalo para el modo de ejemplo.</label>`
          : `<p class="modo">⚠️ Modo de ejemplo: la IA no está configurada; un guion fijo hace de modelo y las herramientas sí se ejecutan.</p>`
      }
      ${servidor.gemini && servidor.requiereCodigo ? `<label class="campo" style="margin-top:10px"><span>Código de demo</span><input type="text" id="codigo" value="${h(codigoDemo)}" placeholder="Te lo da quien te compartió el enlace"></label>` : ''}
    </div>
    <div class="como">
      <div><b class="n">1</b><span><b>Cuéntalo como se lo dirías a una amiga.</b> El agente entiende qué vendes, cuándo y a cuánto te sale.</span></div>
      <div><b class="n">2</b><span><b>Confirma en 4 pasos cortos.</b> Te marca lo que falta; tú corriges o completas.</span></div>
      <div><b class="n">3</b><span><b>Recibe todo listo:</b> menú con enlace, cartel para WhatsApp e Instagram, ficha de costos, simulador de ventas, formulario de pedidos y guía para publicar.</span></div>
    </div>
    ${E.registro ? `<p style="margin-top:18px"><button class="btn sec ancho" data-a="continuar">Continuar con «${h(E.registro.negocio.nombre || 'mi borrador')}»</button></p>` : ''}
  `;
  const ta = document.getElementById('relato');
  ta.addEventListener('input', () => {
    E.relato = ta.value;
    document.getElementById('cuenta').textContent = ta.value.length;
    guardar();
  });
  document.getElementById('codigo')?.addEventListener('input', (e) => {
    codigoDemo = e.target.value.trim();
    sessionStorage.setItem('atc-codigo', codigoDemo);
  });
}

// ---------------- 2. Agente trabajando ----------------
const PASOS_ENTENDER = [
  ['Leyendo tu relato', 'gemini'],
  ['Estructurando tu negocio', 'registrar_negocio'],
  ['Calculando costo por porción', 'calcular_costo'],
  ['Detectando qué falta', 'pedir_datos'],
];
const PASOS_GENERAR = [
  ['Calculando precios', 'calcular_precios'],
  ['Escribiendo anuncio y preguntas frecuentes', 'redactar_textos'],
  ['Armando tu menú público', 'armar_menu_publico'],
  ['Diseñando tu cartel', 'generar_cartel'],
];
let temporizador;
function vistaTrabajando(pasos = E._pasos || PASOS_ENTENDER) {
  app.innerHTML = `
    <h2 style="margin-top:20px">${pasos === PASOS_GENERAR ? 'Preparando tus entregables…' : 'Entendiendo tu cocina…'}</h2>
    <p class="sub">El agente está usando sus herramientas. Esto tarda unos segundos.</p>
    <div class="tarjeta"><ul class="pasos-agente">${pasos.map((p, i) => `<li data-i="${i}"><span class="giro" style="visibility:hidden"></span><span>${p[0]} <code class="peq">${p[1]}</code></span></li>`).join('')}</ul></div>`;
  let i = 0;
  const marcar = () => {
    app.querySelectorAll('.pasos-agente li').forEach((li, k) => {
      li.className = k < i ? 'hecho' : k === i ? 'activo' : '';
      li.querySelector('.giro').style.visibility = k === i ? 'visible' : 'hidden';
      if (k < i) li.querySelector('.giro').outerHTML = '<span>✓</span>';
    });
  };
  marcar();
  clearInterval(temporizador);
  temporizador = setInterval(() => {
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
  E.fase = 'trabajando';
  E._pasos = PASOS_ENTENDER;
  vistaTrabajando(PASOS_ENTENDER);
  try {
    const r = await llamarAgente({ accion: 'entender', relato });
    E.registro = r.registro;
    E.preguntas = r.preguntas || [];
    E.mensaje = r.mensaje || '';
    E.acciones = { entender: { modo: r.modo, modelo: r.modelo, tokens: r.tokens, lista: r.acciones, intentos: r.intentos }, generar: null };
    E.paso = 0;
    E.fase = 'entrevista';
    E.sim = { cant: {}, jornadas: null };
    guardar();
  } catch (e) {
    E.fase = 'inicio';
    render();
    document.getElementById('err').innerHTML = `<div class="error-caja">${h(e.message)}${
      e.puedeEjemplo ? `<br><button class="btn sec chico" style="margin-top:8px" data-a="usar-ejemplo">Seguir en modo de ejemplo</button>` : ''
    }</div>`;
    return;
  } finally {
    clearInterval(temporizador);
  }
  render();
}

async function generar() {
  const bloqueos = bloqueosGenerar();
  if (bloqueos.length) return toast(bloqueos[0]);
  E.fase = 'trabajando';
  E._pasos = PASOS_GENERAR;
  vistaTrabajando(PASOS_GENERAR);
  try {
    const r = await llamarAgente({ accion: 'generar', registro: E.registro });
    E.registro = r.registro;
    E.acciones.generar = { modo: r.modo, modelo: r.modelo, tokens: r.tokens, lista: r.acciones, intentos: r.intentos, mensaje: r.mensaje };
    E.fase = 'resultados';
    E.pestana = 'menu';
    guardar();
  } catch (e) {
    E.fase = 'entrevista';
    render();
    if (e.puedeEjemplo && confirm(`${e.message}\n\n¿Generar en modo de ejemplo? (las herramientas y cálculos son los mismos; solo el texto lo escribe un guion)`)) {
      E.usarIA = false;
      pintarPastilla();
      return generar();
    }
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
  if (campo.startsWith('productos')) return 1;
  if (campo.startsWith('meta') || campo.includes('precio')) return 3;
  return 2;
}

function vistaEntrevista() {
  const r = E.registro;
  const paso = E.paso;
  const preguntas = E.preguntas.filter((q) => etapaDeCampo(q.campo) === paso);
  const burbuja =
    paso === 0 && E.mensaje
      ? `<div class="burbuja"><span class="quien">✦ Tu asistente</span>${h(E.mensaje)}${preguntasHtml(E.preguntas)}</div>`
      : preguntas.length
        ? `<div class="burbuja"><span class="quien">✦ Me falta saber</span>${preguntasHtml(preguntas)}</div>`
        : '';
  let cuerpo = '';
  if (paso === 0) cuerpo = pasoNegocio(r);
  if (paso === 1) cuerpo = pasoProductos(r);
  if (paso === 2) cuerpo = pasoCuando(r);
  if (paso === 3) cuerpo = pasoPrecio(r);
  app.innerHTML = `
    <div class="progreso">${ETAPAS.map((_, i) => `<span class="${i <= paso ? 'on' : ''}"></span>`).join('')}</div>
    <div class="etapa">Paso ${paso + 1} de 4</div>
    <h2>${ETAPAS[paso]}</h2>
    ${burbuja}
    ${cuerpo}
    <p class="peq">Revisa lo que entendió el agente y cambia lo que quieras. <button class="btn-txt" data-a="ver-log">Ver qué hizo el agente</button></p>`;
  pintarPieEntrevista();
  actualizarDerivados();
}

function preguntasHtml(lista) {
  if (!lista.length) return '';
  return `<ul>${lista.map((q) => `<li>${h(q.pregunta)}${q.ejemplo ? ` <em>Ej. ${h(q.ejemplo)}</em>` : ''}</li>`).join('')}</ul>`;
}

function pintarPieEntrevista() {
  const ultimo = E.paso === 3;
  const bloqueos = ultimo ? bloqueosGenerar() : [];
  pie.innerHTML = `<div class="acciones-fijas">
    ${ultimo && bloqueos.length ? `<div class="aviso-gen" id="aviso-gen">${h(bloqueos[0])}</div>` : '<div class="aviso-gen" id="aviso-gen"></div>'}
    <div class="dentro">
      <button class="btn sec" data-a="atras">${E.paso === 0 ? 'Inicio' : '← Atrás'}</button>
      ${ultimo ? `<button class="btn prim" data-a="generar" id="btn-generar" ${bloqueos.length ? 'disabled' : ''}>Generar mis 3 entregables ✦</button>` : `<button class="btn prim" data-a="siguiente">Siguiente →</button>`}
    </div></div>`;
}

const campo = (ruta, etiqueta, { tipo = 'text', ayuda = '', ph = '', falta = false, dinero = false, max = 80 } = {}) => {
  const v = getPath(E.registro, ruta);
  const input = `<input type="${tipo === 'n' ? 'number' : tipo}" ${tipo === 'n' ? 'inputmode="decimal" step="any" min="0"' : `maxlength="${max}"`} data-p="${ruta}" data-t="${tipo === 'n' ? 'n' : 's'}" value="${val(v)}" placeholder="${h(ph)}">`;
  return `<label class="campo ${falta && (v === null || v === '' || v === undefined) ? 'falta' : ''}"><span>${etiqueta}</span>${dinero ? `<div class="dinero">${input}</div>` : input}${ayuda ? `<small>${ayuda}</small>` : ''}</label>`;
};

function pasoNegocio(r) {
  return `<div class="tarjeta">
    ${campo('negocio.nombre', 'Nombre de tu negocio', { ph: 'Ej. Patio Burger', falta: true, max: 50 })}
    ${campo('negocio.lema', 'Frase corta (opcional)', { ph: 'Ej. Receta de la abuela', max: 80, ayuda: 'Si la dejas vacía, el agente te propone una.' })}
    ${campo('negocio.zona', 'Colonia o ciudad', { ph: 'Ej. Centro, Mérida', max: 60, ayuda: '🔒 No pongas tu calle ni número: tu domicilio no se publica.' })}
  </div>`;
}

function pasoProductos(r) {
  return `${r.productos.map((p, i) => tarjetaProducto(p, i)).join('')}
    ${r.productos.length < MAX_PRODUCTOS ? `<button class="btn sec ancho" data-a="agregar-producto">+ Agregar producto (máx. ${MAX_PRODUCTOS})</button>` : ''}`;
}

function tarjetaProducto(p, i) {
  const b = `productos.${i}`;
  return `<div class="tarjeta">
    <div class="producto-cab">
      <label class="campo emoji-in"><span>Ícono</span><input type="text" data-p="${b}.emoji" data-t="s" value="${val(p.emoji)}" maxlength="8" placeholder="🍽️"></label>
      <label class="campo" style="flex:1"><span>Producto ${i + 1}</span><input type="text" data-p="${b}.nombre" data-t="s" value="${val(p.nombre)}" maxlength="40" placeholder="Ej. Pozole rojo"></label>
    </div>
    ${campo(`${b}.descripcion`, 'Descripción (opcional)', { max: 120, ph: 'Una línea que antoje' })}
    <label class="campo"><span>Se vende por</span><select data-p="${b}.unidad" data-t="s">${['pieza', 'orden', 'litro', 'medio litro', 'docena', 'kilo', 'vaso', 'porción'].map((u) => `<option ${p.unidad === u ? 'selected' : ''}>${u}</option>`).join('')}</select></label>
    <div class="tanda">
      <b>🧺 Una tanda (lo que preparas de una vez)</b>
      <p class="peq" style="margin:-4px 0 8px">Pon cuánto te cuesta lo que usas de cada ingrediente en esa tanda.</p>
      ${p.ingredientes.map((g, k) => `
        <div class="ing">
          <input type="text" data-p="${b}.ingredientes.${k}.nombre" data-t="s" value="${val(g.nombre)}" maxlength="40" placeholder="Ingrediente">
          <div class="dinero"><input type="number" inputmode="decimal" step="any" min="0" data-p="${b}.ingredientes.${k}.costo" data-t="n" value="${val(g.costo)}" placeholder="¿?" class="${g.costo === null ? 'falta' : ''}"></div>
          <button class="quitar" data-a="quitar-ing" data-i="${i}" data-k="${k}" aria-label="Quitar">×</button>
        </div>`).join('')}
      ${p.ingredientes.length < MAX_INGREDIENTES ? `<button class="btn-txt" data-a="agregar-ing" data-i="${i}">+ Ingrediente</button>` : ''}
      <div class="fila" style="margin-top:8px">
        ${campo(`${b}.rendimiento`, `¿Cuántas ${p.unidad === 'pieza' ? 'piezas' : 'porciones'} salen?`, { tipo: 'n', falta: true, ph: 'Ej. 10' })}
        ${campo(`${b}.otrosCostos`, 'Gas/luz por tanda', { tipo: 'n', dinero: true, ph: 'Opcional' })}
      </div>
    </div>
    ${campo(`${b}.empaque`, `Empaque por ${p.unidad || 'pieza'}`, { tipo: 'n', dinero: true, falta: true, ph: '0 si no usas', ayuda: 'Caja, bolsa, vaso, servilleta…' })}
    <div class="mini" id="mini-${i}"></div>
    ${E.registro.productos.length > 1 ? `<button class="btn-txt" data-a="quitar-producto" data-i="${i}" style="margin-top:6px">Quitar este producto</button>` : ''}
  </div>`;
}

function pasoCuando(r) {
  const temp = r.horario.tipo === 'temporada';
  return `<div class="tarjeta">
    <div class="segmento" role="group">
      <button data-a="tipo" data-v="semanal" aria-pressed="${!temp}">Cada semana</button>
      <button data-a="tipo" data-v="temporada" aria-pressed="${temp}">Fecha especial</button>
    </div>
    ${
      temp
        ? `${campo('horario.fecha', '¿Para qué fecha?', { ph: 'Ej. 15 de septiembre', falta: true })}
           ${campo('horario.apartarHasta', 'Aparta antes del… (opcional)', { ph: 'Ej. 12 de septiembre' })}
           <p class="peq">Ideal para fechas fuertes: tamales el 2 de febrero, pozole el 15 de septiembre, pan de muerto, romeritos y bacalao en Navidad.</p>`
        : `<label class="campo ${r.horario.dias.length ? '' : 'falta'}"><span>¿Qué días vendes?</span><div class="chips">${DIAS.map((d) => `<button class="chip" data-a="dia" data-v="${d}" aria-pressed="${r.horario.dias.includes(d)}">${d.slice(0, 3)}</button>`).join('')}</div></label>`
    }
    ${campo('horario.horas', temp ? 'Horario para recoger' : 'Horario', { ph: 'Ej. 6 a 10 pm', falta: true })}
  </div>
  <div class="tarjeta">
    <h3>Entrega</h3>
    <label class="modo" style="margin:0 0 8px"><input type="checkbox" data-p="entrega.recoger" data-t="b" ${r.entrega.recoger ? 'checked' : ''}> Pasan a recoger</label>
    <label class="modo" style="margin:0 0 10px"><input type="checkbox" data-p="entrega.domicilio" data-t="b" ${r.entrega.domicilio ? 'checked' : ''}> Llevo a domicilio</label>
    <div class="fila">
      ${campo('entrega.costoEnvio', 'Costo de envío', { tipo: 'n', dinero: true, ph: 'Opcional' })}
      ${campo('entrega.notaEntrega', 'Nota', { ph: 'Ej. Solo zonas cercanas', max: 100 })}
    </div>
  </div>
  <div class="tarjeta">
    <h3>¿Cómo te piden?</h3>
    <label class="campo"><span>Canal</span><select data-p="pedido.canal" data-t="s">${Object.entries(NOMBRE_CANAL).map(([k, v]) => `<option value="${k}" ${r.pedido.canal === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    ${campo('pedido.contacto', 'Número o usuario', { tipo: 'tel', ph: 'Ej. 999 000 0000', falta: true, max: 60, ayuda: 'Para la demo usa un número de ejemplo. Aparece en tu menú y cartel.' })}
    ${campo('pedido.anticipacion', 'Reglas para pedir (opcional)', { ph: 'Ej. Pide con 1 día de anticipación', max: 80 })}
    <label class="campo"><span>Formas de pago</span><div class="chips">${PAGOS.map((p) => `<button class="chip" data-a="pago" data-v="${p}" aria-pressed="${r.pedido.pagos.includes(p)}">${p}</button>`).join('')}</div></label>
  </div>`;
}

function controlMeta(r) {
  const margen = r.meta.modo === 'margen';
  const max = margen ? LIMITES.margenMax : LIMITES.recargoMax;
  return `<div class="tarjeta">
    <h3>¿Cuánto quieres ganarle?</h3>
    <div class="segmento" role="group">
      <button data-a="modo-meta" data-v="margen" aria-pressed="${margen}">Margen sobre venta</button>
      <button data-a="modo-meta" data-v="recargo" aria-pressed="${!margen}">Recargo sobre costo</button>
    </div>
    <p class="peq" id="expl-meta"></p>
    <div class="fila" style="align-items:center">
      <input class="rango" type="range" min="1" max="${max}" step="1" data-p="meta.porcentaje" data-t="n" value="${r.meta.porcentaje}" style="flex:3">
      <label class="campo" style="flex:1;margin:0"><input type="number" inputmode="numeric" min="1" max="${max}" data-p="meta.porcentaje" data-t="n" value="${r.meta.porcentaje}" id="pct"></label>
      <b>%</b>
    </div>
  </div>`;
}

function tarjetaPrecio(p, i, detalle = false) {
  return `<div class="tarjeta precio-card">
    <div class="top"><h3>${h(p.emoji)} ${h(p.nombre || 'Producto ' + (i + 1))}</h3><span id="estado-${i}"></span></div>
    <div id="calc-${i}"></div>
    <label class="campo" style="margin-top:10px"><span>Tu precio de venta (opcional)</span>
      <div class="dinero"><input type="number" inputmode="decimal" step="any" min="1" data-p="productos.${i}.precioManual" data-t="n" value="${val(p.precioManual)}" id="manual-${i}"></div>
      <small>Déjalo vacío para usar el precio sugerido. Fijarlo no convierte un costo incompleto en margen confirmado.</small></label>
    ${detalle ? `<div id="desglose-${i}"></div>` : ''}
  </div>`;
}

function pasoPrecio(r) {
  return `${controlMeta(r)}${r.productos.map((p, i) => tarjetaPrecio(p, i)).join('')}`;
}

function htmlCalc(a) {
  const c = a.costeo;
  const cu = esNumero(c.costoUnitario) ? mxn(c.costoUnitario) : '—';
  let s = `<table class="desglose">
    <tr><td>Costo por ${h(E.registro.productos.find((x) => x.id === a.id)?.unidad || 'porción')}${a.parcial ? ' (al menos)' : ''}</td><td><b>${cu}</b></td></tr>
    <tr><td>Precio de referencia${a.parcial ? ' (parcial)' : ''}</td><td>${a.referencia?.ok ? mxn(a.referencia.redondeado) : '—'}</td></tr>
    <tr class="total"><td>Precio de venta</td><td style="color:var(--chile);font-size:20px">${a.precioVenta ? mxn(a.precioVenta) : 'Sin precio'}</td></tr>
  </table>`;
  if (a.referencia?.ok) s += `<div class="formula">${h(a.referencia.formula)} → redondeo ${mxn(a.referencia.redondeado)}</div>`;
  if (a.parcial) s += `<div class="peq" style="color:var(--alerta)"><b>Resultado parcial.</b> Falta: ${c.faltantes.map(h).join('; ')}.</div>`;
  if (a.estadoMargen === 'confirmado') s += `<div class="peq">Margen sobre venta: <b>${a.margenReal}%</b> · Recargo sobre costo: <b>${a.recargoReal}%</b> ${a.origenPrecio === 'manual' ? '(con tu precio)' : ''}</div>`;
  if (a.estadoMargen === 'perdida') s += `<div class="peq" style="color:#b42318"><b>Con ese precio pierdes ${mxn(c.costoUnitario - a.precioVenta)} por pieza.</b></div>`;
  if (a.estadoMargen === 'no-confirmado') s += `<div class="peq" style="color:var(--alerta)">Margen no confirmado: completa los costos para saber cuánto te deja.</div>`;
  return s;
}

function htmlEstado(a) {
  if (a.estadoMargen === 'perdida') return '<span class="estado perdida">Pérdida</span>';
  return a.parcial ? '<span class="estado parcial">Parcial</span>' : '<span class="estado completo">Completo</span>';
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
        ? `Costo parcial${esNumero(a.costeo.costoUnitario) ? ` (al menos ${mxn(a.costeo.costoUnitario)})` : ''} · Falta: ${a.costeo.faltantes.join('; ')}`
        : `Te cuesta ${mxn(a.costeo.costoUnitario)} cada ${E.registro.productos[i].unidad || 'pieza'} ✓`;
    }
    const calc = document.getElementById(`calc-${i}`);
    if (calc) calc.innerHTML = htmlCalc(a);
    const est = document.getElementById(`estado-${i}`);
    if (est) est.innerHTML = htmlEstado(a);
    const des = document.getElementById(`desglose-${i}`);
    if (des) des.innerHTML = htmlDesglose(a);
    const man = document.getElementById(`manual-${i}`);
    if (man) man.placeholder = a.referencia?.ok ? (a.parcial ? `Más de ${a.referencia.redondeado} (costo incompleto)` : `Sugerido: ${a.referencia.redondeado}`) : 'Escribe tu precio';
  });
  const expl = document.getElementById('expl-meta');
  if (expl) {
    const m = E.registro.meta;
    expl.innerHTML =
      m.modo === 'margen'
        ? `De cada $100 que vendas, $${m.porcentaje} quedan por encima de los costos que capturaste. Fórmula: <b>costo ÷ (1 − ${m.porcentaje}%)</b>. No es ganancia neta.`
        : `Al costo le sumas ${m.porcentaje}%. Fórmula: <b>costo × (1 + ${m.porcentaje}%)</b>. Ej. costo $60 → $${Math.round(60 * (1 + m.porcentaje / 100))}.`;
  }
  if (E.fase === 'entrevista' && E.paso === 3) {
    const b = bloqueosGenerar();
    const btn = document.getElementById('btn-generar');
    if (btn) btn.disabled = b.length > 0;
    const av = document.getElementById('aviso-gen');
    if (av) av.textContent = b[0] || '';
  }
  if (E.fase === 'resultados') actualizarResultadosVivos();
}

// ---------------- 4. Resultados ----------------
const PESTANAS = [
  ['menu', '📱 Menú'],
  ['cartel', '🖼️ Cartel'],
  ['ficha', '🔒 Costos'],
  ['sim', '📈 Simulador'],
  ['pedidos', '🧾 Pedidos'],
  ['publicar', '📣 Publicar'],
  ['agente', '✦ Agente'],
];

function vistaResultados() {
  app.innerHTML = `
    <div class="exito"><h2>¡${h(E.registro.negocio.nombre)} ya puede vender!</h2><p>${h(E.acciones.generar?.mensaje || 'Tu menú, tu cartel y tu ficha de costos salen del mismo registro: mismos precios y horarios.')}</p></div>
    <nav class="pestanas" role="tablist">${PESTANAS.map(([k, t]) => `<button role="tab" data-a="pestana" data-v="${k}" aria-selected="${E.pestana === k}">${t}</button>`).join('')}</nav>
    <section id="panel"></section>`;
  pie.innerHTML = `<div class="acciones-fijas"><div class="dentro"><button class="btn sec" data-a="editar">✎ Editar datos</button><button class="btn sec" data-a="nuevo">Empezar otra</button></div></div>`;
  pintarPestana();
}

function pintarPestana() {
  const panel = document.getElementById('panel');
  const menu = menuActual();
  const f = { menu: tabMenu, cartel: tabCartel, ficha: tabFicha, sim: tabSim, pedidos: tabPedidos, publicar: tabPublicar, agente: tabAgente }[E.pestana];
  panel.innerHTML = f(menu);
  if (E.pestana === 'cartel') dibujarCartel(document.getElementById('lienzo'), specCartel(menu, E.registro.cartel));
  if (E.pestana === 'ficha' || E.pestana === 'sim') actualizarDerivados();
  if (E.pestana === 'sim') recalcularSim();
}

function actualizarResultadosVivos() {
  // Cambios en la ficha (costos, meta, precio manual) se reflejan en menú y cartel al cambiar de pestaña.
  guardar();
}

function tabMenu(menu) {
  const enlace = enlaceMenu(menu);
  return `<div class="tarjeta">
    <h3>Tu menú con enlace para compartir</h3>
    <p class="peq">Abre en cualquier celular, sin cuenta y sin instalar nada. No muestra tus costos ni tu domicilio.</p>
    <div class="enlace"><input type="text" readonly value="${h(enlace)}" id="enlace"><button class="btn verde chico" data-a="copiar-enlace">Copiar</button></div>
    <div class="botones"><a class="btn prim chico" href="${h(enlace)}" target="_blank" rel="noopener">Abrir mi menú ↗</a>${navigator.share ? '<button class="btn sec chico" data-a="compartir-enlace">Compartir…</button>' : ''}</div>
  </div>
  <iframe class="vista-menu" src="${h(enlace)}" title="Vista previa del menú"></iframe>`;
}

function tabCartel(menu) {
  const texto = textoCompartir(menu, E.registro.textos, enlaceMenu(menu));
  return `<div class="tarjeta">
    <h3>Cartel cuadrado para WhatsApp e Instagram</h3>
    <canvas class="cartel" id="lienzo" width="1080" height="1080"></canvas>
    <div class="segmento" style="margin-top:12px" role="group">${['calido', 'fresco', 'noche'].map((s) => `<button data-a="estilo" data-v="${s}" aria-pressed="${E.registro.cartel.estilo === s}">${{ calido: 'Cálido', fresco: 'Fresco', noche: 'Noche' }[s]}</button>`).join('')}</div>
    <label class="campo"><span>Frase grande</span><input type="text" maxlength="32" data-p="cartel.titular" data-t="s" value="${val(E.registro.cartel.titular)}" id="titular"></label>
    <div class="botones"><button class="btn prim chico" data-a="bajar-cartel">⬇ Descargar PNG</button>${navigator.canShare ? '<button class="btn sec chico" data-a="compartir-cartel">Compartir…</button>' : ''}</div>
  </div>
  <div class="tarjeta">
    <h3>Texto para acompañar tu cartel</h3>
    <div class="copiable" id="texto-compartir">${h(texto)}</div>
    <div class="botones"><button class="btn verde chico" data-a="copiar-texto">Copiar texto</button></div>
  </div>`;
}

function tabFicha() {
  return `<div class="burbuja"><span class="quien">🔒 Solo para ti</span>Esta ficha no se publica. Si cambias costos, margen o precio, el menú y el cartel se actualizan con el mismo dato.</div>
    ${controlMeta(E.registro)}
    ${E.registro.productos.map((p, i) => tarjetaPrecio(p, i, true)).join('')}
    <div class="tarjeta peq"><b>Cómo leer esto:</b> el <b>margen sobre venta</b> es la parte del precio que queda arriba de lo que capturaste; el <b>recargo sobre costo</b> es cuánto le sumaste al costo. Ninguno es ganancia neta: falta tu tiempo, renta, comisiones e impuestos. <button class="btn-txt" data-a="editar-productos">Editar ingredientes y costos →</button></div>
    <details class="tarjeta"><summary><span class="ico">📚</span> ¿De dónde salen estas fórmulas?</summary>
      <p class="peq" style="margin-top:10px">Es el mismo método que se enseña en cocina profesional: se costea la receta completa, se divide entre las porciones y el precio se fija con un <b>porcentaje de costo de alimentos</b> (precio = costo ÷ porcentaje de costo). Con 40% de margen, tus ingredientes son el 60% del precio. Un restaurante suele buscar un porcentaje de costo más bajo porque paga renta y empleados. Tú decides tu meta.</p>
      ${listaRecursos(RECURSOS.costos)}
    </details>`;
}

function tabSim() {
  const r = E.registro;
  const temp = r.horario.tipo === 'temporada';
  const jornadasDef = temp ? 1 : Math.max(1, r.horario.dias.length) * 4;
  if (E.sim.jornadas == null) E.sim.jornadas = jornadasDef;
  return `<div class="tarjeta">
    <h3>¿Y si vendo…?</h3>
    <p class="peq">${temp ? `Simula tu venta del ${h(r.horario.fecha)}.` : 'Simula un mes de venta.'} Mueve los números y mira qué pasa.</p>
    ${r.productos.map((p) => `<div class="sim-fila"><span>${h(p.emoji)} ${h(p.nombre)} <span class="peq">por ${temp ? 'jornada' : 'día de venta'}</span></span><input type="number" inputmode="numeric" min="0" data-sim="${h(p.id)}" value="${E.sim.cant[p.id] ?? (temp ? 40 : 15)}"></div>`).join('')}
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
      <div class="peq" style="margin-top:6px">Costos capturados (ingredientes, empaque${as.some((a) => a.costeo.incluido.some((x) => x.concepto.startsWith('Gas'))) ? ', gas' : ''})</div><div style="font-weight:800;font-size:20px">− ${mxn(s.costos)}</div>
      <div class="peq" style="margin-top:6px">Diferencia antes de tu tiempo y gastos no capturados</div><div class="cifra">${mxn(s.diferencia)}</div>
      <table class="desglose">${s.filas.map((f) => `<tr><td>${h(f.nombre)} × ${f.total}</td><td>${mxn(f.ventas)}</td></tr>`).join('')}</table>
      ${s.parcial ? '<div class="error-caja" style="background:var(--alerta-bg);color:var(--alerta)"><b>Resultado parcial:</b> hay productos con costos incompletos, así que la diferencia real es menor.</div>' : ''}
      <p class="peq">Esto no es ganancia neta: no incluye tu tiempo, renta, comisiones ni impuestos. Es una guía para decidir cuánto preparar.</p>`;
  });
}

function tabPedidos(menu) {
  const enlace = enlaceMenu(menu);
  const campos = [
    'Nombre (respuesta corta)',
    'WhatsApp para confirmar (respuesta corta)',
    ...menu.productos.map((p) => `¿Cuántas ${p.nombre} (${'$' + p.precio})? (desplegable 0–10)`),
    menu.domicilio && menu.recoger ? '¿Recoges o a domicilio? (opción múltiple)' : null,
    menu.domicilio ? 'Dirección de entrega (párrafo)' : null,
    '¿A qué hora? (respuesta corta)',
    `Forma de pago: ${menu.pagos.join(' / ')} (opción múltiple)`,
    'Notas (párrafo)',
  ].filter(Boolean);
  return `<div class="tarjeta">
    <h3>Recibe pedidos sin pagar sistemas</h3>
    <p class="peq">Tu menú ya trae un botón <b>«Hacer pedido»</b>: el cliente elige, ve su total y te lo manda armado por ${h(NOMBRE_CANAL[menu.canal])}. Y tú tienes un <b>panel de comandas</b> para anotar pedidos, ver qué preparar y marcar lo entregado. Todo funciona en tu celular, sin cuentas ni servidores.</p>
    <div class="botones">
      <a class="btn prim chico" href="${h(enlace)}&v=pedido" target="_blank" rel="noopener">Probar como cliente ↗</a>
      <a class="btn verde chico" href="${h(enlace)}&v=cocina" target="_blank" rel="noopener">Abrir mi panel de comandas ↗</a>
    </div>
  </div>
  <div class="tarjeta">
    <h3>📦 Tu kit en un solo archivo</h3>
    <p class="peq">Descarga <b>${h(slugArchivo(menu.nombre))}.html</b>: tu menú, formulario de pedidos y panel de comandas en un archivo. Ábrelo en tu celular o compu, aunque no tengas internet. Las comandas se guardan en ese dispositivo y puedes imprimirlas o guardarlas en PDF.</p>
    <button class="btn sec ancho" data-a="bajar-kit">⬇ Descargar mi kit</button>
  </div>
  <details class="tarjeta">
    <summary><span class="ico">📝</span> ¿Prefieres Google Forms?</summary>
    <ol class="pasos-guia" style="margin-top:12px">
      <li>Entra a <b>forms.google.com</b> con tu cuenta de Gmail y crea un formulario en blanco llamado «Pedidos ${h(menu.nombre)}».</li>
      <li>Agrega estas preguntas (cópialas):</li>
    </ol>
    <div class="copiable">${campos.map(h).join('\n')}</div>
    <div class="botones"><button class="btn sec chico" data-a="copiar" data-txt="${h(campos.join('\n'))}">Copiar preguntas</button></div>
    <ol class="pasos-guia" start="3"><li style="counter-reset:p 2">En «Respuestas», activa el aviso por correo para cada pedido nuevo.</li><li>Toca «Enviar» → ícono de enlace y pega ese enlace en tu menú y en tus estados.</li></ol>
    ${listaRecursos(RECURSOS.pedidos)}
  </details>`;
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
  const enlace = enlaceMenu(menu);
  const t = E.registro.textos;
  const bienvenida = `¡Hola! Gracias por escribir a ${menu.nombre} 😊 Aquí está nuestro menú: ${enlace}\nDime qué se te antoja y a qué hora, y te lo aparto.`;
  const bio = `${menu.productos.map((p) => p.emoji).join('')} ${menu.nombre}${menu.lema ? ' · ' + menu.lema : ''}\n📅 ${menu.cuando}\n📲 Pedidos 👇`;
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
    <summary><span class="ico">📅</span> Fechas que venden en México</summary>
    <div class="temporadas" style="margin-top:12px">${TEMPORADAS.map(([f, c]) => `<div><b>${f}</b>${c}</div>`).join('')}</div>
    <p class="peq">¿Solo cocinas en fechas especiales? Elige «Fecha especial» al editar y vende por temporada.</p>
  </details>`;
}

function tabAgente() {
  const bloque = (titulo, d) =>
    !d
      ? ''
      : `<div class="tarjeta"><h3>${titulo}</h3>
        <p class="peq">Motor: <b>${d.modo === 'gemini' ? 'Gemini · ' + h(d.modelo) : 'Modo de ejemplo (guion fijo en lugar del modelo)'}</b>${d.tokens ? ` · ${d.tokens} tokens` : ''} · ${d.lista.length} llamadas a herramientas${
          d.intentos?.some((x) => !x.ok) ? `<br>Respaldo: ${d.intentos.map((x) => `${h(x.modelo)} ${x.ok ? '✓' : x.status}`).join(' → ')}` : ''
        }</p>
        <ul class="log">${d.lista
          .map(
            (a) => `<li class="${a.ok ? '' : 'error'}"><span class="h">${a.ok ? '✓' : '⚠'} ${h(a.herramienta)}</span> <span class="peq">vuelta ${h(a.vuelta)}${a.forzada ? ' · ejecutada por el código como respaldo' : ''}</span>
          <code>→ ${h(a.entrada)}</code><code>← ${h(a.salida)}</code></li>`,
          )
          .join('')}</ul></div>`;
  return `<div class="burbuja"><span class="quien">Cómo trabajó el agente</span>El modelo convierte tu relato en datos, decide qué herramienta usar y vuelve a intentar si el servidor rechaza algo. Las cuentas las hace el código, no la IA, y todo sale de un mismo registro validado.</div>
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
  if (!el.dataset.p) return;
  let v;
  if (el.dataset.t === 'b') v = el.checked;
  else if (el.dataset.t === 'n') v = el.value === '' ? null : Number(el.value);
  else v = el.value;
  if (el.dataset.t === 'n' && v !== null && !Number.isFinite(v)) return;
  setPath(E.registro, el.dataset.p, v);
  // sincroniza rango ↔ número
  if (el.dataset.p === 'meta.porcentaje') document.querySelectorAll('[data-p="meta.porcentaje"]').forEach((x) => x !== el && (x.value = v ?? ''));
  if (el.dataset.p.endsWith('.costo')) el.classList.toggle('falta', v === null);
  if (el.dataset.p.startsWith('cartel.') && E.pestana === 'cartel') {
    redibujarCartel();
  }
  guardar();
  actualizarDerivados();
});

function redibujarCartel() {
  const menu = menuActual();
  dibujarCartel(document.getElementById('lienzo'), specCartel(menu, E.registro.cartel));
  const t = document.getElementById('texto-compartir');
  if (t) t.textContent = textoCompartir(menu, E.registro.textos, enlaceMenu(menu));
}

document.addEventListener('click', async (ev) => {
  const el = ev.target.closest('[data-a]');
  if (!el) return;
  const a = el.dataset.a;
  const r = E.registro;
  if (a !== 'toggle-ia') ev.preventDefault();
  switch (a) {
    case 'toggle-ia':
      E.usarIA = el.checked;
      guardar();
      return pintarPastilla();
    case 'ejemplo': {
      const e = EJEMPLOS.find((x) => x.id === el.dataset.id);
      E.relato = e.relato;
      document.getElementById('relato').value = e.relato;
      document.getElementById('cuenta').textContent = e.relato.length;
      return guardar();
    }
    case 'entender':
      return entender();
    case 'usar-ejemplo':
      E.usarIA = false;
      guardar();
      pintarPastilla();
      return entender();
    case 'continuar':
      E.fase = E.acciones.generar ? 'resultados' : 'entrevista';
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
      if (r.productos.length >= MAX_PRODUCTOS) return;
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
    case 'tipo':
      r.horario.tipo = el.dataset.v;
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
      if (!confirm('¿Empezar otra cocina? Se borrará este borrador de este dispositivo.')) return;
      E = inicial();
      E.usarIA = servidor.gemini;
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
    case 'compartir-enlace':
      return navigator.share({ title: r.negocio.nombre, text: `Mira el menú de ${r.negocio.nombre}`, url: enlaceMenu() }).catch(() => {});
    case 'bajar-cartel':
      return document.getElementById('lienzo').toBlob((b) => descargar(`cartel-${slugArchivo(r.negocio.nombre)}.png`, b), 'image/png');
    case 'compartir-cartel':
      return document.getElementById('lienzo').toBlob(async (b) => {
        const f = new File([b], `cartel-${slugArchivo(r.negocio.nombre)}.png`, { type: 'image/png' });
        if (navigator.canShare({ files: [f] })) await navigator.share({ files: [f], text: document.getElementById('texto-compartir').textContent }).catch(() => {});
        else descargar(f.name, b);
      });
    case 'bajar-kit':
      return bajarKit();
    default:
      return;
  }
  guardar();
  render();
});

async function bajarKit() {
  const menu = menuActual();
  const plantilla = await (await fetch('/menu.html')).text();
  const datos = `<script>window.__MENU__=${JSON.stringify(menu).replace(/</g, '\\u003c')};window.__KIT__=true;</script>`;
  const html = plantilla.replace('<!--DATOS-->', datos);
  descargar(`${slugArchivo(menu.nombre)}.html`, new Blob([html], { type: 'text/html' }));
  toast('Kit descargado ✓');
}

document.getElementById('ir-inicio').addEventListener('click', (e) => {
  e.preventDefault();
  if (E.fase === 'trabajando') return;
  E.fase = 'inicio';
  guardar();
  render();
});

// ---------------- Arranque ----------------
await estadoServidor();
render();
