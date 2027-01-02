
// ASTRA AI - Cloudflare Worker

const ALLOWED_ORIGIN = "https://ita007.github.io";
const MODEL = "gemini-3.8-flash";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type"
    }
  });
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin");

    if (origin && origin !== ALLOWED_ORIGIN) {
      return json({ error: "Origin not allowed" }, 403);
    }

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type"
        }
      });
    }

    const url = new URL(request.url);

    if (request.method === "GET" && url.pathname === "/health") {
      return json({
        status: "ok",
        service: "ASTRA AI"
      });
    }

    if (request.method !== "POST" || url.pathname !== "/api/chat") {
      return json({ error: "Route not found" }, 404);
    }

    if (!env.GEMINI_API_KEY) {
      return json({ error: "API key missing" }, 500);
    }

    try {
      const body = await request.json();

      if (!Array.isArray(body.messages) || body.messages.length === 0) {
        return json({ error: "Messages are required" }, 400);
      }

      const contents = body.messages.map(message => {
        const role =
          message.role === "assistant" || message.role === "model"
            ? "model"
            : "user";

        const value =
          typeof message.content === "string"
            ? message.content
            : typeof message.text === "string"
              ? message.text
              : "";

        return {
          role,
          parts: [{ text: value }]
        };
      });

      if (body.image) {
        const image = body.image;

        const lastUser = [...contents]
          .reverse()
          .find(item => item.role === "user");

        if (
          !lastUser ||
          typeof image.data !== "string" ||
          typeof image.mimeType !== "string"
        ) {
          return json({ error: "Invalid image" }, 400);
        }

        lastUser.parts.push({
          inlineData: {
            mimeType: image.mimeType,
            data: image.data
          }
        });
      }

      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": env.GEMINI_API_KEY
          },
          body: JSON.stringify({
            contents,
            generationConfig: {
              temperature: 0.7,
              maxOutputTokens: 2048
            }
          })
        }
      );

      const result = await response.json();

      if (!response.ok) {
        return json({
          error: "Gemini API error",
          details: result.error?.message || "Request failed"
        }, response.status);
      }

      const reply =
        result.candidates?.[0]?.content?.parts
          ?.map(part => part.text || "")
          .join("") || "";

      if (!reply) {
        return json({ error: "Empty AI response" }, 502);
      }

      return json({ reply });

    } catch (error) {
      return json({
        error: "Server error",
        details: error.message
      }, 500);
    }
  }
};
