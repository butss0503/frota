/**
 * Frota — Grande Aço (telas). Depende de config.js, regras.js (contas) e dados.js (banco e nuvem).
 */
"use strict";

// ============================================================================
// UTILITÁRIOS
// ============================================================================
const $ = (id) => document.getElementById(id);
const esc = (v) => (v === null || v === undefined ? "" : String(v).replace(/[&<>'"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" }[c])));
const icon = (n) => `<svg class="icon" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const num = (v) => Number(v || 0).toLocaleString("pt-BR");
const reais = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const compacto = (v) => Number(v || 0).toLocaleString("pt-BR", { notation: "compact", maximumFractionDigits: 1 });
const hoje = () => Regras.dataISO(new Date());
const agora = () => { const d = new Date(); return hoje() + "T" + String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); };
const dataBR = (s) => (s ? s.slice(0, 10).split("-").reverse().join("/") : "");
const dataHoraBR = (s) => dataBR(s) + (s && s.length > 10 ? " " + s.slice(11, 16) : "");
const plural = (n, um, varios) => `${num(n)} ${n === 1 ? um : varios}`;

/** Lê "152.300", "1.250,50" ou "1250.5". Vazio ou ilegível = null. */
function lerNumero(v) {
  let s = String(v || "").replace(/[^\d.,]/g, "");
  if (!s) return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  const n = parseFloat(s);
  return isFinite(n) ? n : null;
}
const lerInteiro = (v) => { const n = lerNumero(v); return n === null ? null : Math.round(n); };
const guarda = {
  ler(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  gravar(k, v) { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) { /* navegador bloqueou */ } }
};

const placa = (p, pequena) => `<span class="placa ${Regras.ehMercosul(p) ? "" : "antiga"} ${pequena ? "p" : ""}"><b>${esc(Regras.formatarPlaca(p))}</b></span>`;
const chip = (tipo, texto, ic) => `<span class="chip ${tipo}">${ic ? icon(ic) : ""}${esc(texto)}</span>`;
const RESULTADO = {
  liberado: ["ok", "Liberado", "check"], ressalva: ["aviso", "Com ressalva", "alert"], bloqueado: ["perigo", "Não sair", "x"]
};
const SITUACAO = {
  vencida: ["perigo", "Vencida", "alert"], proxima: ["aviso", "Próxima", "alert"], "em-dia": ["ok", "Em dia", "check"], "sem-registro": ["", "Sem registro", ""]
};
const gestor = () => Dados.perfil() === "gestor";

// ============================================================================
// TOAST, MODAL, CONFIRMAÇÃO
// ============================================================================
let toastTimer = null;
function avisar(msg, erro = false) {
  const t = $("toast");
  clearTimeout(toastTimer);
  t.className = "";
  void t.offsetWidth;
  t.textContent = msg;
  t.className = erro ? "show error" : "show";
  toastTimer = setTimeout(() => { t.className = ""; }, erro ? 6000 : 4000);
}

const Modal = {
  pilha: [],
  abrir(html, { largo = false, trava = false, classe = "", aoFechar = null } = {}) {
    const ov = document.createElement("div");
    ov.className = `modal-overlay active ${classe}`;
    ov.setAttribute("role", "dialog");
    ov.setAttribute("aria-modal", "true");
    ov.innerHTML = classe === "foto-aberta" ? html : `${classe === "is-gate" ? '<img class="login-logo" src="assets/logo-negativo.png" alt="Grande Aço — Indústria de Aço">' : ""}<div class="modal-box ${largo ? "largo" : ""}">${html}</div>`;
    const tit = ov.querySelector("h2");
    if (tit) ov.setAttribute("aria-label", tit.textContent);
    ov.addEventListener("pointerdown", (e) => { if (e.target === ov && !trava) this.fechar(ov); });
    document.body.appendChild(ov);
    this.pilha.push({ ov, trava, aoFechar, foco: document.activeElement });
    const alvo = ov.querySelector("[autofocus]") || ov.querySelector("button, input, select, textarea");
    if (alvo) alvo.focus({ preventScroll: true });
    hidratarFotos(ov);
    return ov;
  },
  fechar(ov) {
    const i = ov ? this.pilha.findIndex((m) => m.ov === ov) : this.pilha.length - 1;
    if (i < 0) return;
    const [m] = this.pilha.splice(i, 1);
    m.ov.remove();
    if (m.aoFechar) m.aoFechar();
    if (m.foco && m.foco.isConnected) m.foco.focus({ preventScroll: true });
  },
  fecharTudo() { while (this.pilha.length) this.fechar(); }
};

document.addEventListener("keydown", (e) => {
  const m = Modal.pilha[Modal.pilha.length - 1];
  if (!m) return;
  if (e.key === "Escape" && !m.trava) Modal.fechar(m.ov);
  if (e.key !== "Tab") return;
  const f = [...m.ov.querySelectorAll("button, input, select, textarea, a[href]")].filter((x) => !x.disabled && x.offsetParent !== null);
  if (!f.length) return;
  if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
  else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
});

function confirmar(titulo, texto, ok, perigo = false) {
  return new Promise((resolve) => {
    let r = false;
    const ov = Modal.abrir(`<h2>${esc(titulo)}</h2><div class="confirm-body"><p>${esc(texto)}</p></div>
      <div class="modal-actions"><button type="button" class="btn-secondary" data-acao="fechar">Cancelar</button>
      <button type="button" class="${perigo ? "btn-danger" : "btn"}" data-ok>${esc(ok)}</button></div>`, { aoFechar: () => resolve(r) });
    ov.querySelector("[data-ok]").onclick = () => { r = true; Modal.fechar(ov); };
  });
}

// ============================================================================
// VISÃO DOS DADOS (recalculada a cada desenho; a frota é pequena)
// ============================================================================
const V = {
  caminhoes() { return Dados.lista("caminhao").sort((a, b) => a.placa.localeCompare(b.placa)); },
  checklists() { return Dados.lista("checklist").sort((a, b) => (a.data < b.data ? 1 : -1)); },
  servicos() { return Dados.lista("servico").sort((a, b) => (a.data < b.data ? 1 : -1)); },
  fotos(dono) { return Dados.lista("foto").filter((f) => f.donoId === dono).sort((a, b) => (a.data < b.data ? -1 : 1)); },
  km(cam) { return Regras.kmAtual(cam, Dados.lista("checklist"), Dados.lista("servico")); },
  modelo() { const c = Dados.pegar("cfg-modelo"); return c && c.grupos && c.grupos.length ? c.grupos : Regras.MODELO_PADRAO; },
  planos(camId) {
    const servicos = Dados.lista("servico"), h = hoje(), kms = new Map();
    return Dados.lista("plano").filter((p) => Dados.pegar(p.caminhaoId) && (!camId || p.caminhaoId === camId)).map((p) => {
      const cam = Dados.pegar(p.caminhaoId);
      if (!kms.has(cam.id)) kms.set(cam.id, this.km(cam));
      return { plano: p, cam, kmAgora: kms.get(cam.id), ...Regras.situacaoPlano(p, kms.get(cam.id), h, servicos) };
    }).sort(Regras.compararSituacao);
  },
  pendencias(camId) {
    return Regras.pendencias(Dados.lista("checklist")).filter((p) => Dados.pegar(p.caminhaoId) && (!camId || p.caminhaoId === camId));
  }
};

const ui = { aba: "checklist", hist: "", manut: "", grafMeses: 6, grafCam: "", impCam: "", rascunho: null, histLimite: 20, servLimite: 10 };

const opcoes = (lista, atual) => lista.map(([v, t]) => `<option value="${esc(v)}" ${String(v) === String(atual) ? "selected" : ""}>${esc(t)}</option>`).join("");
const opcoesCam = (atual, primeira) => opcoes([...(primeira ? [["", primeira]] : []), ...V.caminhoes().map((c) => [c.id, Regras.formatarPlaca(c.placa) + (c.apelido ? " · " + c.apelido : "")])], atual);
const cabecalho = (titulo, texto, acoes = "") => `<div class="linha-topo"><div class="page-header"><h2>${titulo}</h2><p>${texto}</p></div>${acoes ? `<div class="acoes">${acoes}</div>` : ""}</div>`;
const semCaminhao = () => `<div class="vazio"><strong>Nenhum caminhão cadastrado</strong>${gestor()
  ? `Comece colando as placas da frota.<br><button type="button" class="btn" data-acao="varias-placas">${icon("plus")}Adicionar placas</button>`
  : "Peça ao gestor para cadastrar as placas, ou toque em Ajustes para sincronizar."}</div>`;

// ============================================================================
// ABA CHECKLIST
// ============================================================================
const Telas = {
  checklist() {
    if (ui.rascunho && ui.rascunho.aberto) return Form.html();
    const cams = V.caminhoes(), todos = V.checklists();
    const r = ui.rascunho, camR = r && Dados.pegar(r.caminhaoId);
    const ultimo = (c) => todos.find((x) => x.caminhaoId === c.id);
    const lista = todos.filter((c) => !ui.hist || c.caminhaoId === ui.hist);
    return cabecalho("Checklist", "Escolha o caminhão e confira item por item antes de sair.") +
      (camR ? `<div class="reserva-faixa notice warning">${icon("alert")}<span>Checklist de <b>${esc(Regras.formatarPlaca(camR.placa))}</b> começado e não salvo.</span>
        <button type="button" class="btn btn-sm" data-acao="continuar">Continuar</button>
        <button type="button" class="btn-pearl btn-sm" data-acao="descartar">Descartar</button></div>` : "") +
      `<section class="box"><div class="box-header"><h3 class="box-title">Fazer checklist</h3></div>${cams.length ? `<div class="escolha">${cams.map((c) => {
        const u = ultimo(c), dias = u ? Regras.diffDias(u.data, hoje()) : null;
        const quando = u ? (dias <= 0 ? "Último: hoje " + u.data.slice(11, 16) : dias === 1 ? "Último: ontem" : `Último: há ${dias} dias`) : "Nenhum checklist ainda";
        return `<button type="button" class="cam" data-acao="iniciar" data-id="${c.id}">${placa(c.placa)}<span>${c.apelido || c.modelo ? `<strong>${esc(c.apelido || c.modelo)}</strong>` : ""}${quando}
          ${u && u.resultado !== "liberado" ? `<span class="chips">${chip(...RESULTADO[u.resultado])}</span>` : ""}</span></button>`;
      }).join("")}</div>` : semCaminhao()}</section>` +
      (todos.length ? `<section class="box"><div class="box-header"><h3 class="box-title">Histórico</h3>
        <select data-filtro="hist" aria-label="Filtrar por caminhão" style="width:auto;min-width:210px">${opcoesCam(ui.hist, "Todos os caminhões")}</select></div>
        ${lista.length ? `<div class="table-container"><table class="tabela-blocos"><thead><tr><th>Placa</th><th>Data</th><th>Motorista</th><th>Km</th><th>Resultado</th><th></th></tr></thead><tbody>
        ${lista.slice(0, ui.histLimite).map((c) => `<tr><td>${placa(c.placa, 1)}</td><td class="mono">${dataHoraBR(c.data)}</td><td>${esc(c.motorista)}</td>
          <td class="mono" data-rot="Km">${num(c.km)}</td><td>${chip(...RESULTADO[c.resultado])}</td>
          <td class="acoes"><button type="button" class="btn-pearl btn-sm" data-acao="ver-checklist" data-id="${c.id}">Ver</button></td></tr>`).join("")}</tbody></table>
        ${lista.length > ui.histLimite ? `<div class="table-footer"><button type="button" class="btn-pearl" data-acao="mais" data-alvo="histLimite">Mostrar mais</button></div>` : ""}</div>` : '<div class="vazio">Nenhum checklist deste caminhão.</div>'}</section>` : "");
  },

  // ==========================================================================
  // ABA CAMINHÕES
  // ==========================================================================
  caminhoes() {
    const cams = V.caminhoes(), planos = V.planos(), pend = V.pendencias();
    return cabecalho("Caminhões", "Placa, fotos e situação de cada veículo da frota.", gestor()
      ? `<button type="button" class="btn-secondary" data-acao="varias-placas">Colar várias placas</button><button type="button" class="btn" data-acao="editar-cam">${icon("plus")}Novo caminhão</button>` : "") +
      (cams.length ? `<div class="frota">${cams.map((c) => {
        const f = V.fotos(c.id), km = V.km(c);
        const v = planos.filter((p) => p.cam.id === c.id && p.status === "vencida").length;
        const x = planos.filter((p) => p.cam.id === c.id && p.status === "proxima").length;
        const d = pend.filter((p) => p.caminhaoId === c.id).length;
        return `<button type="button" class="cam" data-acao="ver-cam" data-id="${c.id}">
          <span class="cam-foto">${f.length ? `<img data-foto="${f[f.length - 1].id}" alt="Foto do caminhão ${esc(c.placa)}">` : icon("truck")}</span>
          <span class="cam-corpo">${placa(c.placa)}<small>${[esc(c.apelido || c.modelo), km ? `<span class="mono">${num(km)} km</span>` : ""].filter(Boolean).join(" · ") || "Sem dados ainda"}</small>
          <span class="chips">${v ? chip("perigo", plural(v, "vencida", "vencidas"), "wrench") : ""}${x ? chip("aviso", plural(x, "próxima", "próximas"), "wrench") : ""}${d ? chip("perigo", plural(d, "defeito", "defeitos"), "alert") : ""}</span></span></button>`;
      }).join("")}</div>` : semCaminhao());
  },

  // ==========================================================================
  // ABA MANUTENÇÃO
  // ==========================================================================
  manutencao() {
    if (!V.caminhoes().length) return cabecalho("Manutenção", "Lembretes por quilometragem e por tempo.") + semCaminhao();
    const cam = Dados.pegar(ui.manut) ? ui.manut : "";
    const planos = V.planos(cam), pend = V.pendencias(cam), serv = V.servicos().filter((s) => !cam || s.caminhaoId === cam);
    const n = (s) => planos.filter((p) => p.status === s).length;
    const kpi = (rot, v, cor) => `<div class="kpi-card"><div class="kpi-label">${rot}</div><div class="kpi-value" ${v && cor ? `style="color:var(${cor})"` : ""}>${v}</div></div>`;
    const avisos = "Notification" in window && Notification.permission === "default" && planos.length;
    return cabecalho("Manutenção", "Cada serviço vence por quilometragem ou por tempo, o que chegar primeiro.", gestor()
      ? `<button type="button" class="btn-secondary" data-acao="servico">Registrar serviço</button><button type="button" class="btn" data-acao="plano">${icon("plus")}Novo lembrete</button>` : "") +
      `<div class="form-grid" style="max-width:340px"><div class="form-group"><label for="fManut">Caminhão</label><select id="fManut" data-filtro="manut">${opcoesCam(cam, "Todos os caminhões")}</select></div></div>
      <div class="summary-grid">${kpi("Vencidas", n("vencida"), "--perigo-texto")}${kpi("Próximas", n("proxima"), "--aviso-texto")}${kpi("Em dia", n("em-dia"))}${kpi("Sem registro", n("sem-registro"))}</div>
      <section class="box"><div class="box-header"><h3 class="box-title">Lembretes</h3><div class="acoes">
        ${avisos ? `<button type="button" class="btn-pearl" data-acao="ativar-avisos">Avisar neste aparelho</button>` : ""}
        ${gestor() ? `<button type="button" class="btn-pearl" data-acao="kit">Usar lembretes sugeridos</button>` : ""}</div></div>
        ${planos.length ? planos.map((p) => this.linhaPlano(p)).join("") : `<div class="vazio"><strong>Nenhum lembrete ainda</strong>Crie um lembrete ou use a lista sugerida (óleo, filtros, freios, documentos).</div>`}</section>
      <section class="box"><div class="box-header"><h3 class="box-title">Defeitos em aberto</h3><span class="box-subtitle">Apontados nos checklists</span></div>
        ${pend.length ? `<div class="table-container"><table class="tabela-blocos"><thead><tr><th>Placa</th><th>Item</th><th>Desde</th><th>Motorista</th><th></th></tr></thead><tbody>${pend.map((p) => `<tr>
          <td>${placa(Dados.pegar(p.caminhaoId).placa, 1)}</td><td style="flex:1 1 180px"><b>${esc(p.item.n)}</b>${p.item.obs ? `<br><span class="td-dim">${esc(p.item.obs)}</span>` : ""} ${p.item.critico ? chip("perigo", "Crítico") : ""}</td>
          <td class="mono" data-rot="Desde">${dataBR(p.desde)}</td><td>${esc(p.motorista)}</td>
          <td class="acoes"><span class="acoes"><button type="button" class="btn-pearl btn-sm" data-acao="ver-checklist" data-id="${p.checklistId}">Ver</button>
          ${gestor() ? `<button type="button" class="btn-secondary btn-sm" data-acao="resolver" data-id="${p.checklistId}" data-i="${p.indice}">Resolvido</button>` : ""}</span></td></tr>`).join("")}</tbody></table></div>`
          : '<div class="vazio">Nenhum defeito em aberto.</div>'}</section>
      <section class="box"><div class="box-header"><h3 class="box-title">Serviços feitos</h3></div>
        ${serv.length ? `<div class="table-container"><table class="tabela-blocos"><thead><tr><th>Placa</th><th>Data</th><th>Serviço</th><th>Km</th><th>Custo</th><th>Oficina</th><th></th></tr></thead><tbody>
        ${serv.slice(0, ui.servLimite).map((s) => `<tr><td>${placa(s.placa, 1)}</td><td class="mono">${dataBR(s.data)}</td><td><b>${esc(s.nome)}</b>${s.obs ? `<br><span class="td-dim">${esc(s.obs)}</span>` : ""}</td>
          <td class="mono" data-rot="Km">${s.km ? num(s.km) : "–"}</td><td class="mono" data-rot="Custo">${s.custo ? reais(s.custo) : "–"}</td><td>${esc(s.oficina)}</td>
          <td class="acoes">${gestor() ? `<button type="button" class="btn-pearl btn-sm btn-icon" data-acao="excluir-servico" data-id="${s.id}" aria-label="Excluir serviço">${icon("trash")}</button>` : ""}</td></tr>`).join("")}</tbody></table>
        ${serv.length > ui.servLimite ? `<div class="table-footer"><button type="button" class="btn-pearl" data-acao="mais" data-alvo="servLimite">Mostrar mais</button></div>` : ""}</div>` : '<div class="vazio">Os serviços registrados aparecem aqui, com data, km e custo.</div>'}</section>`;
  },

  linhaPlano(p) {
    const t = [];
    if (p.restaKm !== null) t.push(p.restaKm > 0 ? `faltam <b>${num(p.restaKm)} km</b>` : p.restaKm === 0 ? "<b>no limite de km</b>" : `passou <b>${num(-p.restaKm)} km</b>`);
    if (p.restaDias !== null) t.push(p.restaDias > 0 ? `faltam <b>${plural(p.restaDias, "dia", "dias")}</b> (${dataBR(p.venceEm)})` : p.restaDias === 0 ? "<b>vence hoje</b>" : `venceu há <b>${plural(-p.restaDias, "dia", "dias")}</b> (${dataBR(p.venceEm)})`);
    const cada = [p.plano.intervaloKm ? num(p.plano.intervaloKm) + " km" : "", p.plano.intervaloDias ? plural(p.plano.intervaloDias, "dia", "dias") : ""].filter(Boolean).join(" ou ");
    const sem = p.status === "sem-registro";
    return `<div class="plano">${placa(p.cam.placa)}<div class="plano-corpo"><div class="plano-topo"><strong>${esc(p.plano.nome)}</strong>${chip(...SITUACAO[p.status])}</div>
      <p>${sem ? "Informe quando foi feito pela última vez para o lembrete começar a contar." : t.join(" · ") + " ·"} <span style="white-space:nowrap">${sem ? "A" : "a"} cada ${cada}</span></p>
      ${sem ? "" : `<div class="regua ${p.status}" role="img" aria-label="${Math.round(p.uso * 100)}% do intervalo usado"><i style="width:${Math.min(100, p.uso * 100)}%"></i></div><div class="marcas" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>`}</div>
      <div class="acoes">${gestor() ? `<button type="button" class="btn-secondary btn-sm" data-acao="servico" data-plano="${p.plano.id}">${sem ? "Informar" : "Feito"}</button>
        <button type="button" class="btn-pearl btn-sm btn-icon" data-acao="plano" data-id="${p.plano.id}" aria-label="Editar lembrete">${icon("edit")}</button>` : ""}</div></div>`;
  },

  // ==========================================================================
  // ABA GRÁFICOS
  // ==========================================================================
  graficos() {
    const h = hoje(), cams = V.caminhoes().filter((c) => !ui.grafCam || c.id === ui.grafCam);
    const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - (ui.grafMeses - 1));
    const de = Regras.dataISO(d);
    const noPeriodo = (x) => x.data.slice(0, 10) >= de && x.data.slice(0, 10) <= h && (!ui.grafCam || x.caminhaoId === ui.grafCam);
    const ch = V.checklists().filter(noPeriodo), sv = V.servicos().filter(noPeriodo);
    const custo = sv.reduce((s, x) => s + (x.custo || 0), 0);
    const tc = V.checklists(), ts = V.servicos();
    const nome = (c) => Regras.formatarPlaca(c.placa);
    const km = cams.map((c) => ({ rotulo: nome(c), valor: Regras.kmRodado(c, tc, ts, de, h) })).filter((x) => x.valor > 0).sort((a, b) => b.valor - a.valor);
    const porCam = cams.map((c) => ({ rotulo: nome(c), valor: sv.filter((s) => s.caminhaoId === c.id).reduce((s, x) => s + (x.custo || 0), 0) })).filter((x) => x.valor > 0).sort((a, b) => b.valor - a.valor);
    const limpos = ch.filter((c) => c.resultado === "liberado").length;
    const kpi = (r, v, sub = "") => `<div class="kpi-card"><div class="kpi-label">${r}</div><div class="kpi-value">${v}</div>${sub ? `<div class="kpi-sub">${sub}</div>` : ""}</div>`;
    const caixa = (t, sub, corpo) => `<section class="box"><div class="box-header"><h3 class="box-title">${t}</h3><span class="box-subtitle">${sub}</span></div>${corpo}</section>`;
    return cabecalho("Gráficos", "Uso, defeitos e gasto da frota no período.") +
      `<div class="form-grid" style="max-width:560px"><div class="form-group"><label for="fMeses">Período</label><select id="fMeses" data-filtro="grafMeses">${opcoes([[1, "Este mês"], [3, "Últimos 3 meses"], [6, "Últimos 6 meses"], [12, "Últimos 12 meses"]], ui.grafMeses)}</select></div>
        <div class="form-group"><label for="fCam">Caminhão</label><select id="fCam" data-filtro="grafCam">${opcoesCam(ui.grafCam, "Todos os caminhões")}</select></div></div>
      <div class="summary-grid">${kpi("Checklists", num(ch.length))}${kpi("Sem defeito", ch.length ? Math.round(limpos / ch.length * 100) + "%" : "–", ch.length ? `${num(limpos)} de ${num(ch.length)}` : "")}
        ${kpi("Km rodados", num(km.reduce((s, x) => s + x.valor, 0)))}${kpi("Manutenção", reais(custo), plural(sv.length, "serviço", "serviços"))}</div>
      <div class="graficos">
        ${caixa("Checklists por mês", "quantidade", this.colunas(Regras.porMes(ch, de, h, () => 1), num, "Nenhum checklist no período."))}
        ${caixa("Gasto com manutenção por mês", "R$", this.colunas(Regras.porMes(sv, de, h, (s) => s.custo || 0), reais, "Nenhum custo registrado no período."))}
        ${caixa("Itens com mais defeitos", "vezes apontado", this.barras(Regras.problemasPorItem(ch).slice(0, 8), num, "Nenhum defeito apontado no período."))}
        ${caixa("Km rodados por caminhão", "km", this.barras(km, num, "São necessárias pelo menos duas leituras de km."))}
        ${caixa("Gasto por caminhão", "R$", this.barras(porCam, reais, "Nenhum custo registrado no período."))}
      </div>`;
  },
  colunas(dados, fmt, vazio) {
    const max = Math.max(...dados.map((x) => x.valor));
    if (!max) return `<div class="vazio">${vazio}</div>`;
    const mes = (k) => ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"][Number(k.slice(5)) - 1];
    return `<div class="colunas" role="img" aria-label="${esc(dados.map((x) => mes(x.rotulo) + " " + fmt(x.valor)).join("; "))}">${dados.map((x) => `<div class="coluna" data-dica="${esc(mes(x.rotulo) + "/" + x.rotulo.slice(0, 4) + ": " + fmt(x.valor))}">
      ${x.valor ? `<span>${compacto(x.valor)}</span><i style="height:${Math.max(1, x.valor / max * 86)}%"></i>` : ""}</div>`).join("")}</div>
      <div class="eixo" aria-hidden="true">${dados.map((x) => `<span>${mes(x.rotulo)}</span>`).join("")}</div>`;
  },
  barras(dados, fmt, vazio) {
    if (!dados.length) return `<div class="vazio">${vazio}</div>`;
    const max = Math.max(...dados.map((x) => x.valor));
    return dados.map((x) => `<div class="deitada" data-dica="${esc(x.rotulo + ": " + fmt(x.valor))}"><span>${esc(x.rotulo)}</span><div class="trilho"><i style="width:${x.valor / max * 68}%"></i><b>${fmt(x.valor)}</b></div></div>`).join("");
  },

  // ==========================================================================
  // ABA IMPRIMIR
  // ==========================================================================
  imprimir() {
    const alvo = Folha.alvos();
    return cabecalho("Imprimir", "Folha A4 em branco para preencher à mão. A placa já sai impressa.",
      `<button type="button" class="btn" data-acao="imprimir-branco">${icon("printer")}Imprimir ${plural(alvo.length, "folha", "folhas")}</button>`) +
      `<section class="box"><div class="form-grid" style="margin:0;max-width:560px"><div class="form-group"><label for="fImp">Caminhão</label><select id="fImp" data-filtro="impCam">
        ${opcoes([["", "Sem placa (preencher à mão)"], ...(V.caminhoes().length > 1 ? [["todos", `Todos (${V.caminhoes().length} folhas)`]] : [])], ui.impCam)}${opcoesCam(ui.impCam)}</select></div></div></section>
      <p class="box-subtitle" style="margin:0 0 12px">Para imprimir um checklist já preenchido, abra-o no histórico da aba Checklist.${gestor() ? ' Os itens da folha são os mesmos do app e mudam em <button type="button" class="btn-pearl btn-sm" data-acao="editar-modelo">Editar itens</button>' : ""}</p>
      <div class="previa">${Folha.html(alvo[0], null)}</div>`;
  }
};

// ============================================================================
// FORMULÁRIO DO CHECKLIST (rascunho salvo a cada toque)
// ============================================================================
const Form = {
  iniciar(camId) {
    const cam = Dados.pegar(camId);
    ui.rascunho = {
      id: Dados.novoId("chk"), aberto: true, caminhaoId: cam.id, motorista: guarda.ler("frota_motorista") || "", km: "", momento: "Saída", obs: "", fotos: [],
      itens: V.modelo().flatMap((g) => g.itens.map((i) => ({ g: g.nome, n: i.n, critico: i.critico, s: "", obs: "" })))
    };
    this.guardar();
    desenhar();
    scrollTo(0, 0);
  },
  guardar() { guarda.gravar("frota_rascunho", ui.rascunho ? JSON.stringify(ui.rascunho) : null); },
  async descartar() {
    const r = ui.rascunho;
    ui.rascunho = null;
    this.guardar();
    desenhar();
    if (r) for (const f of r.fotos) await Dados.apagarBlob(f.id);
  },

  html() {
    const r = ui.rascunho, cam = Dados.pegar(r.caminhaoId);
    if (!cam) { ui.rascunho = null; this.guardar(); return Telas.checklist(); }
    const km = V.km(cam), grupos = [...new Set(r.itens.map((i) => i.g))];
    return `<div class="linha-topo"><div style="display:flex;align-items:center;gap:16px;flex-wrap:wrap"><button type="button" class="btn-pearl" data-acao="pausar">${icon("back")}Voltar</button>${placa(cam.placa)}<strong>${esc(cam.apelido || cam.modelo)}</strong></div></div>
      <section class="box"><div class="form-grid" style="margin:0">
        <div class="form-group"><label for="cMot">Motorista</label><input type="text" id="cMot" data-campo="motorista" maxlength="60" autocomplete="name" value="${esc(r.motorista)}"></div>
        <div class="form-group"><label for="cKm">Km do painel</label><input type="text" id="cKm" class="mono" data-campo="km" inputmode="numeric" maxlength="9" value="${esc(r.km)}"><span class="input-hint">${km ? "Última leitura: " + num(km) + " km" : "Primeira leitura deste caminhão"}</span></div>
        <div class="form-group"><label for="cMom">Momento</label><select id="cMom" data-campo="momento">${opcoes([["Saída", "Saída"], ["Retorno", "Retorno"]], r.momento)}</select></div>
      </div></section>
      ${grupos.map((g) => `<section class="grupo"><h3>${esc(g)}<span data-grupo="${esc(g)}"></span></h3>${r.itens.map((i, x) => (i.g === g ? this.item(i, x) : "")).join("")}</section>`).join("")}
      <section class="box"><div class="form-group"><label for="cObs">Observações</label><textarea id="cObs" data-campo="obs" maxlength="1000">${esc(r.obs)}</textarea></div>
        <div style="margin-top:14px" class="acoes"><label class="btn-pearl" style="font-family:var(--f-ui);letter-spacing:0;text-transform:none">${icon("camera")}Fotos do caminhão<input type="file" class="oculto" accept="image/*" multiple data-fotos-rascunho=""></label></div>
        <div class="fotos" id="fotosGerais" style="margin-top:10px">${this.miniaturas("")}</div></section>
      <div class="barra-salvar"><div class="prog"><span id="progTexto"></span><div class="trilho"><i id="progBarra"></i></div></div><button type="button" class="btn" data-acao="salvar-checklist">${icon("check")}Salvar</button></div>`;
  },
  item(i, x) {
    const b = (v, t) => `<button type="button" role="radio" aria-checked="${i.s === v}" data-v="${v}" data-acao="marcar" data-i="${x}">${t}</button>`;
    return `<div class="item" id="item${x}"><div class="item-linha"><span class="item-nome">${esc(i.n)}${i.critico ? "<em>crítico</em>" : ""}</span>
      <div class="tri" role="radiogroup" aria-label="${esc(i.n)}">${b("ok", "OK")}${b("nc", "Defeito")}${b("na", "N/A")}</div></div>
      ${i.s === "nc" ? `<div class="item-defeito"><input type="text" data-obs="${x}" maxlength="200" placeholder="O que está errado?" aria-label="Descreva o defeito" value="${esc(i.obs)}">
        <label class="btn-pearl" style="font-family:var(--f-ui);letter-spacing:0;text-transform:none">${icon("camera")}Foto<input type="file" class="oculto" accept="image/*" multiple data-fotos-rascunho="${x}"></label>
        <div class="fotos">${this.miniaturas(x)}</div></div>` : ""}</div>`;
  },
  miniaturas(x) {
    return ui.rascunho.fotos.filter((f) => f.i === x).map((f) => `<button type="button" class="foto" data-acao="ver-foto-rascunho" data-id="${f.id}" aria-label="Ver foto"><img data-foto="${f.id}" alt=""></button>`).join("");
  },
  redesenharItem(x) {
    if (x === "") $("fotosGerais").innerHTML = this.miniaturas("");
    else $("item" + x).outerHTML = this.item(ui.rascunho.itens[x], x);
    hidratarFotos($("checklist"));
    this.progresso();
  },
  progresso() {
    if (!$("progTexto")) return;
    const it = ui.rascunho.itens, n = it.filter((i) => i.s).length, nc = it.filter((i) => i.s === "nc").length;
    $("progTexto").textContent = `${n} de ${it.length}` + (nc ? ` · ${plural(nc, "defeito", "defeitos")}` : "");
    $("progBarra").style.width = n / it.length * 100 + "%";
    document.querySelectorAll("[data-grupo]").forEach((el) => {
      const g = it.filter((i) => i.g === el.dataset.grupo);
      el.textContent = g.filter((i) => i.s).length + "/" + g.length;
    });
  },
  marcar(x, v) {
    const i = ui.rascunho.itens[x];
    i.s = i.s === v ? "" : v;
    this.guardar();
    this.redesenharItem(x);
    const b = document.querySelector(`#item${x} [data-v="${v}"]`);
    if (b) b.focus({ preventScroll: true });
  },
  async fotos(x, arquivos) {
    const r = ui.rascunho;
    for (const a of arquivos) {
      const id = Dados.novoId("fot");
      await Dados.gravarBlob(id, await Dados.comprimir(a));
      r.fotos.push({ id, i: x });
      this.guardar();
      if (ui.rascunho === r && r.aberto && $("cKm")) this.redesenharItem(x);
    }
  },

  async salvar() {
    const r = ui.rascunho, cam = Dados.pegar(r.caminhaoId);
    const foco = (id, msg) => { avisar(msg, true); $(id).scrollIntoView({ block: "center" }); $(id).focus({ preventScroll: true }); };
    if (!r.motorista.trim()) return foco("cMot", "Informe o nome do motorista.");
    const km = lerInteiro(r.km);
    if (!km) return foco("cKm", "Informe o km do painel.");
    const faltam = r.itens.map((i, x) => (i.s ? -1 : x)).filter((x) => x >= 0);
    document.querySelectorAll(".item.falta").forEach((e) => e.classList.remove("falta"));
    if (faltam.length) {
      faltam.forEach((x) => $("item" + x).classList.add("falta"));
      avisar(`Falta responder ${plural(faltam.length, "item", "itens")}.`, true);
      $("item" + faltam[0]).scrollIntoView({ block: "center" });
      return;
    }
    const ant = V.km(cam);
    if (ant && (km < ant || km > ant + 5000) &&
      !(await confirmar("Confira o km", `Você digitou ${num(km)} km, mas a última leitura deste caminhão foi ${num(ant)} km. Está certo assim?`, "Está certo"))) return $("cKm").focus();

    const data = agora(), itens = r.itens.map((i) => ({ ...i, obs: i.s === "nc" ? i.obs.trim() : "" }));
    const reg = { id: r.id, tipo: "checklist", caminhaoId: cam.id, placa: cam.placa, data, motorista: r.motorista.trim(), km, momento: r.momento, itens, obs: r.obs.trim(), resultado: Regras.resultado(itens) };
    // Foto de um item que deixou de ser defeito não entra.
    const usadas = r.fotos.filter((f) => f.i === "" || itens[f.i].s === "nc");
    const fotos = usadas.map((f) => ({ id: f.id, tipo: "foto", donoId: r.id, data, legenda: f.i === "" ? "Geral" : itens[f.i].n }));
    await Dados.salvar([reg, ...fotos]);
    guarda.gravar("frota_motorista", reg.motorista);
    ui.rascunho = null;
    this.guardar();
    desenhar();
    scrollTo(0, 0);
    const nc = itens.filter((i) => i.s === "nc"), [cor, txt, ic] = RESULTADO[reg.resultado];
    Modal.abrir(`<h2>Checklist salvo</h2><p class="subtitle">${esc(Regras.formatarPlaca(cam.placa))} · ${num(km)} km</p>
      <div class="notice ${reg.resultado === "bloqueado" ? "danger" : "warning"}" ${cor === "ok" ? 'style="background:var(--ok-tint);color:var(--ok-texto)"' : ""}>${icon(ic)}<div><b>${txt}</b><br>${
        reg.resultado === "bloqueado" ? "Há defeito em item crítico. Avise o gestor antes de sair." : reg.resultado === "ressalva" ? "Há defeito que não impede a saída, mas precisa de conserto." : "Nenhum defeito apontado."}</div></div>
      ${nc.length ? `<ul class="confirm-body">${nc.map((i) => `<li>${esc(i.n)}${i.obs ? ": " + esc(i.obs) : ""}</li>`).join("")}</ul>` : ""}
      <div class="modal-actions"><button type="button" class="btn" data-acao="fechar">Pronto</button></div>`);
  }
};

// ============================================================================
// FOLHA A4
// ============================================================================
const CAMINHAO_LADO = '<path d="M4 8h78v30H4z"/><path d="M84 38V16h17l13 12v10z"/><path d="M88 19h11l8 9H88z"/><path d="M4 38h110"/><circle cx="20" cy="42" r="6"/><circle cx="34" cy="42" r="6"/><circle cx="98" cy="42" r="6"/>';
const Folha = {
  alvos() {
    if (ui.impCam === "todos") return V.caminhoes();
    return [Dados.pegar(ui.impCam)];
  },
  /** c = checklist preenchido, ou null para a folha em branco. */
  html(cam, c) {
    const itens = c ? c.itens : V.modelo().flatMap((g) => g.itens.map((i) => ({ g: g.nome, n: i.n, critico: i.critico })));
    const grupos = [...new Set(itens.map((i) => i.g))];
    const cx = (m) => `<span class="cx">${m ? "X" : ""}</span>`;
    const campo = (r, v) => `<div class="f-campo"><small>${r}</small><span>${v || "&nbsp;"}</span></div>`;
    const p = c ? c.placa : cam ? cam.placa : "";
    const nc = c ? c.itens.filter((i) => i.s === "nc") : [];
    const vazio = '<span style="letter-spacing:1mm">___/___/___</span>';
    return `<article class="folha"><header class="f-topo"><img src="assets/logo-preto.png" alt="Grande Aço"><h2>Checklist do caminhão<small>${esc(cam ? [cam.apelido, cam.modelo, cam.ano].filter(Boolean).join(" · ") : "")}</small></h2>
      <div class="f-placa"><small>Placa</small>${esc(p ? Regras.formatarPlaca(p) : "")}</div></header>
      <div class="f-campos">${campo("Motorista", c && esc(c.motorista))}${campo("Data", c ? dataBR(c.data) : vazio)}${campo("Hora", c ? c.data.slice(11, 16) : "&nbsp;:")}${campo("Km", c && num(c.km))}
        ${campo("Momento", `${cx(c && c.momento === "Saída")} Saída &nbsp; ${cx(c && c.momento === "Retorno")} Retorno`)}</div>
      <div class="f-itens">${grupos.map((g) => `<section class="f-grupo"><h3>${esc(g)}<span>OK</span><span>DEF.</span><span>N/A</span></h3>${itens.filter((i) => i.g === g).map((i) => `<div class="f-linha"><span>${esc(i.n)}${i.critico ? " <b>*</b>" : ""}</span>${cx(i.s === "ok")}${cx(i.s === "nc")}${cx(i.s === "na")}</div>`).join("")}</section>`).join("")}</div>
      <div style="font-size:8pt"><b>*</b> Item crítico: com defeito, o caminhão não sai.</div>
      ${c ? "" : `<div><span class="f-avaria-tit">Marque no desenho riscos, amassados e quebras</span><div class="f-avaria">
        <figure><svg viewBox="0 0 118 50">${CAMINHAO_LADO}</svg>Lado direito</figure><figure><svg viewBox="0 0 118 50"><g transform="matrix(-1 0 0 1 118 0)">${CAMINHAO_LADO}</g></svg>Lado esquerdo</figure>
        <figure><svg viewBox="0 0 50 50"><path d="M8 6h34v34H8zM12 10h26v12H12z"/><path d="M12 33h6M32 33h6M20 33h10"/><path d="M10 40v6h6v-6M34 40v6h6v-6"/></svg>Frente</figure><figure><svg viewBox="0 0 50 50"><path d="M6 8h38v28H6zM25 8v28"/><path d="M8 40h6M36 40h6M20 40h10"/><path d="M10 36v10h6V36M34 36v10h6V36"/></svg>Traseira</figure></div></div>`}
      <div class="f-obs"><b>${c ? "Defeitos e observações" : "Descreva os defeitos e observações"}</b>${c
        ? (nc.length ? `<ul>${nc.map((i) => `<li><b>${esc(i.n)}</b>${i.obs ? ": " + esc(i.obs) : ""}${i.resolvido ? ` (resolvido em ${dataBR(i.resolvido.em)}${i.resolvido.nota ? ": " + esc(i.resolvido.nota) : ""})` : ""}</li>`).join("")}</ul>` : "<p>Nenhum defeito apontado.</p>") + (c.obs ? `<p>${esc(c.obs)}</p>` : "")
        : '<div class="pauta"></div>'.repeat(3)}</div>
      <footer class="f-fim"><div><span>${cx(c && c.resultado === "liberado")} Liberado</span><span>${cx(c && c.resultado === "ressalva")} Liberado com ressalva</span><span>${cx(c && c.resultado === "bloqueado")} Não sair</span></div>
        <div class="f-ass">Assinatura do motorista</div><div class="f-ass">Responsável</div></footer></article>`;
  },
  async imprimir(html) {
    $("printArea").innerHTML = html;
    await hidratarFotos($("printArea"));
    await Promise.all([...$("printArea").querySelectorAll("img")].map((i) => i.decode().catch(() => {})));
    print();
  },
  async checklist(id) {
    const c = Dados.pegar(id), fotos = V.fotos(id);
    const f = fotos.length ? `<article class="folha"><header class="f-topo"><h2>Fotos<small>${esc(Regras.formatarPlaca(c.placa))} · ${dataHoraBR(c.data)}</small></h2></header><div class="f-fotos">${fotos.map((x) => `<figure><img data-foto="${x.id}" alt="">${esc(x.legenda)}</figure>`).join("")}</div></article>` : "";
    await this.imprimir(this.html(Dados.pegar(c.caminhaoId), c) + f);
  },
  ajustarPrevia() {
    const f = document.querySelector(".previa .folha");
    if (!f) return;
    f.style.zoom = 1;
    const cs = getComputedStyle(f.parentElement), w = f.parentElement.clientWidth - parseFloat(cs.paddingLeft) * 2;
    f.style.zoom = Math.min(1, w / f.offsetWidth);
  }
};

/** Preenche <img data-foto="id">. Foto que só existe no Drive é baixada na hora. */
function hidratarFotos(raiz) {
  return Promise.all([...raiz.querySelectorAll("img[data-foto]:not([src])")].map(async (img) => {
    const u = await Dados.urlFoto(img.dataset.foto);
    if (u) img.src = u;
    else if (img.parentElement) img.replaceWith("Foto indisponível sem internet");
  }));
}

// ============================================================================
// JANELAS
// ============================================================================
const campo = (rot, nome, valor, extra = "") => `<div class="form-group"><label>${rot}<input type="text" name="${nome}" value="${esc(valor)}" ${extra} style="margin-top:6px;letter-spacing:0;text-transform:none"></label></div>`;
const botoes = (ok, extra = "") => `<div class="modal-actions"><button type="button" class="btn-secondary" data-acao="fechar">Cancelar</button><button type="submit" class="btn">${ok}</button></div>${extra}`;

const Janelas = {
  caminhao(id) {
    const c = Dados.pegar(id), fotos = V.fotos(id), km = V.km(c), planos = V.planos(id), pend = V.pendencias(id);
    const n = (s) => planos.filter((p) => p.status === s).length;
    Modal.abrir(`<div class="modal-head"><h2 style="margin:0">${placa(c.placa)}<span class="visually-hidden">${esc(c.placa)}</span></h2><button type="button" class="btn-pearl" data-acao="fechar">Fechar</button></div>
      <p class="subtitle">${esc([c.apelido, c.modelo, c.ano].filter(Boolean).join(" · ")) || "Sem modelo informado"}${km ? ` · <span class="mono">${num(km)} km</span>` : ""}${c.obs ? `<br>${esc(c.obs)}` : ""}</p>
      <div class="chips" style="margin-bottom:18px">${n("vencida") ? chip("perigo", plural(n("vencida"), "manutenção vencida", "manutenções vencidas"), "wrench") : ""}${n("proxima") ? chip("aviso", plural(n("proxima"), "manutenção próxima", "manutenções próximas"), "wrench") : ""}${pend.length ? chip("perigo", plural(pend.length, "defeito em aberto", "defeitos em aberto"), "alert") : ""}</div>
      <div class="box-header" style="margin-bottom:10px"><h3 class="box-title">Fotos</h3><label class="btn-pearl" style="font-family:var(--f-ui);letter-spacing:0;text-transform:none">${icon("camera")}Adicionar fotos<input type="file" class="oculto" accept="image/*" multiple data-fotos-cam="${id}"></label></div>
      ${fotos.length ? `<div class="fotos">${fotos.map((f) => `<button type="button" class="foto" data-acao="ver-foto" data-id="${f.id}" aria-label="Ver foto de ${dataBR(f.data)}"><img data-foto="${f.id}" alt=""></button>`).join("")}</div>` : '<div class="vazio">Nenhuma foto ainda. Tire da frente, laterais, traseira e painel.</div>'}
      <div class="actions-row">${gestor() ? `<button type="button" class="btn-danger contorno" data-acao="excluir-cam" data-id="${id}">Excluir</button><button type="button" class="btn-secondary" data-acao="editar-cam" data-id="${id}">${icon("edit")}Editar</button>` : ""}
        <button type="button" class="btn-secondary" data-acao="manut-cam" data-id="${id}">${icon("wrench")}Manutenção</button><button type="button" class="btn" data-acao="iniciar" data-id="${id}">${icon("list")}Fazer checklist</button></div>`, { largo: true });
  },
  editarCaminhao(id) {
    const c = id ? Dados.pegar(id) : {}, km = id ? V.km(c) : null;
    Modal.abrir(`<h2>${id ? "Editar caminhão" : "Novo caminhão"}</h2><form data-form="caminhao" data-id="${id || ""}"><div class="form-grid">
      ${campo("Placa", "placa", c.placa ? Regras.formatarPlaca(c.placa) : "", 'required autofocus maxlength="8" autocapitalize="characters" autocomplete="off" placeholder="ABC1D23" class="mono"')}
      ${campo("Apelido ou nº", "apelido", c.apelido, 'maxlength="40" placeholder="Opcional"')}
      ${campo("Marca e modelo", "modelo", c.modelo, 'maxlength="60" placeholder="Opcional"')}
      ${campo("Ano", "ano", c.ano, 'inputmode="numeric" maxlength="9" placeholder="Opcional" class="mono"')}
      ${campo("Km atual", "km", km ? num(km) : "", 'inputmode="numeric" maxlength="9" placeholder="Opcional" class="mono"')}</div>
      ${campo("Observação", "obs", c.obs, 'maxlength="200" placeholder="Opcional"')}${botoes("Salvar")}</form>`);
  },
  variasPlacas() {
    Modal.abrir(`<h2>Colar várias placas</h2><p class="subtitle">Uma por linha ou separadas por vírgula. Vale placa antiga e Mercosul.</p>
      <form data-form="placas"><textarea name="texto" required autofocus autocapitalize="characters" spellcheck="false" aria-label="Placas" class="mono" style="min-height:160px" placeholder="ABC1D23&#10;XYZ-4567"></textarea>${botoes("Adicionar")}</form>`);
  },
  plano(id) {
    const p = id ? Dados.pegar(id) : {};
    Modal.abrir(`<h2>${id ? "Editar lembrete" : "Novo lembrete"}</h2><p class="subtitle">Preencha km, dias ou os dois. Vence o que chegar primeiro.</p><form data-form="plano" data-id="${id || ""}">
      <div class="form-group"><label>Caminhão<select name="caminhaoId" required style="margin-top:6px">${opcoesCam(p.caminhaoId || ui.manut)}</select></label></div>
      ${campo("Serviço", "nome", p.nome, 'required maxlength="80" list="sugestoes" placeholder="Ex: Troca de óleo do motor"')}<datalist id="sugestoes">${Regras.PLANOS_SUGERIDOS.map((s) => `<option value="${esc(s.nome)}">`).join("")}</datalist>
      <div class="form-grid">${campo("A cada (km)", "intervaloKm", p.intervaloKm ? num(p.intervaloKm) : "", 'inputmode="numeric" class="mono" placeholder="20.000"')}${campo("A cada (dias)", "intervaloDias", p.intervaloDias || "", 'inputmode="numeric" class="mono" placeholder="180"')}
      <div class="form-group"><label>Feito por último em<input type="date" name="ultimaData" max="${hoje()}" value="${esc(p.ultimaData)}" style="margin-top:6px"></label></div>${campo("Com quantos km", "ultimaKm", p.ultimaKm ? num(p.ultimaKm) : "", 'inputmode="numeric" class="mono"')}</div>
      ${botoes("Salvar", id ? `<button type="button" class="btn-danger contorno" data-acao="excluir-plano" data-id="${id}">Excluir lembrete</button>` : "")}</form>`);
  },
  servico(planoId) {
    const p = planoId && Dados.pegar(planoId), cam = Dados.pegar(p ? p.caminhaoId : ui.manut) || V.caminhoes()[0];
    const km = V.km(cam);
    Modal.abrir(`<h2>Registrar serviço</h2><p class="subtitle">${p ? `${esc(p.nome)} · ${esc(Regras.formatarPlaca(cam.placa))}. O lembrete recomeça a contar desta data.` : "Conserto ou serviço fora dos lembretes."}</p><form data-form="servico" data-plano="${planoId || ""}">
      ${p ? "" : `<div class="form-group"><label>Caminhão<select name="caminhaoId" style="margin-top:6px">${opcoesCam(cam.id)}</select></label></div>${campo("Serviço", "nome", "", 'required maxlength="80" placeholder="Ex: Troca de lâmpada do farol"')}`}
      <div class="form-grid"><div class="form-group"><label>Data<input type="date" name="data" required max="${hoje()}" value="${hoje()}" style="margin-top:6px"></label></div>
      ${campo("Km no dia", "km", p && km ? num(km) : "", `inputmode="numeric" class="mono" ${p && p.intervaloKm ? "required" : ""}`)}${campo("Custo (R$)", "custo", "", 'inputmode="decimal" class="mono" placeholder="Opcional"')}${campo("Oficina", "oficina", "", 'maxlength="60" placeholder="Opcional"')}</div>
      ${campo("Observação", "obs", "", 'maxlength="200" placeholder="Opcional"')}${botoes("Registrar")}</form>`);
  },
  kit() {
    Modal.abrir(`<h2>Lembretes sugeridos</h2><p class="subtitle">São intervalos comuns, só para começar. Confira com o manual de cada caminhão e ajuste depois.</p><form data-form="kit">
      <div class="form-group"><label>Caminhão<select name="caminhaoId" style="margin-top:6px">${opcoesCam(ui.manut, "Todos os caminhões")}</select></label></div>
      <div>${Regras.PLANOS_SUGERIDOS.map((s, i) => `<label class="check-linha"><input type="checkbox" name="s" value="${i}" checked><span>${esc(s.nome)}<br><span class="td-dim" style="font-weight:400">${[s.km ? num(s.km) + " km" : "", s.dias + " dias"].filter(Boolean).join(" ou ")}</span></span></label>`).join("")}</div>${botoes("Criar lembretes")}</form>`);
  },
  resolver(id, i) {
    const c = Dados.pegar(id);
    Modal.abrir(`<h2>Defeito resolvido</h2><p class="subtitle">${esc(c.itens[i].n)} · ${esc(Regras.formatarPlaca(c.placa))}</p><form data-form="resolver" data-id="${id}" data-i="${i}">${campo("O que foi feito", "nota", "", 'maxlength="200" placeholder="Opcional"')}${botoes("Marcar resolvido")}</form>`);
  },
  checklist(id) {
    const c = Dados.pegar(id), nc = c.itens.filter((i) => i.s === "nc"), fotos = V.fotos(id), n = (s) => c.itens.filter((i) => i.s === s).length;
    Modal.abrir(`<div class="modal-head"><h2 style="margin:0">${placa(c.placa)}<span class="visually-hidden">Checklist ${esc(c.placa)}</span></h2><button type="button" class="btn-pearl" data-acao="fechar">Fechar</button></div>
      <p class="subtitle">${dataHoraBR(c.data)} · ${esc(c.motorista)} · <span class="mono">${num(c.km)} km</span> · ${esc(c.momento)}</p>
      <div class="chips" style="margin-bottom:16px">${chip(...RESULTADO[c.resultado])}${chip("", n("ok") + " OK")}${chip("", plural(nc.length, "defeito", "defeitos"))}${chip("", n("na") + " N/A")}</div>
      ${nc.length ? `<div class="confirm-body"><ul>${nc.map((i) => `<li><b>${esc(i.n)}</b>${i.obs ? ": " + esc(i.obs) : ""}${i.resolvido ? ` <span class="td-dim">Resolvido em ${dataBR(i.resolvido.em)}${i.resolvido.nota ? ": " + esc(i.resolvido.nota) : ""}</span>` : ""}</li>`).join("")}</ul></div>` : ""}
      ${c.obs ? `<p>${esc(c.obs)}</p>` : ""}${fotos.length ? `<div class="fotos">${fotos.map((f) => `<button type="button" class="foto" data-acao="ver-foto" data-id="${f.id}" aria-label="Ver foto: ${esc(f.legenda)}"><img data-foto="${f.id}" alt=""></button>`).join("")}</div>` : ""}
      <div class="actions-row">${gestor() ? `<button type="button" class="btn-danger contorno" data-acao="excluir-checklist" data-id="${id}">Excluir</button>` : ""}<button type="button" class="btn" data-acao="imprimir-checklist" data-id="${id}">${icon("printer")}Imprimir</button></div>`, { largo: true });
  },
  foto(id, rascunho) {
    const f = Dados.pegar(id);
    Modal.abrir(`<img class="visor" data-foto="${id}" alt="Foto ampliada"><div class="visor-acoes"><button type="button" class="btn" data-acao="fechar">Fechar</button>${rascunho || (f && gestor()) ? `<button type="button" class="btn-danger" data-acao="${rascunho ? "excluir-foto-rascunho" : "excluir-foto"}" data-id="${id}">Excluir foto</button>` : ""}</div>`, { classe: "foto-aberta" });
  },
  modelo() {
    Modal.abrir(`<h2>Itens do checklist</h2><p class="subtitle">Um item por linha. <b>#</b> começa um grupo e <b>!</b> marca item crítico (com defeito, o caminhão não sai). Vale para o app e para a folha impressa; checklists já feitos não mudam.</p>
      <form data-form="modelo"><textarea name="texto" required spellcheck="false" aria-label="Itens" style="min-height:46vh;font-size:15px">${esc(Regras.modeloParaTexto(V.modelo()))}</textarea>${botoes("Salvar itens", '<button type="button" class="btn-pearl" data-acao="modelo-padrao">Voltar à lista padrão</button>')}</form>`, { largo: true });
  },
  ajustes() {
    const n = Dados.naoEnviados().length, nuvem = !!Dados.API_URL;
    Modal.abrir(`<h2>Ajustes</h2>
      <div class="notice ${nuvem ? "" : "warning"}" style="${nuvem ? "background:var(--painel-2)" : ""}"><div><b>${esc(textoNuvem())}</b><br>${nuvem
        ? esc(Dados.erro || (n ? `${plural(n, "registro espera", "registros esperam")} para ir à planilha.` : "Tudo o que está neste aparelho já está na planilha."))
        : "A planilha ainda não foi ligada: os dados não aparecem em outros aparelhos. Faça backup de vez em quando."}</div></div>
      <div style="display:grid;gap:10px">
        ${nuvem ? `<button type="button" class="btn" data-acao="sincronizar">${icon("sync")}Sincronizar agora</button>` : ""}
        ${gestor() ? '<button type="button" class="btn-secondary" data-acao="editar-modelo">Editar itens do checklist</button>' : ""}
        <button type="button" class="btn-secondary" data-acao="backup">Baixar backup (com fotos)</button>
        ${gestor() ? '<label class="btn-secondary" style="font-family:var(--f-ui);letter-spacing:0;text-transform:none;color:var(--ink)">Restaurar backup<input type="file" class="oculto" accept=".json,application/json" data-importar></label>' : ""}
        <button type="button" class="btn-pearl" data-acao="fechar">Fechar</button></div>`);
  },
  login(trava) {
    if (document.querySelector('[data-form="login"]')) return;
    Modal.abrir(`<h2>Entrar na Frota</h2><p class="subtitle">${esc(Dados.erro || "Escolha o perfil e digite a senha.")}</p><form data-form="login" style="gap:0">
      <div class="role-tabs" role="radiogroup" aria-label="Perfil"><button type="button" class="role-tab active" role="radio" aria-checked="true" data-acao="papel" data-papel="motorista">Motorista</button><button type="button" class="role-tab" role="radio" aria-checked="false" data-acao="papel" data-papel="gestor">Gestor</button></div>
      <div class="form-group"><label for="senha">Senha</label><input type="password" id="senha" name="senha" required autofocus autocomplete="current-password"></div><div class="form-error" role="alert"></div>
      <button type="submit" class="btn">Entrar</button>${trava ? "" : '<button type="button" class="btn-secondary" style="margin-top:10px" data-acao="fechar">Agora não</button>'}</form>`, { trava, classe: trava ? "is-gate" : "" });
  }
};

// ============================================================================
// FORMULÁRIOS
// ============================================================================
const novoCaminhao = (p) => {
  const id = "cam-" + p; // mesma placa em dois aparelhos = mesmo registro
  return { id: Dados.pegar(id) ? Dados.novoId("cam") : id, tipo: "caminhao", placa: p, apelido: "", modelo: "", ano: "", obs: "", km: null, kmEm: "" };
};
const Envios = {
  async caminhao(d, f) {
    const p = Regras.normalizarPlaca(d.placa), id = f.dataset.id;
    if (!Regras.placaValida(p)) throw new Error("Placa inválida. Use ABC-1234 ou ABC1D23.");
    if (V.caminhoes().some((c) => c.placa === p && c.id !== id)) throw new Error("Esta placa já está cadastrada.");
    const ant = id ? Dados.pegar(id) : novoCaminhao(p), km = lerInteiro(d.km), mudouKm = km && km !== (id ? V.km(ant) : null);
    await Dados.salvar({ ...ant, placa: p, apelido: d.apelido.trim(), modelo: d.modelo.trim(), ano: d.ano.trim(), obs: d.obs.trim(), ...(mudouKm ? { km, kmEm: agora() } : {}) });
    Modal.fecharTudo();
    avisar(id ? "Caminhão atualizado." : "Caminhão cadastrado. Agora adicione as fotos.");
    if (!id) Janelas.caminhao(ant.id);
  },
  async placas(d) {
    const { validas, invalidas } = Regras.lerPlacas(d.texto), ja = new Set(V.caminhoes().map((c) => c.placa));
    const novas = validas.filter((p) => !ja.has(p));
    if (!novas.length) throw new Error(invalidas.length ? "Não reconheci como placa: " + invalidas.join(", ") : "Todas essas placas já estão cadastradas.");
    await Dados.salvar(novas.map(novoCaminhao));
    Modal.fechar();
    avisar(`${plural(novas.length, "placa adicionada", "placas adicionadas")}.` + (invalidas.length ? ` Não reconheci: ${invalidas.join(", ")}.` : ""), invalidas.length > 0);
  },
  async plano(d, f) {
    const km = lerInteiro(d.intervaloKm) || 0, dias = lerInteiro(d.intervaloDias) || 0, cam = Dados.pegar(d.caminhaoId);
    if (!km && !dias) throw new Error("Informe de quantos em quantos km ou dias.");
    const id = f.dataset.id, ant = id ? Dados.pegar(id) : { id: Dados.novoId("pla"), tipo: "plano" };
    await Dados.salvar({ ...ant, caminhaoId: cam.id, placa: cam.placa, nome: d.nome.trim(), intervaloKm: km, intervaloDias: dias, ultimaData: d.ultimaData, ultimaKm: lerInteiro(d.ultimaKm) });
    Modal.fechar();
    avisar("Lembrete salvo.");
  },
  async servico(d, f) {
    const p = f.dataset.plano && Dados.pegar(f.dataset.plano), cam = Dados.pegar(p ? p.caminhaoId : d.caminhaoId);
    const km = lerInteiro(d.km), ant = V.km(cam);
    if (d.data === hoje() && km && ant && (km < ant || km > ant + 5000) && !(await confirmar("Confira o km", `Você digitou ${num(km)} km, mas a última leitura foi ${num(ant)} km. Está certo assim?`, "Está certo"))) return;
    await Dados.salvar({ id: Dados.novoId("srv"), tipo: "servico", caminhaoId: cam.id, placa: cam.placa, planoId: p ? p.id : "", nome: p ? p.nome : d.nome.trim(), data: d.data, km, custo: lerNumero(d.custo), oficina: d.oficina.trim(), obs: d.obs.trim() });
    Modal.fechar();
    avisar("Serviço registrado.");
  },
  async kit(d, f) {
    const cams = d.caminhaoId ? [Dados.pegar(d.caminhaoId)] : V.caminhoes(), tem = new Set(Dados.lista("plano").map((p) => p.caminhaoId + "|" + p.nome));
    const sel = [...f.querySelectorAll('[name="s"]:checked')].map((x) => Regras.PLANOS_SUGERIDOS[x.value]);
    const novos = cams.flatMap((c) => sel.filter((s) => !tem.has(c.id + "|" + s.nome)).map((s) => ({ id: Dados.novoId("pla"), tipo: "plano", caminhaoId: c.id, placa: c.placa, nome: s.nome, intervaloKm: s.km, intervaloDias: s.dias, ultimaData: "", ultimaKm: null })));
    if (!novos.length) throw new Error("Esses lembretes já existem.");
    await Dados.salvar(novos);
    Modal.fechar();
    avisar(`${plural(novos.length, "lembrete criado", "lembretes criados")}. Informe quando cada serviço foi feito por último.`);
  },
  async resolver(d, f) {
    const c = Dados.pegar(f.dataset.id), i = Number(f.dataset.i);
    await Dados.salvar({ ...c, itens: c.itens.map((x, k) => (k === i ? { ...x, resolvido: { em: hoje(), nota: d.nota.trim() } } : x)) });
    Modal.fechar();
    avisar("Defeito marcado como resolvido.");
  },
  async modelo(d) {
    const grupos = Regras.textoParaModelo(d.texto);
    if (!grupos.length) throw new Error("A lista precisa de pelo menos um item.");
    await Dados.salvar({ id: "cfg-modelo", tipo: "config", grupos });
    Modal.fechar();
    avisar("Itens do checklist atualizados.");
  },
  async login(d, f) {
    try {
      await Dados.entrar(f.querySelector(".role-tab.active").dataset.papel, d.senha);
    } catch (e) { f.querySelector(".form-error").textContent = e.message; return; }
    Modal.fecharTudo();
    desenhar();
  }
};

// ============================================================================
// AÇÕES DOS BOTÕES
// ============================================================================
async function excluirComConfirmacao(titulo, texto, ids, feito) {
  if (!(await confirmar(titulo, texto, "Excluir", true))) return;
  await Dados.excluir(ids);
  Modal.fecharTudo();
  avisar(feito);
}
const Acoes = {
  fechar: (d, b) => Modal.fechar(b.closest(".modal-overlay")),
  iniciar: async ({ id }) => {
    const r = ui.rascunho;
    if (r && r.caminhaoId !== id && !(await confirmar("Há um checklist começado", "Começar outro descarta o que ainda não foi salvo.", "Começar outro", true))) return;
    Modal.fecharTudo();
    if (r && r.caminhaoId === id) r.aberto = true; else { if (r) await Form.descartar(); }
    if (ui.aba !== "checklist") irPara("checklist");
    if (ui.rascunho) { Form.guardar(); desenhar(); scrollTo(0, 0); } else Form.iniciar(id);
  },
  continuar: () => { ui.rascunho.aberto = true; desenhar(); scrollTo(0, 0); },
  pausar: () => { ui.rascunho.aberto = false; Form.guardar(); desenhar(); scrollTo(0, 0); },
  descartar: async () => { if (await confirmar("Descartar checklist", "As respostas e fotos deste checklist serão apagadas.", "Descartar", true)) await Form.descartar(); },
  marcar: ({ i, v }) => Form.marcar(Number(i), v),
  "salvar-checklist": () => Form.salvar(),
  "ver-checklist": ({ id }) => Janelas.checklist(id),
  "excluir-checklist": ({ id }) => excluirComConfirmacao("Excluir checklist", "O checklist e as fotos dele serão apagados de todos os aparelhos.", [id, ...V.fotos(id).map((f) => f.id)], "Checklist excluído."),
  "imprimir-checklist": ({ id }) => Folha.checklist(id),
  "imprimir-branco": () => Folha.imprimir(Folha.alvos().map((c) => Folha.html(c, null)).join("")),
  "ver-cam": ({ id }) => Janelas.caminhao(id),
  "editar-cam": ({ id }) => Janelas.editarCaminhao(id),
  "varias-placas": () => Janelas.variasPlacas(),
  "manut-cam": ({ id }) => { Modal.fecharTudo(); ui.manut = id; irPara("manutencao"); },
  "excluir-cam": ({ id }) => excluirComConfirmacao("Excluir caminhão", "O caminhão, as fotos e os lembretes dele serão apagados. Checklists e serviços já feitos continuam no histórico.",
    [id, ...V.fotos(id).map((f) => f.id), ...Dados.lista("plano").filter((p) => p.caminhaoId === id).map((p) => p.id)], "Caminhão excluído."),
  plano: ({ id }) => Janelas.plano(id),
  kit: () => Janelas.kit(),
  servico: ({ plano }) => Janelas.servico(plano),
  "excluir-plano": ({ id }) => excluirComConfirmacao("Excluir lembrete", "Os serviços já registrados continuam no histórico.", [id], "Lembrete excluído."),
  "excluir-servico": ({ id }) => excluirComConfirmacao("Excluir serviço", "O lembrete ligado a ele volta a contar do serviço anterior.", [id], "Serviço excluído."),
  resolver: ({ id, i }) => Janelas.resolver(id, i),
  "ver-foto": ({ id }) => Janelas.foto(id),
  "ver-foto-rascunho": ({ id }) => Janelas.foto(id, true),
  "excluir-foto": async ({ id }) => {
    const dono = Dados.pegar(id).donoId;
    await excluirComConfirmacao("Excluir foto", "A foto será apagada de todos os aparelhos.", [id], "Foto excluída.");
    if (!Dados.pegar(id) && Dados.pegar(dono)) Janelas[Dados.pegar(dono).tipo](dono);
  },
  "excluir-foto-rascunho": async ({ id }) => {
    const f = ui.rascunho.fotos.find((x) => x.id === id);
    ui.rascunho.fotos = ui.rascunho.fotos.filter((x) => x !== f);
    Form.guardar();
    await Dados.apagarBlob(id);
    Modal.fechar();
    Form.redesenharItem(f.i);
  },
  mais: ({ alvo }) => { ui[alvo] += 30; desenhar(); },
  "editar-modelo": () => { Modal.fecharTudo(); Janelas.modelo(); },
  "modelo-padrao": (d, b) => { b.closest("form").texto.value = Regras.modeloParaTexto(Regras.MODELO_PADRAO); },
  ajustes: () => (Dados.estado === "login" ? Janelas.login(false) : Janelas.ajustes()),
  sincronizar: async () => {
    Modal.fechar();
    await Dados.sincronizar();
    if (Dados.estado === "ok") avisar("Tudo sincronizado."); else avisar(textoNuvem() + (Dados.erro ? ": " + Dados.erro : "."), true);
  },
  backup: async () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(await Dados.exportar());
    a.download = `frota-backup-${hoje()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  },
  perfil: async () => {
    const n = Dados.naoEnviados().length;
    if (await confirmar("Trocar de perfil", "Você está como " + (gestor() ? "Gestor" : "Motorista") + "." + (n ? ` ${plural(n, "registro ainda não foi enviado", "registros ainda não foram enviados")} e continua neste aparelho.` : ""), "Sair")) { Dados.sair(); Janelas.login(true); }
  },
  papel: (d, b) => b.parentElement.querySelectorAll(".role-tab").forEach((x) => { x.classList.toggle("active", x === b); x.setAttribute("aria-checked", x === b); }),
  tema: () => {
    const t = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = t;
    guarda.gravar("frota_tema", t);
    iconeTema();
  },
  "ativar-avisos": async () => {
    const p = await Notification.requestPermission();
    if (p === "granted") { guarda.gravar("frota_aviso", null); await Avisos.verificar(); avisar("Avisos ligados. Eles aparecem quando o app é aberto."); }
    else avisar("O navegador não liberou os avisos.", true);
    desenhar();
  },
  instalar: async () => {
    if (convite) { convite.prompt(); await convite.userChoice; convite = null; $("btnInstalar").hidden = true; }
    else Modal.abrir(`<h2>Instalar no iPhone</h2><div class="confirm-body"><ol><li>Abra esta página no Safari.</li><li>Toque em Compartilhar (quadrado com a seta para cima).</li><li>Escolha "Adicionar à Tela de Início".</li></ol></div><div class="modal-actions"><button type="button" class="btn" data-acao="fechar">Entendi</button></div>`);
  }
};

// ============================================================================
// EVENTOS
// ============================================================================
const falhou = (e) => { console.error(e); avisar(e.message || "Algo deu errado. Tente de novo.", true); };

document.addEventListener("click", async (e) => {
  const aba = e.target.closest("[data-aba]");
  if (aba) return irPara(aba.dataset.aba);
  const b = e.target.closest("[data-acao]");
  if (!b || b.dataset.ocupado) return;
  b.dataset.ocupado = 1; // toque duplo não repete a ação
  try { await Acoes[b.dataset.acao](b.dataset, b); } catch (err) { falhou(err); } finally { delete b.dataset.ocupado; }
});

document.addEventListener("submit", async (e) => {
  const f = e.target.closest("[data-form]");
  if (!f) return;
  e.preventDefault();
  const b = f.querySelector('[type="submit"]');
  if (b.disabled) return;
  b.disabled = true;
  try { await Envios[f.dataset.form](Object.fromEntries(new FormData(f)), f); } catch (err) { falhou(err); } finally { b.disabled = false; }
});

document.addEventListener("input", (e) => {
  const t = e.target, r = ui.rascunho;
  if (!r || !r.aberto) return;
  if (t.dataset.campo) { r[t.dataset.campo] = t.value; Form.guardar(); }
  else if (t.dataset.obs !== undefined) { r.itens[t.dataset.obs].obs = t.value; Form.guardar(); }
});

document.addEventListener("change", async (e) => {
  const t = e.target;
  try {
    if (t.dataset.filtro) {
      ui[t.dataset.filtro] = t.dataset.filtro === "grafMeses" ? Number(t.value) : t.value;
      const id = t.id;
      desenhar();
      if (id && $(id)) $(id).focus({ preventScroll: true });
    } else if (t.type === "file" && t.files.length) {
      const arquivos = [...t.files];
      t.value = "";
      if (t.dataset.fotosRascunho !== undefined) await Form.fotos(t.dataset.fotosRascunho === "" ? "" : Number(t.dataset.fotosRascunho), arquivos);
      else if (t.dataset.fotosCam) {
        const cam = t.dataset.fotosCam, regs = [];
        avisar("Preparando fotos...");
        for (const a of arquivos) {
          const id = Dados.novoId("fot");
          await Dados.gravarBlob(id, await Dados.comprimir(a));
          regs.push({ id, tipo: "foto", donoId: cam, data: agora(), legenda: "" });
        }
        await Dados.salvar(regs);
        Modal.fecharTudo();
        Janelas.caminhao(cam);
        avisar(plural(regs.length, "foto adicionada.", "fotos adicionadas."));
      } else if (t.dataset.importar !== undefined) {
        const n = await Dados.importar(await arquivos[0].text());
        Modal.fechar();
        avisar(n ? plural(n, "registro restaurado.", "registros restaurados.") : "Nada novo neste backup.");
      }
    }
  } catch (err) { falhou(err); }
});

// Valor exato ao passar o mouse ou tocar nas barras dos gráficos
document.addEventListener("pointermove", (e) => {
  const a = e.target.closest ? e.target.closest("[data-dica]") : null, d = $("dica");
  d.hidden = !a;
  if (!a) return;
  d.textContent = a.dataset.dica;
  d.style.left = Math.max(8, Math.min(innerWidth - d.offsetWidth - 8, e.clientX + 14)) + "px";
  d.style.top = Math.max(8, e.clientY - d.offsetHeight - 12) + "px";
});
document.addEventListener("scroll", () => { $("dica").hidden = true; }, { passive: true });
addEventListener("resize", () => Folha.ajustarPrevia());
addEventListener("online", () => Dados.sincronizar());
document.addEventListener("visibilitychange", () => { if (!document.hidden) { Dados.sincronizar(); Avisos.verificar().catch(() => {}); } });

let convite = null;
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); convite = e; $("btnInstalar").hidden = false; });
addEventListener("appinstalled", () => { $("btnInstalar").hidden = true; });

// ============================================================================
// NAVEGAÇÃO, NUVEM E AVISOS
// ============================================================================
function irPara(aba) {
  if (location.hash === "#/" + aba) trocarAba(); else location.hash = "/" + aba; // o botão Voltar do celular funciona entre abas
}
function trocarAba() {
  const a = location.hash.replace(/^#\/?/, ""); // "#/aba": com "#aba" o navegador rolaria a página até a seção
  ui.aba = Telas[a] && $(a) ? a : "checklist";
  document.querySelectorAll(".tab").forEach((t) => { const x = t.dataset.aba === ui.aba; t.classList.toggle("active", x); t.setAttribute("aria-selected", x); });
  document.querySelectorAll(".tab-content").forEach((c) => c.classList.toggle("active", c.id === ui.aba));
  desenhar();
  scrollTo(0, 0);
}
addEventListener("hashchange", () => { Modal.pilha.filter((m) => !m.trava).forEach((m) => Modal.fechar(m.ov)); trocarAba(); });

function desenhar() {
  const alvo = $(ui.aba);
  alvo.innerHTML = Telas[ui.aba]();
  hidratarFotos(alvo);
  if (ui.aba === "checklist" && ui.rascunho && ui.rascunho.aberto) Form.progresso();
  if (ui.aba === "imprimir") Folha.ajustarPrevia();
  const n = V.planos().filter((p) => p.status === "vencida").length;
  $("contadorManut").hidden = !n;
  $("contadorManut").textContent = n;
  if (navigator.setAppBadge) (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {});
}

function textoNuvem() {
  const n = Dados.naoEnviados().length;
  return { local: "Só neste aparelho", ok: "Sincronizado", enviando: "Sincronizando", offline: n ? `Sem internet, ${n} a enviar` : "Sem internet", login: "Entrar de novo", erro: "Não enviado" }[Dados.estado];
}
function mostrarNuvem() {
  $("luz").className = "luz " + Dados.estado;
  $("nuvemTexto").textContent = textoNuvem();
  $("btnNuvem").title = textoNuvem() + ". Ajustes e sincronização";
  $("btnPerfil").hidden = !(Dados.SENHA && Dados.sessao);
  $("perfilNome").textContent = gestor() ? "Gestor" : "Motorista";
  if (Dados.estado === "ok") semear();
}
function iconeTema() { $("btnTema").innerHTML = icon(document.documentElement.dataset.theme === "dark" ? "sun" : "moon"); }

/** Cadastra as placas do config.js que ainda não existem (as excluídas não voltam). */
function semear() {
  if (!gestor()) return;
  const novas = ((window.FROTA_CONFIG || {}).PLACAS_INICIAIS || []).map(Regras.normalizarPlaca)
    .filter((p, i, a) => Regras.placaValida(p) && a.indexOf(p) === i && !Dados.mapa.has("cam-" + p) && !V.caminhoes().some((c) => c.placa === p));
  if (novas.length) Dados.salvar(novas.map(novoCaminhao)).catch(falhou);
}

const Avisos = {
  /** Uma vez por dia, ao abrir o app, se houver manutenção vencida ou próxima. */
  async verificar() {
    if (!("Notification" in window) || Notification.permission !== "granted" || guarda.ler("frota_aviso") === hoje()) return;
    const p = V.planos().filter((x) => x.status === "vencida" || x.status === "proxima");
    if (!p.length || !("serviceWorker" in navigator)) return;
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg) return;
    const v = p.filter((x) => x.status === "vencida").length;
    await reg.showNotification(v ? plural(v, "manutenção vencida", "manutenções vencidas") : plural(p.length, "manutenção próxima", "manutenções próximas"), {
      body: p.slice(0, 3).map((x) => Regras.formatarPlaca(x.cam.placa) + ": " + x.plano.nome).join("\n") + (p.length > 3 ? `\ne mais ${p.length - 3}` : ""),
      icon: "assets/icone-192.png", tag: "frota-manutencao"
    });
    guarda.gravar("frota_aviso", hoje());
  }
};

// ============================================================================
// INÍCIO
// ============================================================================
(async () => {
  iconeTema();
  try { await Dados.abrir(); } catch (e) {
    $("checklist").classList.add("active");
    $("checklist").innerHTML = '<div class="vazio"><strong>Este navegador bloqueou o armazenamento</strong>Saia da janela anônima ou libere os dados do site para usar a Frota.</div>';
    return;
  }
  try { ui.rascunho = JSON.parse(guarda.ler("frota_rascunho")); } catch (e) { /* rascunho ilegível */ }
  Dados.aoEstado = mostrarNuvem;
  // Dado novo chegando não pode apagar o que o motorista está digitando.
  Dados.aoMudar = () => { if (!(ui.aba === "checklist" && ui.rascunho && ui.rascunho.aberto)) desenhar(); };
  mostrarNuvem();
  if (Dados.estado === "local") semear();
  trocarAba();
  if (Dados.estado === "login") Janelas.login(true);
  Dados.sincronizar();
  setInterval(() => { if (!document.hidden) Dados.sincronizar(); }, 120000);

  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  if (ios && !navigator.standalone) $("btnInstalar").hidden = false;
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    await navigator.serviceWorker.register("sw.js").catch((e) => console.warn("Sem modo offline:", e));
    await navigator.serviceWorker.ready;
  }
  Avisos.verificar().catch(() => {});
})();
