# DNZ Games.AI — atualização corretiva do Builder + tela cheia

## Causa do problema do Snake
`DNZFS.buildPreviewHtml` incorporava `<script src="main.js" defer>` (ou scripts no <head>) como script
inline SEM preservar `defer`. O código rodava antes do <canvas> existir e quebrava
(`getContext` de null): sobravam só os botões do HTML. Além disso o Worker limitava a resposta a 3000 tokens
(o raciocínio do modelo também consome), cortando o bloco json-ops de jogos completos.

## Mudanças
- dnz-fs.js: prévia respeita defer/module/head; doctype correto; viewport; teclas de jogo sem rolar a página;
  parser json-ops tolerante (quebras de linha cruas, vírgulas finais, aliases de ação, caminhos com "/");
  novo `diagnoseOps` (detecta resposta truncada/ inválida); mensagens de erro de EDIT_FILE mais claras.
- worker.js: max_tokens 6000 (variável MAX_TOKENS), flag `truncated`, contexto de arquivos 16000 chars,
  prompt com regras de jogo completo (canvas, loop, teclado+toque, responsivo, enxuto, JSON válido).
- index.html: botão "Tela cheia" (API nativa + alternativa por CSS), botão ✕ discreto, Esc sai;
  "Aplicar e jogar"; barra de erros de execução com "Pedir correção à IA"; avisos de truncamento;
  correção do layout mobile (página ficava com 706px de largura em tela de 390px).
- Sem alterações em: chave secreta, projetos, checkpoints, localStorage, formato dos projetos.
