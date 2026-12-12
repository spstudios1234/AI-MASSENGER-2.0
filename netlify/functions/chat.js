
exports.handler = async function (event) {
  const headers = {
    "Content-Type": "application/json"
  };

  if (event.httpMethod !== "POST") {
    return {
      statusCode: 405,
      headers,
      body: JSON.stringify({ error: "POST only" })
    };
  }

  const apiKey = process.env.OPENROUTER_API_KEY;

  if (!apiKey) {
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({
        error: "OPENROUTER_API_KEY is missing"
      })
    };
  }

  try {
    const { message, history = [] } =
      JSON.parse(event.body || "{}");

    if (!message || typeof message !== "string") {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({
          error: "Message is required"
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
          "You are a member of AI MESSENGER, a collaborative AI team. Give helpful, clear answers. Consider previous team members' replies."
      },
      ...history
        .filter(item =>
          ["user", "assistant"].includes(item.role)
        )
        .slice(-12)
        .map(item => ({
          role: item.role,
          content: String(item.content).slice(0, 4000)
        })),
      {
        role: "user",
        content: message
      }
    ];

    const replies = [];

    for (const ai of models) {
      try {
        const response = await fetch(
          "https://openrouter.ai/api/v1/chat/completions",
          {
            method: "POST",
            headers: {
              "Authorization": `Bearer ${apiKey}`,
              "Content-Type": "application/json"
            },
            body: JSON.stringify({
              model: ai.model,
              messages,
              max_tokens: 250
            })
          }
        );

        const data = await response.json();

        if (!response.ok) {
          throw new Error(
            data.error?.message || "AI request failed"
          );
        }

        const reply =
          data.choices?.[0]?.message?.content ||
          "No response received.";

        replies.push({
          name: ai.name,
          text: reply
        });

        // The next AI can see this AI's reply.
        messages.push({
          role: "assistant",
          content: `${ai.name}: ${reply}`
        });

      } catch (error) {
        replies.push({
          name: ai.name,
          text: `Unable to respond: ${error.message}`
        });
      }
    }

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({ replies })
    };

  } catch (error) {
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({
        error: "Server error"
      })
    };
  }
};
