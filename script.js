const chat = document.getElementById("chat");
const statusBox = document.getElementById("status");
let conversationHistory = [];
let generatedFiles = [];
let selectedFileIndex = -1;
let previewBlobUrl = null;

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

function switchView(viewId) {
  document.querySelectorAll(".view").forEach(view => view.classList.remove("active-view"));
  document.getElementById(viewId).classList.add("active-view");
  document.getElementById("chatTab").classList.toggle("active", viewId === "chatView");
  document.getElementById("builderTab").classList.toggle("active", viewId === "builderView");
}

function showSettings() {
  document.getElementById("settings").classList.toggle("open");
  const saved = localStorage.getItem("AI_MESSENGER_BACKEND") || "";
  document.getElementById("apiUrl").value = saved;
}

function saveSettings() {
  const url = document.getElementById("apiUrl").value.trim();
  if (url && (!url.startsWith("https://") || !url.endsWith("/.netlify/functions/chat"))) {
    alert("Enter the HTTPS chat function URL ending in /.netlify/functions/chat");
    return;
  }
  localStorage.setItem("AI_MESSENGER_BACKEND", url || window.location.origin + "/.netlify/functions/chat");
  showSettings();
  statusBox.textContent = "Backend URL saved.";
}

function getBackendBase() {
  const chatUrl = localStorage.getItem("AI_MESSENGER_BACKEND") ||
    window.location.origin + "/.netlify/functions/chat";
  return chatUrl.replace("/.netlify/functions/chat", "").replace(/\/$/, "");
}

async function sendMessage() {
  const input = document.getElementById("message");
  const message = input.value.trim();
  if (!message) return;
  const backend = localStorage.getItem("AI_MESSENGER_BACKEND") ||
    window.location.origin + "/.netlify/functions/chat";
  addMessage("YOU", message, "user");
  conversationHistory.push({ role: "user", content: message });
  input.value = "";
  statusBox.textContent = "AI TEAM IS THINKING...";
  const sendButton = document.getElementById("send");
  sendButton.disabled = true;
  try {
    const response = await fetch(backend, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message, history: conversationHistory.slice(-12) })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "API request failed");
    for (const reply of data.replies || []) {
      addMessage(reply.name, reply.text, "ai");
      conversationHistory.push({ role: "assistant", content: reply.name + ": " + reply.text });
    }
    statusBox.textContent = "AI TEAM FINISHED.";
  } catch (error) {
    addMessage("SYSTEM", error.message, "system");
    statusBox.textContent = "Connection error.";
  } finally {
    sendButton.disabled = false;
  }
}

function setStep(id, state, label) {
  const element = document.getElementById(id);
  element.className = "workflow-step " + state;
  element.querySelector("span").textContent = label;
}

function setAllSteps(state, label) {
  ["plannerStep", "reviewerStep", "developerStep"].forEach(id => setStep(id, state, label));
}

async function startBuild() {
  const task = document.getElementById("buildTask").value.trim();
  const button = document.getElementById("buildButton");
  const status = document.getElementById("buildStatus");
  if (!task) { status.textContent = "Enter a project task first."; return; }
  button.disabled = true;
  document.getElementById("buildResults").classList.add("hidden");
  setAllSteps("", "Waiting");
  setStep("plannerStep", "running", "Planning...");
  status.textContent = "ChatGPT is planning the project...";
  try {
    const base = getBackendBase();
    const response = await fetch(base + "/.netlify/functions/build", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ task })
    });
    const data = await response.json();
    if (!response.ok || !data.success) throw new Error(data.error || "Build failed.");
    setStep("plannerStep", "done", "Complete");
    setStep("reviewerStep", "done", "Complete");
    setStep("developerStep", "done", "Complete");
    generatedFiles = data.files || [];
    if (!generatedFiles.length) throw new Error("The AI returned no files.");
    selectedFileIndex = 0;
    renderFiles();
    document.getElementById("planText").textContent = data.plan || "";
    document.getElementById("reviewText").textContent = data.review || "";
    document.getElementById("buildResults").classList.remove("hidden");
    showSelectedFile();
    refreshPreview();
    status.textContent = "Project generated: " + generatedFiles.length + " files. Download or preview it below.";
  } catch (error) {
    status.textContent = "Build error: " + error.message;
    const current = ["plannerStep", "reviewerStep", "developerStep"].find(id =>
      document.getElementById(id).classList.contains("running"));
    if (current) setStep(current, "failed", "Failed");
  } finally {
    button.disabled = false;
  }
}

