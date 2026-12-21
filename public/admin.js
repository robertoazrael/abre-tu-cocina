// Panel de administración. Todo lo que viene del servidor se pinta como texto (nunca como HTML):
// los alias y nombres de cocina los escribe cualquiera.

const $ = (s) => document.querySelector(s);
const CLAVE = 'admin-sesion';
let token = sessionStorage.getItem(CLAVE) || '';

/** h('td.num', {colspan: 2}, 'texto', otroNodo) */
function h(tag, attrs, ...hijos) {
  const [nombre, ...clases] = tag.split('.');
  const el = document.createElement(nombre);
  if (clases.length) el.className = clases.join(' ');
  if (attrs !== null && attrs !== undefined && (typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs))) hijos.unshift(attrs);
  else for (const [k, v] of Object.entries(attrs || {})) k.startsWith('on') ? el.addEventListener(k.slice(2), v) : el.setAttribute(k, v);
  for (const x of hijos.flat()) if (x !== null && x !== undefined && x !== false) el.append(x instanceof Node ? x : String(x));
  return el;
}

const fecha = (iso) => (iso ? new Date(iso).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
const dia = (iso) => (iso ? new Date(iso).toLocaleDateString('es-MX', { dateStyle: 'medium' }) : '—');
// «2026-12-14» es un día, no un instante: se muestra tal cual, sin moverlo por la zona horaria.
const diaSolo = (ymd) => new Date(`${ymd}T12:00:00Z`).toLocaleDateString('es-MX', { dateStyle: 'medium', timeZone: 'UTC' });
const pesos = (n) => (n || 0).toLocaleString('es-MX', { style: 'currency', currency: 'MXN' });
const entero = (n) => (n || 0).toLocaleString('es-MX');

async function api(ruta, cuerpo) {
  const r = await fetch(`/api/admin/${ruta}`, {
    method: cuerpo ? 'POST' : 'GET',
    headers: { 'content-type': 'application/json', ...(token ? { 'x-admin': token } : {}) },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
  const datos = await r.json().catch(() => ({}));
  if (r.status === 401 && datos.entrar) {
    mostrarEntrar();
    throw new Error('Tu sesión terminó. Entra de nuevo.');
  }
  if (!r.ok) throw new Error(datos.error || 'Algo falló.');
  return datos;
}

// ---------- Entrar ----------

function mostrarEntrar() {
  token = '';
  sessionStorage.removeItem(CLAVE);
  $('#panel').hidden = true;
  $('#salir').hidden = true;
  $('#yo').textContent = '';
  $('#entrar').hidden = false;
}

async function mostrarPanel(correo) {
  $('#entrar').hidden = true;
  $('#panel').hidden = false;
  $('#salir').hidden = false;
  $('#yo').textContent = correo;
  pintarPendientes();
  await pestana('numeros');
}

/** Numerito rojo en «Salud»: vencimientos próximos y avisos de seguridad. */
async function pintarPendientes() {
  const p = await api('salud/pendientes').catch(() => null);
  const n = p ? p.vencimientos + p.avisos : 0;
  $('#pend-salud').hidden = !n;
  $('#pend-salud').textContent = n;
}

$('#f-correo').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('#e-entrar').textContent = '';
  try {
    await api('codigo', { correo: $('#correo').value });
    $('#f-correo').hidden = true;
    $('#f-codigo').hidden = false;
    $('#codigo').focus();
  } catch (x) {
    $('#e-entrar').textContent = x.message;
  }
});

$('#f-codigo').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('#e-entrar').textContent = '';
  try {
    const r = await api('entrar', { correo: $('#correo').value, codigo: $('#codigo').value });
    token = r.token;
    sessionStorage.setItem(CLAVE, token);
    $('#codigo').value = '';
    await mostrarPanel(r.correo);
  } catch (x) {
    $('#e-entrar').textContent = x.message;
  }
});

$('#otro-correo').addEventListener('click', () => {
  $('#f-codigo').hidden = true;
  $('#f-correo').hidden = false;
});

$('#salir').addEventListener('click', async () => {
  await api('salir', {}).catch(() => {});
  mostrarEntrar();
});

// ---------- Pestañas ----------

async function pestana(p) {
  for (const b of document.querySelectorAll('.pestanas button')) b.classList.toggle('activa', b.dataset.p === p);
  for (const x of ['numeros', 'buscar', 'uso', 'salud', 'bitacora']) $(`#p-${x}`).hidden = x !== p;
  if (p === 'uso') await pintarUso();
  if (p === 'numeros') await pintarNumeros();
  if (p === 'salud') await pintarSalud();
  if (p === 'bitacora') await pintarBitacora();
  if (p === 'buscar') $('#q').focus();
}
for (const b of document.querySelectorAll('.pestanas button')) b.addEventListener('click', () => pestana(b.dataset.p));

// ---------- Números ----------

