/**
 * ============================================================================
 * GOOGLE APPS SCRIPT - BACKEND v1 (FROTA - GRANDE AÇO)
 * ============================================================================
 * Cole em Extensões > Apps Script DENTRO da planilha da frota.
 * O passo a passo completo está em INSTALACAO.md.
 *
 * Abas (criadas sozinhas): Caminhoes, Checklists, Planos, Servicos, Fotos, Config.
 *  A ID | B Rev | C Excluído | D Dados (JSON, é o que o app lê) | E... colunas para leitura humana
 * Editar as colunas E em diante na planilha NÃO muda o app: elas são uma cópia.
 * As fotos ficam na pasta "Frota - Fotos" do Drive, privadas.
 */

const TIMEZONE = 'America/Sao_Paulo';

// false = sem senha: quem tiver o endereço do app lê, grava e exclui tudo.
// Para exigir senha: true aqui e em config.js, e execute configurarSenhas().
const EXIGIR_SENHA = false;

const TOKEN_DIAS = { motorista: 30, gestor: 7 };
const MAX_FALHAS_LOGIN = 20;      // por perfil, a cada 10 minutos
const MAX_JSON = 45000;           // limite de uma célula do Sheets é 50.000
const MAX_FOTO_B64 = 4000000;     // ~3 MB
const PASTA_FOTOS = 'Frota - Fotos';

const ABAS = {
  caminhao: { nome: 'Caminhoes', cab: ['Placa', 'Apelido', 'Modelo', 'Ano', 'Km cadastro', 'Obs'],
    linha: function (r) { return [r.placa, r.apelido, r.modelo, r.ano, r.km, r.obs]; } },
  checklist: { nome: 'Checklists', cab: ['Placa', 'Data', 'Motorista', 'Km', 'Momento', 'Resultado', 'Problemas', 'Obs'],
    linha: function (r) {
      const nc = (r.itens || []).filter(function (i) { return i.s === 'nc'; })
        .map(function (i) { return i.n + (i.obs ? ' (' + i.obs + ')' : ''); });
      return [r.placa, r.data, r.motorista, r.km, r.momento, r.resultado, nc.join('; '), r.obs];
    } },
  plano: { nome: 'Planos', cab: ['Caminhão', 'Manutenção', 'A cada km', 'A cada dias', 'Última data', 'Último km'],
    linha: function (r) { return [r.placa, r.nome, r.intervaloKm, r.intervaloDias, r.ultimaData, r.ultimaKm]; } },
  servico: { nome: 'Servicos', cab: ['Placa', 'Data', 'Serviço', 'Km', 'Custo R$', 'Oficina', 'Obs'],
    linha: function (r) { return [r.placa, r.data, r.nome, r.km, r.custo, r.oficina, r.obs]; } },
  foto: { nome: 'Fotos', cab: ['Dono', 'Data', 'Legenda', 'Arquivo no Drive'],
    linha: function (r) { return [r.donoId, r.data, r.legenda, r.driveId]; } },
  config: { nome: 'Config', cab: [], linha: function () { return []; } }
};

// O servidor decide quem pode o quê; o site só esconde botões.
// Motorista só INCLUI checklist e foto: não altera, não exclui, não mexe no resto.
const MOTORISTA_INCLUI = ['checklist', 'foto'];

// ============================================================================
// CONFIGURAÇÃO (executar manualmente no editor)
// ============================================================================
/** Só é necessária quando EXIGIR_SENHA = true. */
function configurarSenhas() {
  const SENHA_MOTORISTA = ''; // ← preencha, execute e depois APAGUE
  const SENHA_GESTOR = '';    // ← preencha, execute e depois APAGUE

  if (!SENHA_MOTORISTA || !SENHA_GESTOR) throw new Error('Preencha as duas senhas antes de executar.');
  if (SENHA_MOTORISTA === SENHA_GESTOR) throw new Error('As senhas devem ser diferentes.');
  if (SENHA_MOTORISTA.length < 6 || SENHA_GESTOR.length < 6) throw new Error('Use senhas com pelo menos 6 caracteres.');

  const salt = Utilities.getUuid();
  PropertiesService.getScriptProperties().setProperties({
    SALT: salt,
    HASH_MOTORISTA: hashSenha(SENHA_MOTORISTA, salt),
    HASH_GESTOR: hashSenha(SENHA_GESTOR, salt),
    TOKEN_SECRET: Utilities.getUuid() + Utilities.getUuid() // trocar o segredo encerra as sessões antigas
  });
  pastaFotos(); // já pede a autorização do Drive
  Logger.log('Pronto. Agora APAGUE as senhas do código e salve.');
}

