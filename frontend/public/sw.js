// Guarda o app (não a API) para abrir sem internet: rede primeiro, cache se falhar.
const CACHE = 'copiloto-app-v1'

self.addEventListener('install', (e) => {
  e.waitUntil(
    (async () => {
      const c = await caches.open(CACHE)
      try {
        const r = await fetch('/', { cache: 'no-store' })
        if (r.ok) {
          const html = await r.clone().text()
          await c.put('/', r)
          const recursos = [...html.matchAll(/(?:src|href)="(\/[^"]+)"/g)].map((m) => m[1])
          await Promise.all(recursos.map((u) => c.add(u).catch(() => {})))
        }
      } catch {
        // sem rede na instalação: o cache é preenchido nas próximas navegações
      }
      await self.skipWaiting()
    })(),
  )
})
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api')) return
  e.respondWith(
    fetch(e.request)
      .then((r) => {
        if (r.ok) {
          const copia = r.clone()
          caches.open(CACHE).then((c) => c.put(e.request, copia))
        }
        return r
      })
      .catch(async () => {
        const salvo = await caches.match(e.request)
        if (salvo) return salvo
        if (e.request.mode === 'navigate') return (await caches.match('/')) ?? Response.error()
        return Response.error()
      }),
  )
})