async function pintarNumeros() {
  const caja = $('#p-numeros');
  caja.replaceChildren(h('p.tenue', 'Cargando…'));
  try {
    const n = await api('numeros');
    const cifra = (valor, texto) => h('div.cifra', h('b', valor), h('span', texto));
    const max = Math.max(1, ...n.altasPorSemana.map((x) => x.n));
    caja.replaceChildren(
      h('div.cifras',
        cifra(entero(n.cuentas), 'cuentas'),
        cifra(entero(n.cuentasConCorreo), 'con correo comprobado'),
        cifra(entero(n.cocinas), 'cocinas guardadas'),
        cifra(entero(n.menusPublicados), 'menús publicados'),
        cifra(entero(n.cocinasConPedidos), 'cocinas con algún pedido'),
        cifra(entero(n.cocinasActivas30), 'cocinas con pedidos en 30 días'),
        cifra(entero(n.pedidos), 'pedidos en total'),
        cifra(entero(n.pedidosActivos), 'pedidos sin entregar'),
        cifra(entero(n.clientes), 'clientes distintos'),
        cifra(pesos(n.vendido), 'vendido en días cerrados'),
        cifra(entero(n.productos.masDelLimite), `cocinas con más de ${n.limites.productos} productos (las conservan)`),
        cifra(entero(n.cuentasLlenas), `cuentas con ${n.limites.cocinas} cocinas o más (llenas)`),
        cifra(entero(n.cuentasConExcepcion), 'cuentas con excepción'),
        cifra(entero(n.menusDeEjemplo), 'menús de ejemplo'),
        cifra(entero(n.cocinasConAsistente), 'cocinas con asistente conectado'),
        cifra(entero(n.cocinasQueUsanAsistente), 'lo usaron en 30 días'),
      ),
      seccionQuienUsa(n.asistentes),
      formLimites(n.limites),
      h('div.tarjeta',
        h('h3', 'Cuentas nuevas por semana'),
        n.altasPorSemana.length
          ? h('div.barras', n.altasPorSemana.map((x) => h('div', h('span', diaSolo(x.desde)), h('i', { style: `width:${(x.n / max) * 100}%` }), h('b', x.n))))
          : h('p.tenue', 'Todavía no hay cuentas.'),
      ),
      h('p.tenue', `La cocina con más productos tiene ${n.productos.max} · calculado ${fecha(n.generado)}`),
    );
  } catch (x) {
    caja.replaceChildren(h('p.error', x.message));
  }
}

/** Por cocina: qué asistentes tiene y cuánto los usa (30 días). Toca una fila para ver la cuenta. */
function seccionQuienUsa(lista) {
  const tipos = (t) => Object.entries(t).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(' · ');
  return h('div.tarjeta',
    h('h3', 'Quién usa su asistente'),
    h('p.tenue', 'Llamadas de Muse, Dots u otro asistente en los últimos 30 días, por cocina. Se cuentan desde la versión del panel de Uso. Toca una fila para ver la cuenta.'),
    lista.length
      ? tabla(['Cocina', 'De', 'Asistentes', '#Llamadas', 'Qué hace', 'Última vez'], lista.map((c) => h('tr.clic', { title: 'Ver la cuenta', onclick: async () => { if (!c.cuenta) return; await pestana('buscar'); verCuenta(c.cuenta); } },
          h('td', c.cocinaNombre), h('td', c.alias),
          h('td', c.asistentes.map((a) => `${a.nombre}${c.asistentes.length > 1 ? ` (${a.llamadas})` : ''}`).join(', ')),
          h('td.num', c.llamadas ? [entero(c.llamadas), c.fallas ? h('div.tenue', `${c.fallas} con error`) : ''] : h('span.etiqueta', 'no lo usa')),
          h('td.tenue', tipos(c.tipos)),
          h('td', c.ultimo ? fecha(c.ultimo) : '—'))))
      : h('p.tenue', 'Ninguna cocina ha conectado un asistente.'),
  );
}

/** Límites de todas las cuentas gratis. Quien ya tenía más lo conserva, pero no agrega. */
function formLimites(l) {
  const error = h('p.error', { role: 'alert' });
  const campo = (nombre, valor, max) => h('input', { name: nombre, type: 'number', min: 1, max, value: valor, required: '' });
  const f = h('form.tarjeta',
    h('h3', 'Límites de la cuenta gratis'),
    h('p.tenue', 'Se aplican al momento, sin publicar. Quien ya tiene más los conserva: puede editar y quitar, pero no agregar.'),
    h('div.fila',
      h('label', 'Cocinas por cuenta', campo('cocinas', l.cocinas, l.tope.cocinas)),
      h('label', 'Productos por cocina', campo('productos', l.productos, l.tope.productos)),
    ),
    h('label', 'Motivo (queda en la bitácora)', h('input', { name: 'motivo', placeholder: 'Ej. bajamos a 10 productos: más es para quien ya vende' })),
    h('button.btn.prim', 'Guardar límites'),
    error,
  );
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    error.textContent = '';
    const d = Object.fromEntries(new FormData(f));
    if (!confirm(`¿Cambiar a ${d.cocinas} cocinas por cuenta y ${d.productos} productos por cocina para todas las cuentas gratis?`)) return;
    try {
      await api('limites', d);
      await pintarNumeros();
    } catch (x) {
      error.textContent = x.message;
    }
  });
  return f;
}

