
const chat = document.getElementById("chat");
const statusBox = document.getElementById("status");

let conversationHistory = [];

function addMessage(name, message, type) {
  const div = document.createElement("div");
  div.className = "message " + type;

  const title = document.createElement("strong");
  title.textContent = name;

  const content = document.createElement("span");
  content.textContent = message;

  div.append(title, document.createElement("br"), content);
  chat.appendChild(div);
  chat.scrollTop = chat.scrollHeight;
}

function showSettings() {
  document.getElementById("settings").classList.toggle("open");
}

function saveSettings() {
  const url = document.getElementById("apiUrl").value.trim();

  if (url && !url.startsWith("https://")) {
    alert("Enter a valid HTTPS backend URL");
    return;
  }

  localStorage.setItem(
    "AI_MESSENGER_BACKEND",
    url || window.location.origin + "/.netlify/functions/chat"
  );

  showSettings();
  statusBox.textContent = "Backend URL saved.";
}

async function sendMessage() {
  const input = document.getElementById("message");
  const message = input.value.trim();

  if (!message) return;

  const backend =
    localStorage.getItem("AI_MESSENGER_BACKEND") ||
    window.location.origin + "/.netlify/functions/chat";

  addMessage("YOU", message, "user");
  conversationHistory.push({
    role: "user",
    content: message
  });

  input.value = "";
  statusBox.textContent = "AI TEAM IS THINKING...";

  const sendButton = document.getElementById("send");
  sendButton.disabled = true;

  try {
    const response = await fetch(backend, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        message,
        history: conversationHistory.slice(-12)
      })
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "API request failed");
    }

    for (const reply of data.replies || []) {
      addMessage(reply.name, reply.text, "ai");

      conversationHistory.push({
        role: "assistant",
        content: `${reply.name}: ${reply.text}`
      });
    }

    statusBox.textContent = "AI TEAM FINISHED.";

  } catch (error) {
    addMessage("SYSTEM", error.message, "system");
    statusBox.textContent = "Connection error.";
  } finally {
    sendButton.disabled = false;
  }
}
