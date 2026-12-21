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
  for (const x of ['numeros', 'buscar', 'salud', 'bitacora']) $(`#p-${x}`).hidden = x !== p;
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
      ),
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

// ---------- Salud técnica ----------

const COLOR = { bien: 'ok', 'sin usar': '', 'modo de prueba': 'alerta', apagada: 'alerta', 'sin llave': 'mal', 'no contestó': 'mal', 'llave rechazada': 'mal', 'sin cuota': 'mal', vencido: 'mal', pronto: 'alerta' };
const etiqueta = (estado) => h('span.etiqueta' + (COLOR[estado] ? `.${COLOR[estado]}` : ''), estado);
const tabla = (cabeza, filas) => h('div.tabla', h('table', h('thead', h('tr', cabeza.map((c) => (c.startsWith('#') ? h('th.num', c.slice(1)) : h('th', c))))), h('tbody', filas)));

async function pintarSalud() {
  const caja = $('#p-salud');
  caja.replaceChildren(h('p.tenue', 'Revisando servicios…'));
  try {
    const [s, v, venc] = await Promise.all([api('salud/servicios'), api('salud/versiones'), api('salud/vencimientos')]);
    caja.replaceChildren(seccionServicios(s), seccionVersiones(v), seccionVencimientos(venc), seccionAsistentes(s.asistentes), seccionVariables(s.variables));
    pintarPendientes();
  } catch (x) {
    caja.replaceChildren(h('p.error', x.message));
  }
}

function seccionServicios(s) {
  const apagada = s.interruptores.iaApagada;
  const boton = h('button.btn' + (apagada ? '.prim' : '.peligro'), { onclick: async () => {
    const motivo = prompt(apagada ? '¿Prender la IA otra vez? Motivo (queda en la bitácora):' : 'Las cocineras seguirán llenando su menú a mano. Motivo para apagar la IA (queda en la bitácora):');
    if (motivo === null) return;
    await api('salud/interruptores', { iaApagada: !apagada, motivo });
    await pintarSalud();
  } }, apagada ? 'Prender la IA' : 'Apagar la IA');
  return h('div.tarjeta',
    h('h3', 'Servicios conectados'),
    h('p.tenue', 'Se revisan al abrir esta pestaña. Las llaves nunca se muestran: solo si están puestas y si el servicio contesta.'),
    tabla(['Servicio', 'Estado', 'Detalle'], s.lista.map((x) => h('tr', h('td', x.nombre), h('td', etiqueta(x.estado)), h('td.tenue', [x.detalle || '', x.modelo ? ` Modelo: ${x.modelo}` : ''])))),
    h('div.fila', boton, h('span.tenue', apagada ? 'La IA está apagada para todos.' : 'Apágala si se dispara el gasto o si Gemini falla: se aplica al momento.')),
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
    h('p.tenue', r ? `Última revisión: ${fecha(r.revisado)} · consulta npm, osv.dev y nodejs.org` : 'Todavía no se ha revisado. Toca «Revisar ahora».'),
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
  return h('div.tarjeta',
    h('h3', 'Asistentes conectados'),
    h('p.tenue', 'Muse, WhatsApp u otro asistente con llave de una cocina. Al desconectarlo, su llave deja de servir al momento; la cocinera puede crear otra.'),
    lista.length
      ? tabla(['Asistente', 'Cocina', 'De', 'Desde', ''], lista.map((x) => h('tr',
          h('td', x.nombre), h('td', x.cocinaNombre), h('td', x.alias), h('td', fecha(x.creado)),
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
