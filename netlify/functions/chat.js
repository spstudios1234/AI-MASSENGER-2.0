
exports.handler = async function (event) {
  const headers = {
    "Content-Type": "application/json",
    "Cache-Control": "no-store"
  };

  if (event.httpMethod !== "POST") {
    return {
      statusCode: 405,
      headers,
      body: JSON.stringify({
        error: "Method not allowed. Use POST."
      })
    };
  }

  const apiKey = process.env.OPENROUTER_API_KEY;

  if (!apiKey) {
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({
        error: "OPENROUTER_API_KEY is missing."
      })
    };
  }

  try {
    const body = JSON.parse(event.body || "{}");
    const message = body.message;
    const history = Array.isArray(body.history)
      ? body.history
      : [];

    if (
      typeof message !== "string" ||
      !message.trim()
    ) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({
          error: "Please enter a message."
        })
      };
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

    const messages = [
      {
        role: "system",
        content:
          "You are part of AI MESSENGER, a collaborative AI team. " +
          "Answer helpfully and clearly. Consider the user's message " +
          "and the other AI team members' previous replies."
      }
    ];

    for (const item of history.slice(-12)) {
      if (
        item &&
        ["user", "assistant"].includes(item.role) &&
        typeof item.content === "string"
      ) {
        messages.push({
          role: item.role,
          content: item.content.slice(0, 4000)
        });
      }
    }

    messages.push({
      role: "user",
      content: message.trim().slice(0, 4000)
    });

    const replies = [];

    for (const ai of models) {
      try {
        const response = await fetch(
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
              messages: messages,
              max_tokens: 400,
              temperature: 0.7
            })
          }
        );

        const data = await response.json();

        if (!response.ok || data.error) {
          const errorMessage =
            data.error?.message || "Provider request failed";

          const errorCode =
            data.error?.code || response.status;

          const errorType =
            data.error?.metadata?.error_type || "Unknown";

          throw new Error(
            `${errorMessage} (Code: ${errorCode}, Type: ${errorType})`
          );
        }

        const reply =
          data.choices?.[0]?.message?.content;

        if (!reply) {
          throw new Error("Empty response from provider.");
        }

        replies.push({
          name: ai.name,
          text: reply,
          status: "success"
        });

        // Next AI can see the previous AI's answer.
        messages.push({
          role: "assistant",
          content: `${ai.name}: ${reply}`
        });

      } catch (error) {
        console.error(`${ai.name} error:`, error.message);

        replies.push({
          name: ai.name,
          text: `Unable to respond: ${error.message}`,
          status: "error"
        });

        // Let the next AI know a teammate was unavailable.
        messages.push({
          role: "assistant",
          content:
            `${ai.name} could not respond. Continue helping the user.`
        });
      }
    }

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        success: true,
        replies: replies
      })
    };

  } catch (error) {
    console.error("AI MESSENGER backend error:", error);

    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({
        error: error.message || "Internal server error."
      })
    };
  }
};
