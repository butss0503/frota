# Frota: como colocar no ar

O app já funciona abrindo o `index.html`, mas assim os dados ficam só naquele aparelho.
Para celular e PC verem a mesma coisa, faça os passos 1 e 2, uma vez só.

## 1. Planilha (onde os dados ficam)

1. Crie uma planilha vazia no Google Sheets com o nome **Frota** e deixe-a privada.
2. Nela, abra **Extensões > Apps Script**, apague o que houver e cole todo o conteúdo de `Code.gs`.
3. **Implantar > Nova implantação > App da Web**. Executar como: **Eu**. Quem pode acessar: **Qualquer pessoa**. Autorize quando o Google pedir e copie a URL que termina em `/exec`.
4. Cole a URL em `config.js`, entre as aspas de `API_URL`.

As abas e a pasta de fotos no Drive são criadas sozinhas. Se mudar o `Code.gs` depois, use
**Gerenciar implantações > lápis > Nova versão**, para a URL continuar a mesma.

## 2. Site (para abrir no celular)

Publique a pasta no GitHub Pages, como os outros projetos. Sem um endereço `https://` o celular não instala o app.
Ao publicar uma mudança, aumente o número em `CACHE` no `sw.js`.

## 3. Instalar como app

- **Android:** abra o endereço no Chrome e toque em **Instalar** no topo.
- **iPhone:** abra no Safari, toque em Compartilhar e em **Adicionar à Tela de Início**.
- **PC:** no Chrome ou Edge, clique em **Instalar** no topo.

## 4. Lembretes por e-mail (opcional)

O app só avisa quando é aberto. Para receber um e-mail às 7h nos dias em que houver manutenção vencida ou próxima:

1. No Apps Script, crie um arquivo de script chamado `regras` e cole o conteúdo de `regras.js`.
2. Em `ativarLembretesPorEmail`, escreva o e-mail e execute a função.

## Senha (desligada)

O app abre direto, sem login, e todos podem fazer tudo. Quem tiver o endereço também pode ver, alterar e excluir.
Exclusão errada: a linha continua na planilha, e a foto fica 30 dias na lixeira do Drive.

Para passar a pedir senha, com os perfis Motorista e Gestor:

1. Troque `EXIGIR_SENHA` para `true` em `config.js` e no `Code.gs`.
2. No Apps Script, escreva as duas senhas em `configurarSenhas`, execute e **apague as senhas do código**.
3. Publique uma nova versão da implantação.

Com senha, o Motorista só faz checklist e adiciona fotos; o resto é do Gestor.

## Testes

`node --test "testes/*.test.js"`
