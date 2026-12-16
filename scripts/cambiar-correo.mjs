// Cambia el correo de una cocinera que ya no puede abrir el suyo.
// ANTES de correrlo comprueba que es ella: llama al número registrado y pregunta algo que solo ella sepa
// (últimos pedidos, precios, costos). Quien entre controla su menú y la cuenta donde le pagan.
// Se avisa al correo anterior y el nuevo empieza a servir en 24 horas.
//
//   CLAVE_ADMIN=… node scripts/cambiar-correo.mjs <whatsapp o correo actual> <correo nuevo> [https://abretucocina.com]

const [contacto, correo, sitio = 'https://abretucocina.com'] = process.argv.slice(2);
if (!correo || !process.env.CLAVE_ADMIN) {
  console.error('Uso: CLAVE_ADMIN=… node scripts/cambiar-correo.mjs <whatsapp o correo actual> <correo nuevo> [dirección del sitio]');
  process.exit(1);
}
const r = await fetch(new URL('/api/soporte/correo', sitio), {
  method: 'POST',
  headers: { 'content-type': 'application/json', 'x-clave-admin': process.env.CLAVE_ADMIN },
  body: JSON.stringify({ contacto, correo }),
});
const d = await r.json().catch(() => ({}));
if (!r.ok) {
  console.error(d.error || `Error ${r.status}`);
  process.exit(1);
}
console.log(`Listo: ${d.alias} entra con ${correo} ${d.desde ? `a partir de ${new Date(d.desde).toLocaleString('es-MX')}` : 'desde ahora'}.`);
