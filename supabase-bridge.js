(function () {
  const config = window.AI_MESSENGER_SUPABASE;
  if (!window.supabase || !config) {
    console.error("Supabase client/config failed to load.");
    return;
  }

  const db = window.supabase.createClient(config.url, config.publishableKey);
  let currentUser = null;
  let currentConversationId = null;
  let authReady = false;

  const aside = document.querySelector("aside");
  const panel = document.createElement("section");
  panel.className = "supabase-auth";
  panel.innerHTML = `
    <h3>SUPABASE ACCOUNT</h3>
    <p id="sbAccountStatus" class="muted">Not signed in</p>
    <input id="sbEmail" type="email" autocomplete="email" placeholder="Email address" aria-label="Email address">
    <input id="sbPassword" type="password" autocomplete="current-password" placeholder="Password" aria-label="Password">
    <button id="sbGoogle" class="google-button" type="button"><span aria-hidden="true">G</span> CONTINUE WITH GOOGLE</button>
    <button id="sbSignIn" type="button">SIGN IN</button>
    <button id="sbSignUp" class="secondary" type="button">CREATE ACCOUNT</button>
    <button id="sbSignOut" class="secondary hidden" type="button">SIGN OUT</button>
    <p class="tiny muted">Sign in to save and sync your AI chat history.</p>
  `;
  aside.insertBefore(panel, aside.querySelector("h3"));

  const status = (message) => {
    document.getElementById("sbAccountStatus").textContent = message;
  };

  async function loadLatestConversation() {
    currentConversationId = null;
    const { data: conversations, error } = await db
      .from("messenger_conversations")
      .select("id")
      .eq("user_id", currentUser.id)
      .order("updated_at", { ascending: false })
      .limit(1);
    if (error) throw error;
    if (!conversations || !conversations.length) return;

    currentConversationId = conversations[0].id;
    const { data: rows, error: messageError } = await db
      .from("messenger_messages")
      .select("role,speaker,content")
      .eq("conversation_id", currentConversationId)
      .order("created_at", { ascending: true })
      .limit(100);
    if (messageError) throw messageError;

    const chat = document.getElementById("chat");
    chat.replaceChildren();
    conversationHistory.length = 0;
    (rows || []).forEach(row => {
      const type = row.role === "user" ? "user" : row.role === "system" ? "system" : "ai";
      addMessage(row.speaker || (row.role === "user" ? "YOU" : "AI"), row.content, type);
      if (row.role === "user" || row.role === "assistant") {
        window.conversationHistory.push({ role: row.role, content: row.role === "assistant" ? row.speaker + ": " + row.content : row.content });
      }
    });
    status("Signed in · Chat history loaded");
  }

  async function signInWithGoogle() {
    status("Connecting to Google...");
    const { error } = await db.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: window.location.origin + window.location.pathname
      }
    });
    if (error) status("Google sign-in: " + error.message);
  }

  async function signIn() {
    const email = document.getElementById("sbEmail").value.trim();
    const password = document.getElementById("sbPassword").value;
    if (!email || !password) return status("Enter your email and password.");
    status("Signing in...");
    const { error } = await db.auth.signInWithPassword({ email, password });
    if (error) status(error.message);
  }

  async function signUp() {
    const email = document.getElementById("sbEmail").value.trim();
    const password = document.getElementById("sbPassword").value;
    if (!email || !password) return status("Enter your email and password.");
    if (password.length < 8) return status("Use a password with at least 8 characters.");
    status("Creating account...");
    const { data, error } = await db.auth.signUp({ email, password });
    if (error) return status(error.message);
    if (!data.session) status("Check your email to confirm your account, then sign in.");
    else status("Account created.");
  }

  async function signOut() {
    const { error } = await db.auth.signOut();
    if (error) status(error.message);
  }

  document.getElementById("sbGoogle").addEventListener("click", signInWithGoogle);
  document.getElementById("sbSignIn").addEventListener("click", signIn);
  document.getElementById("sbSignUp").addEventListener("click", signUp);
  document.getElementById("sbSignOut").addEventListener("click", signOut);

  db.auth.onAuthStateChange((_event, session) => {
    currentUser = session?.user || null;
    document.getElementById("sbGoogle").classList.toggle("hidden", !!currentUser);
    document.getElementById("sbSignIn").classList.toggle("hidden", !!currentUser);
    document.getElementById("sbSignUp").classList.toggle("hidden", !!currentUser);
    document.getElementById("sbSignOut").classList.toggle("hidden", !currentUser);
    document.getElementById("sbEmail").classList.toggle("hidden", !!currentUser);
    document.getElementById("sbPassword").classList.toggle("hidden", !!currentUser);
    if (!currentUser) {
      currentConversationId = null;
      status("Not signed in · Chat history won't sync");
      authReady = true;
      return;
    }
    status("Signed in · Loading chat history...");
    Promise.resolve().then(async () => {
      try {
        await loadLatestConversation();
      } catch (error) {
        status("History error: " + error.message);
      }
      authReady = true;
    });
  });

  const originalSendMessage = window.sendMessage;
  window.sendMessage = async function () {
    if (!authReady) {
      document.getElementById("status").textContent = "Connecting to Supabase...";
      return;
    }
    if (!currentUser) {
      status("Please sign in to use cloud chat history.");
      document.getElementById("status").textContent = "Sign in with your Supabase account first.";
      return;
    }
    const before = conversationHistory.length;
    await originalSendMessage();
    const added = conversationHistory.slice(before);
    if (!added.length) return;

    try {
      if (!currentConversationId) {
        const firstUser = added.find(item => item.role === "user");
        const title = (firstUser?.content || "New conversation").slice(0, 80);
        const { data, error } = await db
          .from("messenger_conversations")
          .insert({ user_id: currentUser.id, title })
          .select("id")
          .single();
        if (error) throw error;
        currentConversationId = data.id;
      }

      const records = added.map(item => {
        const isUser = item.role === "user";
        const raw = item.content || "";
        const separator = raw.indexOf(": ");
        const speaker = isUser ? "YOU" : (separator > -1 ? raw.slice(0, separator) : "AI");
        const content = isUser || separator < 0 ? raw : raw.slice(separator + 2);
        return {
          conversation_id: currentConversationId,
          user_id: currentUser.id,
          role: item.role,
          speaker: speaker.slice(0, 40),
          content: content.slice(0, 100000)
        };
      });
      const { error: insertError } = await db.from("messenger_messages").insert(records);
      if (insertError) throw insertError;
      await db.from("messenger_conversations")
        .update({ updated_at: new Date().toISOString() })
        .eq("id", currentConversationId)
        .eq("user_id", currentUser.id);
      status("Signed in · Chat saved to Supabase");
    } catch (error) {
      status("Cloud save error: " + error.message);
    }
  };

  window.aiMessengerSupabase = db;
})();
