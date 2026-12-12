// Única función serverless: atiende /api/* (agente, registro, publicar, prospectos) y /m/* (menús con enlace corto).
import { manejar } from '../../server/http.mjs';

export default async (req, context) => manejar(req, { ip: context?.ip || req.headers.get('x-nf-client-connection-ip') || 'anon' });

export const config = { path: ['/api/*', '/m/*'] };
