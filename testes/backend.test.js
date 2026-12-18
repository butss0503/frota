// Roda o Code.gs com serviços do Google simulados. Rodar: node --test "testes/*.test.js"
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm"), crypto = require("node:crypto");

function servidor(comSenha = true) {
  const abas = {}, props = {}, cache = {}, drive = {}, emails = [];
  const folha = () => {
    const m = [];
    return { m, getLastRow: () => m.length, setFrozenRows() {},
      getRange: (l, c, nl, nc) => ({
        getValues: () => Array.from({ length: nl }, (_, i) => Array.from({ length: nc }, (_, j) => (m[l - 1 + i] || [])[c - 1 + j] ?? "")),
        setValues(v) { v.forEach((r, i) => { m[l - 1 + i] = m[l - 1 + i] || []; r.forEach((x, j) => { m[l - 1 + i][c - 1 + j] = x; }); }); return this; },
        setFontWeight() { return this; }
      }) };
  };
  const P = { getProperty: (k) => props[k] ?? null, setProperty: (k, v) => { props[k] = v; }, setProperties: (o) => Object.assign(props, o) };
  const arquivo = (id) => ({ getId: () => id, getBlob: () => ({ getBytes: () => drive[id] }), setTrashed() { delete drive[id]; } });
  const ctx = vm.createContext({ console, Logger: { log() {} },
    SpreadsheetApp: { flush() {}, getActiveSpreadsheet: () => ({ getSheetByName: (n) => abas[n] || null, insertSheet: (n) => (abas[n] = folha()) }) },
    PropertiesService: { getScriptProperties: () => P },
    CacheService: { getScriptCache: () => ({ get: (k) => cache[k] ?? null, put: (k, v) => { cache[k] = v; }, remove: (k) => delete cache[k] }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    ContentService: { MimeType: {}, createTextOutput: (t) => ({ setMimeType: () => JSON.parse(t) }) },
    DriveApp: { createFolder: () => ({ getId: () => "pasta" }),
      getFolderById: () => ({ createFile: (b) => { const id = "arq" + Object.keys(drive).length; drive[id] = b.bytes; return arquivo(id); } }), getFileById: arquivo },
    MailApp: { sendEmail: (...a) => emails.push(a) },
    Utilities: { DigestAlgorithm: {}, Charset: {}, sleep() {}, getUuid: () => crypto.randomUUID(),
      formatDate: () => "2026-12-18",
      computeDigest: (_, t) => crypto.createHash("sha256").update(t).digest(),
      computeHmacSha256Signature: (t, s) => crypto.createHmac("sha256", s).update(t).digest(),
      base64Encode: (b) => Buffer.from(b).toString("base64"), base64EncodeWebSafe: (b) => Buffer.from(b).toString("base64url"),
      base64Decode: (s) => Buffer.from(s, "base64"), base64DecodeWebSafe: (s) => Buffer.from(s, "base64url"),
      newBlob: (b) => ({ bytes: b, getDataAsString: () => b.toString() }) }
  });
  const ler = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
  vm.runInContext(ler("regras.js"), ctx);
  vm.runInContext(ler("Code.gs").replace("EXIGIR_SENHA = false", "EXIGIR_SENHA = " + comSenha).replace("SENHA_MOTORISTA = ''", "SENHA_MOTORISTA = 'moto123'").replace("SENHA_GESTOR = ''", "SENHA_GESTOR = 'gestor123'"), ctx);
  ctx.configurarSenhas();
  const post = (o) => ctx.doPost({ postData: { contents: JSON.stringify(o) } });
  const token = (role, senha) => post({ action: "login", role, senha }).token;
  return { ctx, post, abas, drive, emails, props, moto: token("motorista", "moto123"), gestor: token("gestor", "gestor123") };
}
const cam = (extra = {}) => ({ id: "cam-ABC1D23", tipo: "caminhao", atualizadoEm: 100, placa: "ABC1D23", ...extra });
const chk = (extra = {}) => ({ id: "chk-001", tipo: "checklist", atualizadoEm: 100, caminhaoId: "cam-ABC1D23", data: "2026-12-18T08:00", km: 1000, itens: [], ...extra });

test("sem token ou com token adulterado não entra", () => {
  const s = servidor();
  assert.equal(s.post({ action: "sync" }).codigo, "AUTH");
  assert.equal(s.post({ action: "sync", token: s.moto.slice(0, -2) + "xx" }).codigo, "AUTH");
  const forjado = Buffer.from(JSON.stringify({ r: "gestor", e: Date.now() + 1e9 })).toString("base64url") + "." + s.moto.split(".")[1];
  assert.equal(s.post({ action: "sync", token: forjado }).codigo, "AUTH");
  assert.equal(s.post({ action: "login", role: "gestor", senha: "moto123" }).codigo, "SENHA");
});

test("sem senha (configuração atual) qualquer aparelho lê, grava e exclui", () => {
  assert.match(fs.readFileSync(path.join(__dirname, "..", "Code.gs"), "utf8"), /const EXIGIR_SENHA = false;/);
  const s = servidor(false);
  assert.equal(s.post({ action: "sync", registros: [cam()] }).gravados.length, 1);
  assert.equal(s.post({ action: "sync", desde: 0 }).novos.length, 1);
  assert.equal(s.post({ action: "sync", registros: [cam({ atualizadoEm: 200, excluido: true })] }).gravados.length, 1);
});

test("o que um aparelho grava o outro recebe, uma vez só", () => {
  const s = servidor();
  const a = s.post({ action: "sync", token: s.gestor, desde: 0, registros: [cam()] });
  assert.deepEqual(a.gravados, ["cam-ABC1D23"]);
  const b = s.post({ action: "sync", token: s.moto, desde: 0, registros: [] });
  assert.equal(b.novos[0].placa, "ABC1D23");
  assert.equal(s.post({ action: "sync", token: s.moto, desde: b.rev, registros: [] }).novos.length, 0);
});

test("motorista inclui checklist, mas não altera, exclui nem mexe em caminhão", () => {
  const s = servidor();
  const sync = (token, r) => s.post({ action: "sync", token, desde: 0, registros: [r] });
  assert.equal(sync(s.moto, chk()).gravados.length, 1);
  assert.equal(sync(s.moto, chk()).gravados.length, 1, "reenvio idêntico é aceito");
  assert.equal(s.abas.Checklists.m.length, 2, "sem linha duplicada");
  assert.equal(sync(s.moto, chk({ atualizadoEm: 200, km: 5 })).rejeitados[0].codigo, "PERMISSAO");
  assert.equal(sync(s.moto, chk({ atualizadoEm: 200, excluido: true })).rejeitados[0].atual.km, 1000);
  assert.equal(sync(s.moto, cam()).rejeitados[0].codigo, "PERMISSAO");
  assert.equal(sync(s.gestor, chk({ atualizadoEm: 200, excluido: true })).gravados.length, 1);
});

test("em conflito vale a alteração mais nova", () => {
  const s = servidor();
  s.post({ action: "sync", token: s.gestor, registros: [cam({ atualizadoEm: 300, apelido: "novo" })] });
  const r = s.post({ action: "sync", token: s.gestor, registros: [cam({ atualizadoEm: 200, apelido: "velho" })] });
  assert.equal(r.rejeitados[0].atual.apelido, "novo");
});

test("id inválido e fórmula na planilha", () => {
  const s = servidor();
  assert.equal(s.post({ action: "sync", token: s.gestor, registros: [cam({ id: '"><img>' })] }).rejeitados[0].codigo, "INVALIDO");
  assert.equal(s.post({ action: "sync", token: s.gestor, registros: [{ ...cam(), tipo: "constructor" }] }).rejeitados[0].codigo, "INVALIDO");
  s.post({ action: "sync", token: s.gestor, registros: [cam({ obs: "=HYPERLINK(1)" })] });
  assert.equal(s.abas.Caminhoes.m[1][9], "'=HYPERLINK(1)");
});

test("foto: envia, lê de volta e vai para a lixeira ao excluir", () => {
  const s = servidor();
  const f = { id: "fot-001", tipo: "foto", atualizadoEm: 1, donoId: "chk-001" };
  const dados = Buffer.from("jpeg").toString("base64");
  assert.ok(s.post({ action: "enviarFoto", token: s.moto, registro: f, dados }).sucesso);
  assert.equal(s.post({ action: "foto", token: s.moto, id: "fot-001" }).dados, dados);
  s.post({ action: "sync", token: s.gestor, registros: [{ ...f, atualizadoEm: 2, excluido: true, driveId: "outro" }] });
  assert.equal(Object.keys(s.drive).length, 0);
  assert.ok(!s.post({ action: "foto", token: s.moto, id: "fot-001" }).sucesso);
});

test("e-mail de lembrete lista só o que pede atenção", () => {
  const s = servidor();
  const pl = (id, ultimaData) => ({ id, tipo: "plano", atualizadoEm: 1, caminhaoId: "cam-ABC1D23", nome: id, intervaloDias: 100, intervaloKm: 0, ultimaData });
  s.post({ action: "sync", token: s.gestor, registros: [cam(), pl("pla-velho", "2026-01-01"), pl("pla-novo", "2026-12-10")] });
  s.ctx.enviarLembretes();
  assert.equal(s.emails.length, 0, "sem e-mail configurado não envia");
  s.props.EMAIL_LEMBRETES = "x@x";
  s.ctx.enviarLembretes();
  assert.match(s.emails[0][2], /VENCIDA {2}ABC1D23 - pla-velho \(prazo 11\/04\/2026\)/);
  assert.doesNotMatch(s.emails[0][2], /pla-novo/);
});
