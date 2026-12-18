// Rodar: node --test "testes/*.test.js"
const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("../regras.js");

test("placa: antiga e Mercosul, com ou sem traço", () => {
  assert.ok(R.placaValida("abc-1234"));
  assert.ok(R.placaValida("ABC1D23"));
  assert.ok(!R.placaValida("AB12345"));
  assert.equal(R.formatarPlaca("abc1234"), "ABC-1234");
  assert.equal(R.formatarPlaca("abc1d23"), "ABC1D23");
});

test("lerPlacas separa válidas, repetidas e inválidas", () => {
  const r = R.lerPlacas("ABC-1234, xyz1a23\nABC 1234; DEF5678 GHI9J01\n123");
  assert.deepEqual(r.validas, ["ABC1234", "XYZ1A23", "DEF5678", "GHI9J01"]);
  assert.deepEqual(r.invalidas, ["123"]);
});

const cam = { id: "c1", km: 1000, kmEm: "2026-01-01" };
const ck = (data, km, itens = []) => ({ id: "k" + data, caminhaoId: "c1", data, km, itens });

test("km atual é a leitura mais recente, mesmo menor que uma digitada errado", () => {
  assert.equal(R.kmAtual(cam, [ck("2026-01-05T08:00", 99999), ck("2026-01-06T08:00", 1500)], []), 1500);
  assert.equal(R.kmAtual({ id: "x" }, [], []), null);
});

test("km rodado usa a última leitura antes do período como base", () => {
  const l = [ck("2026-01-20T08:00", 2000), ck("2026-02-10T08:00", 2600), ck("2026-03-10T08:00", 4000)];
  assert.equal(R.kmRodado(cam, l, [], "2026-02-01", "2026-02-28"), 600);
  assert.equal(R.kmRodado(cam, l, [], "2026-04-01", "2026-04-30"), 0);
});

test("manutenção vence pelo que chegar primeiro", () => {
  const p = { id: "p", intervaloKm: 20000, intervaloDias: 180, ultimaKm: 10000, ultimaData: "2026-01-01" };
  assert.equal(R.situacaoPlano(p, 15000, "2026-02-01", []).status, "em-dia");
  assert.equal(R.situacaoPlano(p, 29200, "2026-02-01", []).status, "proxima");
  assert.equal(R.situacaoPlano(p, 30000, "2026-02-01", []).status, "vencida");
  assert.equal(R.situacaoPlano(p, 15000, "2026-06-15", []).status, "proxima");
  assert.equal(R.situacaoPlano(p, 15000, "2026-06-30", []).status, "proxima"); // vence hoje
  assert.equal(R.situacaoPlano(p, 15000, "2026-07-01", []).status, "vencida");
});

test("intervalo curto avisa só nos 20% finais; sem histórico não inventa situação", () => {
  const p = { id: "p", intervaloKm: 0, intervaloDias: 30, ultimaData: "2026-01-01" };
  assert.equal(R.situacaoPlano(p, null, "2026-01-10", []).status, "em-dia");
  assert.equal(R.situacaoPlano(p, null, "2026-01-26", []).status, "proxima");
  assert.equal(R.situacaoPlano({ id: "q", intervaloKm: 5000, intervaloDias: 30 }, 9000, "2026-01-01", []).status, "sem-registro");
});

test("serviço registrado renova o plano; serviço antigo não faz voltar", () => {
  const p = { id: "p", intervaloKm: 5000, intervaloDias: 0, ultimaKm: 10000, ultimaData: "2026-03-01" };
  assert.equal(R.situacaoPlano(p, 15500, "2026-04-01", [{ planoId: "p", data: "2026-04-01", km: 15500 }]).restaKm, 5000);
  assert.equal(R.situacaoPlano(p, 12000, "2026-04-01", [{ planoId: "p", data: "2026-01-01", km: 5000 }]).restaKm, 3000);
});

test("resultado: crítico bloqueia, comum é ressalva", () => {
  assert.equal(R.resultado([{ s: "ok" }, { s: "na" }]), "liberado");
  assert.equal(R.resultado([{ s: "nc" }]), "ressalva");
  assert.equal(R.resultado([{ s: "nc", critico: true }]), "bloqueado");
});

test("pendência abre no NC, mantém a data de origem e fecha com OK ou resolução", () => {
  const nc = { n: "Buzina", s: "nc" }, ok = { n: "Buzina", s: "ok" }, na = { n: "Buzina", s: "na" };
  let p = R.pendencias([ck("2026-01-02T08:00", 1, [nc]), ck("2026-01-03T08:00", 1, [nc]), ck("2026-01-04T08:00", 1, [na])]);
  assert.equal(p.length, 1);
  assert.equal(p[0].desde, "2026-01-02T08:00");
  assert.equal(p[0].checklistId, "k2026-01-03T08:00");
  assert.equal(R.pendencias([ck("2026-01-02T08:00", 1, [nc]), ck("2026-01-03T08:00", 1, [ok])]).length, 0);
  assert.equal(R.pendencias([ck("2026-01-02T08:00", 1, [{ ...nc, resolvido: { em: "x" } }])]).length, 0);
});

test("modelo vai e volta pelo texto sem perder nada", () => {
  assert.deepEqual(R.textoParaModelo(R.modeloParaTexto(R.MODELO_PADRAO)), R.MODELO_PADRAO);
  const nomes = R.MODELO_PADRAO.flatMap((g) => g.itens.map((i) => i.n));
  assert.equal(new Set(nomes).size, nomes.length);
});

test("por mês inclui meses zerados e vira o ano", () => {
  assert.deepEqual(R.porMes([{ data: "2026-12-05T10:00" }, { data: "2027-02-01" }], "2026-11-15", "2027-02-10", () => 1).map((x) => x.valor), [0, 1, 0, 1]);
});
