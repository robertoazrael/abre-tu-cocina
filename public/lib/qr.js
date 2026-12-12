// Códigos QR sin servicios externos: usa qrcode-generator (MIT, Kazuhiko Arase) copiado en /vendor.
// El QR se arma en el celular; el enlace nunca sale a un tercero.
import qrcode from '../vendor/qrcode.mjs';

/** Matriz de módulos (true = negro) o null si el texto no cabe en un QR. */
export function matrizQR(texto) {
  try {
    const qr = qrcode(0, 'M');
    qr.addData(texto, 'Byte');
    qr.make();
    const n = qr.getModuleCount();
    return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => qr.isDark(r, c)));
  } catch {
    return null; // demasiado largo (por ejemplo, un enlace con el menú completo dentro)
  }
}

/** Dibuja el QR en un canvas, con margen blanco de 4 módulos (lo que piden los lectores). */
export function dibujarQR(ctx, texto, x, y, lado, { color = '#111', fondo = '#fff' } = {}) {
  const m = matrizQR(texto);
  if (!m) return false;
  const n = m.length + 8;
  const t = lado / n;
  ctx.fillStyle = fondo;
  ctx.fillRect(x, y, lado, lado);
  ctx.fillStyle = color;
  m.forEach((fila, r) => fila.forEach((on, c) => on && ctx.fillRect(Math.floor(x + (c + 4) * t), Math.floor(y + (r + 4) * t), Math.ceil(t), Math.ceil(t))));
  return true;
}

/** Canvas listo para descargar. */
export function canvasQR(texto, lado = 720) {
  const c = document.createElement('canvas');
  c.width = c.height = lado;
  return dibujarQR(c.getContext('2d'), texto, 0, 0, lado) ? c : null;
}