/** Excepción para una cuenta (alguien que paga, o un caso especial). Vacío = lo general. */
function formExcepcion(c) {
  const x = c.excepcion || {};
  const error = h('p.error', { role: 'alert' });
  const f = h('form',
    h('h3', 'Límites de esta cuenta'),
    h('p', `Hoy puede tener ${c.limites.cocinas} cocinas y ${c.limites.productos} productos por cocina `,
      h('span.etiqueta' + (c.excepcionVigente ? '.ok' : ''), c.excepcionVigente ? 'con excepción' : 'lo general'),
      x.hasta && !c.excepcionVigente ? h('span.tenue', ` (su excepción venció el ${diaSolo(x.hasta)})`) : ''),
    h('div.fila',
      h('label', 'Cocinas', h('input', { name: 'cocinas', type: 'number', min: 1, max: 20, value: x.cocinas || '', placeholder: 'general' })),
      h('label', 'Productos', h('input', { name: 'productos', type: 'number', min: 1, max: 30, value: x.productos || '', placeholder: 'general' })),
      h('label', 'Hasta (opcional)', h('input', { name: 'hasta', type: 'date', value: x.hasta || '' })),
    ),
    h('label', 'Nota (por qué, queda en la bitácora)', h('input', { name: 'nota', value: x.nota || '', placeholder: 'Ej. pagó plan de 20 productos, diciembre' })),
    h('div.fila',
      h('button.btn.prim', 'Guardar excepción'),
      c.excepcion ? h('button.btn', { type: 'button', onclick: () => enviar({ cuenta: c.cuenta, nota: 'quitada desde el panel' }) }, 'Quitar excepción') : '',
    ),
    error,
  );
  async function enviar(d) {
    error.textContent = '';
    try {
      await api('excepcion', d);
      await verCuenta(c.cuenta);
    } catch (y) {
      error.textContent = y.message;
    }
  }
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    enviar({ cuenta: c.cuenta, ...Object.fromEntries(new FormData(f)) });
  });
  return f;
}

// ---------- Uso ----------

const COLORES = { ok: '#1645B9', relevo: '#6f8fe0', falla: '#C83146', limitada: '#d08a00', manual: '#9aa3bf', apagada: '#c9b48a', sinLlave: '#d9d2c0', codigo: '#1645B9', aviso: '#1f7a4d', n: '#1f7a4d' };
const NOMBRES = { ok: 'con IA, bien', relevo: 'con IA, tras un reintento', falla: 'la IA falló', limitada: 'frenada por límite', manual: 'sin IA: lo pidió llenar a mano', apagada: 'sin IA: estaba apagada', sinLlave: 'sin IA: no hay llave', codigo: 'códigos para entrar', aviso: 'otros avisos', n: 'llamadas' };
const leyenda = (claves, nombres = {}) => h('div.leyenda', claves.map((k) => h('span', { style: `--c:${COLORES[k]}` }, nombres[k] || NOMBRES[k])));

/** Barras apiladas: `filas` = [{ etiqueta, partes: { clave: n } }] */
function barras(filas, claves, etiquetaCada = 1) {
  const max = Math.max(1, ...filas.map((f) => claves.reduce((t, k) => t + (f.partes[k] || 0), 0)));
  return h('div',
    h('div.grafica', filas.map((f) => {
      const tot = claves.reduce((t, k) => t + (f.partes[k] || 0), 0);
      return h('div.col', { title: `${f.titulo || f.etiqueta}: ${tot}${tot ? ' — ' + claves.filter((k) => f.partes[k]).map((k) => `${NOMBRES[k]} ${f.partes[k]}`).join(', ') : ''}` },
        claves.map((k) => (f.partes[k] ? h('i', { style: `height:${(f.partes[k] / max) * 100}%;background:${COLORES[k]}` }) : null)).filter(Boolean));
    })),
    h('div.ejes', filas.map((f, i) => h('span', i % etiquetaCada ? '' : f.etiqueta))),
  );
}

function medidor(texto, valor, limite, fmt = entero) {
  const p = Math.min(100, (valor / limite) * 100);
  return h('div.medidor', h('div.fila', { style: 'margin:0 0 4px' }, h('b', texto), h('span.esp'), h('span', `${fmt(valor)} de ${fmt(limite)}`)),
    h('div.nivel', h('i' + (p >= 100 ? '.lleno' : p >= 70 ? '.alto' : ''), { style: `width:${p}%` })));
}

