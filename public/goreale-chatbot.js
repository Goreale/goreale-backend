/* GOREALE Agricultural Innovators — single multilingual chatbot widget */
(() => {
  "use strict";
  if (window.__GOREALE_CHATBOT_LOADED__) return;
  window.__GOREALE_CHATBOT_LOADED__ = true;

  const API = "https://goreale-backend.onrender.com/api/chat";
  const style = document.createElement("style");
  style.textContent = `
  #gai-chat-launch{position:fixed;right:22px;bottom:22px;z-index:99998;border:0;border-radius:999px;background:#355E3B;color:#fff;padding:14px 19px;font:700 15px Arial;box-shadow:0 5px 22px #0003;cursor:pointer}
  #gai-chat-panel{position:fixed;right:22px;bottom:84px;width:min(370px,calc(100vw - 28px));height:min(570px,calc(100vh - 115px));z-index:99999;background:#fff;border:1px solid #d9dfd7;border-radius:16px;box-shadow:0 12px 40px #0003;display:none;overflow:hidden;font:14px Arial,sans-serif;color:#263329}
  #gai-chat-head{background:#355E3B;color:#fff;padding:15px;display:flex;align-items:center;justify-content:space-between}
  #gai-chat-head strong{font-size:15px} #gai-chat-head small{display:block;opacity:.85;margin-top:4px}
  #gai-chat-close{border:0;background:transparent;color:#fff;font-size:24px;cursor:pointer}
  #gai-chat-log{height:calc(100% - 145px);overflow-y:auto;padding:13px;background:#fafbf8}
  .gai-msg{max-width:88%;padding:10px 12px;margin:8px 0;border-radius:12px;line-height:1.45;white-space:pre-wrap;overflow-wrap:anywhere}
  .gai-user{margin-left:auto;background:#e5efe3}.gai-bot{margin-right:auto;background:#fff;border:1px solid #e5e9e3}
  .gai-sources{font-size:12px;margin-top:8px}.gai-sources a{display:block;color:#355E3B;margin-top:5px;overflow-wrap:anywhere}
  #gai-chat-form{position:absolute;bottom:0;left:0;right:0;display:flex;gap:8px;padding:10px;background:#fff;border-top:1px solid #e4e8e2}
  #gai-chat-input{flex:1;min-width:0;border:1px solid #cbd4c9;border-radius:10px;padding:11px;font:14px Arial;outline-color:#355E3B}
  #gai-chat-send{border:0;border-radius:10px;background:#355E3B;color:#fff;padding:0 15px;font-weight:700;cursor:pointer}
  #gai-chat-send:disabled{opacity:.55;cursor:wait}
  @media(max-width:480px){#gai-chat-launch{right:14px;bottom:14px}#gai-chat-panel{right:10px;bottom:75px;width:calc(100vw - 20px);height:min(590px,calc(100vh - 95px))}}
  `;
  document.head.appendChild(style);

  const launch = document.createElement("button");
  launch.id = "gai-chat-launch"; launch.type = "button"; launch.textContent = "Chat with GOREALE";
  const panel = document.createElement("section"); panel.id = "gai-chat-panel"; panel.setAttribute("aria-label", "GOREALE AI assistant");
  panel.innerHTML = `<div id="gai-chat-head"><div><strong>GOREALE AI Assistant</strong><small>Ask about GOREALE or agriculture · Multilingual</small></div><button id="gai-chat-close" type="button" aria-label="Close chat">×</button></div><div id="gai-chat-log" aria-live="polite"></div><form id="gai-chat-form"><input id="gai-chat-input" maxlength="1500" autocomplete="off" placeholder="Type your question…" aria-label="Your question" required><button id="gai-chat-send" type="submit">Send</button></form>`;
  document.body.append(launch, panel);
  const log = panel.querySelector("#gai-chat-log"), form = panel.querySelector("#gai-chat-form"), input = panel.querySelector("#gai-chat-input"), send = panel.querySelector("#gai-chat-send");
  const history = [];
  function addMessage(text, who, sources = []) {
    const bubble = document.createElement("div"); bubble.className = `gai-msg ${who === "user" ? "gai-user" : "gai-bot"}`; bubble.textContent = text;
    if (sources.length) {
      const wrap = document.createElement("div"); wrap.className = "gai-sources"; wrap.textContent = "Website sources:";
      sources.forEach(source => { try { const u = new URL(source.url); if (u.protocol !== "https:" && u.protocol !== "http:") return; const a = document.createElement("a"); a.href = u.href; a.target = "_blank"; a.rel = "noopener noreferrer"; a.textContent = source.title || u.href; wrap.appendChild(a); } catch {} });
      bubble.appendChild(wrap);
    }
    log.appendChild(bubble); log.scrollTop = log.scrollHeight;
  }
  addMessage("Welcome! Ask me about GOREALE Agricultural Innovators or any agricultural topic. You can write in your preferred language.", "bot");
  launch.addEventListener("click", () => { panel.style.display = "block"; launch.style.display = "none"; input.focus(); });
  panel.querySelector("#gai-chat-close").addEventListener("click", () => { panel.style.display = "none"; launch.style.display = "block"; });
  form.addEventListener("submit", async event => {
    event.preventDefault(); const message = input.value.trim(); if (!message || send.disabled) return;
    addMessage(message, "user"); input.value = ""; send.disabled = true; send.textContent = "…";
    const waiting = document.createElement("div"); waiting.className = "gai-msg gai-bot"; waiting.textContent = "Thinking…"; log.appendChild(waiting); log.scrollTop = log.scrollHeight;
    try {
      const response = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message, history: history.slice(-8) }) });
      const data = await response.json(); waiting.remove();
      if (!response.ok || !data.success) throw new Error(data.message || "The assistant is unavailable.");
      addMessage(data.answer, "bot", data.sources || []);
      history.push({ role: "user", content: message }, { role: "assistant", content: data.answer });
      if (history.length > 12) history.splice(0, history.length - 12);
    } catch (error) { waiting.remove(); addMessage(error.message || "Connection error. Please try again.", "bot"); }
    finally { send.disabled = false; send.textContent = "Send"; input.focus(); }
  });
})();
