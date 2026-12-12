const HEADERS = {
  "Content-Type": "application/json",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS"
};

const MODELS = {
  planner: "openai/gpt-6-luna",
  reviewer: "google/gemini-3.5-flash-lite",
  developer: "anthropic/claude-haiku-5.5"
};

const MAX_BODY = 30000;
const MAX_FILES = 30;
const MAX_FILE_CHARS = 120000;
const MAX_TOTAL_CHARS = 500000;

const send = (statusCode, data) => ({
  statusCode,
  headers: HEADERS,
  body: JSON.stringify(data)
});

async function askModel(apiKey, model, messages, maxTokens) {
  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      "Authorization": "Bearer " + apiKey,
      "Content-Type": "application/json",
      "HTTP-Referer": "https://stellular-phoenix-f3882f.netlify.app",
      "X-Title": "AI MESSENGER File Builder"
    },
    body: JSON.stringify({
      model,
      messages,
      max_tokens: maxTokens,
      temperature: 0.2
    })
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.error) {
    const detail = data.error?.message || data.error || "Provider request failed";
    throw new Error(String(detail).slice(0, 700));
  }

  const content = data.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) {
    throw new Error("The AI returned an empty response for " + model);
  }
  return content.trim();
}

function extractFiles(raw) {
  let text = raw.trim();
  text = text.replace(/^\uFEFF/, "");
  text = text.replace(/^\x60{3}(?:json)?\s*/i, "").replace(/\s*\x60{3}$/i, "");

  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    const firstArray = text.indexOf("[");
    const lastArray = text.lastIndexOf("]");
    const firstObject = text.indexOf("{");
    const lastObject = text.lastIndexOf("}");
    if (firstArray >= 0 && lastArray > firstArray) {
      parsed = JSON.parse(text.slice(firstArray, lastArray + 1));
    } else if (firstObject >= 0 && lastObject > firstObject) {
      parsed = JSON.parse(text.slice(firstObject, lastObject + 1));
    } else {
      throw new Error("Claude did not return valid JSON. Please try a shorter task.");
    }
  }

  const files = Array.isArray(parsed) ? parsed : parsed.files;
  if (!Array.isArray(files) || files.length === 0) {
    throw new Error("No files were returned by Claude.");
  }
  if (files.length > MAX_FILES) {
    throw new Error("The generated project exceeded the " + MAX_FILES + " file limit.");
  }

  let total = 0;
  const clean = files.map((file, index) => {
    if (!file || typeof file.name !== "string" || typeof file.content !== "string") {
      throw new Error("Invalid file item at position " + (index + 1));
    }
    const name = file.name.replace(/\\/g, "/").trim();
    if (!name || name.startsWith("/") || /^[a-zA-Z]:/.test(name) ||
        name.split("/").some(part => !part || part === "." || part === "..") ||
        !/^[a-zA-Z0-9._/-]+$/.test(name)) {
      throw new Error("Unsafe or invalid file path: " + name);
    }
    if (file.content.length > MAX_FILE_CHARS) {
      throw new Error("File is too large: " + name);
    }
    total += file.content.length;
    return { name, content: file.content };
  });

  if (total > MAX_TOTAL_CHARS) {
    throw new Error("The complete project is too large. Ask Claude to generate a smaller project.");
  }
  const names = new Set();
  for (const file of clean) {
    if (names.has(file.name)) throw new Error("Duplicate file path: " + file.name);
    names.add(file.name);
  }
  return clean;
}

export const handler = async (event) => {
  if (event.httpMethod === "OPTIONS") return send(200, { success: true });
  if (event.httpMethod === "GET") {
    return send(200, { success: true, message: "AI MESSENGER File Builder backend is running." });
  }
  if (event.httpMethod !== "POST") return send(405, { success: false, error: "Method not allowed." });

  try {
    const rawBody = event.body || "";
    if (rawBody.length > MAX_BODY) return send(413, { success: false, error: "Task is too large. Shorten the prompt." });

    const apiKey = process.env.OPENROUTER_API_KEY;
    if (!apiKey) return send(500, { success: false, error: "OPENROUTER_API_KEY is missing in Netlify environment variables." });

    let body;
    try { body = JSON.parse(rawBody || "{}"); }
    catch { return send(400, { success: false, error: "Invalid JSON request." }); }

    const task = typeof body.task === "string" ? body.task.trim() : "";
    if (!task) return send(400, { success: false, error: "Enter a project task first." });
    if (task.length > 12000) return send(413, { success: false, error: "Task must be 12,000 characters or less." });

    const plan = await askModel(apiKey, MODELS.planner, [
      { role: "system", content: "You are the ChatGPT planning role in a software team. Produce a clear, practical implementation plan. Specify architecture, file tree, features, UI, data flow, and testing. Do not claim to have edited GitHub or deployed anything." },
      { role: "user", content: task }
    ], 1800);

    const review = await askModel(apiKey, MODELS.reviewer, [
      { role: "system", content: "You are the Gemini reviewer. Critically review the proposed software plan, identify missing requirements and risks, then provide an improved concise plan. Do not claim implementation has happened." },
      { role: "user", content: "Original task:\n" + task + "\n\nChatGPT plan:\n" + plan }
    ], 1800);

    const generated = await askModel(apiKey, MODELS.developer, [
      { role: "system", content: "You are Claude, the implementation developer. Return ONLY valid JSON, no markdown fences and no commentary. Schema: {\"files\":[{\"name\":\"index.html\",\"content\":\"complete file source\"}]}. Generate a complete working project matching the task. Use relative paths, include every required file, and ensure files reference each other correctly. Do not include absolute paths or ../. Keep project scope practical. Never claim files were committed or deployed." },
      { role: "user", content: "Build this project.\n\nTASK:\n" + task + "\n\nCHATGPT PLAN:\n" + plan + "\n\nGEMINI REVIEW:\n" + review + "\n\nReturn JSON only with a files array." }
    ], 9000);

    const files = extractFiles(generated);
    return send(200, {
      success: true,
      workflow: { planner: "success", reviewer: "success", developer: "success" },
      plan,
      review,
      files
    });
  } catch (error) {
    return send(502, { success: false, error: error.message || "File Builder request failed." });
  }
};
