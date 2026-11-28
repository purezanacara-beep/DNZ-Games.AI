# DNZ Games.AI V2

Plataforma web responsiva de criação e prototipagem de jogos, evoluída a partir do protótipo inicial (**GameForge AI — primeiro protótipo**) e otimizada para uso direto no navegador (inclusive em celulares Android) e hospedagem no **GitHub Pages**.

---

## O que foi preservado do protótipo original
- Navegação por seções (`Início`, `Estúdio`, `Assistente IA`, `Biblioteca`, `Histórico`) e fluxo mobile-first.
- Configurações de projeto (nome, engine, orientação **Horizontal 16:9**, **Vertical 9:16** e **Adaptável**, e perfil de desempenho).
- Classificação de intenção no Assistente IA (distinção entre perguntas, ordens de desenvolvimento e intenções ambíguas).
- Importação local de arquivos de áudio, modelos 3D e imagens na sessão do navegador, filtro por nome e contador de assets.
- Registro de histórico e persistência local no navegador (`localStorage`).

## O que há de novo na V2
1. **Identidade visual DNZ Games.AI**: nova marca, paleta tecnológica escura com acentos violeta/ciano, layout responsivo para telas Android e navegação clara.
2. **Dois modos de criação**:
   - **Criação com IA**: descreva o jogo desejado, converse com o copiloto via `/api/chat`, interprete comandos e, quando a IA retornar alterações estruturadas ou sugestões de cena, revise/aplique ao projeto ativo com registro de histórico e versão.
   - **Criação manual**: crie e edite projetos sem IA, organize recursos e configurações e gerencie entidades/objetos da cena.
3. **Biblioteca de modelos**: organizada nas 7 categorias solicitadas (**Personagens e NPCs**, **Inimigos e chefes**, **Árvores e vegetação**, **Casas, castelos e construções**, **Armas e equipamentos**, **Veículos**, **Cenários e objetos**), combinando itens demonstrativos estruturados (sem fingir que são modelos 3D renderizados prontos ou imagens enganosas) com seus arquivos importados e opção de adicionar novos itens à biblioteca.
4. **Sistema de projetos, histórico e versões**: criar, abrir, editar e excluir projetos; histórico de alterações; e **checkpoints/versões** com restauração de versões anteriores.
5. **Pré-visualização em `iframe` embutido**: executa uma cena interativa em HTML5 Canvas dentro de um `iframe` (`srcdoc`) com base nos objetos configurados do projeto e na orientação escolhida.
6. **Integração segura com Groq (`worker.js` + `/api/chat`)**: a chave `GROQ_API_KEY` fica exclusivamente em Secret no servidor/worker, nunca no `index.html` nem no GitHub.

---

## Limitações honestas (o que ainda NÃO está pronto)
- **Compilação de APK / binários nativos**: este projeto web **não** gera ou compila arquivos `.apk` nem executa motores nativos completos como Godot/Unreal no navegador.
- **Modelos 3D reais / geração 3D por IA**: os itens demonstrativos da biblioteca são marcadores/estruturas de protótipo; não há gerador automático de malhas 3D complexas.
- **Armazenamento em nuvem entre dispositivos**: projetos, versões e histórico ficam salvos localmente no navegador (`localStorage`) do aparelho/navegador atual.
- **Conexão com Groq**: depende de você implantar o `worker.js` e configurar o Secret `GROQ_API_KEY`.

---

## Como usar no celular Android e publicar no GitHub Pages

### Passo 1 — Extrair o ZIP no Android
1. Baixe o arquivo `DNZ-Games-AI-V2.zip`.
2. Extraia o conteúdo usando o gerenciador de arquivos do Android.

### Passo 2 — Subir no GitHub Pages (Frontend)
1. Envie o `index.html` (e `README.md`) para o seu repositório GitHub. **Nunca** coloque sua chave da Groq dentro do `index.html` ou no repositório.
2. Em **Settings → Pages**, ative a publicação na branch principal (`main` / `/ (root)`).

### Passo 3 — Configurar o backend (`worker.js`) com a Groq
1. Crie um Worker gratuito no **Cloudflare Workers** e cole o conteúdo de `worker.js` (usando `wrangler.toml` como referência, se desejar).
2. Nas configurações do Worker (**Variables and Secrets**), adicione um **Secret** chamado `GROQ_API_KEY` com a sua chave da Groq (`gsk_...`).
3. Na aba **Criação com IA** do **DNZ Games.AI V2**, informe a URL do seu endpoint `/api/chat` (ex.: `https://seu-worker.seu-subdominio.workers.dev/api/chat` ou `/api/chat` se estiver no mesmo domínio) e clique em **Testar /api/chat**.

---

## Arquivos incluídos neste ZIP
- `index.html`: aplicação completa da **DNZ Games.AI V2**.
- `worker.js`: backend para a API da Groq em `POST /api/chat`.
- `wrangler.toml`: configuração opcional para deploy do Worker no Cloudflare (sem chaves secretas).
- `README.md`: guia de instalação, uso no Android e segurança.
