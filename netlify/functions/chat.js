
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
      message: "AI MESSENGER discussion backend is running."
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
    const userMessage = body.message;

    if (
      typeof userMessage !== "string" ||
      !userMessage.trim()
    ) {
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

    const teamReplies = [];

    async function askAI(ai, messages) {
      try {
        const result = await fetch(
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

        const data = await result.json();

        if (!result.ok || data.error) {
          return {
            name: ai.name,
            text: "API Error: " +
              JSON.stringify(data.error || data).slice(0, 1000),
            status: "error"
          };
        }

        const text =
          data.choices?.[0]?.message?.content;

        if (!text) {
          return {
            name: ai.name,
            text: "Empty AI response.",
            status: "error"
          };
        }

        return {
          name: ai.name,
          text,
          status: "success"
        };

      } catch (error) {
        return {
          name: ai.name,
          text: "Request failed: " + error.message,
          status: "error"
        };
      }
    }

    // ROUND 1: All AIs answer the user.
    const roundOne = await Promise.all(
      models.map(ai => {
        const messages = [
          {
            role: "system",
            content:
              "You are " + ai.name +
              ", a member of AI MESSENGER. " +
              "Answer the user's message helpfully."
          },
          ...history,
          {
            role: "user",
            content: userMessage.trim()
          }
        ];

        return askAI(ai, messages);
      })
    );

    teamReplies.push(
      ...roundOne.map(reply => ({
        ...reply,
        round: 1
      }))
    );

    // ROUND 2: Each AI reviews the other AI responses.
    const successfulReplies = roundOne.filter(
      reply => reply.status === "success"
    );

    if (successfulReplies.length >= 2) {
      const discussion = successfulReplies
        .map(reply =>
          reply.name + " said: " + reply.text
        )
        .join("\n\n");

      const roundTwo = await Promise.all(
        models.map(async ai => {
          const ownReply = successfulReplies.find(
            reply => reply.name === ai.name
          );

          if (!ownReply) {
            return {
              name: ai.name,
              text: "Skipped because the first response failed.",
              status: "error",
              round: 2
            };
          }

          const messages = [
            {
              role: "system",
              content:
                "You are " + ai.name +
                " in a collaborative AI team. " +
                "Review the other assistants' answers. " +
                "Identify useful ideas, disagreements and improvements. " +
                "Give your own concise opinion. Do not simply repeat them."
            },
            {
              role: "user",
              content:
                "Original user message:\n" +
                userMessage +
                "\n\nTeam discussion:\n" +
                discussion +
                "\n\nNow give your review and contribution."
            }
          ];

          const reply = await askAI(ai, messages);

          return {
            ...reply,
            round: 2
          };
        })
      );

      teamReplies.push(...roundTwo);
    }

    return send(200, {
      success: true,
      discussion: true,
      rounds: 2,
      replies: teamReplies
    });

  } catch (error) {
    return send(500, {
      success: false,
      error: error.message || "Internal server error"
    });
  }
};
