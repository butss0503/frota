/**
 * Dados da Frota: tudo é gravado primeiro no aparelho (IndexedDB) e depois enviado à planilha.
 * Assim o checklist funciona no pátio sem internet.
 *
 * Cada registro: { id, tipo, atualizadoEm, excluido?, sujo?, ...campos }
 * tipo: caminhao | checklist | plano | servico | foto | config
 * sujo = ainda não confirmado pelo servidor.
 */
"use strict";

class ErroAPI extends Error {
  constructor(mensagem, codigo) { super(mensagem); this.codigo = codigo || "ERRO"; }
}

const Dados = {
  API_URL: (window.FROTA_CONFIG || {}).API_URL || "",
  SENHA: !!(window.FROTA_CONFIG || {}).EXIGIR_SENHA,
  db: null,
  mapa: new Map(),        // id → registro, inclusive excluídos
  aoMudar: () => {},      // a tela se redesenha
  aoEstado: () => {},     // indicador de nuvem
  estado: "local",        // local | ok | enviando | offline | login | erro
  erro: "",
  sessao: null,

  // ------------------------------------------------------------ banco
  async abrir() {
    this.db = await new Promise((ok, falha) => {
      const req = indexedDB.open("frota-ga", 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore("registros", { keyPath: "id" });
        req.result.createObjectStore("blobs");
        req.result.createObjectStore("meta");
      };
      req.onsuccess = () => ok(req.result);
      req.onerror = () => falha(req.error);
    });
    (await this.pedir("registros", "readonly", (s) => s.getAll())).forEach((r) => this.mapa.set(r.id, r));
    try { this.sessao = JSON.parse(localStorage.getItem("frota_sessao")); } catch (e) { /* sem sessão */ }
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

    const urlAntiga = await this.meta("apiUrl");
    if (this.API_URL && urlAntiga !== this.API_URL) {
      // Planilha nova: reenvia tudo o que há no aparelho e baixa do zero.
      const todos = [...this.mapa.values()];
      todos.forEach((r) => { r.sujo = 1; delete r.noServidor; });
      await this.gravarLocal(todos);
      await this.gravarMeta("desde", 0);
      await this.gravarMeta("apiUrl", this.API_URL);
    }
    this.mudarEstado(this.API_URL ? (this.liberado() ? "enviando" : "login") : "local");
  },

  pedir(loja, modo, fn) {
    return new Promise((ok, falha) => {
      const t = this.db.transaction(loja, modo);
      const req = fn(t.objectStore(loja));
      t.oncomplete = () => ok(req ? req.result : undefined);
      t.onerror = t.onabort = () => falha(t.error || new Error("O aparelho recusou a gravação (armazenamento cheio?)."));
    });
  },
  meta(k) { return this.pedir("meta", "readonly", (s) => s.get(k)); },
  gravarMeta(k, v) { return this.pedir("meta", "readwrite", (s) => s.put(v, k)); },
  blob(id) { return this.pedir("blobs", "readonly", (s) => s.get(id)); },
  gravarBlob(id, b) { return this.pedir("blobs", "readwrite", (s) => s.put(b, id)); },
  apagarBlob(id) { return this.pedir("blobs", "readwrite", (s) => s.delete(id)); },

  async gravarLocal(lista) {
    if (!lista.length) return;
    await this.pedir("registros", "readwrite", (s) => { lista.forEach((r) => s.put(r)); return null; });
    lista.forEach((r) => this.mapa.set(r.id, r));
  },

  // ------------------------------------------------------------ leitura e escrita
  lista(tipo) { return [...this.mapa.values()].filter((r) => r.tipo === tipo && !r.excluido); },
  pegar(id) { const r = this.mapa.get(id); return r && !r.excluido ? r : null; },
  novoId(prefixo) {
    const b = crypto.getRandomValues(new Uint8Array(8));
    return prefixo + "-" + Date.now().toString(36) + [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  },

  /** Grava no aparelho (só então retorna) e agenda o envio. Aceita um registro ou uma lista. */
  async salvar(regs) {
    const lista = (Array.isArray(regs) ? regs : [regs]).map((r) => {
      const ant = this.mapa.get(r.id);
      const n = { ...r, sujo: 1, atualizadoEm: Math.max(Date.now(), ant ? ant.atualizadoEm + 1 : 0) };
      delete n.erroSync;
      return n;
    });
    await this.gravarLocal(lista);
    this.aoMudar();
    this.sincronizar();
  },
  async excluir(ids) {
    const regs = ids.map((id) => this.mapa.get(id)).filter(Boolean);
    await this.salvar(regs.map((r) => ({ ...r, excluido: true })));
    for (const r of regs) if (r.tipo === "foto") await this.apagarBlob(r.id);
  },
  naoEnviados() { return this.API_URL ? [...this.mapa.values()].filter((r) => r.sujo) : []; },

  // ------------------------------------------------------------ servidor
  mudarEstado(e, erro = "") { this.estado = e; this.erro = erro; this.aoEstado(); },
  /** Pode falar com a planilha: sem senha, sempre; com senha, só depois de entrar. */
  liberado() { return !!this.API_URL && (!this.SENHA || !!this.sessao); },
  perfil() { return this.API_URL && this.SENHA ? (this.sessao ? this.sessao.role : null) : "gestor"; },

  async chamar(action, dados = {}) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 60000);
    let json;
    try {
      const res = await fetch(this.API_URL, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" }, // evita preflight CORS no Apps Script
        body: JSON.stringify({ ...dados, action, token: this.sessao ? this.sessao.token : null }),
        signal: ctrl.signal
      });
      const txt = await res.text();
      try { json = JSON.parse(txt); } catch (e) { throw new ErroAPI("Resposta inválida do servidor. Confira a implantação do Apps Script.", "FORMATO"); }
    } catch (e) {
      if (e instanceof ErroAPI) throw e;
      throw new ErroAPI("Sem conexão com o servidor.", "REDE");
    } finally { clearTimeout(timer); }
    if (!json.sucesso) throw new ErroAPI(json.mensagem || "Operação não realizada.", json.codigo);
    return json;
  },

  async entrar(role, senha) {
    const r = await this.chamar("login", { role, senha });
    this.sessao = { token: r.token, role: r.role, expira: r.expira };
    localStorage.setItem("frota_sessao", JSON.stringify(this.sessao));
    this.sincronizar();
  },
  sair() {
    this.sessao = null;
    localStorage.removeItem("frota_sessao");
    this.mudarEstado("login");
  },

  rodando: null,
  denovo: false,
  /** Uma sincronização por vez; pedidos feitos no meio rodam logo depois. */
  sincronizar() {
    if (!this.liberado()) return Promise.resolve();
    if (this.rodando) { this.denovo = true; return this.rodando; }
    this.rodando = (async () => {
      this.mudarEstado("enviando");
      try {
        do { this.denovo = false; await this.rodada(); } while (this.denovo);
        const presos = this.naoEnviados().filter((r) => r.erroSync);
        this.mudarEstado(presos.length ? "erro" : "ok", presos.length ? presos[0].erroSync : "");
      } catch (e) {
        if (e.codigo === "REDE") this.mudarEstado("offline");
        else if (e.codigo === "AUTH") this.mudarEstado("login", e.message);
        else this.mudarEstado("erro", e.message);
      } finally { this.rodando = null; }
    })();
    return this.rodando;
  },

  async rodada() {
    const limpo = (r) => { const { sujo, erroSync, noServidor, ...x } = r; return x; };
    const sujos = this.naoEnviados();
    const fotosNovas = sujos.filter((r) => r.tipo === "foto" && !r.noServidor && !r.excluido);
    const resto = sujos.filter((r) => !fotosNovas.includes(r));
    let mudou = false;

    // 1. Registros em lotes + novidades. Roda ao menos uma vez, mesmo sem nada a enviar.
    for (let i = 0; i === 0 || i < resto.length; i += 40) {
      const lote = resto.slice(i, i + 40).map(limpo);
      const r = await this.chamar("sync", { desde: (await this.meta("desde")) || 0, registros: lote });
      const gravar = [];
      r.gravados.forEach((id) => {
        const env = lote.find((x) => x.id === id), loc = this.mapa.get(id);
        if (loc && env && loc.atualizadoEm === env.atualizadoEm) { const n = { ...loc, noServidor: 1 }; delete n.sujo; delete n.erroSync; gravar.push(n); }
      });
      r.rejeitados.forEach((x) => {
        const loc = this.mapa.get(x.id);
        if (x.atual) gravar.push({ ...x.atual, noServidor: 1 });
        else if (loc) gravar.push({ ...loc, erroSync: x.motivo });
      });
      r.novos.forEach((n) => {
        const loc = this.mapa.get(n.id);
        if (loc && loc.sujo && loc.atualizadoEm > n.atualizadoEm) return; // a edição local mais nova ainda vai subir
        if (gravar.some((g) => g.id === n.id)) return;
        gravar.push({ ...n, noServidor: 1 });
      });
      await this.gravarLocal(gravar);
      await this.gravarMeta("desde", r.rev);
      if (r.novos.length || r.rejeitados.length) mudou = true;
    }

    // 2. Fotos, uma de cada vez (são o que pesa no 4G).
    for (const f of fotosNovas) {
      const b = await this.blob(f.id);
      if (!b) { await this.gravarLocal([{ ...f, sujo: undefined, excluido: true }]); mudou = true; continue; }
      try {
        await this.chamar("enviarFoto", { registro: limpo(f), dados: (await this.paraBase64(b)) });
        const loc = this.mapa.get(f.id), n = { ...loc, noServidor: 1 };
        if (loc.atualizadoEm === f.atualizadoEm) delete n.sujo;
        delete n.erroSync;
        await this.gravarLocal([n]);
      } catch (e) {
        if (e.codigo === "REDE" || e.codigo === "AUTH") throw e;
        await this.gravarLocal([{ ...this.mapa.get(f.id), erroSync: e.message }]);
      }
    }
    if (mudou) this.aoMudar();
  },

  // ------------------------------------------------------------ fotos
  paraBase64(blob) {
    return new Promise((ok, falha) => {
      const l = new FileReader();
      l.onload = () => ok(String(l.result).split(",")[1]);
      l.onerror = () => falha(l.error);
      l.readAsDataURL(blob);
    });
  },
  deBase64(b64) {
    const s = atob(b64), a = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
    return new Blob([a], { type: "image/jpeg" });
  },
  /** Reduz para até 1280 px em JPEG: ~200 KB por foto. */
  async comprimir(arquivo) {
    const url = URL.createObjectURL(arquivo);
    try {
      const img = new Image();
      img.src = url;
      await img.decode().catch(() => { throw new Error("Não consegui abrir a imagem \"" + arquivo.name + "\". Use JPG ou PNG."); });
      const k = Math.min(1, 1280 / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement("canvas");
      c.width = Math.round(img.naturalWidth * k);
      c.height = Math.round(img.naturalHeight * k);
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      const b = await new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.75));
      if (!b) throw new Error("O aparelho não conseguiu processar a foto.");
      return b;
    } finally { URL.revokeObjectURL(url); }
  },
  urls: new Map(),
  /** URL da foto: do aparelho ou, se só estiver no Drive, baixa e guarda. null = indisponível agora. */
  urlFoto(id) {
    if (!this.urls.has(id)) {
      const p = (async () => {
        let b = await this.blob(id);
        if (!b && this.liberado()) {
          b = this.deBase64((await this.chamar("foto", { id })).dados);
          await this.gravarBlob(id, b);
        }
        return b ? URL.createObjectURL(b) : null;
      })().catch(() => null);
      this.urls.set(id, p);
      p.then((u) => { if (!u) this.urls.delete(id); });
    }
    return this.urls.get(id);
  },

  // ------------------------------------------------------------ backup
  async exportar() {
    const registros = [...this.mapa.values()].filter((r) => !r.excluido);
    const fotos = {};
    for (const r of registros) if (r.tipo === "foto") { const b = await this.blob(r.id); if (b) fotos[r.id] = await this.paraBase64(b); }
    return new Blob([JSON.stringify({ app: "frota-ga", versao: 1, em: new Date().toISOString(), registros, fotos })], { type: "application/json" });
  },
  /** Junta o backup ao que já existe: em conflito, fica o registro alterado por último. */
  async importar(texto) {
    let j;
    try { j = JSON.parse(texto); } catch (e) { j = null; }
    const tipos = ["caminhao", "checklist", "plano", "servico", "foto", "config"];
    if (!j || j.app !== "frota-ga" || !Array.isArray(j.registros)) throw new Error("Este arquivo não é um backup da Frota.");
    const novos = j.registros.filter((r) => r && /^[a-z]{3}-[A-Za-z0-9-]{3,60}$/.test(r.id) && tipos.includes(r.tipo) && r.atualizadoEm > 0)
      .filter((r) => { const a = this.mapa.get(r.id); return !a || a.atualizadoEm < r.atualizadoEm; })
      .map((r) => { const n = { ...r, sujo: 1 }; delete n.noServidor; delete n.erroSync; return n; });
    for (const r of novos) if (r.tipo === "foto" && j.fotos && j.fotos[r.id]) await this.gravarBlob(r.id, this.deBase64(j.fotos[r.id]));
    await this.gravarLocal(novos);
    this.aoMudar();
    this.sincronizar();
    return novos.length;
  }
};