async function pintarUso() {
  const caja = $('#p-uso');
  caja.replaceChildren(h('p.tenue', 'Cargando…'));
  try {
    const [u, { espacio }] = await Promise.all([api('uso'), api('uso/espacio')]);
    const diaCorto = (d) => String(Number(d.slice(8)));
    const porDia = (campo, claves) => barras(u.dias.map((d) => ({ etiqueta: diaCorto(d.dia), titulo: diaSolo(d.dia), partes: campo === 'asistentes' ? { n: d.asistentes } : d[campo] })), claves, 3);
    const porHora = (lista, clave) => barras(lista.map((n, i) => ({ etiqueta: String(i), titulo: `${i}:00 a ${i}:59`, partes: { [clave]: n } })), [clave], 3);
    const IA = ['ok', 'relevo', 'falla', 'limitada', 'manual', 'apagada', 'sinLlave'];
    const t = u.ia.total;
    const conIA = (t.ok || 0) + (t.relevo || 0) + (t.falla || 0);
    caja.replaceChildren(
      h('p.tenue', 'Últimos 30 días, con hora de Quintana Roo. Solo se cuentan cantidades: nunca quién ni qué escribió. Se empezó a contar con esta versión.'),
      h('div.tarjeta',
        h('h3', 'IA que arma los menús'),
        h('div.cifras',
          h('div.cifra', h('b', entero(conIA)), h('span', 'llamadas a Gemini')),
          h('div.cifra', h('b', conIA ? `${Math.round(((t.falla || 0) / conIA) * 100)}%` : '—'), h('span', `fallaron (${entero(t.falla)})`)),
          h('div.cifra', h('b', entero((t.manual || 0) + (t.apagada || 0) + (t.sinLlave || 0))), h('span', 'menús sin IA')),
          h('div.cifra', h('b', entero(t.limitada)), h('span', 'frenadas por límite')),
        ),
        h('h4', 'Por día'), porDia('ia', IA), leyenda(IA),
        h('h4', 'Por hora (llamadas a Gemini)'), porHora(u.ia.porHora, 'ok'),
      ),
      h('div.dos',
        h('div.tarjeta',
          h('h3', 'Correos (Resend)'),
          medidor('Hoy', u.correos.hoy, u.correos.limite.dia),
          medidor('Este mes', u.correos.mes, u.correos.limite.mes),
          u.correos.fallasHoy ? h('p.error', `${u.correos.fallasHoy} correo(s) no salieron hoy.`) : '',
          h('p.tenue', `Capa gratis de Resend: ${u.correos.limite.dia} al día y ${entero(u.correos.limite.mes)} al mes. Al llegar al límite del día ya no salen y nadie puede entrar con su código.`),
          h('h4', 'Por día'), porDia('correos', ['codigo', 'aviso', 'falla']), leyenda(['codigo', 'aviso', 'falla'], { falla: 'no salieron' }),
        ),
        h('div.tarjeta',
          h('h3', 'Asistentes (Muse, WhatsApp…)'),
          h('div.cifras', h('div.cifra', h('b', entero(u.asistentes.total)), h('span', 'llamadas en 30 días'))),
          h('h4', 'Por día'), porDia('asistentes', ['n']),
          h('h4', 'Por hora'), porHora(u.asistentes.porHora, 'n'),
          h('p.tenue', 'Qué hizo cada llave y cuándo, en Salud → Llaves de asistentes.'),
        ),
      ),
      seccionEspacio(espacio),
    );
  } catch (x) {
    caja.replaceChildren(h('p.error', x.message));
  }
}

const NOMBRE_ALMACEN = { prospectos: 'cuentas', contactos: 'contactos apartados', llaves: 'llaves viejas', codigos: 'códigos de correo', sesiones: 'sesiones abiertas', cocinas: 'cocinas', menus: 'menús publicados', dispositivos: 'celulares sin cuenta', puestos: 'pedidos', comprobantes: 'comprobantes de pago', ajustes: 'ajustes', fotos: 'fotos', permisos: 'llaves de asistentes', admin: 'panel', uso: 'conteos de uso' };
const tamano = (b) => (b < 1024 ? `${b} B` : b < 1024 ** 2 ? `${(b / 1024).toFixed(1)} KB` : b < 1024 ** 3 ? `${(b / 1024 ** 2).toFixed(1)} MB` : `${(b / 1024 ** 3).toFixed(2)} GB`);

function pasarFotos(cuantas) {
  const nota = h('span.tenue', `Las ${entero(cuantas)} que quedan aquí se copian a R2 (en carpetas por cocina) y se borran de aquí. Los menús no cambian.`);
  const boton = h('button.btn.chico', { onclick: async () => {
    boton.disabled = true;
    try {
      let r;
      do {
        boton.textContent = 'Pasando…';
        r = await api('uso/pasar-fotos', {});
        nota.textContent = `Faltan ${entero(r.quedan)}${r.fallas ? ` · ${r.fallas} fallaron (se reintentan)` : ''}`;
      } while (r.quedan && r.pasadas);
      await api('uso/espacio', {});
      await pintarUso();
    } catch (x) {
      nota.textContent = x.message;
      boton.disabled = false;
      boton.textContent = 'Reintentar';
    }
  } }, 'Pasar fotos a R2');
  return h('div.fila', boton, nota);
}

function seccionEspacio(e) {
  const error = h('p.error', { role: 'alert' });
  const medir = h('button.btn.chico', { onclick: async (ev) => {
    ev.target.disabled = true;
    ev.target.textContent = 'Midiendo…';
    try {
      await api('uso/espacio', {});
      await pintarUso();
    } catch (x) {
      error.textContent = x.message;
      ev.target.disabled = false;
    }
  } }, 'Medir ahora');
  const fotos = e?.almacenes.find((x) => x.nombre === 'fotos');
  return h('div.tarjeta',
    h('h3', 'Espacio', medir),
    error,
    !e ? h('p.tenue', 'Todavía no se ha medido. Lee todos los datos, así que solo corre cuando lo pides.') : [
      h('p.tenue', `Medido ${fecha(e.medido)} · total ${tamano(e.total)}`),
      h('p', e.fotosEnR2 ? h('span.etiqueta.ok', 'R2 conectado: las fotos nuevas van ahí') : h('span.etiqueta.alerta', 'Sin R2: las fotos se guardan con los demás datos'),
        fotos?.cuantos ? ` · ${entero(fotos.cuantos)} foto(s) todavía aquí, ${tamano(fotos.bytes)}` : ''),
      e.fotosEnR2 && fotos?.cuantos ? pasarFotos(fotos.cuantos) : '',
      e.enR2?.error ? h('p.error', `No se pudo medir R2: ${e.enR2.error}`) : '',
      e.enR2 && !e.enR2.error
        ? medidor(`Fotos en R2 (${entero(e.enR2.cuantos)}) vs. capa gratis`, e.enR2.bytes, e.capaR2.bytes, tamano)
        : medidor('Si estas fotos pasaran a R2, ocuparían de la capa gratis', fotos?.bytes || 0, e.capaR2.bytes, tamano),
      h('p.tenue', `Capa gratis de R2: 10 GB, ${entero(e.capaR2.escriturasMes)} escrituras y ${entero(e.capaR2.lecturasMes)} lecturas al mes.`),
      tabla(['Qué', '#Cuántos', '#Ocupa'], e.almacenes.filter((x) => x.cuantos).sort((a, b) => b.bytes - a.bytes).map((x) => h('tr', h('td', NOMBRE_ALMACEN[x.nombre] || x.nombre), h('td.num', entero(x.cuantos)), h('td.num', tamano(x.bytes))))),
    ],
  );
}

