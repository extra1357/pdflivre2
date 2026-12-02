# PDFlivre

Editor gratuito de anotações e mesclagem de PDFs da STR Software. Funciona como site estático: os PDFs são processados no navegador, sem envio ao servidor do editor.

## Funcionalidades

- Texto com múltiplas linhas, desenhos, marca-texto, formas, imagens e assinatura desenhada.
- Anotações por página em coordenadas PDF, com histórico independente por documento.
- Mover anotações; redimensionar imagens/assinatura pelo quadrado de seleção; editar texto com duplo clique.
- Zoom e rotação; pré-visualização do mesmo PDF disponibilizado para download.
- Exportação sobre o documento original, preservando suas dimensões e o texto original pesquisável.
- Mesclagem com ordenação dos arquivos por botões, utilizável também por toque.

Não edita os caracteres do texto original nem converte PDF para Word. Assinatura desenhada não é assinatura criptográfica/certificada. Modificar um PDF certificado pode invalidar uma assinatura já existente. PDFs protegidos por senha não são aceitos. Texto novo usa Helvetica com caracteres latinos; outros alfabetos e emojis são rejeitados com mensagem. O limite do editor é 50 MB por PDF e o da mesclagem é 100 MB no total; o desempenho também depende do dispositivo. Navegadores modernos com módulos JavaScript são necessários.

## Executar localmente

```sh
python3 -m http.server 8080
```

Abra http://localhost:8080. Não abra o HTML diretamente com `file://`, pois o editor usa módulos e worker locais.

## Testes

Node.js 22 ou posterior:

```sh
npm ci
npm test
npx playwright install chromium
npm run test:browser
```

O teste de navegador usa PDFs sintéticos sem dados pessoais, verifica o fluxo real e grava resultados em `test-results/` (ignorado pelo Git). Para um Chromium já instalado, defina `BROWSER_EXECUTABLE=/caminho/para/chromium`.

## Estrutura

- `index.html`: interface e conteúdo público.
- `styles.css`: estilos da interface, inclusive celular.
- `app.mjs`: carregamento, eventos, histórico, desenho e integração com os controles.
- `pdf-core.mjs`: modelo por página, histórico, exportação e mesclagem.
- `vendor/`: dependências de navegador fixadas e suas licenças. Nenhuma CDN é necessária em execução.
- `tests/`: regressões de documento e testes de navegador.
- `docs/`: mudanças e evidências da entrega.

## Publicação

Esta entrega é preparada em branch de correção, sem alterar `main` e sem executar comandos de deploy. Revise e faça a publicação posteriormente pelo fluxo escolhido. Uma integração existente da hospedagem pode criar Preview ao receber uma branch; isso é uma configuração externa a este repositório.

A versão atual aponta canonical, robots.txt e sitemap para https://pdflivre2.vercel.app/. Antes de mudar o endereço oficial para `strsoftware.com.br/pdflivre`, configure esse caminho e atualize os três arquivos juntos. Analytics e anúncios não foram configurados: faltam identificadores reais e decisão do proprietário. Avaliações, depoimentos e comparações sem origem comprovada foram removidos.
