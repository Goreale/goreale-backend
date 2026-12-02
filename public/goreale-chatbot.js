
(() => {
    "use strict";

    // Prevent duplicate initialization
    if (window.GOREALE_CHATBOT_INITIALIZED) return;
    window.GOREALE_CHATBOT_INITIALIZED = true;

    const API = "https://goreale-backend.onrender.com/api/chat";

    // Preserve the existing conversation during the page session
    const history = [];

    function initializeChatbot() {
        const launcher = document.getElementById("goreale-chatbot-button");

        if (!launcher) {
            console.error("GOREALE chatbot: Existing button not found.");
            window.GOREALE_CHATBOT_INITIALIZED = false;
            return;
        }

        // Style the existing SVG button
        Object.assign(launcher.style, {
            position: "fixed",
            right: "22px",
            bottom: "22px",
            width: "62px",
            height: "62px",
            borderRadius: "50%",
            border: "2px solid #F5F5DC",
            background: "#355E3B",
            color: "#F5F5DC",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            cursor: "pointer",
            zIndex: "99999",
            boxShadow: "0 4px 14px rgba(0,0,0,0.25)",
            pointerEvents: "auto"
        });

        launcher.style.webkitTapHighlightColor = "transparent";

        // Chat panel
        const panel = document.createElement("section");
        panel.id = "gai-chat-panel";

        Object.assign(panel.style, {
            position: "fixed",
            right: "20px",
            bottom: "96px",
            width: "min(370px, calc(100vw - 30px))",
            height: "min(520px, calc(100vh - 125px))",
            background: "#F5F5DC",
            border: "1px solid #355E3B",
            borderRadius: "14px",
            boxShadow: "0 6px 25px rgba(0,0,0,0.25)",
            zIndex: "99998",
            display: "none",
            flexDirection: "column",
            overflow: "hidden",
            fontFamily: "Arial, sans-serif"
        });

        panel.innerHTML = `
            <header style="
                background:#355E3B;
                color:#F5F5DC;
                padding:15px;
                display:flex;
                justify-content:space-between;
                align-items:center;
            ">
                <strong>GOREALE AI Assistant</strong>
                <button id="gai-chat-close"
                    type="button"
                    aria-label="Close chatbot"
                    style="
                        background:transparent;
                        border:0;
                        color:white;
                        font-size:25px;
                        cursor:pointer;
                    ">×</button>
            </header>

            <div id="gai-chat-messages" style="
                flex:1;
                overflow-y:auto;
                padding:14px;
                display:flex;
                flex-direction:column;
                gap:10px;
            ">
                <div style="
                    background:white;
                    padding:11px;
                    border-radius:10px;
                    align-self:flex-start;
                    max-width:90%;
                ">
                    Hello! Welcome to GOREALE Agricultural Innovators.
                    How can I help you today?
                </div>
            </div>

            <form id="gai-chat-form" style="
                display:flex;
                gap:7px;
                padding:10px;
                border-top:1px solid #ddd;
                background:white;
            ">
                <input
                    id="gai-chat-input"
                    type="text"
                    placeholder="Ask GOREALE AI..."
                    autocomplete="off"
                    required
                    style="
                        flex:1;
                        min-width:0;
                        padding:11px;
                        border:1px solid #ccc;
                        border-radius:8px;
                        font-size:14px;
                    "
                >
                <button type="submit" style="
                    background:#355E3B;
                    color:white;
                    border:0;
                    border-radius:8px;
                    padding:0 15px;
                    cursor:pointer;
                ">Send</button>
            </form>
        `;

        document.body.appendChild(panel);

        const closeButton = panel.querySelector("#gai-chat-close");
        const form = panel.querySelector("#gai-chat-form");
        const input = panel.querySelector("#gai-chat-input");
        const messages = panel.querySelector("#gai-chat-messages");

        function openChat() {
            panel.style.display = "flex";
            launcher.setAttribute("aria-expanded", "true");
            input.focus();
        }

        function closeChat() {
            panel.style.display = "none";
            launcher.setAttribute("aria-expanded", "false");
        }

        // Existing SVG button opens and closes the panel
        launcher.setAttribute("aria-expanded", "false");

        launcher.addEventListener("click", () => {
            if (panel.style.display === "none") {
                openChat();
            } else {
                closeChat();
            }
        });

        closeButton.addEventListener("click", closeChat);

        document.addEventListener("keydown", event => {
            if (event.key === "Escape") closeChat();
        });

        function addMessage(content, sender) {
            const bubble = document.createElement("div");

            Object.assign(bubble.style, {
                padding: "11px",
                borderRadius: "10px",
                maxWidth: "90%",
                whiteSpace: "pre-wrap",
                overflowWrap: "anywhere",
                alignSelf: sender === "user" ? "flex-end" : "flex-start",
                background: sender === "user" ? "#355E3B" : "#FFFFFF",
                color: sender === "user" ? "#FFFFFF" : "#222222"
            });

            bubble.textContent = content;
            messages.appendChild(bubble);
            messages.scrollTop = messages.scrollHeight;

            return bubble;
        }

        function addSources(sources) {
            if (!Array.isArray(sources) || sources.length === 0) return;

            const container = document.createElement("div");

            Object.assign(container.style, {
                alignSelf: "flex-start",
                maxWidth: "90%",
                fontSize: "13px",
                padding: "8px"
            });

            const heading = document.createElement("strong");
            heading.textContent = "Website sources:";
            container.appendChild(heading);

            const list = document.createElement("ul");
            list.style.paddingLeft = "20px";

            sources.forEach(source => {
                const item = document.createElement("li");
                const link = document.createElement("a");

                const url = typeof source === "string"
                    ? source
                    : source.url;

                const title = typeof source === "string"
                    ? source
                    : (source.title || source.name || url);

                try {
                    const parsed = new URL(url, window.location.origin);

                    if (!["http:", "https:"].includes(parsed.protocol)) return;

                    link.href = parsed.href;
                    link.textContent = title;
                    link.target = "_blank";
                    link.rel = "noopener noreferrer";

                    item.appendChild(link);
                    list.appendChild(item);
                } catch (error) {
                    console.warn("Invalid chatbot source:", source);
                }
            });

            if (list.children.length) {
                container.appendChild(list);
                messages.appendChild(container);
                messages.scrollTop = messages.scrollHeight;
            }
        }

        form.addEventListener("submit", async event => {
            event.preventDefault();

            const message = input.value.trim();
            if (!message) return;

            addMessage(message, "user");
            input.value = "";
            input.disabled = true;

            const loading = addMessage("Thinking...", "assistant");

            try {
                const response = await fetch(API, {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify({
                        message,
                        history: history.slice(-8)
                    })
                });

                const data = await response.json();

                if (!response.ok || data.success === false) {
                    throw new Error(
                        data.error || data.message || "Chat request failed."
                    );
                }

                const answer =
                    data.answer ||
                    data.response ||
                    data.reply ||
                    "I couldn't generate a response. Please try again.";

                loading.textContent = answer;

                history.push(
                    { role: "user", content: message },
                    { role: "assistant", content: answer }
                );

                addSources(data.sources);

            } catch (error) {
                console.error("GOREALE chatbot error:", error);
                loading.textContent =
                    "Sorry, I couldn't connect to the assistant. Please try again.";
            } finally {
                input.disabled = false;
                input.focus();
                messages.scrollTop = messages.scrollHeight;
            }
        });
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initializeChatbot);
    } else {
        initializeChatbot();
    }
})();