function renderFiles() {
  const list = document.getElementById("fileList");
  list.replaceChildren();
  generatedFiles.forEach((file, index) => {
    const button = document.createElement("button");
    button.className = "file-item" + (index === selectedFileIndex ? " selected" : "");
    button.textContent = file.name;
    button.addEventListener("click", () => {
      selectedFileIndex = index;
      renderFiles();
      showSelectedFile();
    });
    list.appendChild(button);
  });
}

function showSelectedFile() {
  const file = generatedFiles[selectedFileIndex];
  if (!file) return;
  document.getElementById("selectedFileTitle").textContent = file.name;
  document.getElementById("codeViewer").textContent = file.content;
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function downloadSelectedFile() {
  const file = generatedFiles[selectedFileIndex];
  if (!file) return;
  downloadBlob(new Blob([file.content], { type: "text/plain;charset=utf-8" }), file.name.split("/").pop());
}

async function downloadProjectZip() {
  if (!generatedFiles.length) return;
  if (!window.JSZip) {
    document.getElementById("buildStatus").textContent = "ZIP library did not load. Refresh the page and try again.";
    return;
  }
  const button = document.getElementById("zipButton");
  button.disabled = true;
  try {
    const zip = new JSZip();
    generatedFiles.forEach(file => zip.file(file.name, file.content));
    const blob = await zip.generateAsync({ type: "blob" });
    downloadBlob(blob, "ai-messenger-project.zip");
    document.getElementById("buildStatus").textContent = "ZIP download created.";
  } catch (error) {
    document.getElementById("buildStatus").textContent = "ZIP error: " + error.message;
  } finally {
    button.disabled = false;
  }
}

function makePreviewDocument() {
  const htmlFile = generatedFiles.find(file => file.name.toLowerCase() === "index.html") ||
    generatedFiles.find(file => file.name.toLowerCase().endsWith(".html"));
  if (!htmlFile) throw new Error("No HTML file found to preview.");
  let html = htmlFile.content;
  const css = generatedFiles.filter(file => file.name.toLowerCase().endsWith(".css"))
    .map(file => file.content).join("\n");
  const js = generatedFiles.filter(file => file.name.toLowerCase().endsWith(".js"))
    .map(file => file.content).join("\n");
  const styleTag = css ? "<style>\\n" + css.replace(new RegExp("</style", "gi"), "<\\\\/style") + "\\n</style>" : "";
  const scriptTag = js ? "<script>\\n" + js.replace(new RegExp("</script", "gi"), "<\\\\/script") + "\\n</scr" + "ipt>" : "";
  if (new RegExp("<head[^>]*>", "i").test(html)) html = html.replace(new RegExp("<head[^>]*>", "i"), match => match + styleTag);
  else html = "<head>" + styleTag + "</head>" + html;
  if (new RegExp("</body>", "i").test(html)) html = html.replace(new RegExp("</body>", "i"), scriptTag + "</body>");
  else html += scriptTag;
  return html;
}

function refreshPreview() {
  try {
    const documentText = makePreviewDocument();
    document.getElementById("previewFrame").srcdoc = documentText;
    document.getElementById("buildStatus").textContent = "Preview refreshed.";
  } catch (error) {
    document.getElementById("buildStatus").textContent = "Preview error: " + error.message;
  }
}

function openPreview() {
  try {
    const documentText = makePreviewDocument();
    const blob = new Blob([documentText], { type: "text/html" });
    if (previewBlobUrl) URL.revokeObjectURL(previewBlobUrl);
    previewBlobUrl = URL.createObjectURL(blob);
    const opened = window.open(previewBlobUrl, "_blank", "noopener");
    if (!opened) document.getElementById("buildStatus").textContent = "Popup blocked. Use the preview below or allow popups for this site.";
  } catch (error) {
    document.getElementById("buildStatus").textContent = "Preview error: " + error.message;
  }
}

function clearBuilder() {
  document.getElementById("buildTask").value = "";
  document.getElementById("buildResults").classList.add("hidden");
  document.getElementById("buildStatus").textContent = "Ready to build.";
  generatedFiles = [];
  selectedFileIndex = -1;
  document.getElementById("fileList").replaceChildren();
  document.getElementById("codeViewer").textContent = "Generated code will appear here.";
  document.getElementById("previewFrame").srcdoc = "";
  document.getElementById("planText").textContent = "";
  document.getElementById("reviewText").textContent = "";
  setAllSteps("", "Waiting");
}