// ---------- Salud técnica ----------

const COLOR = { bien: 'ok', 'sin usar': '', 'modo de prueba': 'alerta', apagada: 'alerta', 'sin llave': 'mal', 'no contestó': 'mal', 'llave rechazada': 'mal', 'sin cuota': 'mal', vencido: 'mal', pronto: 'alerta' };
const etiqueta = (estado) => h('span.etiqueta' + (COLOR[estado] ? `.${COLOR[estado]}` : ''), estado);
const tabla = (cabeza, filas) => h('div.tabla', h('table', h('thead', h('tr', cabeza.map((c) => (c.startsWith('#') ? h('th.num', c.slice(1)) : h('th', c))))), h('tbody', filas)));

let revisadaSola = false;
async function pintarSalud() {
  const caja = $('#p-salud');
  caja.replaceChildren(h('p.tenue', 'Revisando servicios…'));
  try {
    const [s, v, venc] = await Promise.all([api('salud/servicios'), api('salud/versiones'), api('salud/vencimientos')]);
    caja.replaceChildren(seccionServicios(s), seccionVersiones(v), seccionVencimientos(venc), seccionAsistentes(s.asistentes), seccionVariables(s.variables));
    pintarPendientes();
    // Si nunca se ha revisado o ya pasó un día, se revisa sola (una vez por visita, para no ciclarse si falla).
    const vieja = !v.ultimaRevision || Date.now() - new Date(v.ultimaRevision.revisado) > 864e5;
    if (vieja && !revisadaSola) {
      revisadaSola = true;
      api('salud/revisar', {}).then(() => !$('#p-salud').hidden && pintarSalud()).catch(() => {});
    }
  } catch (x) {
    caja.replaceChildren(h('p.error', x.message));
  }
}

function seccionServicios(s) {
  const apagada = s.interruptores.iaApagada;
  const boton = h('button.btn' + (apagada ? '.prim' : '.peligro'), { onclick: async () => {
    const motivo = prompt(apagada ? '¿Prender la IA otra vez? Motivo (queda en la bitácora):' : 'Sin IA, la app arma un menú básico y ellas lo completan a mano (no se les avisa). Motivo para apagar la IA (queda en la bitácora):');
    if (motivo === null) return;
    await api('salud/interruptores', { iaApagada: !apagada, motivo });
    await pintarSalud();
  } }, apagada ? 'Prender la IA' : 'Apagar la IA');
  return h('div.tarjeta',
    h('h3', 'Servicios conectados'),
    h('p.tenue', 'Se revisan al abrir esta pestaña. Las llaves nunca se muestran: solo si están puestas y si el servicio contesta.'),
    tabla(['Servicio', 'Estado', 'Detalle'], s.lista.map((x) => h('tr', h('td', x.nombre), h('td', etiqueta(x.estado)), h('td.tenue', [x.detalle || '', x.modelo ? ` Modelo: ${x.modelo}` : ''])))),
    h('div.fila', boton, h('span.tenue', apagada ? 'La IA está apagada para todos: la app arma un menú básico sin avisarles.' : 'Apágala si se dispara el gasto o si Gemini falla: se aplica al momento. Cuántas veces se usa, en la pestaña Uso.')),
  );
}

