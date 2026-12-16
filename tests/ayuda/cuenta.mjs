// Abre una cuenta como lo hace la persona: pide el código, lo lee de su correo y se registra.
import { buzon } from '../../server/correo.mjs';

export const ultimoCodigo = (para) => /\b\d{6}\b/.exec(buzon.findLast((c) => c.para === para && /\d{6}/.test(c.asunto)).asunto)[0];

/** `post(ruta, cuerpo)` → { status, ...respuesta } */
export async function abrirCuenta(post, { alias = 'Cocina de prueba', whatsapp, correo = `c${String(whatsapp).replace(/\D/g, '')}@ejemplo.com` }) {
  await post('/api/codigo', { correo });
  const { pase } = await post('/api/entrar', { correo, codigo: ultimoCodigo(correo) });
  return post('/api/registro', { pase, correo, alias, whatsapp, acepta: true });
}
