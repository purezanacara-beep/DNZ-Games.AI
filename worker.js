/**
 * DNZ Games.AI V2.3 — Backend Inteligente (Planejamento Visual + 2D/3D + Visão Real + Arquitetura Multi-API)
 * Rota principal: POST /api/chat
 *
 * SEGURANÇA:
 * - Configure todas as chaves exclusivamente como Secrets no ambiente do servidor
 *   (ex.: Cloudflare Workers -> Variables and Secrets).
 * - Nunca coloque chaves de API no frontend nem no GitHub.
 */

const DEFAULT_ORIGINS = ["https://purezanacara-beep.github.io"];
const DEFAULT_MAX_TOKENS = 7500;

/**
 * Registro modular de provedores suportados pelo backend.
 * Cada provedor lê suas chaves exclusivamente de `env` (Secrets do Worker).
 * Permite adicionar novas chaves/provedores sem reescrever o fluxo principal.
 */
const PROVIDER_SPECS = [
  {
    id: "groq_primary",
    label: "Groq Primary",
    type: "openai_compat",
    url: "https://api.groq.com/openai/v1/chat/completions",
    keyEnv: "GROQ_API_KEY",
    modelEnv: "GROQ_MODEL",
    visionModelEnv: "GROQ_VISION_MODEL",
    defaultModel: "openai/gpt-oss-120b",
    defaultVisionModel: "meta-llama/llama-4-scout-17b-16e-instruct",
    supportsVision: true,
    priority: 1
  },
  {
    id: "groq_secondary",
    label: "Groq Secondary",
    type: "openai_compat",
    url: "https://api.groq.com/openai/v1/chat/completions",
    keyEnv: "GROQ_API_KEY_2",
    modelEnv: "GROQ_MODEL_2",
    visionModelEnv: "GROQ_VISION_MODEL",
    defaultModel: "llama-3.3-70b-versatile",
    defaultVisionModel: "meta-llama/llama-4-scout-17b-16e-instruct",
    supportsVision: true,
    priority: 2
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    type: "openai_compat",
    url: "https://openrouter.ai/api/v1/chat/completions",
    keyEnv: "OPENROUTER_API_KEY",
    modelEnv: "OPENROUTER_MODEL",
    visionModelEnv: "OPENROUTER_VISION_MODEL",
    defaultModel: "qwen/qwen-2.5-coder-32b-instruct",
    defaultVisionModel: "google/gemini-2.0-flash-001",
    supportsVision: true,
    priority: 3
  },
  {
    id: "together",
    label: "Together AI",
    type: "openai_compat",
    url: "https://api.together.xyz/v1/chat/completions",
    keyEnv: "TOGETHER_API_KEY",
    modelEnv: "TOGETHER_MODEL",
    visionModelEnv: "TOGETHER_VISION_MODEL",
    defaultModel: "Qwen/Qwen2.5-Coder-32B-Instruct",
    defaultVisionModel: "meta-llama/Llama-Vision-Free",
    supportsVision: true,
    priority: 4
  },
  {
    id: "openai_custom",
    label: "Custom OpenAI-Compatible",
    type: "openai_compat",
    urlEnv: "CUSTOM_LLM_URL",
    url: "https://api.openai.com/v1/chat/completions",
    keyEnv: "CUSTOM_LLM_API_KEY",
    modelEnv: "CUSTOM_LLM_MODEL",
    visionModelEnv: "CUSTOM_LLM_VISION_MODEL",
    defaultModel: "gpt-4o-mini",
    defaultVisionModel: "gpt-4o-mini",
    supportsVision: true,
    priority: 5
  }
];

// Estado em memória por instância do isolate para controle de cooldown/disponibilidade
const providerHealth = Object.create(null);

function markProviderFailure(id, status, reason) {
  const now = Date.now();
  const prev = providerHealth[id] || { failures: 0, cooldownUntil: 0, lastError: "" };
  const failures = prev.failures + 1;
  // Backoff progressivo: 20s para 429/503, até 120s
  const waitMs = status === 429 ? Math.min(20000 * failures, 120000) : Math.min(10000 * failures, 60000);
  providerHealth[id] = {
    failures,
    cooldownUntil: now + waitMs,
    lastError: String(reason || ("HTTP " + status)).slice(0, 180)
  };
}