function seccionVersiones(v) {
  const r = v.ultimaRevision;
  const error = h('p.error', { role: 'alert' });
  const revisar = h('button.btn.chico', { onclick: async (e) => {
    e.target.disabled = true;
    e.target.textContent = 'Revisando…';
    try {
      await api('salud/revisar', {});
      await pintarSalud();
    } catch (x) {
      error.textContent = x.message;
      e.target.disabled = false;
    }
  } }, 'Revisar ahora');
  const npm = Array.isArray(r?.npm) ? Object.fromEntries(r.npm.map((x) => [x.nombre, x])) : {};
  const n = r?.node && !r.node.error ? r.node : null;
  const finPronto = n?.finDeSoporte && new Date(n.finDeSoporte) - Date.now() < 180 * 864e5;
  const repo = v.repositorio;
  return h('div.tarjeta',
    h('h3', 'Versiones y seguridad', revisar),
    h('p.tenue', r ? `Última revisión: ${fecha(r.revisado)} · consulta npm, osv.dev y nodejs.org. Se revisa sola una vez al día al abrir esta pestaña.` : 'Revisando por primera vez…'),
    r && [r.node, r.npm, r.avisos].some((x) => x?.error) ? h('p.error', 'Parte de la revisión falló: ' + [['Node', r.node], ['npm', r.npm], ['avisos', r.avisos]].filter(([, x]) => x?.error).map(([n, x]) => `${n}: ${x.error}`).join(' · ')) : '',
    error,
    h('dl.datos',
      h('dt', 'Dónde corre'), h('dd', v.donde),
      h('dt', 'Node'), h('dd', v.node, ' ', n ? (n.deSeguridad.length ? h('span.etiqueta.mal', `hay arreglo de seguridad: ${n.deSeguridad[0]}`) : n.ultimaDeSuSerie !== v.node ? h('span.etiqueta.alerta', `hay ${n.ultimaDeSuSerie}`) : h('span.etiqueta.ok', 'al día')) : r?.node?.error ? h('span.tenue', ` (no se pudo revisar: ${r.node.error})`) : ''),
      n?.finDeSoporte ? [h('dt', 'Soporte de Node ' + v.node.split('.')[0]), h('dd', `hasta ${diaSolo(n.finDeSoporte)} `, finPronto ? h('span.etiqueta.alerta', 'cambia de versión pronto') : '')] : [],
      h('dt', 'Librerías instaladas'), h('dd', `${v.total} (${v.paquetes.length} las pedimos; las demás llegan con ellas)`),
    ),
    tabla(['Librería', 'Pedimos', 'Instalada', 'Última', 'Estado'], v.paquetes.map((p) => {
      const u = npm[p.nombre]?.ultima;
      return h('tr', h('td', p.nombre), h('td.tenue', p.pide), h('td', p.version), h('td', u || '—'), h('td', !u ? '—' : u === p.version ? etiqueta('bien') : h('span.etiqueta.alerta', 'hay versión nueva')));
    })),
    Array.isArray(r?.avisos)
      ? r.avisos.length
        ? [h('p', h('span.etiqueta.mal', `${r.avisos.length} aviso(s) de seguridad`)), tabla(['Librería', 'Versión', 'Aviso'], r.avisos.map((x) => h('tr', h('td', x.paquete), h('td', x.version), h('td', h('a', { href: x.url, target: '_blank', rel: 'noopener' }, x.id)))))]
        : h('p', h('span.etiqueta.ok', 'Sin avisos de seguridad'), ` en las ${v.total} librerías.`)
      : r?.avisos?.error ? h('p.error', `No se pudieron revisar los avisos: ${r.avisos.error}`) : '',
    h('div.caja-ayuda',
      h('b', 'Cómo actualizar'),
      h('ol',
        h('li', 'Cada lunes Dependabot revisa y, si hay algo nuevo, abre una propuesta en GitHub con las pruebas ya corridas.'),
        h('li', 'Si las pruebas salen en verde, la juntas en GitHub.'),
        h('li', 'Se publica en staging, se prueba y luego en producción, como siempre.'),
      ),
      repo ? h('p.fila', { style: 'margin:8px 0 0' },
        h('a.btn.prim', { href: `${repo}/pulls?q=is%3Apr+is%3Aopen+author%3Aapp%2Fdependabot`, target: '_blank', rel: 'noopener' }, 'Ver actualizaciones propuestas'),
        h('a.btn', { href: `${repo}/security/dependabot`, target: '_blank', rel: 'noopener' }, 'Alertas en GitHub'),
        h('a.btn', { href: `${repo}/actions`, target: '_blank', rel: 'noopener' }, 'Pruebas en GitHub')) : '',
    ),
  );
}

function seccionVencimientos(v) {
  const error = h('p.error', { role: 'alert' });
  const f = h('form',
    h('div.fila',
      h('label', 'Servicio', h('input', { name: 'servicio', placeholder: 'Ej. Meta / WhatsApp', required: '' })),
      h('label', 'Qué vence', h('input', { name: 'que', placeholder: 'Ej. token de acceso, cuenta gratis, dominio' })),
      h('label', 'Vence', h('input', { name: 'vence', type: 'date', required: '' })),
    ),
    h('label', 'Nota', h('input', { name: 'nota', placeholder: 'Ej. se renueva en developers.facebook.com → Apps' })),
    h('button.btn.prim', 'Anotar'),
    error,
  );
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('salud/vencimiento', Object.fromEntries(new FormData(f)));
      await pintarSalud();
    } catch (x) {
      error.textContent = x.message;
    }
  });
  return h('div.tarjeta',
    h('h3', 'Lo que vence'),
    h('p.tenue', 'Cuentas gratis, tokens, dominios o tarjetas: anótalos y aquí te avisa 30 días antes.'),
    v.lista.length
      ? tabla(['Servicio', 'Qué', 'Vence', 'Estado', 'Nota', ''], v.lista.map((x) => h('tr',
          h('td', x.servicio), h('td', x.que), h('td', diaSolo(x.vence)),
          h('td', etiqueta(x.estado), h('span.tenue', x.dias < 0 ? ` hace ${-x.dias} días` : ` en ${x.dias} días`)),
          h('td.tenue', x.nota),
          h('td', h('button.btn.chico', { onclick: async () => { if (confirm(`¿Quitar «${x.servicio}: ${x.que}»?`)) { await api('salud/vencimiento', { quitar: x.id }); await pintarSalud(); } } }, 'Quitar')),
        )))
      : h('p.tenue', 'No has anotado nada.'),
    f,
  );
}

