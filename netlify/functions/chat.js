
export const handler = async (event) => {
  const headers = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS"
  };

  const send = (statusCode, data) => ({
    statusCode,
    headers,
    body: JSON.stringify(data)
  });

  if (event.httpMethod === "OPTIONS") {
    return send(200, { success: true });
  }

  if (event.httpMethod === "GET") {
    return send(200, {
      success: true,
      message: "AI MESSENGER backend is running."
    });
  }

  if (event.httpMethod !== "POST") {
    return send(405, { error: "Method not allowed" });
  }

  try {
    const apiKey = process.env.OPENROUTER_API_KEY;

    if (!apiKey) {
      return send(500, {
        error: "OPENROUTER_API_KEY is missing in Netlify."
      });
    }

    let body;

    try {
      body = JSON.parse(event.body || "{}");
    } catch {
      return send(400, { error: "Invalid JSON request." });
    }

    const message = body.message;

    if (typeof message !== "string" || !message.trim()) {
      return send(400, { error: "Message is required." });
    }

    const models = [
      {
        name: "ChatGPT",
        model: "openai/gpt-6-luna"
      },
      {
        name: "Claude",
        model: "anthropic/claude-haiku-5.5"
      },
      {
        name: "Gemini",
        model: "google/gemini-3.5-flash-lite"
      }
    ];

    const history = Array.isArray(body.history)
      ? body.history
          .filter(item =>
            item &&
            ["user", "assistant"].includes(item.role) &&
            typeof item.content === "string"
          )
          .slice(-12)
      : [];

    const messages = [
      {
        role: "system",
        content:
          "You are a member of AI MESSENGER, a collaborative AI team. " +
          "Help the user clearly and accurately. " +
          "You can see previous messages from other AI team members. " +
          "Build on their ideas and provide your own useful contribution."
      },
      ...history,
      {
        role: "user",
        content: message.trim()
      }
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
              "HTTP-Referer":
                "https://stellular-phoenix-f3882f.netlify.app",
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
          const errorDetails = JSON.stringify(
            data.error || data
          ).slice(0, 1200);

          replies.push({
            name: ai.name,
            text:
              `API Error: ${errorDetails} ` +
              `(HTTP ${apiResponse.status})`,
            status: "error"
          });

          continue;
        }

        const reply =
          data.choices?.[0]?.message?.content;

        if (!reply) {
          replies.push({
            name: ai.name,
            text: "The AI returned an empty response.",
            status: "error"
          });

          continue;
        }

        replies.push({
          name: ai.name,
          text: reply,
          status: "success"
        });

        // The next AI can see this AI's response.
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

    return send(200, {
      success: true,
      replies
    });

  } catch (error) {
    return send(500, {
      success: false,
      error: error.message || "Internal server error"
    });
  }
};
