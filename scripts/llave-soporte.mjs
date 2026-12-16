// Llave nueva para una cocinera que perdió su celular y su llave.
// ANTES de correrlo comprueba que es ella (llamada, en persona): quien tenga la llave controla su menú
// y la cuenta donde le pagan. Cierra su cuenta en todos los celulares anteriores.
//
//   CLAVE_ADMIN=… node scripts/llave-soporte.mjs 9991234567 [https://abretucocina.com]

const [contacto, sitio = 'https://abretucocina.com'] = process.argv.slice(2);
if (!contacto || !process.env.CLAVE_ADMIN) {
  console.error('Uso: CLAVE_ADMIN=… node scripts/llave-soporte.mjs <whatsapp o correo> [dirección del sitio]');
  process.exit(1);
}
const r = await fetch(new URL('/api/soporte/llave', sitio), {
  method: 'POST',
  headers: { 'content-type': 'application/json', 'x-clave-admin': process.env.CLAVE_ADMIN },
  body: JSON.stringify(contacto.includes('@') ? { correo: contacto } : { whatsapp: contacto }),
});
const d = await r.json().catch(() => ({}));
if (!r.ok) {
  console.error(d.error || `Error ${r.status}`);
  process.exit(1);
}
console.log(`Llave nueva de ${d.alias}: ${d.llave}`);