function seccionAsistentes(lista) {
  const tipos = (t) => Object.entries(t).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(' · ');
  return h('div.tarjeta',
    h('h3', 'Llaves de asistentes'),
    h('p.tenue', 'Cada fila es una LLAVE que una cocinera creó para Muse, WhatsApp u otro asistente (cada vez que toca «Crear» sale una nueva). Al desconectarla deja de servir al momento. El uso es de los últimos 30 días.'),
    lista.length
      ? tabla(['Asistente', 'Cocina', 'De', 'Creada', '#Llamadas', 'Qué hizo', 'Última vez', ''], lista.map((x) => h('tr',
          h('td', x.nombre, x.llavesEnLaCocina > 1 ? h('div', h('span.etiqueta.alerta', `${x.llavesEnLaCocina} llaves en esta cocina`)) : ''),
          h('td', x.cocinaNombre), h('td', x.alias), h('td', fecha(x.creado)),
          h('td.num', x.uso.n ? [entero(x.uso.n), x.uso.falla ? h('div.tenue', `${x.uso.falla} con error`) : ''] : h('span.etiqueta', 'sin uso')),
          h('td.tenue', tipos(x.uso.tipos)),
          h('td', x.uso.ultimo ? fecha(x.uso.ultimo) : '—'),
          h('td', h('button.btn.chico', { onclick: async () => {
            const motivo = prompt(`¿Desconectar «${x.nombre}» de ${x.cocinaNombre}? Motivo (queda en la bitácora):`);
            if (motivo === null) return;
            await api('salud/quitar-asistente', { cocina: x.cocina, id: x.id, cuenta: x.cuenta, nombre: x.nombre, motivo });
            await pintarSalud();
          } }, 'Desconectar')),
        )))
      : h('p.tenue', 'Ninguna cocina tiene asistentes conectados.'),
  );
}

function seccionVariables(lista) {
  return h('div.tarjeta',
    h('h3', 'Variables de este sitio'),
    h('p.tenue', 'Cuáles están puestas en este sitio (sin sus valores). Abre el panel de staging y el de producción para compararlas. Se cambian en Netlify y hay que volver a publicar.'),
    tabla(['Variable', 'Para qué', 'Puesta'], lista.map((x) => h('tr',
      h('td', h('code', x.nombre), x.secreta ? h('span.tenue', ' 🔒') : ''),
      h('td.tenue', x.para),
      h('td', x.puesta ? h('span.etiqueta.ok', 'sí') : h('span.tenue', 'no')),
    ))),
  );
}

// ---------- Buscar ----------

$('#f-buscar').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('#e-buscar').textContent = '';
  $('#detalle').replaceChildren();
  try {
    const { lista, mas } = await api(`buscar?q=${encodeURIComponent($('#q').value)}`);
    if (!lista.length) return void $('#resultados').replaceChildren(h('p.tenue', 'No encontramos ninguna cuenta.'));
    $('#resultados').replaceChildren(
      h('div.tabla',
        h('table',
          h('thead', h('tr', h('th', 'Cómo le dicen'), h('th', 'Correo'), h('th', 'WhatsApp'), h('th.num', 'Cocinas'), h('th', 'Creada'))),
          h('tbody', lista.map((c) => h('tr.clic', { onclick: () => verCuenta(c.cuenta), title: 'Ver la cuenta' }, h('td', c.alias), h('td', c.correo || '—'), h('td', c.whatsapp || '—'), h('td.num', c.cocinas), h('td', dia(c.creado))))),
        ),
      ),
      ...(mas ? [h('p.tenue', 'Hay más de 50. Escribe algo más preciso.')] : []),
    );
    if (lista.length === 1) verCuenta(lista[0].cuenta);
  } catch (x) {
    $('#e-buscar').textContent = x.message;
  }
});

async function verCuenta(id) {
  const caja = $('#detalle');
  caja.replaceChildren(h('p.tenue', 'Cargando…'));
  try {
    const c = await api(`cuenta?id=${encodeURIComponent(id)}`);
    const dato = (k, v) => [h('dt', k), h('dd', v)];
    caja.replaceChildren(
      h('div.tarjeta',
        h('div.fila', h('h2', c.alias), h('span.etiqueta.ok', c.plan), h('span.esp'), h('button.btn.peligro', { onclick: () => borrarCuenta(c) }, 'Borrar cuenta y todo lo suyo')),
        h('dl.datos',
          dato('Correo', [c.correo || '—', ' ', h('span.etiqueta' + (c.correoVerificado ? '.ok' : ''), c.correoVerificado ? 'comprobado' : 'sin comprobar')]),
          c.cambioCorreo ? dato('Cambio de correo pendiente', c.cambioCorreo) : [],
          dato('WhatsApp', c.whatsapp || '—'),
          dato('Acepta que la contactemos', c.aceptaContacto ? 'sí' : 'no'),
          dato('Creada', fecha(c.creado)),
          dato('Último cambio', fecha(c.actualizado)),
          dato('Menús armados con IA', c.usosIA),
          dato('Celulares con sesión abierta', c.sesiones),
          dato('Debe', pesos(c.debe)),
          dato('Cuenta (id interno)', h('code', c.cuenta)),
        ),
        h('div.cifras',
          [['cocinas', c.totales.cocinas], ['pedidos', c.totales.pedidos], ['sin entregar', c.totales.activos], ['clientes', c.totales.clientes]].map(([t, v]) => h('div.cifra', h('b', entero(v)), h('span', t))),
          h('div.cifra', h('b', pesos(c.totales.vendido)), h('span', 'vendido en días cerrados')),
        ),
        c.cocinas.length
          ? h('div.tabla',
              h('table',
                h('thead', h('tr', h('th', 'Cocina'), h('th', 'Enlace'), h('th.num', 'Productos'), h('th.num', 'Pedidos'), h('th.num', 'Sin entregar'), h('th.num', 'Clientes'), h('th.num', 'Vendido'), h('th', 'Último pedido'), h('th', ''))),
                h('tbody', c.cocinas.map((k) => h('tr',
                  h('td', k.nombre, h('br'), h('span.tenue', k.zona)),
                  h('td', k.slug ? h('a', { href: `/m/${k.slug}`, target: '_blank', rel: 'noopener' }, `/m/${k.slug}`) : '—'),
                  h('td.num', k.productos), h('td.num', k.pedidos), h('td.num', k.activos), h('td.num', k.clientes), h('td.num', pesos(k.vendido)),
                  h('td', fecha(k.ultimoPedido)),
                  h('td', h('button.btn.chico', { onclick: () => borrarCocina(c, k) }, 'Borrar')),
                ))),
              ),
            )
          : h('p.tenue', 'No tiene cocinas guardadas.'),
      ),
      h('div.tarjeta', formExcepcion(c)),
    );
  } catch (x) {
    caja.replaceChildren(h('p.error', x.message));
  }
}

