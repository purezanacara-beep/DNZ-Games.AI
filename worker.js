/**
 * DNZ Games.AI V2 — Backend Worker para Groq API
 * Rota principal: POST /api/chat
 *
 * SEGURANÇA:
 * - Configure GROQ_API_KEY exclusivamente como Secret no ambiente do servidor
 *   (ex.: Cloudflare Workers -> Variables and Secrets -> GROQ_API_KEY).
 * - Nunca coloque chaves de API no index.html nem no GitHub.
 */

const GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions";
const DEFAULT_MODEL = "openai/gpt-oss-120b";
const DEFAULT_MAX_TOKENS = 6000; // ajustável pela variável MAX_TOKENS (o raciocínio do modelo também consome tokens)
const DEFAULT_ORIGINS = ["https://purezanacara-beep.github.io"];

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

function buildSystemPrompt(projectContext) {
  const light = projectContext ? Object.assign({}, projectContext) : null;
  if (light) delete light.fileContents;
  const ctxText = light ? JSON.stringify(light).slice(0, 3500) : "{}";
  const filesText = buildFilesSection(projectContext);

  return [
    "Você é o assistente técnico do DNZ Games.AI V2, focado em criação e prototipagem de jogos em celulares e web.",
    "Seja claro, objetivo, prático e responda em português do Brasil.",
    "Não afirme que o app compila APK nativo ou gera modelos 3D pesados sozinho se isso não existir no contexto.",
    "Quando o usuário pedir alterações de cena, objetos, regras ou estrutura do jogo, explique o plano com clareza.",
    "Opcionalmente, se fizer sentido sugerir objetos para a cena do protótipo web, inclua ao final um bloco JSON válido delimitado por ```json-scene ... ``` com o formato:",
    '{"summary":"resumo curto","entities":[{"name":"Nome","category":"Personagens e NPCs","kind":"player|npc|enemy|tree|structure|weapon|vehicle|prop","x":120,"y":180,"color":"#22d3ee","behavior":"patrol|idle|follow|static"}]}',
    "Quando o usuário pedir para criar ou alterar um jogo ou seus arquivos (HTML/CSS/JS), explique em NO MÁXIMO 4 linhas e inclua ao final UM ÚNICO bloco ```json-ops ... ``` (sempre fechado com ```), com este formato:",
    '{"summary":"resumo curto","operations":[{"action":"CREATE_FILE","path":"index.html","content":"..."},{"action":"EDIT_FILE","path":"main.js","edits":[{"find":"trecho exato e unico","replace":"novo trecho"}]},{"action":"DELETE_FILE","path":"velho.js"},{"action":"RENAME_FILE","path":"a.js","to":"b.js"},{"action":"CREATE_DIRECTORY","path":"assets"}]}',
    "REGRAS DO JOGO (obrigatórias ao criar jogos):",
    "1) Entregue o jogo COMPLETO e JOGÁVEL em index.html + style.css + main.js. Nunca entregue só interface/botões: o desenho do jogo (mapa, personagens, inimigos) deve ser feito no <canvas> pelo main.js.",
    "2) index.html: <link rel=\"stylesheet\" href=\"style.css\"> no head, <canvas id=\"game\"></canvas> no body e <script src=\"main.js\"></script> como ÚLTIMO item do body. Sem bibliotecas, CDN, imagens ou fontes externas: desenhe tudo com formas no canvas.",
    "3) main.js: estado do jogo, loop (requestAnimationFrame ou setInterval), desenho a cada quadro, colisões, pontuação, tela de game over e reinício. O jogo deve começar sozinho e mostrar algo visível desde o primeiro quadro.",
    "4) Controles em teclado (setas/WASD) E em toque (botões na tela ou deslizar o dedo), usando pointer/touch events. Sem depender de mouse.",
    "5) Canvas responsivo: html,body{margin:0;height:100%;overflow:hidden}; ajuste canvas.width/height ao tamanho da janela (window.innerWidth/innerHeight) e reaja ao evento resize, para funcionar em tela cheia e em celular.",
    "6) Seja ENXUTO para caber na resposta: no total, no máximo ~300 linhas, sem comentários longos. Primeiro garanta o jogo base funcionando; extras só se couberem.",
    "7) JSON válido: em \"content\" escape quebras de linha como \\n e aspas como \\\"; nunca coloque ``` dentro do conteúdo; um único bloco json-ops; feche o bloco. Não use json-scene ao criar arquivos de jogo.",
    "8) Em projeto com arquivos existentes: use EDIT_FILE só para mudanças pequenas quando você vê o trecho exato e completo; se o arquivo aparece TRUNCADO ou a mudança é grande, reescreva o arquivo inteiro com CREATE_FILE. Se pedirem para corrigir um erro de execução, corrija o arquivo que causa o erro.",
    "Nunca diga que testou o jogo; diga apenas que o usuário pode abrir a prévia e testar.",
    "Contexto atual do projeto: " + ctxText,
    filesText,
  ].filter(Boolean).join("\n");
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
      return jsonResponse(
        {
          ok: true,
          status: "online",
          model: (env && env.GROQ_MODEL) || DEFAULT_MODEL,
          service: "DNZ Games.AI V2 Groq Worker",
          route: "/api/chat",
          configured: Boolean(env && env.GROQ_API_KEY),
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

    if (!env || !env.GROQ_API_KEY || String(env.GROQ_API_KEY).trim() === "") {
      return jsonResponse(
        {
          ok: false,
          code: "MISSING_API_KEY",
          error:
            "GROQ_API_KEY não configurada no ambiente do servidor. Adicione GROQ_API_KEY como Secret no Worker.",
        },
        503,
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

    if (!userMessage) {
      return jsonResponse(
        { ok: false, error: "O campo 'message' é obrigatório." },
        400,
        corsHeaders
      );
    }

    const messages = [{ role: "system", content: buildSystemPrompt(projectContext) }];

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

    const lastMsg = messages[messages.length - 1];
    if (!lastMsg || lastMsg.role !== "user" || lastMsg.content !== userMessage) {
      messages.push({ role: "user", content: userMessage.slice(0, 6000) });
    }

    const model =
      (env && typeof env.GROQ_MODEL === "string" && env.GROQ_MODEL.trim()) ||
      DEFAULT_MODEL;

    const maxTokens = Math.min(Math.max(parseInt(env && env.MAX_TOKENS, 10) || DEFAULT_MAX_TOKENS, 1000), 16000);

    try {
      const groqRes = await fetch(GROQ_API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": "Bearer " + String(env.GROQ_API_KEY).trim(),
        },
        body: JSON.stringify({
          model,
          messages,
          temperature: intent === "question" ? 0.4 : intent === "order" ? 0.35 : 0.5,
          max_tokens: maxTokens,
          ...(/gpt-oss/.test(model) ? { reasoning_effort: "low" } : {}),
        }),
      });

      const rawText = await groqRes.text();
      let groqData = null;
      try {
        groqData = JSON.parse(rawText);
      } catch {
        groqData = null;
      }

      if (!groqRes.ok) {
        const providerMsg =
          groqData?.error?.message ||
          `Erro na resposta da API Groq (HTTP ${groqRes.status}).`;
        return jsonResponse(
          {
            ok: false,
            code: "GROQ_UPSTREAM_ERROR",
            error: providerMsg,
          },
          groqRes.status >= 400 && groqRes.status < 600 ? groqRes.status : 502,
          corsHeaders
        );
      }

      const choice = groqData?.choices?.[0];
      const finishReason = choice?.finish_reason || null;
      const truncated = finishReason === "length";
      const reply =
        choice?.message?.content?.trim() ||
        (truncated
          ? "A resposta da IA foi cortada pelo limite de tamanho antes de terminar. Peça um jogo menor ou por partes."
          : "Resposta vazia recebida da Groq.");

      return jsonResponse(
        {
          ok: true,
          reply,
          model: groqData?.model || model,
          intent,
          truncated,
          finish_reason: finishReason,
        },
        200,
        corsHeaders
      );
    } catch (err) {
      return jsonResponse(
        {
          ok: false,
          code: "NETWORK_ERROR",
          error: "Falha de rede ao conectar com a API da Groq: " + (err?.message || "erro desconhecido"),
        },
        502,
        corsHeaders
      );
    }
  },
};
