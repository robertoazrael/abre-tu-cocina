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
  await pestana('numeros');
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
  for (const x of ['numeros', 'buscar', 'bitacora']) $(`#p-${x}`).hidden = x !== p;
  if (p === 'numeros') await pintarNumeros();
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
