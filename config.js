/**
 * Configuração da Frota — Grande Aço. É o único arquivo que precisa ser editado.
 */
window.FROTA_CONFIG = {
  // Cole aqui a URL /exec do Apps Script (veja INSTALACAO.md).
  // Vazio = modo local: funciona normalmente, mas os dados ficam só neste aparelho.
  API_URL: "",

  // false = abre direto, sem senha, e todos podem fazer tudo.
  // Para pedir senha, use true aqui E no Code.gs (veja INSTALACAO.md).
  EXIGIR_SENHA: false,

  // Placas que já aparecem cadastradas quando o app abre. Ex.: ["ABC1D23", "XYZ4567"]
  PLACAS_INICIAIS: ["RBV3C72", "RMS6A75", "OOM8985", "OOM7D32", "NRZ1B43"]
};
