// Única función serverless: atiende /api/* (agente, registro, publicar, prospectos) y /m/* (menús con enlace corto).
import { manejar } from '../../server/http.mjs';

// El dominio abretucocina.com pasa por el proxy de Cloudflare: la IP real de la persona viene en
// cf-connecting-ip. Sin Cloudflare (abre-tu-cocina.netlify.app) se usa la que ve Netlify.
const ipDe = (req, context) => req.headers.get('cf-connecting-ip') || context?.ip || req.headers.get('x-nf-client-connection-ip') || 'anon';

export default async (req, context) => manejar(req, { ip: ipDe(req, context), sitio: context?.site?.url || process.env.URL });

export const config = { path: ['/api/*', '/m/*'] };
