// Minimal pass-through service worker so Android Chrome / Edge enable PWA Install.
// Never caches API, auth, or media requests so sessions and renders stay live.
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/auth/') ||
    url.pathname.startsWith('/projects') ||
    url.pathname.startsWith('/gpu/')
  ) {
    return;
  }
  // Revalidate page navigations so returning visitors see the current site.
  event.respondWith(req.mode === 'navigate' ? fetch(req, { cache: 'no-cache' }) : fetch(req));
});
