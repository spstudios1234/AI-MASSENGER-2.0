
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
        error: "OPENROUTER_API_KEY is missing."
      });
    }

    const body = JSON.parse(event.body || "{}");
    const message = body.message;

    if (typeof message !== "string" || !message.trim()) {
      return send(400, {
        error: "Message is required."
      });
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

    const sharedContext = [];

    const replies = [];

    for (const ai of models) {
      try {
        const messages = [
          {
            role: "system",
            content:
              "You are " + ai.name +
              ", a member of AI MESSENGER. " +
              "You are collaborating with ChatGPT, Claude and Gemini. " +
              "Read the shared team discussion and provide a helpful response."
          },

          ...history,

          ...sharedContext.map(item => ({
            role: "user",
            content:
              "Previous team member " + item.name +
              " contributed this response:\n" + item.text
          })),

          {
            role: "user",
            content: message.trim()
          }
        ];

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
          const details = JSON.stringify(
            data.error || data
          ).slice(0, 1200);

          replies.push({
            name: ai.name,
            text: `API Error: ${details}`,
            status: "error"
          });

          continue;
        }

        const reply =
          data.choices?.[0]?.message?.content;

        if (!reply) {
          replies.push({
            name: ai.name,
            text: "Empty response from AI.",
            status: "error"
          });

          continue;
        }

        replies.push({
          name: ai.name,
          text: reply,
          status: "success"
        });

        sharedContext.push({
          name: ai.name,
          text: reply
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
