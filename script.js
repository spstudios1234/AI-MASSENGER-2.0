
const chat = document.getElementById("chat");
const statusBox = document.getElementById("status");

function addMessage(name, message, type) {
  const div = document.createElement("div");
  div.className = "message " + type;

  const title = document.createElement("strong");
  title.textContent = name + "\n";

  const content = document.createElement("span");
  content.textContent = message;

  div.append(title, content);
  chat.appendChild(div);
  chat.scrollTop = chat.scrollHeight;
}

function showSettings() {
  document.getElementById("settings").classList.toggle("open");
}

function saveSettings() {
  const url = document.getElementById("apiUrl").value.trim();

  if (!url.startsWith("https://")) {
    alert("Enter a valid HTTPS backend URL");
    return;
  }

  localStorage.setItem("AI_MESSENGER_BACKEND", url);
  showSettings();
  statusBox.textContent = "Backend URL saved.";
}

async function sendMessage() {
  const input = document.getElementById("message");
  const message = input.value.trim();

  if (!message) return;

  const backend = localStorage.getItem("AI_MESSENGER_BACKEND");

  if (!backend) {
    alert("First configure your API backend.");
    showSettings();
    return;
  }

  addMessage("YOU", message, "user");
  input.value = "";

  statusBox.textContent = "AI TEAM IS THINKING...";
  document.getElementById("send").disabled = true;

  try {
    const response = await fetch(backend + "/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message })
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "API request failed");
    }

    for (const reply of data.replies || []) {
      addMessage(reply.name, reply.text, "ai");
    }

    statusBox.textContent = "AI TEAM FINISHED.";

  } catch (error) {
    addMessage("SYSTEM", error.message, "system");
    statusBox.textContent = "Connection error.";
  } finally {
    document.getElementById("send").disabled = false;
  }
}
