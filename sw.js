// Deixa a Frota abrir sem internet. Busca a versão nova na rede; se ela falhar ou
// demorar mais de 3 s, usa a cópia guardada. O Apps Script nunca passa por aqui.
// Ao publicar mudanças, troque o número da versão.
const CACHE = "ga-frota-v2";
const SHELL = ["index.html", "styles.css", "config.js", "regras.js", "dados.js", "app.js", "app.webmanifest",
  "assets/logo-negativo.png", "assets/logo-preto.png", "assets/favicon-32.png", "assets/icone-192.png",
  "assets/fonts/archivo-latin.woff2", "assets/fonts/archivo-latin-ext.woff2",
  "assets/fonts/jetbrains-mono-latin.woff2", "assets/fonts/jetbrains-mono-latin-ext.woff2"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k.startsWith("ga-frota-") && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  const guardada = () => caches.match(req, { ignoreSearch: true })
    .then((r) => r || (req.mode === "navigate" ? caches.match("index.html") : undefined));
  const rede = fetch(req).then((res) => {
    if (res.ok) { const copia = res.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(req, copia))); }
    return res;
  });
  const demora = new Promise((ok) => setTimeout(ok, 3000)).then(guardada).then((r) => r || rede);
  e.respondWith(Promise.race([rede, demora]).catch(() => guardada().then((r) => r || Response.error())));
});

// Toque no aviso de manutenção abre o app na aba certa.
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window" }).then((cs) => {
    const c = cs[0];
    return c ? c.focus().then(() => c.navigate("index.html#/manutencao")) : self.clients.openWindow("index.html#/manutencao");
  }));
});
