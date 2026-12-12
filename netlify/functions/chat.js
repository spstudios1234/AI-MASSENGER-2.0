
export const handler = async (event) => {
  const headers = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "POST, GET, OPTIONS"
  };

  const response = (statusCode, data) => ({
    statusCode,
    headers,
    body: JSON.stringify(data)
  });

  if (event.httpMethod === "OPTIONS") {
    return response(200, { success: true });
  }

  if (event.httpMethod === "GET") {
    return response(200, {
      success: true,
      message: "AI MESSENGER backend is running."
    });
  }

  if (event.httpMethod !== "POST") {
    return response(405, { error: "Method not allowed" });
  }

  try {
    const apiKey = process.env.OPENROUTER_API_KEY;

    if (!apiKey) {
      return response(500, {
        error: "OPENROUTER_API_KEY is missing in Netlify."
      });
    }

    const body = JSON.parse(event.body || "{}");
    const message = body.message;

    if (!message || typeof message !== "string") {
      return response(400, { error: "Message is required." });
    }

    const models = [
      { name: "ChatGPT", model: "openai/gpt-6-luna" },
      { name: "Claude", model: "anthropic/claude-haiku-5.5" },
      { name: "Gemini", model: "google/gemini-3.5-flash-lite" }
    ];

    const history = Array.isArray(body.history)
      ? body.history.slice(-12)
      : [];

    const messages = [
      {
        role: "system",
        content: "You are part of AI MESSENGER, a collaborative AI team. Answer helpfully and clearly. You can read previous messages from the other AI assistants."
      },
      ...history.filter(item =>
        item &&
        ["user", "assistant"].includes(item.role) &&
        typeof item.content === "string"
      ),
      { role: "user", content: message }
    ];

    const replies = [];

    for (const ai of models) {
      try {
        const apiResponse = await fetch(
          "https://openrouter.ai/api/v1/chat/completions",
          {
            method: "POST",
            headers: {
              "Authorization": `Bearer ${apiKey}`,
              "Content-Type": "application/json",
              "HTTP-Referer": "https://stellular-phoenix-f3882f.netlify.app",
              "X-Title": "AI MESSENGER"
            },
            body: JSON.stringify({
              model: ai.model,
              messages,
              max_tokens: 400,
              temperature: 0.7
            })
          }
        );

        const data = await apiResponse.json();

        if (!apiResponse.ok || data.error) {
          const err = data.error || {};
          const detail =
            typeof err.message === "string"
              ? err.message
              : JSON.stringify(err);

          replies.push({
            name: ai.name,
            text: `Provider error: ${detail} (HTTP ${apiResponse.status})`,
            status: "error"
          });
          continue;
        }

        const reply =
          data.choices?.[0]?.message?.content ||
          "The AI returned an empty response.";

        replies.push({
          name: ai.name,
          text: reply,
          status: "success"
        });

        messages.push({
          role: "assistant",
          content: `${ai.name}: ${reply}`
        });

      } catch (error) {
        replies.push({
          name: ai.name,
          text: `Request failed: ${error.message}`,
          status: "error"
        });
      }
    }

    return response(200, {
      success: true,
      replies
    });

  } catch (error) {
    return response(500, {
      error: error.message || "Internal server error"
    });
  }
};