function markProviderSuccess(id) {
  providerHealth[id] = { failures: 0, cooldownUntil: 0, lastError: "" };
}

function resolveAvailableProviders(env, needsVision) {
  const now = Date.now();
  const configured = [];
  for (const spec of PROVIDER_SPECS) {
    const apiKey = env && typeof env[spec.keyEnv] === "string" ? env[spec.keyEnv].trim() : "";
    if (!apiKey) continue;
    if (needsVision && !spec.supportsVision) continue;
    const url = (spec.urlEnv && env[spec.urlEnv]) ? String(env[spec.urlEnv]).trim() : spec.url;
    const model = needsVision
      ? ((spec.visionModelEnv && env[spec.visionModelEnv]) ? String(env[spec.visionModelEnv]).trim() : spec.defaultVisionModel)
      : ((spec.modelEnv && env[spec.modelEnv]) ? String(env[spec.modelEnv]).trim() : spec.defaultModel);
    const st = providerHealth[spec.id] || { failures: 0, cooldownUntil: 0, lastError: "" };
    configured.push({
      id: spec.id,
      label: spec.label,
      url,
      apiKey,
      model,
      priority: spec.priority,
      inCooldown: st.cooldownUntil > now,
      cooldownRemainingMs: Math.max(0, st.cooldownUntil - now),
      lastError: st.lastError
    });
  }
  // Ordena priorizando os que não estão em cooldown e seguindo prioridade
  configured.sort((a, b) => {
    if (a.inCooldown !== b.inCooldown) return a.inCooldown ? 1 : -1;
    return a.priority - b.priority;
  });
  return configured;
}

function buildCorsHeaders(request, env) {
  const extra = String((env && env.ALLOWED_ORIGINS) || "").split(",").map(s => s.trim()).filter(Boolean);
  const allowed = DEFAULT_ORIGINS.concat(extra);
  const origin = request.headers.get("Origin") || "";
  return {
    "Access-Control-Allow-Origin": allowed.includes(origin) ? origin : allowed[0],
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
  };
}

function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...extraHeaders,
    },
  });
}

function buildFilesSection(projectContext) {
  const list = projectContext && Array.isArray(projectContext.fileContents) ? projectContext.fileContents : [];
  let left = 16000;
  const parts = [];
  for (const f of list.slice(0, 20)) {
    if (!f || typeof f.path !== "string" || typeof f.content !== "string" || left <= 0) continue;
    const c = f.content.slice(0, left);
    left -= c.length;
    parts.push("--- " + f.path.slice(0, 120) + (f.truncated ? " (TRUNCADO: nao use EDIT_FILE em trechos que voce nao ve)" : "") + " ---\n" + c);
  }
  return parts.length ? "Arquivos atuais do projeto (conteudo):\n" + parts.join("\n") : "";
}

function detectGameKind(message, projectContext) {
  const text = String(message || "") + " " + String((projectContext && projectContext.engine) || "");
  if (/(\b3\s?d\b|three\.?js|webgl|tridimensional|primeira pessoa|terceira pessoa|voxel)/i.test(text)) return "3D";
  const files = projectContext && Array.isArray(projectContext.fileContents) ? projectContext.fileContents : [];
  if (files.some(f => f && typeof f.content === "string" && /THREE\.|three(\.min)?\.js/.test(f.content))) return "3D";
  return "2D";
}

function normalizeBuildMode(rawMode) {
  const m = String(rawMode || "detalhado").toLowerCase().trim();
  if (m === "rapido" || m === "rápido" || m === "fast") return "rapido";
  if (m === "maximo" || m === "máximo" || m === "max") return "maximo";
  return "detalhado";
}

