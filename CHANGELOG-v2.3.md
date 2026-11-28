# DNZ Games.AI V2.3 — Changelog

## Resumo da Evolução
A versão **V2.3** evolui a **DNZ Games.AI** preservando integralmente a identidade visual, a navegação e todas as funcionalidades da **V2.2**, elevando a inteligência visual/construtiva 2D e 3D, a confiabilidade dos projetos e conversas isoladas, o suporte a imagens reais no chat, os modos de construção em etapas e a arquitetura modular preparada para múltiplas chaves/provedores no backend.

---

## Principais Mudanças por Arquivo

### 1. `index.html` (Estúdio, Navegação Única, Chat Multimodal e Templates Articulados)
- **Consistência Visual e Navegação Única:**
  - Mantida rigorosamente a identidade visual, paleta, tipografia e estrutura da V2.2 sem reformulação desnecessária.
  - Adicionado **um único botão principal de voltar (`← Voltar`)** no cabeçalho superior (`#globalBackBtn`), controlado por pilha de navegação (`navStack`) que retorna à tela anterior sem perder projeto, arquivos, conversa ou progresso.
  - Adicionado botão destacado **`▶ TESTAR JOGO`** que reutiliza a prévia existente (`#frameShell` / `#previewFrame`) em modo ampliado/tela cheia, mantendo dentro dela **um único botão discreto (`✕ Estúdio`)** para retornar ao Estúdio.
  - Removidos nomes técnicos internos (provedores/modelos) da interface destinada ao jogador, substituídos por termos unificados (*IA da DNZ*, *Construindo jogo*, *Analisando projeto*); detalhes técnicos ficam recolhidos em *Diagnóstico interno de conexão*.
- **Isolamento de Projetos, Conversas e Exclusão Segura:**
  - Cada projeto agora possui `chatMessages` e `chatHistory` próprios salvos dentro de seu objeto em `appState.projects`.
  - Corrigida `deleteProject(projectId)` para limpar estados pendentes vinculados ao ID excluído sem afetar arquivos, versões ou conversas dos demais projetos.
  - Adicionado botão **`Limpar conversa`** que limpa somente o chat do projeto ativo, mantendo intactos os arquivos do jogo e as conversas dos outros projetos.
- **Upload e Análise Visual de Imagens no Chat:**
  - Botões dedicados para **Galeria (`🖼️`)** e **Câmera (`📷`)** com pré-visualização antes do envio, botão **Remover**, envio combinado de texto + imagem e compressão automática via `<canvas>` (máx. 960px, JPEG 0.8), sem gravar strings base64 no `localStorage`.
- **Modos de Construção & Etapas:**
  - Seletor real de modos (**Rápido**, **Detalhado** e **Máximo**) integrado ao backend, barra de progresso por etapas com botões **Continuar etapa** e **Cancelar**, limite de tentativas e visualização do planejamento visual (`json-plan`).
- **Modelagem Articulada Real nos Templates 3D e Prévia 2D:**
  - **Template Cena 3D (`DNZ_TPL3D.cena`):** Personagem humanoide articulado (`THREE.Group` com pelve, tronco, cabeça, visor, ombros/braços/mãos, quadris/pernas/pés e espada), animações de caminhada, repouso e ataque (`⚔️`), terreno composto com clareira, lago, árvores multi-copa e ruína arquitetônica.
  - **Template Jogo 3D (`DNZ_TPL3D.jogo`):** Herói humanoide articulado com corrida, repouso e ataque contra **Lobos Sombrios quadrúpedes** (tronco horizontal, pescoço, cabeça, focinho, orelhas, cauda e 4 patas articuladas em galope), coleta de cristais, joystick virtual + botão de ataque tátil.
  - **Prévia 2D (`refreshPreviewFrame`):** Personagens desenhados com cabeça, tronco, braços e pernas animados conforme movimento e direção, fundo com céu em gradiente, camada de montanhas e árvores compostas.

### 2. `dnz-fs.js` (Motor de Arquivos, Extração de Plano Visual e Auditoria Estática)
- Adicionado `extractVisualPlan(text)` para extrair blocos estruturados `json-plan` com plano visual e controle de etapas (`stage`).
- Atualizado `diagnoseOps(text)` para preservar metadados de etapa sem quebrar compatibilidade com `json-ops` da V2.2.
- Adicionado `inspectProjectQuality(files)` para auditoria estática leve (detecção de compatibilidade Three.js r128, iluminação e loop de animação).
- Preservados 100% da aplicação atômica de operações, aprovação de ações destrutivas, resolução de módulos ES via `Blob` e captura de erros no `iframe`.

### 3. `worker.js` e `wrangler.toml` (Planejamento Visual, Visão Real e Arquitetura Multi-API)
- **Planejamento Visual & Regras Construtivas:** Instruções estruturadas exigindo `json-plan` antes de `json-ops`, proibição de bonecos feitos apenas de cubos/esferas/pirâmides isoladas, hierarquias articuladas para humanoides, anatomias próprias para quadrúpedes/criaturas e composição espacial de cenários.
- **Suporte Real a Visão:** Processamento de payload multimodal (`text` + `image_url`) roteado automaticamente para modelos com suporte real a visão.
- **Arquitetura Modular Multi-API:** Registro `PROVIDER_SPECS` preparado para múltiplas chaves e provedores configurados exclusivamente via Secrets no servidor (`GROQ_API_KEY`, `GROQ_API_KEY_2`, `OPENROUTER_API_KEY`, `TOGETHER_API_KEY`, `CUSTOM_LLM_API_KEY`), com controle de disponibilidade/cooldown progressivo para erros 429/5xx e fallback automático.
