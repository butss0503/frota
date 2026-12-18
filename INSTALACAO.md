# Frota: como colocar no ar

O app já funciona abrindo o `index.html`, mas assim os dados ficam só naquele aparelho.
Para celular e PC verem a mesma coisa, faça os passos 1 e 2, uma vez só.

## 1. Planilha (onde os dados ficam)

1. Crie uma planilha vazia no Google Sheets com o nome **Frota** e deixe-a privada.
2. Nela, abra **Extensões > Apps Script**, apague o que houver e cole todo o conteúdo de `Code.gs`.
3. Na função `configurarSenhas`, escreva as duas senhas (Motorista e Gestor, 6 caracteres ou mais), selecione a função no menu e clique em **Executar**. Autorize quando o Google pedir.
4. **Apague as senhas do código** e salve.
5. **Implantar > Nova implantação > App da Web**. Executar como: **Eu**. Quem pode acessar: **Qualquer pessoa**. Copie a URL que termina em `/exec`.
6. Cole a URL em `config.js`, entre as aspas de `API_URL`.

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

## Perfis

| | Motorista | Gestor |
|---|---|---|
| Fazer checklist e adicionar fotos | sim | sim |
| Ver caminhões, manutenção e gráficos, imprimir | sim | sim |
| Cadastrar caminhão, lembrete e serviço | não | sim |
| Resolver defeito, excluir, editar os itens | não | sim |

## Testes

`node --test "testes/*.test.js"`
