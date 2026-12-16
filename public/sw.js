// Muestra el aviso aunque la página esté cerrada. No guarda páginas ni datos.
// El aviso llega vacío a propósito (ver server/avisos.mjs): los datos se leen al abrir.
// Se registra dos veces: en «/» para la cocinera y en «/m/<nombre>» para quien hizo un pedido ahí.
const CLIENTE = new URL(self.registration.scope).pathname.startsWith('/m/');
const AVISO = CLIENTE
  ? { titulo: 'La cocina contestó tu pedido', body: 'Toca para ver cómo va.', tag: 'mi-pedido', abrir: `${self.registration.scope}#mi-pedido=1` }
  : { titulo: '🧾 Tienes algo por contestar', body: 'Un pedido nuevo o un comprobante. Toca para verlo.', tag: 'pedido', abrir: '/#pedidos' };
const mias = async () => (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).filter((c) => (CLIENTE ? c.url.startsWith(self.registration.scope) : ['/', '/index.html'].includes(new URL(c.url).pathname)));

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('push', (e) =>
  e.waitUntil(
    (async () => {
      for (const c of await mias()) c.postMessage('pedido-nuevo');
      await self.registration.showNotification(AVISO.titulo, { body: AVISO.body, tag: AVISO.tag, renotify: true, requireInteraction: true, vibrate: [300, 120, 300, 120, 300], icon: '/img/compartir-moviles.png' });
    })(),
  ),
);
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(
    (async () => {
      const [mia] = await mias();
      if (!mia) return self.clients.openWindow(AVISO.abrir);
      mia.postMessage('ver-pedidos');
      return mia.focus();
    })(),
  );
});
