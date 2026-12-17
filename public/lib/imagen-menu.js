// Imagen del MENÚ (no del cartel de promoción): 1080×1350, el formato vertical que
// WhatsApp, Facebook e Instagram muestran completo. Lleva el QR para hacer el pedido.
// Sirve también para imprimir: se pega en la puerta, en el puesto o en la caja de entrega.
import { dibujarQR } from './qr.js';
import { ponerFoto } from './foto.js';
import { DESTACADOS } from './esquema.js';

const PALETA = { azul: '#1645B9', amarillo: '#FFD24D', rojo: '#C83146', crema: '#FFFBF1', tinta: '#172448', gris: '#5b6382' };
const mxn = (n) => '$' + Number(n).toLocaleString('es-MX', { maximumFractionDigits: 2 });

function envolver(ctx, texto, ancho, max = 2) {
  const palabras = String(texto || '').split(/\s+/).filter(Boolean);
  const lineas = [];
  let linea = '';
  for (const p of palabras) {
    const prueba = linea ? linea + ' ' + p : p;
    if (ctx.measureText(prueba).width > ancho && linea) {
      lineas.push(linea);
      linea = p;
      if (lineas.length === max) break;
    } else linea = prueba;
  }
  if (lineas.length < max && linea) lineas.push(linea);
  if (lineas.length === max && palabras.join(' ').length > lineas.join(' ').length) lineas[max - 1] = lineas[max - 1].replace(/\s*\S*$/, '') + '…';
  return lineas;
}

/**
 * @param {HTMLCanvasElement} canvas
 * @param {object} menu    menú público (formato abre-tu-cocina/menu)
 * @param {string} enlace  dirección para pedir (va en el QR)
 */
export function dibujarImagenMenu(canvas, menu, enlace, fotos = new Map()) {
  const lista = menu.productos.slice(0, 8);
  // Alto según cuántos productos haya: mínimo cuadrado (1080), máximo 1350 (vertical 4:5).
  const W = (canvas.width = 1080);
  const H = (canvas.height = Math.min(1350, Math.max(1080, 395 + lista.length * 160 + 300)));
  const ctx = canvas.getContext('2d');
  const P = { ...PALETA, ...(menu.color ? { azul: menu.color, rojo: menu.color } : {}) };
  const logo = fotos.get(menu.logo);
  const fuente = (peso, px) => `${peso} ${px}px "Baloo 2", "Arial Rounded MT Bold", system-ui, sans-serif`;

  ctx.fillStyle = P.crema;
  ctx.fillRect(0, 0, W, H);

  // Encabezado azul con nombre y lema
  ctx.fillStyle = P.azul;
  ctx.beginPath();
  ctx.roundRect(40, 40, W - 80, 250, 40);
  ctx.fill();
  ctx.fillStyle = P.amarillo;
  ctx.fillRect(110, 228, W - 220, 10);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff';
  let tam = 92;
  ctx.font = fuente(800, tam);
  // Con logo, el nombre se acomoda a su derecha.
  const [cx, cw] = logo ? [W / 2 + 95, W - 390] : [W / 2, W - 180];
  if (logo) ponerFoto(ctx, logo, 76, 68, 140, 70, '#FFFFFF');
  while (ctx.measureText(menu.nombre).width > cw && tam > 40) ctx.font = fuente(800, (tam -= 4));
  ctx.fillText(menu.nombre, cx, 150, cw);
  ctx.font = fuente(600, 34);
  ctx.fillStyle = P.amarillo;
  ctx.fillText(menu.lema || 'Hecho en casa', cx, 205, cw);

  // Cuándo
  ctx.fillStyle = P.tinta;
  ctx.font = fuente(700, 36);
  if (menu.cuando) ctx.fillText('🗓️ ' + menu.cuando, W / 2, 350, W - 120);

  // Productos, centrados en el espacio entre el encabezado y el pie
  const yPie = H - 265;
  const altoZona = yPie - 395 - 20;
  const alto = Math.min(160, altoZona / Math.max(1, lista.length));
  let y = 395 + (altoZona - alto * lista.length) / 2;
  ctx.textAlign = 'left';
  for (const p of lista) {
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.roundRect(60, y, W - 120, alto - 16, 26);
    ctx.fill();
    ctx.strokeStyle = '#e9dcc0';
    ctx.lineWidth = 3;
    ctx.stroke();
    const medio = y + (alto - 16) / 2;
    ctx.font = `${Math.min(70, alto * 0.5)}px system-ui, sans-serif`;
    const foto = fotos.get(p.foto);
    if (foto) ponerFoto(ctx, foto, 70, y + 10, Math.min(alto - 36, 108), 18);
    else ctx.fillText(p.emoji || '🍽️', 88, medio + alto * 0.17);
    // Precio en etiqueta amarilla
    ctx.font = fuente(800, Math.min(50, alto * 0.36));
    const precio = mxn(p.precio);
    const ancho = ctx.measureText(precio).width + 40;
    ctx.fillStyle = P.amarillo;
    ctx.beginPath();
    ctx.roundRect(W - 80 - ancho, medio - alto * 0.24, ancho, alto * 0.48, 16);
    ctx.fill();
    ctx.fillStyle = P.tinta;
    ctx.textAlign = 'center';
    ctx.fillText(precio, W - 80 - ancho / 2, medio + alto * 0.13);
    ctx.textAlign = 'left';
    const xTexto = 200;
    const debajo = p.destacado ? DESTACADOS[p.destacado].join(' ') + (p.precioAntes ? ` · antes ${mxn(p.precioAntes)}` : '') : p.descripcion && p.descripcion + (p.unidad ? ` · por ${p.unidad}` : '');
    const anchoTexto = W - 120 - ancho - xTexto;
    ctx.font = fuente(800, Math.min(44, alto * 0.3));
    ctx.fillText(envolver(ctx, p.nombre, anchoTexto, 1)[0] || '', xTexto, debajo && alto > 100 ? medio - 4 : medio + 14);
    if (debajo && alto > 100) {
      ctx.font = fuente(p.destacado ? 700 : 500, 27);
      ctx.fillStyle = p.destacado ? P.rojo : P.gris;
      ctx.fillText(envolver(ctx, debajo, anchoTexto, 1)[0] || '', xTexto, medio + 36);
    }
    y += alto;
  }

  // Pie: QR + cómo pedir
  ctx.fillStyle = P.rojo;
  ctx.beginPath();
  ctx.roundRect(40, yPie, W - 80, H - yPie - 40, 36);
  ctx.fill();
  const ladoQR = 190;
  const hayQR = enlace && dibujarQR(ctx, enlace, 70, yPie + 15, ladoQR, { color: P.tinta });
  const xInfo = hayQR ? 290 : 80;
  ctx.fillStyle = '#fff';
  ctx.font = fuente(800, 46);
  const faltan = menu.productos.length - lista.length;
  ctx.fillText(faltan > 0 ? `📲 Y ${faltan} más en el menú` : hayQR ? '📲 Escanea y pide' : '📲 Haz tu pedido', xInfo, yPie + 70);
  ctx.font = fuente(600, 30);
  const lineas = [menu.entrega, menu.contacto ? `WhatsApp ${menu.contacto}` : '', menu.zona ? '📍 ' + menu.zona : ''].filter(Boolean).slice(0, 3);
  lineas.forEach((l, i) => ctx.fillText(l, xInfo, yPie + 118 + i * 40, W - xInfo - 70));
  return canvas;
}