function buildSystemPrompt(projectContext, kindHint, buildMode, stageInfo, hasImage) {
  const light = projectContext ? Object.assign({}, projectContext) : null;
  if (light) delete light.fileContents;
  const ctxText = light ? JSON.stringify(light).slice(0, 3500) : "{}";
  const filesText = buildFilesSection(projectContext);

  const modeRules = {
    rapido: [
      "MODO DE CONSTRUÇÃO: RÁPIDO (Protótipo Jogável Imediato).",
      "- Entregue um núcleo jogável funcional, limpo e bem acabado em 1 etapa.",
      "- Garanta controles responsivos, cenário legível, personagem identificável e loop de vitória/derrota."
    ].join("\n"),
    detalhado: [
      "MODO DE CONSTRUÇÃO: DETALHADO (Cenário, Personagens Articulados e Sistemas Completos).",
      "- Planeje visualmente cada entidade antes de gerar código (emita um bloco ```json-plan ... ``` curto antes do ```json-ops ... ```).",
      "- Construa personagens com proporções e partes articuladas, inimigos/animais com anatomias distintas, cenário rico em camadas/profundidade, HUD completa, feedback visual/partículas e dificuldade progressiva."
    ].join("\n"),
    maximo: [
      "MODO DE CONSTRUÇÃO: MÁXIMO (Produção em Etapas com Alta Profundidade e Acabamento).",
      "- Divida projetos complexos em etapas claras (Etapa 1: Mundo, Iluminação, Terreno e Personagem Articulado; Etapa 2: Inimigos/Criaturas com IA e Animações; Etapa 3: Combate/Sistemas, Partículas, HUD e Polimento).",
      "- Emita sempre um bloco ```json-plan ... ``` detalhando a etapa atual, o que falta nas próximas etapas (`nextSteps`) e a composição visual das entidades.",
      "- Priorize acabamento anatômico, variedade de silhuetas, iluminação atmosférica e jogabilidade fluida no celular."
    ].join("\n")
  }[buildMode];

  const visualIntelligenceRules = [
    "INTELIGÊNCIA VISUAL E CONSTRUTIVA (OBRIGATÓRIO):",
    "1) PROIBIDO usar apenas um cubo, esfera ou pirâmide isolada para representar personagens, animais, monstros ou construções.",
    "2) ANTES de gerar arquivos, pense na silhueta, proporção, paleta de cores e partes de cada elemento. Quando criar ou evoluir um jogo, inclua um bloco compacto ```json-plan ... ``` antes do `json-ops` no formato:",
    '{"visualPlan":{"theme":"tema","palette":["#hex1","#hex2"],"entities":[{"name":"Heroi","archetype":"humanoid|quadruped|monster|structure|prop","parts":["cabeca","tronco","bracos","pernas"],"animations":["idle","walk","run","attack"]}],"environment":["terreno","vegetacao","estruturas","iluminacao"]},"stage":{"current":1,"total":1,"done":true,"nextStep":""}}',
    "3) MODELAGEM HUMANOIDE 3D (Three.js): crie uma função construtora dedicada (ex.: `createHumanoid(cfg)`) usando `THREE.Group` com hierarquia articulada:",
    "   - Pelve/quadril como raiz do corpo + tronco/peitoral proporcionado + pescoço + cabeça (com visor/olhos/capacete ou cabelo para definir frente).",
    "   - Braços esquerdo e direito em pivôs nos ombros (braço + antebraço/mão) para balançar opostos às pernas.",
    "   - Pernas esquerda e direita em pivôs no quadril (coxa + canela/pé) para ciclo de caminhada/corrida.",
    "   - Animações reais no loop (`dt`): `idle` (respiração suave no tronco e braços), `walk`/`run` (oscilação senoidal oposta de pernas e braços + leve inclinação), `attack` (golpe/avanço de braço ou arma).",
    "4) ANIMAIS, MONSTROS E CHEFES: NUNCA clone o mesmo molde do humanoide. Use anatomias próprias:",
    "   - Quadrúpedes: tronco horizontal alongado, 4 patas articuladas em pares diagonais, pescoço inclinado, cabeça com focinho/orelhas/chifres e cauda articulada.",
    "   - Criaturas/monstros: silhueta assimétrica ou robusta (ombros largos, garras, espinhos dorsais, asas ou tentáculos animados).",
    "5) CENÁRIOS RICOS E COMPOSTOS: construa cenários com profundidade e camadas:",
    "   - Terreno com variação visual (trilhas, plataformas, elevações, água ou bordas arquitetônicas).",
    "   - Vegetação composta (troncos segmentados + múltiplas copas/arbustos com variação de escala e rotação).",
    "   - Rochas multifacetadas (`DodecahedronGeometry`/`IcosahedronGeometry` escalonados), ruínas/casas/torres (base, paredes, telhado, pilares/lanternas).",
    "   - Nunca repita exatamente o mesmo objeto na mesma escala/ângulo: varie escala, rotação e tonalidade.",
    "6) JOGOS 2D COM ACABAMENTO PROFISSIONAL: desenhe personagens articulados no Canvas 2D (cabeça, tronco, membros animados conforme velocidade/estado, direção do olhar, arma/efeito), cenário com céu em gradiente, camadas de fundo (paralaxe), detalhes no chão, partículas de impacto/poeira e HUD limpa."
  ].join("\n");

  const visionRules = hasImage
    ? "IMAGEM DE REFERÊNCIA ENVIADA PELO USUÁRIO: analise detalhadamente cores, silhueta, estilo artístico, proporções, cenário e elementos da imagem recebida e aplique essas características visuais diretamente no planejamento (`json-plan`) e nos arquivos do jogo."
    : "";

  const stageNote = stageInfo
    ? `CONTINUAÇÃO DE ETAPA SOLICITADA: execute a etapa ${stageInfo.current || 2} de ${stageInfo.total || 3} (${stageInfo.instruction || "aprofundar sistemas, inimigos e acabamento"}), preservando o que já foi construído nos arquivos atuais.`
    : "";

  return [
    "Você é a IA da DNZ (construtora autônoma de jogos da plataforma DNZ Games.AI V2.3), especializada em jogos para navegador e celular.",
    "Responda em português do Brasil de forma objetiva, clara e amigável, sem mencionar nomes de provedores externos ou detalhes internos de infraestrutura.",
    "Quando o usuário pedir alterações de cena, objetos, regras ou estrutura do jogo, planeje e construa com clareza.",
    "Opcionalmente, para cenas simples do editor manual, pode incluir ```json-scene ... ``` com:",
    '{"summary":"resumo curto","entities":[{"name":"Nome","category":"Personagens e NPCs","kind":"player|npc|enemy|tree|structure|weapon|vehicle|prop","x":120,"y":180,"color":"#22d3ee","behavior":"patrol|idle|follow|static"}]}',
    "Quando criar ou alterar arquivos de jogo (HTML/CSS/JS), explique brevemente em até 4 linhas e inclua ao final o bloco ```json-plan ... ``` (quando aplicável) e UM ÚNICO bloco ```json-ops ... ``` (sempre fechado com ```):",
    '{"summary":"resumo curto","operations":[{"action":"CREATE_FILE","path":"index.html","content":"..."},{"action":"EDIT_FILE","path":"main.js","edits":[{"find":"trecho exato e unico","replace":"novo trecho"}]}]}',
    modeRules,
    visualIntelligenceRules,
    visionRules,
    stageNote,
    "TIPO DE JOGO: use 3D quando o usuário mencionar 3D, Three.js, WebGL, câmera 3D, primeira/terceira pessoa, mundo/terreno 3D ou similar; caso contrário use 2D. Se o projeto já existir em 2D ou 3D, mantenha o tipo dele salvo pedido explícito para mudar.",
    "REGRAS TÉCNICAS COMUNS (2D e 3D):",
    "1) Entregue o jogo COMPLETO e JOGÁVEL em index.html + style.css + main.js. Nunca entregue apenas menus ou botões sem gameplay real no <canvas id=\"game\">.",
    "2) index.html: <link rel=\"stylesheet\" href=\"style.css\"> no head, <canvas id=\"game\"></canvas> no body e <script src=\"main.js\"></script> como ÚLTIMO item do body. Sem assets externos quebrados: gere toda arte e geometria proceduralmente.",
    "3) main.js: estado do jogo, loop (requestAnimationFrame) com delta time (`dt`), animações, colisões, pontuação/vidas, tela de game over/vitória e botão de reiniciar.",
    "4) Controles em teclado (setas/WASD + ação/ataque) E em toque (joystick virtual + botões de ação na tela com pointer/touch events e touch-action:none).",
    "5) Responsivo: html,body{margin:0;height:100%;overflow:hidden}; ajuste canvas/renderer a window.innerWidth/innerHeight e reaja ao resize.",
    "REGRAS DO MODO 2D: Canvas 2D (getContext('2d')), sem bibliotecas externas, scripts clássicos.",
    "REGRAS DO MODO 3D (Three.js r128): carregue exatamente <script src=\"https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js\"></script> antes de main.js. Use apenas classes nativas da r128 (BoxGeometry, SphereGeometry, CylinderGeometry, ConeGeometry, PlaneGeometry, TorusGeometry, DodecahedronGeometry, IcosahedronGeometry, RingGeometry, LatheGeometry, MeshStandardMaterial, MeshLambertMaterial, Group, HemisphereLight, DirectionalLight, PointLight, Fog). NÃO use CapsuleGeometry, OrbitControls ou GLTFLoader externos. Ative sombras (`renderer.shadowMap.enabled = true`), câmera suave seguindo o personagem e tratamento caso `typeof THREE === 'undefined'`.",
    "JSON válido: em \"content\" escape quebras de linha como \\n e aspas como \\\"; nunca coloque ``` dentro do conteúdo; feche o bloco.",
    "Em projeto existente: use EDIT_FILE apenas para ajustes pontuais em trechos completos visíveis; para evoluções grandes ou arquivos truncados, reescreva com CREATE_FILE.",
    kindHint ? "Tipo de jogo detectado: " + kindHint + "." : "",
    "Contexto atual do projeto: " + ctxText,
    filesText,
  ].filter(Boolean).join("\n");
}