// ---------- Borrar (con confirmación escrita) ----------

/** Abre el diálogo; resuelve con el motivo si confirmó, o null. */
function confirmar({ titulo, texto, palabra }) {
  const d = $('#confirmar');
  $('#c-titulo').textContent = titulo;
  $('#c-texto').textContent = texto;
  $('#c-palabra').textContent = palabra;
  $('#c-escribe').value = '';
  $('#c-motivo').value = '';
  $('#c-error').textContent = '';
  $('#c-si').disabled = true;
  $('#c-escribe').oninput = () => ($('#c-si').disabled = $('#c-escribe').value.trim() !== palabra);
  d.showModal();
  return new Promise((listo) => d.addEventListener('close', () => listo(d.returnValue === 'si' ? $('#c-motivo').value : null), { once: true }));
}

async function borrarCuenta(c) {
  const motivo = await confirmar({
    titulo: `Borrar la cuenta de ${c.alias}`,
    texto: `Se borran ${c.totales.cocinas} cocina(s), sus menús, ${c.totales.pedidos} pedido(s), fotos, comprobantes, asistentes y sesiones. No se puede deshacer. En la bitácora queda solo una huella de su correo y WhatsApp para comprobar el borrado.`,
    palabra: c.alias.trim() || 'BORRAR',
  });
  if (motivo === null) return;
  try {
    await api('borrar-cuenta', { cuenta: c.cuenta, motivo });
    $('#resultados').replaceChildren();
    $('#detalle').replaceChildren(h('div.tarjeta', h('b', `Listo: la cuenta de ${c.alias} y todo lo suyo se borró.`), h('p.tenue', 'Quedó anotado en la bitácora.')));
  } catch (x) {
    $('#detalle').prepend(h('p.error', x.message));
  }
}

async function borrarCocina(c, k) {
  const motivo = await confirmar({
    titulo: `Borrar la cocina «${k.nombre}»`,
    texto: `Se borra su menú${k.slug ? ` (/m/${k.slug})` : ''}, ${k.pedidos} pedido(s)${k.activos ? `, ${k.activos} todavía sin entregar` : ''}, fotos, comprobantes y asistentes. La cuenta de ${c.alias} se queda. No se puede deshacer.`,
    palabra: k.nombre.trim() || 'BORRAR',
  });
  if (motivo === null) return;
  try {
    await api('borrar-cocina', { cuenta: c.cuenta, cocina: k.id, motivo });
    $('#f-buscar').requestSubmit(); // la lista de arriba también cambia (cuántas cocinas tiene)
  } catch (x) {
    $('#detalle').prepend(h('p.error', x.message));
  }
}

// ---------- Bitácora ----------

$('#f-bitacora').addEventListener('submit', (e) => {
  e.preventDefault();
  pintarBitacora($('#qb').value);
});

async function pintarBitacora(q = '') {
  const caja = $('#bitacora');
  try {
    const { lista } = await api(`bitacora?q=${encodeURIComponent(q)}`);
    if (!lista.length) return void caja.replaceChildren(h('p.tenue', q ? 'No hay nada con eso. Si buscabas un borrado, esa cuenta no se borró desde el panel.' : 'Todavía no hay nada.'));
    caja.replaceChildren(
      h('div.tabla',
        h('table',
          h('thead', h('tr', h('th', 'Cuándo'), h('th', 'Quién'), h('th', 'Qué'), h('th', 'Motivo'), h('th', 'Detalle'))),
          h('tbody', lista.map((x) => h('tr',
            h('td', fecha(x.cuando)), h('td', x.quien), h('td', x.que), h('td', x.motivo || ''),
            h('td.tenue', x.cifras ? Object.entries(x.cifras).map(([k, v]) => `${k}: ${k === 'creada' ? dia(v) : v}`).join(' · ') : ''),
          ))),
        ),
      ),
    );
  } catch (x) {
    caja.replaceChildren(h('p.error', x.message));
  }
}

// ---------- Arranque ----------

if (token) api('yo').then((r) => mostrarPanel(r.correo)).catch(mostrarEntrar);
else mostrarEntrar();
