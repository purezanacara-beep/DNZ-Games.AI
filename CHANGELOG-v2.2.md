# DNZ Games.AI V2.2 — Suporte híbrido 2D + 3D (Three.js)

## Diagnóstico (causa do problema)
- `worker.js`: o system prompt proibia bibliotecas/CDN ("Sem bibliotecas, CDN...") e obrigava Canvas 2D → a IA recusava jogos 3D.
- `dnz-fs.js`: a prévia só aceitava módulos sem `import` local (srcdoc não resolve caminhos relativos) e não avisava quando uma biblioteca da CDN falhava.
- `index.html`: a prévia (iframe `sandbox="allow-scripts"` via srcdoc) JÁ permite WebGL e scripts de CDN; nenhuma mudança estrutural necessária.

## Mudanças
- worker.js: prompt híbrido 2D/3D, detecção automática do tipo (`detectGameKind`), regras 3D (Three.js r128 via cdnjs, sem OrbitControls/GLTF/texturas, sombras, luz, resize, toque, joystick). `/api/health` agora inclui `version: "2.2"` e `modes`. Groq, CORS, limites de token e tratamento de truncamento: iguais.
- dnz-fs.js: `import` entre arquivos locais em `<script type="module">` (via blob), extensão `.mjs`, aviso "Falha ao carregar script: URL (verifique a internet/CDN)", ajustes de toque no celular. Projetos 2D antigos: comportamento idêntico.
- index.html: botões "🧊 Cena 3D de teste" e "🎮 Mini-jogo 3D" (aplicam com checkpoint e pedem confirmação antes de substituir arquivos); aviso da prévia atualizado.
- wrangler.toml: sem alterações. Chave GROQ_API_KEY: intocada.

## Testes
REAIS (Chromium headless): prévia em iframe sandbox com módulos locais (resultado 15 = correto), módulo simples, script clássico 2D com defer, falha de CDN com mensagem clara, WebGL ativo dentro do iframe sandbox.
SIMULADOS (sem internet no ambiente → Three.js trocado por stub que só aceita classes existentes na r128): cena de teste e mini-jogo rodam o loop sem erros; plataforma real: botões, arquivos, checkpoint e prévia.
NÃO TESTADO: renderização gráfica com o Three.js verdadeiro. Precisa ser confirmado no celular.
