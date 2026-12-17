// Guía paso a paso: oscurece la pantalla, ilumina un lugar a la vez y lo explica en un globo con número.
// Cada paso es [selector, texto]. Los que no están a la vista se saltan.

export const GUIAS = {
  inicio: [
    ['#relato', 'Escribe qué cocinas, cuándo y a cuánto. Como si se lo contaras a una amiga. También puedes dictarlo con el micrófono de tu teclado.'],
    ['[data-a="entender"]', 'Toca aquí y armamos tu menú.'],
    ['[data-a="a-mano"]', 'O llénalo tú, pasito a pasito.'],
  ],
  paso0: [
    ['[data-p="negocio.nombre"]', 'Pon el nombre con el que te conocen.'],
    ['#marca', '¿Tienes logo? Súbelo. Si no, nada más escoge un color.'],
    ['[data-a="siguiente"]', 'Toca «Siguiente». Todo se guarda solo.'],
  ],
  paso1: [
    ['.producto-cab', 'Escribe qué vendes. Toca la cámara para ponerle foto.'],
    ['.destacar', '¿Es oferta o lo especial de hoy? Escógelo aquí.'],
    ['[data-a="agregar-producto"]', 'Aquí agregas otro producto.'],
    ['[data-a="siguiente"]', 'Cuando termines, sigue.'],
  ],
  paso2: [
    ['[data-a="tipo"]', '«Días fijos» si vendes las mismas fechas cada semana. «Por pedido» si primero juntas pedidos y luego cocinas.', '.segmento'],
    ['#entrega', '¿Pasan por él o lo llevas? Puedes marcar los dos.'],
    ['[data-p="pedido.contacto"]', 'Revisa que tu número esté bien: aquí te escriben tus clientes.'],
    ['#cobro', 'Escoge cómo te pagan.'],
  ],
  paso3: [
    ['.precio-card', 'Aquí ves lo que te cuesta y en cuánto venderlo.'],
    ['[id^="manual-"][data-p]', '¿Ya tienes tu precio? Escríbelo aquí. Tú mandas.'],
    ['[data-a="generar"]', 'Toca aquí y tu menú queda listo.'],
  ],
  resultados: [
    ['[data-a="ver-pedidos"]', 'Aquí te llegan los pedidos. Entra desde cualquier celular con tu correo.'],
    ['.compartir', 'Manda tu menú por WhatsApp. De ahí te piden.'],
    ['.pestanas', 'Desliza para ver tu cartel, tus cuentas y consejos para vender.'],
    ['[data-a="editar"]', 'Aquí cambias precios, fotos, fechas y todo lo demás. Tu menú se actualiza solo.'],
  ],
  puesto: [
    ['.pt-abierto', 'Si ya no puedes con más, toca «Pausar».'],
    ['.pt-etapa', 'Te dice en qué va tu venta: te piden, preparas o entregas.'],
    ['.pedido', 'Cada pedido trae sus botones: acéptalo, márcalo listo y entrégalo.'],
    ['[data-pt="anotar"]', '¿Te pidieron por teléfono o en persona? Anótalo aquí.'],
  ],
};

const seVe = (el) => el && el.getClientRects().length > 0;

export function abrirGuia(nombre) {
  const pasos = (GUIAS[nombre] || []).map(([sel, texto, marco]) => {
    const el = document.querySelector(sel);
    return { el: (marco && el?.closest(marco)) || el, texto };
  }).filter((p) => seVe(p.el));
  if (!pasos.length || document.querySelector('dialog.guia')) return false;
  const d = document.createElement('dialog');
  d.className = 'guia';
  d.setAttribute('aria-label', 'Guía');
  d.innerHTML = `<div class="guia-luz"></div><div class="guia-globo"><div class="guia-texto" aria-live="polite"><b></b><p></p></div>
    <div class="guia-botones"><button type="button" class="btn sec" data-g="-1">← Atrás</button><button type="button" class="btn prim" data-g="1"></button></div>
    <button type="button" class="btn-txt" data-g="0">Cerrar la guía</button></div>`;
  const [luz, globo] = d.children;
  let i = 0;
  const colocar = () => {
    if (!seVe(pasos[i].el)) return d.close(); // la pantalla cambió debajo
    const r = pasos[i].el.getBoundingClientRect();
    const alto = globo.offsetHeight + 28;
    const arriba = Math.max(8, r.top - 8);
    // Si lo iluminado es muy alto, se recorta: el globo siempre cabe.
    const cabeArriba = r.top - 8 > alto;
    const abajo = Math.max(arriba + 40, cabeArriba ? Math.min(innerHeight - 4, r.bottom + 8) : Math.min(innerHeight - alto, r.bottom + 8));
    Object.assign(luz.style, { top: `${arriba}px`, left: `${Math.max(4, r.left - 8)}px`, width: `${Math.min(innerWidth - 8, r.width + 16)}px`, height: `${abajo - arriba}px` });
    const debajo = abajo + alto <= innerHeight + 1;
    globo.style.top = `${debajo ? abajo + 14 : arriba - alto + 14}px`;
    globo.classList.toggle('encima', !debajo);
  };
  const ir = () => {
    globo.querySelector('b').textContent = i + 1;
    globo.querySelector('p').textContent = pasos[i].texto;
    const [atras, sigue] = globo.querySelectorAll('.guia-botones button');
    atras.hidden = i === 0;
    sigue.textContent = i === pasos.length - 1 ? '¡Listo!' : 'Siguiente →';
    scrollTo(0, pasos[i].el.getBoundingClientRect().top + scrollY - 100);
    colocar();
    sigue.focus({ preventScroll: true });
  };
  d.addEventListener('click', (ev) => {
    const n = ev.target.closest('[data-g]')?.dataset.g;
    if (n === undefined) return;
    if (n === '0' || !pasos[i + Number(n)]) return d.close();
    i += Number(n);
    ir();
  });
  addEventListener('resize', colocar);
  addEventListener('scroll', colocar, { passive: true });
  d.addEventListener('close', () => {
    removeEventListener('resize', colocar);
    removeEventListener('scroll', colocar);
    d.remove();
  });
  document.body.appendChild(d);
  d.showModal();
  ir();
  return true;
}
