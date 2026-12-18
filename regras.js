/**
 * Regras da Frota (sem tela e sem banco): placa, km, manutenção, pendências e gráficos.
 * Roda no navegador (window.Regras) e no Node (testes/regras.test.js).
 */
(function (raiz, fabrica) {
  if (typeof module === "object" && module.exports) module.exports = fabrica();
  else raiz.Regras = fabrica();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const DIA = 86400000;

  // Modelo padrão. "critico" = defeito que impede o caminhão de sair.
  const MODELO_PADRAO = [
    { nome: "Documentos e cabine", itens: [
      ["CNH e documento do veículo (CRLV)", 1], ["Tacógrafo funcionando", 1], ["Cinto de segurança", 1],
      ["Painel sem luz de alerta"], ["Buzina"], ["Limpador e lavador do para-brisa"], ["Retrovisores e vidros"]
    ] },
    { nome: "Motor e fluidos", itens: [
      ["Nível do óleo do motor", 1], ["Água do radiador"], ["Fluido de freio / embreagem", 1],
      ["Óleo da direção hidráulica"], ["Arla 32"], ["Correias e mangueiras"], ["Sem vazamentos"]
    ] },
    { nome: "Freios e pneus", itens: [
      ["Freio de serviço", 1], ["Freio de estacionamento", 1], ["Pressão do ar e dreno dos balões"],
      ["Pneus: sulco e cortes", 1], ["Calibragem dos pneus"], ["Porcas das rodas", 1], ["Estepe"]
    ] },
    { nome: "Luzes e sinalização", itens: [
      ["Faróis e lanternas", 1], ["Setas e pisca-alerta", 1], ["Luz de freio", 1], ["Luz e alarme de ré"],
      ["Faixas refletivas e placa legível"]
    ] },
    { nome: "Carroceria e carga", itens: [
      ["Assoalho, travessas e fueiros"], ["Pontos de amarração"], ["Cintas, catracas e correntes", 1],
      ["Para-choque e para-lamas"], ["Sinalização de carga excedente"]
    ] },
    { nome: "Segurança", itens: [
      ["Extintor carregado e na validade", 1], ["Triângulo"], ["Macaco e chave de roda"], ["Calços de roda"],
      ["EPI do motorista (capacete, luva, botina)"]
    ] }
  ].map((g) => ({ nome: g.nome, itens: g.itens.map(([n, c]) => ({ n, critico: !!c })) }));

  // Pontos de partida: o intervalo certo é o do manual do caminhão e o gestor pode trocar.
  const PLANOS_SUGERIDOS = [
    { nome: "Troca de óleo e filtro do motor", km: 20000, dias: 180 },
    { nome: "Filtros de combustível", km: 20000, dias: 365 },
    { nome: "Filtro de ar", km: 40000, dias: 365 },
    { nome: "Revisão dos freios", km: 20000, dias: 180 },
    { nome: "Rodízio, alinhamento e balanceamento", km: 20000, dias: 180 },
    { nome: "Lubrificação do chassi (graxa)", km: 5000, dias: 30 },
    { nome: "Óleo do câmbio e diferencial", km: 100000, dias: 730 },
    { nome: "Líquido de arrefecimento", km: 0, dias: 365 },
    { nome: "Licenciamento anual", km: 0, dias: 365 },
    { nome: "Aferição do tacógrafo", km: 0, dias: 730 },
    { nome: "Extintor", km: 0, dias: 365 }
  ];

  // ---------------------------------------------------------------- placa
  const normalizarPlaca = (v) => String(v || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const placaValida = (v) => /^[A-Z]{3}\d[A-Z0-9]\d{2}$/.test(normalizarPlaca(v));
  const ehMercosul = (v) => /^[A-Z]{3}\d[A-Z]\d{2}$/.test(normalizarPlaca(v));
  function formatarPlaca(v) {
    const p = normalizarPlaca(v);
    return placaValida(p) && !ehMercosul(p) ? p.slice(0, 3) + "-" + p.slice(3) : p;
  }
  /** Lê um texto livre ("ABC-1234, xyz1a23") e separa placas válidas das partes que não são placa. */
  function lerPlacas(texto) {
    const validas = [], invalidas = [];
    String(texto || "").split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean).forEach((linha) => {
      let partes = [linha];
      if (!placaValida(linha)) partes = linha.split(/\s+/);
      partes.forEach((s) => {
        const p = normalizarPlaca(s);
        if (!p) return;
        if (!placaValida(p)) invalidas.push(s);
        else if (!validas.includes(p)) validas.push(p);
      });
    });
    return { validas, invalidas };
  }

  // ---------------------------------------------------------------- datas (yyyy-mm-dd, sem fuso)
  const p2 = (n) => String(n).padStart(2, "0");
  const dataISO = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
  const utc = (s) => { const [a, m, d] = String(s).slice(0, 10).split("-").map(Number); return Date.UTC(a, m - 1, d); };
  const diffDias = (de, ate) => Math.round((utc(ate) - utc(de)) / DIA);
  const somarDias = (s, n) => new Date(utc(s) + n * DIA).toISOString().slice(0, 10);

  // ---------------------------------------------------------------- km
  /** Todas as leituras de km de um caminhão, da mais antiga para a mais nova. Datas locais "yyyy-mm-dd[Thh:mm]". */
  function leituras(cam, checklists, servicos) {
    const l = [];
    if (cam.km > 0 && cam.kmEm) l.push({ km: cam.km, em: cam.kmEm });
    checklists.forEach((c) => { if (c.caminhaoId === cam.id && c.km > 0) l.push({ km: c.km, em: c.data }); });
    servicos.forEach((s) => { if (s.caminhaoId === cam.id && s.km > 0) l.push({ km: s.km, em: s.data }); });
    return l.sort((a, b) => (a.em < b.em ? -1 : a.em > b.em ? 1 : a.km - b.km));
  }
  /** Vale a leitura mais RECENTE, não a maior: um km digitado errado se corrige com a próxima leitura. */
  function kmAtual(cam, checklists, servicos) {
    const l = leituras(cam, checklists, servicos);
    return l.length ? l[l.length - 1].km : null;
  }
  function kmRodado(cam, checklists, servicos, de, ate) {
    const l = leituras(cam, checklists, servicos).filter((x) => x.em.slice(0, 10) <= ate);
    const antes = l.filter((x) => x.em.slice(0, 10) < de);
    const dentro = l.filter((x) => x.em.slice(0, 10) >= de);
    if (!dentro.length) return 0;
    const base = antes.length ? antes[antes.length - 1] : dentro[0];
    return Math.max(0, dentro[dentro.length - 1].km - base.km);
  }

  // ---------------------------------------------------------------- manutenção
  /** Última execução: a mais recente entre o que foi informado no plano e os serviços registrados. */
  function ultimaExecucao(plano, servicos) {
    let u = { data: plano.ultimaData || "", km: plano.ultimaKm || null };
    servicos.forEach((s) => {
      if (s.planoId === plano.id && s.data >= u.data) u = { data: s.data, km: s.km || null };
    });
    return u;
  }

  /**
   * Situação de um plano: "vencida" | "proxima" | "em-dia" | "sem-registro".
   * Vence pelo que chegar primeiro, km ou prazo. Avisa faltando 1.000 km ou 30 dias
   * (ou 20% do intervalo, quando ele é curto).
   */
  function situacaoPlano(plano, kmAgora, hoje, servicos) {
    const u = ultimaExecucao(plano, servicos || []);
    const r = { ultima: u, restaKm: null, restaDias: null, venceEm: null, venceKm: null, uso: 0, usoKm: null, usoDias: null, status: "sem-registro" };
    if (plano.intervaloKm > 0 && u.km && kmAgora) {
      r.venceKm = u.km + plano.intervaloKm;
      r.restaKm = r.venceKm - kmAgora;
      r.usoKm = Math.max(0, (kmAgora - u.km) / plano.intervaloKm);
    }
    if (plano.intervaloDias > 0 && u.data) {
      r.venceEm = somarDias(u.data, plano.intervaloDias);
      r.restaDias = diffDias(hoje, r.venceEm);
      r.usoDias = Math.max(0, diffDias(u.data, hoje) / plano.intervaloDias);
    }
    if (r.restaKm === null && r.restaDias === null) return r;
    r.uso = Math.max(r.usoKm || 0, r.usoDias || 0);
    const avisoKm = Math.min(1000, plano.intervaloKm * 0.2);
    const avisoDias = Math.min(30, plano.intervaloDias * 0.2);
    if ((r.restaKm !== null && r.restaKm <= 0) || (r.restaDias !== null && r.restaDias < 0)) r.status = "vencida";
    else if ((r.restaKm !== null && r.restaKm <= avisoKm) || (r.restaDias !== null && r.restaDias <= avisoDias)) r.status = "proxima";
    else r.status = "em-dia";
    return r;
  }
  const ORDEM = { vencida: 0, proxima: 1, "sem-registro": 2, "em-dia": 3 };
  const compararSituacao = (a, b) => ORDEM[a.status] - ORDEM[b.status] || b.uso - a.uso;

  // ---------------------------------------------------------------- checklist
  function resultado(itens) {
    const nc = itens.filter((i) => i.s === "nc");
    if (nc.some((i) => i.critico)) return "bloqueado";
    return nc.length ? "ressalva" : "liberado";
  }

  /**
   * Problemas em aberto: para cada caminhão e item, vale o checklist mais recente que avaliou o item.
   * Some quando o gestor resolve ou quando um checklist posterior marca OK.
   */
  function pendencias(checklists) {
    const ult = new Map();
    [...checklists].sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0)).forEach((c) => {
      c.itens.forEach((i, idx) => {
        if (i.s !== "ok" && i.s !== "nc") return;
        const k = c.caminhaoId + "|" + i.n, ant = ult.get(k);
        const aberta = i.s === "nc" && !i.resolvido;
        const desde = aberta && ant && ant.aberta ? ant.desde : c.data;
        ult.set(k, { aberta, desde, caminhaoId: c.caminhaoId, checklistId: c.id, indice: idx, item: i, motorista: c.motorista });
      });
    });
    return [...ult.values()].filter((p) => p.aberta)
      .sort((a, b) => (b.item.critico ? 1 : 0) - (a.item.critico ? 1 : 0) || (a.desde < b.desde ? -1 : 1));
  }

  /** Texto editável: "# Grupo", "item" e "! item crítico", um por linha. */
  function modeloParaTexto(grupos) {
    return grupos.map((g) => "# " + g.nome + "\n" + g.itens.map((i) => (i.critico ? "! " : "") + i.n).join("\n")).join("\n\n");
  }
  function textoParaModelo(texto) {
    const grupos = [], vistos = new Set();
    String(texto || "").split("\n").map((l) => l.trim()).filter(Boolean).forEach((l) => {
      if (l[0] === "#") { grupos.push({ nome: l.slice(1).trim() || "Itens", itens: [] }); return; }
      if (!grupos.length) grupos.push({ nome: "Itens", itens: [] });
      const critico = l[0] === "!", n = (critico ? l.slice(1) : l).trim().slice(0, 100);
      if (!n || vistos.has(n)) return;
      vistos.add(n);
      grupos[grupos.length - 1].itens.push({ n, critico });
    });
    return grupos.filter((g) => g.itens.length);
  }

  // ---------------------------------------------------------------- gráficos
  /** Lista de meses "yyyy-mm" entre duas datas, inclusive. */
  function meses(de, ate) {
    const r = [];
    let [a, m] = de.split("-").map(Number);
    const fim = ate.slice(0, 7);
    for (;;) {
      const k = a + "-" + p2(m);
      if (k > fim) return r;
      r.push(k);
      if (++m > 12) { m = 1; a++; }
    }
  }
  function porMes(lista, de, ate, valor) {
    const mapa = new Map(meses(de, ate).map((m) => [m, 0]));
    lista.forEach((x) => { const k = x.data.slice(0, 7); if (mapa.has(k)) mapa.set(k, mapa.get(k) + valor(x)); });
    return [...mapa].map(([rotulo, v]) => ({ rotulo, valor: v }));
  }
  function problemasPorItem(checklists) {
    const m = new Map();
    checklists.forEach((c) => c.itens.forEach((i) => { if (i.s === "nc") m.set(i.n, (m.get(i.n) || 0) + 1); }));
    return [...m].map(([rotulo, valor]) => ({ rotulo, valor })).sort((a, b) => b.valor - a.valor || a.rotulo.localeCompare(b.rotulo));
  }

  return { MODELO_PADRAO, PLANOS_SUGERIDOS, normalizarPlaca, placaValida, ehMercosul, formatarPlaca, lerPlacas, dataISO, diffDias,
    somarDias, kmAtual, kmRodado, ultimaExecucao, situacaoPlano, compararSituacao, resultado, pendencias, modeloParaTexto,
    textoParaModelo, meses, porMes, problemasPorItem };
});
