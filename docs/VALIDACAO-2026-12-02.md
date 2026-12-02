# Correção e validação — 02/12/2026

Base: `8a13de47fb92d6d21bb3f1981d61d417f4a8e133` (extra1357/pdflivre2).
Branch: `fix/pdf-editor-consistency`.

## Alterações

1. Substituído o modelo de desenhos em pixels de tela por anotações por página em coordenadas PDF. Texto, imagem, assinatura, desenho e formas participam do mesmo estado e do histórico.
2. Exportação feita com pdf-lib sobre os bytes do documento original. A exportação não transforma as páginas em JPEG; dimensões, rotação original e texto pesquisável são preservados nos casos testados.
3. Prévia renderiza o próprio PDF preparado para download, inclusive as últimas alterações da página atual.
4. Zoom e navegação redesenham as anotações; renderizações anteriores são canceladas quando necessário. A borracha remove anotações do modelo e permite desfazer.
5. Abrir outro arquivo ou reiniciar o editor limpa estado, caches e histórico; alterações não baixadas exigem confirmação de descarte.
6. Interação baseada em Pointer Events para mouse e toque. Textos aceitam múltiplas linhas; imagens e assinaturas podem ser movidas/redimensionadas.
7. Mesclagem usa nomes de arquivo como texto e oferece setas para ordenar arquivos.
8. PDF.js 3.11.174 substituído por 6.5.438, com worker e recursos locais da mesma versão e `isEvalSupported: false`. jsPDF removido. Dependências de execução foram incluídas em `vendor/`, com licenças e hashes.
9. Removido o script inválido do logotipo. Logo virou recurso local; HTML, CSS, eventos e núcleo PDF estão separados.
10. Removidos anúncios com identificadores fictícios, avaliações/depoimentos sem origem demonstrada, comparação genérica de concorrentes e promessas de conversão/compressão não implementadas.
11. Canonical usa o endereço funcional da Vercel. Adicionados robots.txt e sitemap.xml consistentes. Configuração do caminho no domínio STR e Analytics depende de acesso/configuração externa e não foi executada.
12. Layout móvel corrigido para não deslocar a área visível para os lados. Fontes remotas removidas; o fluxo testado não solicitou recursos de terceiros.

## Verificação

- `npm test`: **7 testes aprovados** de exportação, dimensões, rotação, histórico, remoção, movimento, texto latino/multilinha, mesclagem real e entrada inválida.
- `npm run test:browser`: **12 verificações aprovadas** no Chromium 158, desktop 1440×1100 e emulação móvel 390×844 com toque. Execução utilizou `BROWSER_EXECUTABLE=/tmp/chromium` por indisponibilidade do download padrão do Playwright neste ambiente.
- Fluxo real de PDF.js: abrir dois PDFs, adicionar texto em duas páginas, navegar, inserir imagem e assinatura, zoom, girar, desfazer, prévia, baixar, trocar documento, apagar/restaurar e mesclar quatro páginas.
- Sem exceções de JavaScript nos testes de navegador; sem requisições a terceiros no fluxo de teste. Nomes com HTML não criaram elementos.
- Inspeção adicional com PyMuPDF: exportação com 400×600 e 600×400 pontos preservados; texto original e adicionado extraível; imagens na primeira página; assinatura presente; quatro páginas no PDF mesclado; texto adicionado por toque no arquivo móvel.
- Capturas desktop/móvel inspecionadas; o deslocamento móvel foi reproduzido e corrigido.
- `node --check` para os módulos e `git diff --check` aprovados.

Resultado estruturado: `docs/evidence/browser-results.json`.

## Limites conhecidos

Não é editor dos caracteres originais, conversor para Word, compressor dedicado ou assinador criptográfico. O desenho de uma assinatura não certifica identidade. Modificar documento assinado pode invalidar a certificação anterior. Texto novo suporta caracteres latinos via Helvetica; emojis e outros alfabetos são rejeitados antes de inserir. PDFs protegidos por senha não são aceitos. Limite: 50 MB por arquivo e 100 MB no total da mesclagem; desempenho em documentos grandes não foi homologado.

Validação móvel é emulação Chromium com toque. Safari/iPhone e aparelhos físicos não foram testados. Nenhum teste garante compatibilidade com todos os PDFs existentes. Analytics, anúncios e domínio STR não receberam credenciais/configuração.

## Publicação e reversão

Nenhum deploy foi executado. Alterações ficam em branch de correção para revisão posterior. A branch principal e a publicação existente não foram modificadas por comandos desta entrega. Integrações da hospedagem podem gerar Preview quando houver push de branch, conforme configuração externa.

Para reverter após eventual merge, reverta o commit desta entrega e publique novamente pelo procedimento da hospedagem. Não apague documentos de usuários: o editor não os armazena no servidor.
