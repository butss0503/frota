# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Motorista** (pátio, no celular): faz o checklist antes de sair, aponta defeito com foto.
- **Gestor da frota** (PC e celular): cadastra caminhões, acompanha manutenção, resolve defeitos, imprime folhas.

## Product Purpose

Garantir que nenhum caminhão da Grande Aço saia com defeito crítico ou manutenção vencida. Checklist por placa, fotos, lembretes por km e por tempo, gráficos e folha A4 para quem faz no papel.

## Capabilities and Constraints

- Site estático sem build (index.html, styles.css, config.js, regras.js, dados.js, app.js), instalável como app (sw.js).
- Grava primeiro no aparelho (IndexedDB) e depois envia ao Apps Script (Code.gs): funciona sem internet.
- Em conflito vale a alteração mais nova. Sem senha, por decisão do usuário (2026-12-18); o login com perfis existe e fica desligado em EXIGIR_SENHA.
- Sem API_URL em config.js, roda em modo local, sem login.

## Product Principles

1. Responder o checklist com o polegar, no sol, sem internet.
2. Nunca inventar situação: sem data ou km do último serviço, o lembrete diz "Sem registro".
3. Item crítico com defeito = "Não sair".
4. O km que vale é o da leitura mais recente, não o maior.
