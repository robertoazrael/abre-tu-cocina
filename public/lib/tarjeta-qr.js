// Tarjeta con código QR (1080×1350): para guardar en el celular, mandar o imprimir y pegar
// en la puerta, el puesto o la bolsa de entrega. Un QR solo, sin contexto, nadie sabe qué es;
// por eso la tarjeta dice de quién es, qué vende, cómo pedir y a dónde lleva.
import { dibujarQR } from './qr.js';
import { ponerFoto } from './foto.js';

const BASE = { azul: '#1645B9', maiz: '#FFD24D', rojo: '#C83146', fondo: '#FFFBF1', tinta: '#172448', gris: '#4f587a' };
const TIT = (peso, px) => `${peso} ${px}px "Baloo 2", "Arial Rounded MT Bold", system-ui, sans-serif`;
const TXT = (peso, px) => `${peso} ${px}px "Nunito Sans", system-ui, sans-serif`;
const mxn = (n) => '$' + Number(n).toLocaleString('es-MX', { maximumFractionDigits: 2 });

function ajustar(ctx, texto, ancho, tam, min, fuente) {
  ctx.font = fuente(800, tam);
  while (ctx.measureText(texto).width > ancho && tam > min) ctx.font = fuente(800, (tam -= 2));
  return tam;
}

/**
 * @param {HTMLCanvasElement} canvas
 * @param {object} menu    menú público (formato abre-tu-cocina/menu)
 * @param {string} enlace  enlace corto del menú (lo que abre el QR)
 * @returns {HTMLCanvasElement|null} null si el enlace no cabe en un QR
 */
export function dibujarTarjetaQR(canvas, menu, enlace, fotos = new Map()) {
  const P = { ...BASE, ...(menu.color ? { azul: menu.color, rojo: menu.color, maiz: menu.color } : {}) };
  const W = (canvas.width = 1080);
  const H = (canvas.height = 1350);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = P.fondo;
  ctx.fillRect(0, 0, W, H);

  // Toldo de puesto arriba
  const n = 12;
  const w = W / n;
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = i % 2 ? '#FFFFFF' : P.maiz;
    ctx.beginPath();
    ctx.moveTo(i * w, 0);
    ctx.lineTo((i + 1) * w, 0);
    ctx.lineTo((i + 1) * w, 70);
    ctx.arc(i * w + w / 2, 70, w / 2, 0, Math.PI);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = P.azul;
    ctx.lineWidth = 4;
    ctx.stroke();
  }

  const logo = fotos.get(menu.logo);
  if (logo) ponerFoto(ctx, logo, W / 2 - 66, 10, 132, 66, '#FFFFFF');

  // Nombre y lema
  ctx.textAlign = 'center';
  ctx.fillStyle = P.azul;
  ajustar(ctx, menu.nombre, W - 140, 96, 50, TIT);
  ctx.fillText(menu.nombre, W / 2, 230);
  if (menu.lema) {
    ctx.fillStyle = P.gris;
    ctx.font = TXT(700, 34);
    ctx.fillText(menu.lema, W / 2, 285, W - 160);
  }

  // Hasta 3 productos, como etiquetas
  const prods = menu.productos.slice(0, 3);
  ctx.font = TIT(800, 36);
  const textos = prods.map((p) => `${p.emoji || ''} ${p.nombre} ${mxn(p.precio)}`.trim());
  let y = 330;
  for (const t of textos) {
    const ancho = Math.min(W - 160, ctx.measureText(t).width + 60);
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#e6d8b8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect((W - ancho) / 2, y, ancho, 62, 31);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = P.tinta;
    ctx.fillText(t, W / 2, y + 44, W - 200);
    y += 76;
  }

  // QR grande en tarjeta blanca con marco azul
  const lado = 500;
  const yQR = Math.max(y + 20, 560);
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = P.azul;
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.roundRect((W - lado) / 2 - 30, yQR - 30, lado + 60, lado + 60, 36);
  ctx.fill();
  ctx.stroke();
  if (!dibujarQR(ctx, enlace, (W - lado) / 2, yQR, lado, { color: P.tinta })) return null;

  // Etiqueta "Escanea y pide" sobre el marco
  ctx.font = TIT(800, 40);
  const et = '📲 Escanea y pide';
  const anchoEt = ctx.measureText(et).width + 60;
  ctx.fillStyle = P.rojo;
  ctx.beginPath();
  ctx.roundRect((W - anchoEt) / 2, yQR - 62, anchoEt, 62, 31);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(et, W / 2, yQR - 17);

  // Pie: enlace legible, WhatsApp y horario
  let yp = yQR + lado + 90;
  ctx.fillStyle = P.azul;
  ctx.font = TXT(800, 34);
  ctx.fillText(enlace.replace(/^https?:\/\//, ''), W / 2, yp, W - 120);
  ctx.fillStyle = P.tinta;
  ctx.font = TXT(700, 32);
  const lineas = [menu.contacto ? `WhatsApp ${menu.contacto}` : '', menu.cuando ? `🗓️ ${menu.cuando}` : ''].filter(Boolean);
  for (const l of lineas) {
    yp += 50;
    ctx.fillText(l, W / 2, yp, W - 120);
  }
  return canvas;
}
