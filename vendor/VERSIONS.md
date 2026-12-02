# Dependências locais de navegador

- Mozilla PDF.js / pdfjs-dist **6.5.438**, distribuído pelo pacote oficial npm `pdfjs-dist`. Código, worker, renderer, CMaps, fontes padrão e WASM copiados do mesmo pacote. Licença Apache-2.0: `LICENSE-pdfjs.txt` e avisos dos diretórios de recursos.
- pdf-lib **1.17.1**, distribuição ESM minificada do pacote oficial npm `pdf-lib`. Licença MIT: `LICENSE-pdf-lib.md`.

PDF.js é iniciado com `isEvalSupported: false`. jsPDF 2.5.1 e a versão antiga PDF.js 3.11.174 foram removidos da aplicação. O editor não depende de scripts de anúncios, fontes remotas ou CDNs.

A versão e seus arquivos devem ser atualizados em conjunto e verificados pelos testes de navegador. `SHA256SUMS` registra o conteúdo desta entrega. Não é uma assinatura do fornecedor.