/** Opcional: e-mail diário às 7h com manutenções vencidas e próximas. Precisa do arquivo "regras" no projeto. */
function ativarLembretesPorEmail() {
  const EMAIL = ''; // ← quem recebe (separe vários com vírgula) e execute
  if (!EMAIL) throw new Error('Preencha o e-mail antes de executar.');
  if (typeof Regras === 'undefined') throw new Error('Falta criar o arquivo "regras" com o conteúdo de regras.js.');
  PropertiesService.getScriptProperties().setProperty('EMAIL_LEMBRETES', EMAIL);
  desativarLembretesPorEmail();
  ScriptApp.newTrigger('enviarLembretes').timeBased().everyDays(1).atHour(7).inTimezone(TIMEZONE).create();
}

function desativarLembretesPorEmail() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'enviarLembretes') ScriptApp.deleteTrigger(t);
  });
}

function enviarLembretes() {
  const email = PropertiesService.getScriptProperties().getProperty('EMAIL_LEMBRETES');
  if (!email) return;
  const vivos = function (tipo) {
    return lerAba(tipo).linhas.map(function (l) { return l.reg; }).filter(function (r) { return r && !r.excluido; });
  };
  const cams = vivos('caminhao'), checks = vivos('checklist'), servs = vivos('servico');
  const hoje = Utilities.formatDate(new Date(), TIMEZONE, 'yyyy-MM-dd');
  const br = function (d) { return d.split('-').reverse().join('/'); };
  const linhas = [];
  vivos('plano').forEach(function (p) {
    const cam = cams.filter(function (c) { return c.id === p.caminhaoId; })[0];
    if (!cam) return;
    const s = Regras.situacaoPlano(p, Regras.kmAtual(cam, checks, servs), hoje, servs);
    if (s.status !== 'vencida' && s.status !== 'proxima') return;
    const quando = [];
    if (s.venceEm) quando.push('prazo ' + br(s.venceEm));
    if (s.restaKm !== null) quando.push(s.restaKm <= 0 ? 'passou ' + (-s.restaKm) + ' km' : 'faltam ' + s.restaKm + ' km');
    linhas.push({ s: s, t: (s.status === 'vencida' ? 'VENCIDA  ' : 'PRÓXIMA  ') + Regras.formatarPlaca(cam.placa) + ' - ' + p.nome + ' (' + quando.join(', ') + ')' });
  });
  if (!linhas.length) return;
  linhas.sort(function (a, b) { return Regras.compararSituacao(a.s, b.s); });
  MailApp.sendEmail(email, 'Frota: ' + linhas.length + ' manutenção(ões) pedindo atenção', linhas.map(function (l) { return l.t; }).join('\n'));
}

// ============================================================================
// SENHA E SESSÃO (mesmo esquema do Controle de Pontas)
// ============================================================================
function hashSenha(senha, salt) {
  return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + ':' + senha, Utilities.Charset.UTF_8));
}

function compararSeguro(a, b) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function assinar(texto, segredo) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(texto, segredo));
}

function gerarToken(role) {
  const expira = Date.now() + TOKEN_DIAS[role] * 86400000;
  const payload = Utilities.base64EncodeWebSafe(JSON.stringify({ r: role, e: expira }), Utilities.Charset.UTF_8);
  return { token: payload + '.' + assinar(payload, PropertiesService.getScriptProperties().getProperty('TOKEN_SECRET')), expira: expira };
}

function validarToken(token) {
  if (!token || typeof token !== 'string') return null;
  const partes = token.split('.');
  const segredo = PropertiesService.getScriptProperties().getProperty('TOKEN_SECRET');
  if (partes.length !== 2 || !segredo || !compararSeguro(assinar(partes[0], segredo), partes[1])) return null;
  try {
    const d = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(partes[0])).getDataAsString());
    if (typeof d.e !== 'number' || d.e < Date.now()) return null;
    return d.r === 'motorista' || d.r === 'gestor' ? d.r : null;
  } catch (e) {
    return null;
  }
}

