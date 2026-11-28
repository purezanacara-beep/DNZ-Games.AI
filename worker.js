
const ALLOWED_ORIGIN = "https://purezanacara-beep.github.io";
const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const MODEL = "llama-3.3-70b-versatile";

function corsHeaders(origin) {
  return {
    "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Content-Type": "application/json",
    "Vary": "Origin"
  };
}

function json(data, status, origin) {
  return new Response(JSON.stringify(data), {
    status,
    headers: corsHeaders(origin)
  });
}

function cleanHistory(history) {
  if (!Array.isArray(history)) return [];

  return history
    .filter(item =>
      item &&
      (item.role === "user" || item.role === "assistant") &&
      typeof item.content === "string"
    )
    .slice(-20)
    .map(item => ({
      role: item.role,
      content: item.content.slice(0, 12000)
    }));
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";

    if (origin && origin !== ALLOWED_ORIGIN) {
      return new Response("Origin não permitido", { status: 403 });
    }

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: corsHeaders(origin)
      });
    }

    const url = new URL(request.url);

    if (request.method === "GET") {
      if (
        url.pathname === "/" ||
        url.pathname === "/api/health" ||
        url.pathname === "/api/chat"
      ) {
        return json({
          ok: true,
          service: "DNZ Games.AI V2 Groq Worker",
          route: "/api/chat",
          configured: Boolean(env.GROQ_API_KEY),
          timestamp: new Date().toISOString()
        }, 200, origin);
      }
    }

    if (url.pathname !== "/api/chat") {
      return json({
        ok: false,
        error: "Rota não encontrada."
      }, 404, origin);
    }

    if (request.method !== "POST") {
      return json({
        ok: false,
        error: "Método não permitido."
      }, 405, origin);
    }

    if (!env.GROQ_API_KEY) {
      return json({
        ok: false,
        error: "Chave GROQ_API_KEY não configurada."
      }, 500, origin);
    }

    try {
      const body = await request.json();

      const message = String(body.message || "").trim();

      if (!message) {
        return json({
          ok: false,
          error: "Mensagem vazia."
        }, 400, origin);
      }

      const history = cleanHistory(body.history);

      // Remove a mensagem atual do histórico para evitar duplicação.
      const previousMessages = history.filter(
        item => !(item.role === "user" && item.content === message)
      );

      const projectContext = body.projectContext
        ? String(body.projectContext).slice(0, 12000)
        : "";

      const intent = String(body.intent || "chat").slice(0, 100);

      const systemPrompt = `
Você é a DNZ Games.AI V2, uma inteligência artificial especializada
em criação e desenvolvimento de jogos.

Ajude o usuário a criar jogos, planejar sistemas, encontrar erros,
explicar códigos e desenvolver projetos.

Seja clara, objetiva e não afirme que modificou arquivos ou executou
ações que realmente não realizou.

Quando receber contexto de um projeto, utilize-o nas respostas.
Intenção atual: ${intent}
${projectContext ? "\nContexto do projeto:\n" + projectContext : ""}
`;

      const messages = [
        { role: "system", content: systemPrompt },
        ...previousMessages,
        { role: "user", content: message }
      ];

      const response = await fetch(GROQ_URL, {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${env.GROQ_API_KEY}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model: MODEL,
          messages,
          temperature: 0.7,
          max_tokens: 3000
        })
      });

      const result = await response.json();

      if (!response.ok) {
        return json({
          ok: false,
          error: result.error?.message || "Erro ao consultar a Groq.",
          status: response.status
        }, response.status, origin);
      }

      const reply = result.choices?.[0]?.message?.content;

      if (!reply) {
        return json({
          ok: false,
          error: "A IA não retornou uma resposta."
        }, 502, origin);
      }

      return json({
        ok: true,
        reply,
        model: MODEL,
        intent
      }, 200, origin);

    } catch (error) {
      return json({
        ok: false,
        error: error.message || "Erro interno no Worker."
      }, 500, origin);
    }
  }
};
