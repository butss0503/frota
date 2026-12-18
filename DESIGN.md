# Design System: Frota — Grande Aço

Herda o sistema do Controle de Pontas (`../PONTAS/DESIGN.md`): casca grafite com filete azul GA, chão de aço frio, painéis brancos, Archivo expandida e JetBrains Mono. Aqui só está o que muda.

- **Assinatura: a placa.** Todo caminhão é mostrado pela placa desenhada (`.placa`): faixa azul "BRASIL" na Mercosul, faixa cinza na antiga. Versão `.p` em tabelas.
- **Situação:** verde `--ok` (OK, em dia, liberado), âmbar `--aviso` (próxima, ressalva), vermelho `--perigo` (vencida, defeito, não sair). Sempre com texto, nunca só a cor.
- **Régua do intervalo** (`.regua`): quanto do intervalo já foi usado, com marcas a cada 25%.
- **Celular (até 735px):** as abas descem para uma barra fixa embaixo e os modais sobem da borda inferior. OK, Defeito e N/A têm 48px de altura.
- **Gráficos:** uma série por gráfico, sempre azul GA, com o valor escrito na barra. Feitos em HTML, sem biblioteca, para abrir sem internet.
- **Folha A4** (`.folha`): P&B, a mesma peça na prévia e na impressora.
