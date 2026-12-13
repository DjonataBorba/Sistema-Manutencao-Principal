// INKOR Maintenance — service worker mínimo da tela do mecânico (permite notificações do celular).
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(janelas => {
    for (const janela of janelas) { if ('focus' in janela) return janela.focus(); }
    return self.clients.openWindow('mecanico.html');
  }));
});