function acaoLogin(params) {
  const role = params.role === 'gestor' ? 'gestor' : params.role === 'motorista' ? 'motorista' : null;
  if (!role) return erro('Perfil inválido.');
  const props = PropertiesService.getScriptProperties();
  const salt = props.getProperty('SALT');
  const esperado = props.getProperty(role === 'gestor' ? 'HASH_GESTOR' : 'HASH_MOTORISTA');
  if (!salt || !esperado) return erro('Senhas ainda não configuradas. Execute configurarSenhas() no Apps Script.', 'CONFIG');

  const cache = CacheService.getScriptCache();
  const chave = 'falhas_login_' + role;
  const falhas = parseInt(cache.get(chave), 10) || 0;
  if (falhas >= MAX_FALHAS_LOGIN) return erro('Muitas tentativas incorretas. Aguarde 10 minutos.', 'BLOQUEADO');
  if (!compararSeguro(hashSenha(String(params.senha || ''), salt), esperado)) {
    cache.put(chave, String(falhas + 1), 600);
    Utilities.sleep(700);
    return erro('Senha incorreta.', 'SENHA');
  }
  cache.remove(chave);
  const t = gerarToken(role);
  return resposta({ sucesso: true, token: t.token, expira: t.expira, role: role });
}

// ============================================================================
// PLANILHA
// ============================================================================
function getSheet(tipo) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const def = ABAS[tipo];
  let sh = ss.getSheetByName(def.nome);
  if (!sh) {
    sh = ss.insertSheet(def.nome);
    const cab = ['ID', 'Rev', 'Excluído', 'Dados'].concat(def.cab);
    sh.getRange(1, 1, 1, cab.length).setValues([cab]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

function lerAba(tipo) {
  const sh = getSheet(tipo);
  const n = sh.getLastRow() - 1;
  const vals = n > 0 ? sh.getRange(2, 1, n, 4).getValues() : [];
  const porId = {};
  const linhas = [];
  vals.forEach(function (v, i) {
    let reg = null;
    try { reg = JSON.parse(v[3]); } catch (e) { return; } // linha mexida à mão: ignora
    const l = { linha: i + 2, rev: Number(v[1]) || 0, reg: reg };
    linhas.push(l);
    porId[reg.id] = l;
  });
  return { sh: sh, linhas: linhas, porId: porId };
}

/** Texto que começa com = + - @ viraria fórmula na planilha. */
function celula(v) {
  if (v === undefined || v === null) return '';
  if (typeof v === 'number') return v;
  const s = String(v);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function gravar(aba, reg, rev) {
  const def = ABAS[reg.tipo];
  const ant = aba.porId[reg.id];
  const linha = ant ? ant.linha : Math.max(aba.sh.getLastRow(), 1) + 1;
  const vals = [reg.id, rev, reg.excluido ? 'sim' : '', JSON.stringify(reg)].concat(def.linha(reg).map(celula));
  aba.sh.getRange(linha, 1, 1, vals.length).setValues([vals]);
  const l = { linha: linha, rev: rev, reg: reg };
  if (ant) { ant.rev = rev; ant.reg = reg; } else { aba.linhas.push(l); aba.porId[reg.id] = l; }
}

/** Devolve '' se o registro pode ser gravado, 'REPETIDO' se já está lá, ou { codigo, motivo }. */
function avaliar(aba, reg, role) {
  const ant = aba.porId[reg.id];
  if (ant && ant.reg.atualizadoEm === reg.atualizadoEm) return 'REPETIDO'; // reenvio após queda de rede
  if (role === 'motorista' && (MOTORISTA_INCLUI.indexOf(reg.tipo) === -1 || ant || reg.excluido)) {
    return { codigo: 'PERMISSAO', motivo: 'O perfil Motorista não pode fazer esta alteração. Entre como Gestor para enviar.' };
  }
  if (ant && ant.reg.atualizadoEm > reg.atualizadoEm) return { codigo: 'ANTIGO', motivo: 'Outra pessoa alterou depois.' };
  return '';
}

function registroValido(r) {
  return r && ABAS.hasOwnProperty(r.tipo) && /^[a-z]{3}-[A-Za-z0-9-]{3,60}$/.test(String(r.id)) &&
    typeof r.atualizadoEm === 'number' && JSON.stringify(r).length <= MAX_JSON;
}

function proximaRev() {
  const props = PropertiesService.getScriptProperties();
  const rev = (parseInt(props.getProperty('REV'), 10) || 0) + 1;
  props.setProperty('REV', String(rev));
  return rev;
}

function pastaFotos() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('PASTA_FOTOS');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { /* pasta apagada: cria outra */ } }
  const pasta = DriveApp.createFolder(PASTA_FOTOS);
  props.setProperty('PASTA_FOTOS', pasta.getId());
  return pasta;
}

// ============================================================================
// ENTRADAS HTTP
// ============================================================================
function resposta(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
function erro(mensagem, codigo) {
  return resposta({ sucesso: false, mensagem: mensagem, codigo: codigo || 'ERRO' });
}

function doGet() {
  return resposta({ sucesso: true, mensagem: 'API Frota v1 ativa. Use POST.' });
}

function doPost(e) {
  let params;
  try { params = JSON.parse(e.postData.contents); } catch (err) { return erro('Requisição inválida.'); }
  try {
    if (params.action === 'login') return acaoLogin(params);
    const role = EXIGIR_SENHA ? validarToken(params.token) : 'gestor';
    if (!role) return erro('Sessão expirada. Entre novamente.', 'AUTH');
    if (params.action === 'foto') return acaoFoto(params);
    if (params.action !== 'sync' && params.action !== 'enviarFoto') return erro('Ação desconhecida: ' + params.action);

    const lock = LockService.getScriptLock();
    if (!lock.tryLock(25000)) return erro('Servidor ocupado. Tente de novo em instantes.', 'OCUPADO');
    try {
      return params.action === 'sync' ? acaoSync(params, role) : acaoEnviarFoto(params, role);
    } finally {
      SpreadsheetApp.flush();
      lock.releaseLock();
    }
  } catch (err) {
    return erro('Erro no servidor: ' + err.message);
  }
}

/** Grava o que o aparelho mandou e devolve tudo o que mudou desde a última vez dele. */
function acaoSync(params, role) {
  const abas = {};
  Object.keys(ABAS).forEach(function (t) { abas[t] = lerAba(t); });
  const recebidos = Array.isArray(params.registros) ? params.registros.slice(0, 100) : [];
  const gravados = [], rejeitados = [], enviados = {};

  recebidos.forEach(function (r) {
    if (!registroValido(r)) { rejeitados.push({ id: r && r.id, codigo: 'INVALIDO', motivo: 'Registro inválido ou grande demais.' }); return; }
    const aba = abas[r.tipo];
    const ant = aba.porId[r.id];
    const a = avaliar(aba, r, role);
    if (a && a !== 'REPETIDO') { rejeitados.push({ id: r.id, codigo: a.codigo, motivo: a.motivo, atual: ant ? ant.reg : null }); return; }
    if (!a) {
      if (r.tipo === 'foto') {
        r.driveId = ant ? ant.reg.driveId : ''; // o arquivo é definido só pelo servidor
        if (r.excluido && r.driveId) { try { DriveApp.getFileById(r.driveId).setTrashed(true); } catch (e) { /* já apagada */ } }
      }
      gravar(aba, r, proximaRev());
    }
    gravados.push(r.id);
    enviados[r.id] = true;
  });

  const desde = Number(params.desde) || 0;
  const novos = [];
  Object.keys(abas).forEach(function (t) {
    abas[t].linhas.forEach(function (l) { if (l.rev > desde && !enviados[l.reg.id]) novos.push(l.reg); });
  });
  const rev = parseInt(PropertiesService.getScriptProperties().getProperty('REV'), 10) || 0;
  return resposta({ sucesso: true, gravados: gravados, rejeitados: rejeitados, novos: novos, rev: rev });
}

function acaoEnviarFoto(params, role) {
  const r = params.registro;
  if (!registroValido(r) || r.tipo !== 'foto') return erro('Foto inválida.');
  if (typeof params.dados !== 'string' || !params.dados || params.dados.length > MAX_FOTO_B64) return erro('Foto grande demais.');
  const aba = lerAba('foto');
  const a = avaliar(aba, r, role);
  if (a === 'REPETIDO') return resposta({ sucesso: true });
  if (a) return erro(a.motivo, a.codigo);
  const blob = Utilities.newBlob(Utilities.base64Decode(params.dados), 'image/jpeg', r.id + '.jpg');
  r.driveId = pastaFotos().createFile(blob).getId();
  gravar(aba, r, proximaRev());
  return resposta({ sucesso: true });
}

function acaoFoto(params) {
  const l = lerAba('foto').porId[String(params.id)];
  if (!l || l.reg.excluido || !l.reg.driveId) return erro('Foto não encontrada.');
  return resposta({ sucesso: true, dados: Utilities.base64Encode(DriveApp.getFileById(l.reg.driveId).getBlob().getBytes()) });
}