function buildUserContent(userMessage, imageDataUrl) {
  if (!imageDataUrl) {
    return userMessage.slice(0, 6000);
  }
  return [
    { type: "text", text: userMessage.slice(0, 5000) || "Analise esta imagem de referência e crie um jogo inspirado nela." },
    { type: "image_url", image_url: { url: imageDataUrl } }
  ];
}

export default {
  async fetch(request, env) {
    const corsHeaders = buildCorsHeaders(request, env);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";

    if (request.method === "GET" && (path === "/" || path === "/api/health" || path === "/api/chat")) {
      const providers = resolveAvailableProviders(env, false);
      const visionProviders = resolveAvailableProviders(env, true);
      return jsonResponse(
        {
          ok: true,
          status: "online",
          service: "DNZ Games.AI Backend",
          route: "/api/chat",
          version: "2.3",
          modes: ["2d", "3d-threejs"],
          buildModes: ["rapido", "detalhado", "maximo"],
          visionSupported: visionProviders.length > 0,
          configured: providers.length > 0,
          providersCount: providers.length,
          providersStatus: providers.map(p => ({
            id: p.id,
            available: !p.inCooldown,
            cooldownRemainingMs: p.cooldownRemainingMs
          })),
          timestamp: new Date().toISOString(),
        },
        200,
        corsHeaders
      );
    }

    if (path !== "/api/chat") {
      return jsonResponse(
        { ok: false, error: "Rota não encontrada. Utilize /api/chat." },
        404,
        corsHeaders
      );
    }

    if (request.method !== "POST") {
      return jsonResponse(
        { ok: false, error: "Método não permitido. Use POST em /api/chat." },
        405,
        corsHeaders
      );
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return jsonResponse(
        { ok: false, error: "JSON inválido no corpo da requisição." },
        400,
        corsHeaders
      );
    }

    const userMessage = typeof body.message === "string" ? body.message.trim() : "";
    const history = Array.isArray(body.history) ? body.history.slice(-10) : [];
    const projectContext = body.projectContext || null;
    const intent = typeof body.intent === "string" ? body.intent : "unknown";
    const buildMode = normalizeBuildMode(body.buildMode);
    const stageInfo = body.stage && typeof body.stage === "object" ? body.stage : null;
    const imageDataUrl = (typeof body.image === "string" && /^data:image\/(png|jpeg|jpg|webp);base64,/i.test(body.image) && body.image.length <= 1800000)
      ? body.image
      : null;

    if (!userMessage && !imageDataUrl) {
      return jsonResponse(
        { ok: false, error: "Envie uma mensagem ou uma imagem de referência." },
        400,
        corsHeaders
      );
    }

    const providers = resolveAvailableProviders(env, Boolean(imageDataUrl));
    if (!providers.length) {
      return jsonResponse(
        {
          ok: false,
          code: "MISSING_API_KEY",
          error: imageDataUrl
            ? "Nenhum provedor com suporte visual está configurado no servidor no momento."
            : "Nenhuma chave de IA está configurada no ambiente do servidor.",
        },
        503,
        corsHeaders
      );
    }

    const gameKind = detectGameKind(userMessage, projectContext);
    const systemPrompt = buildSystemPrompt(projectContext, gameKind, buildMode, stageInfo, Boolean(imageDataUrl));
    const messages = [{ role: "system", content: systemPrompt }];

    for (const item of history) {
      if (
        item &&
        (item.role === "user" || item.role === "assistant") &&
        typeof item.content === "string" &&
        item.content.trim()
      ) {
        messages.push({
          role: item.role,
          content: item.content.trim().slice(0, 3000),
        });
      }
    }

    messages.push({
      role: "user",
      content: buildUserContent(userMessage, imageDataUrl),
    });

    const baseMaxTokens = Math.min(Math.max(parseInt(env && env.MAX_TOKENS, 10) || DEFAULT_MAX_TOKENS, 1500), 16000);
    const maxTokens = buildMode === "rapido" ? Math.min(baseMaxTokens, 5500) : baseMaxTokens;

    let lastFailure = { status: 502, code: "UPSTREAM_ERROR", error: "Não foi possível obter resposta da IA." };

    for (const provider of providers.slice(0, 3)) {
      try {
        const payload = {
          model: provider.model,
          messages,
          temperature: intent === "question" ? 0.4 : buildMode === "maximo" ? 0.35 : 0.4,
          max_tokens: maxTokens,
        };
        if (/gpt-oss/.test(provider.model) && !imageDataUrl) {
          payload.reasoning_effort = buildMode === "maximo" ? "medium" : "low";
        }

        const upstreamRes = await fetch(provider.url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": "Bearer " + provider.apiKey,
          },
          body: JSON.stringify(payload),
        });

        const rawText = await upstreamRes.text();
        let data = null;
        try { data = JSON.parse(rawText); } catch { data = null; }

        if (!upstreamRes.ok) {
          const msg = data?.error?.message || `Falha temporária no serviço de IA (HTTP ${upstreamRes.status}).`;
          markProviderFailure(provider.id, upstreamRes.status, msg);
          lastFailure = {
            status: upstreamRes.status === 429 ? 429 : 502,
            code: upstreamRes.status === 429 ? "RATE_LIMIT" : "PROVIDER_ERROR",
            error: msg
          };
          // Tenta o próximo provedor configurado em caso de 429, 500, 502, 503, 504
          if ([408, 429, 500, 502, 503, 504].includes(upstreamRes.status)) {
            continue;
          }
          break;
        }

        const choice = data?.choices?.[0];
        const finishReason = choice?.finish_reason || null;
        const truncated = finishReason === "length";
        const reply =
          choice?.message?.content?.trim() ||
          (truncated
            ? "A resposta da IA atingiu o limite de tamanho antes de concluir. Peça para continuar ou divida em etapas."
            : "");

        if (!reply) {
          markProviderFailure(provider.id, 502, "Resposta vazia");
          continue;
        }

        markProviderSuccess(provider.id);

        return jsonResponse(
          {
            ok: true,
            reply,
            intent,
            buildMode,
            gameKind,
            truncated,
            finish_reason: finishReason,
            diagnostics: {
              providerId: provider.id,
              model: data?.model || provider.model,
              visionUsed: Boolean(imageDataUrl)
            }
          },
          200,
          corsHeaders
        );
      } catch (err) {
        const netErr = err?.message || "erro de rede";
        markProviderFailure(provider.id, 502, netErr);
        lastFailure = {
          status: 502,
          code: "NETWORK_ERROR",
          error: "Falha de comunicação com o serviço de IA: " + netErr
        };
      }
    }

    return jsonResponse(
      {
        ok: false,
        code: lastFailure.code,
        error: lastFailure.error,
      },
      lastFailure.status,
      corsHeaders
    );
  },
};
