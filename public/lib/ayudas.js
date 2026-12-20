// Lo que explica cada botón «?». La pantalla dice solo lo indispensable; aquí va el porqué.
// Frases cortas y palabras de todos los días.
import { RECURSOS, listaRecursos } from './recursos.js';

export const AYUDAS = {
  foto: ['Fotos de tu comida', '<p>Tómala de cerca, con luz de día y sin flash.</p><p>Nosotros la recortamos para que todas se vean parejas en tu menú.</p>'],
  marca: ['Tu logo y tu color', '<p>Salen en tu menú, tu cartel y tu tarjeta.</p><p>Si subes tu logo, sacamos los colores de ahí. Si un color es muy claro, lo oscurecemos un poco para que se lean las letras.</p><p>¿No tienes logo? No hace falta.</p>'],
  opciones: ['Si tienes de varios', '<p>Por ejemplo: de queso, de pollo, de rajas.</p><p>Tu cliente escoge cuál quiere. Si no cuestan lo mismo, en el paso 4 pones el precio de cada uno.</p>'],
  destacado: ['Para que se fijen en él', '<p>Le pone un letrero y lo sube al principio de tu menú.</p><p><b>🏷️ Oferta:</b> se ve tachado el precio de antes. Pon el que de verdad cobrabas.</p><p>Quítalo cuando quieras: escoge «Ninguno».</p>'],
  costo: ['¿Para qué sirve?', '<p>Para saber cuánto te queda de cada venta. Si ya sabes tu precio, puedes saltártelo.</p><p>Piensa en lo que preparas <b>de una vez</b>. Por ejemplo, una olla:</p><ul><li>Maíz: $80</li><li>Carne: $250</li><li>Salen: 20 platos</li></ul><p>Nosotros hacemos la división.</p>'],
  tanda: ['Vender por pedido', '<p>Es para cuando primero juntas los pedidos y luego cocinas.</p><ul><li><b>Te piden:</b> los días que aceptas pedidos.</li><li><b>Preparas:</b> ya no entra ninguno.</li><li><b>Entregas:</b> el día y la hora en que pasan por él o lo llevas.</li></ul><p>Si vendes así cada semana o cada mes, escoge cada cuánto. Las fechas que siguen salen solas.</p>'],
  ventana: ['¿Cuándo te pueden pedir?', '<p>Si vendes el sábado y escoges «2 días antes», te empiezan a pedir desde el jueves.</p><p><b>¿Necesitas tiempo para preparar?</b> Cierra antes los pedidos. Por ejemplo: te piden hasta las 4 y entregas a las 6.</p><p>Si alguien llega antes, guardamos su pedido y le decimos cuándo le contestas.</p>'],
  clabe: ['Tu CLABE', '<p>Son 18 números. Sirven para que <b>te depositen</b>. Está en la aplicación de tu banco.</p><p><b>No es</b> el número de tu tarjeta, ni tu NIP, ni tu contraseña. Esos nunca se los des a nadie.</p><p>🔒 No sale en tu menú. Solo la ve tu cliente cuando ya aceptaste su pedido.</p>'],
  precio: ['¿De dónde salió este precio?', `<p>Sumamos lo que gastas, lo dividimos entre lo que sale y le agregamos lo que quieres que te quede.</p><p>Es como se calcula en las cocinas profesionales. Con 40 de cada 100 para ti, tus ingredientes son los otros 60.</p><p><b>Ojo:</b> de lo que te queda todavía salen tu tiempo, la renta y los impuestos.</p><details><summary>Quiero aprender más</summary>${listaRecursos(RECURSOS.costos)}</details>`],
  asistente: ['Conectar un asistente', '<p>Si usas un asistente como Muse, puede ayudarte con tu cocina. Le dices:</p><ul><li>«Anota dos pozoles para Lupita el sábado»</li><li>«Súbele 5 pesos al pozole»</li><li>«Ya se acabaron los tamales»</li></ul><p>🔒 No ve tus costos, tu CLABE ni los teléfonos de tus clientes. No puede cancelar pedidos. Le quitas el permiso cuando quieras.</p>'],
};

/** Botón «?» que abre la explicación. */
export const duda = (clave) => `<button type="button" class="duda" data-a="duda" data-v="${clave}" aria-label="Explicar: ${AYUDAS[clave][0]}">?</button>`;
