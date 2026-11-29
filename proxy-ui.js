(function () {
  if (window.__PAKE_PROXY_UI__) return;
  window.__PAKE_PROXY_UI__ = true;

  function invoke(cmd, args) {
    if (
      window.__PAKE_NATIVE__ &&
      window.__PAKE_NATIVE__.core &&
      typeof window.__PAKE_NATIVE__.core.invoke === "function"
    ) {
      return window.__PAKE_NATIVE__.core.invoke(cmd, args);
    }
    return Promise.reject(new Error("Native bridge unavailable"));
  }

  function normalizeProxyInput(raw) {
    const val = (raw || "").trim();
    if (!val) return "";
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(val)) return val;
    return "socks5://" + val;
  }

  function mountUI() {
    if (!document.body) {
      setTimeout(mountUI, 150);
      return;
    }

    const host = document.createElement("div");
    host.id = "pake-proxy-switcher-host";
    const shadow = host.attachShadow({ mode: "closed" });

    shadow.innerHTML = `
      <style>
        * { box-sizing: border-box; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; }
        .pill {
          position: fixed;
          bottom: 14px;
          left: 14px;
          z-index: 2147483647;
          display: flex;
          align-items: center;
          gap: 7px;
          padding: 6px 12px;
          border-radius: 999px;
          background: rgba(18, 20, 26, 0.88);
          color: #e5e7eb;
          border: 1px solid rgba(255, 255, 255, 0.14);
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
          backdrop-filter: blur(8px);
          box-shadow: 0 4px 16px rgba(0, 0, 0, 0.45);
          transition: transform 0.15s, border-color 0.15s;
          user-select: none;
          max-width: 170px;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .pill:hover { transform: translateY(-1px); border-color: rgba(255, 255, 255, 0.3); }
        .dot {
          width: 8px;
          height: 8px;
          border-radius: 50%;
          background: #6b7280;
        }
        .dot.active {
          background: #22c55e;
          box-shadow: 0 0 8px rgba(34, 197, 94, 0.75);
        }
        .panel {
          position: fixed;
          bottom: 54px;
          left: 14px;
          z-index: 2147483647;
          width: 310px;
          padding: 14px;
          border-radius: 12px;
          background: #13161d;
          color: #f3f4f6;
          border: 1px solid rgba(255, 255, 255, 0.14);
          box-shadow: 0 14px 36px rgba(0, 0, 0, 0.65);
          display: none;
        }
        .panel.open { display: block; }
        .header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 10px;
        }
        .title { font-size: 13px; font-weight: 700; }
        .hint { font-size: 11px; color: #9ca3af; }
        .input {
          width: 100%;
          padding: 8px 10px;
          border-radius: 8px;
          border: 1px solid rgba(255, 255, 255, 0.16);
          background: #0b0d12;
          color: #fff;
          font-size: 12px;
          outline: none;
          margin-bottom: 8px;
        }
        .input:focus { border-color: #f59e0b; }
        .presets {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
          margin-bottom: 10px;
        }
        .chip {
          padding: 4px 8px;
          border-radius: 6px;
          background: rgba(255, 255, 255, 0.07);
          border: 1px solid rgba(255, 255, 255, 0.1);
          color: #d1d5db;
          font-size: 11px;
          cursor: pointer;
        }
        .chip:hover { background: rgba(255, 255, 255, 0.14); }
        .actions {
          display: flex;
          gap: 8px;
        }
        .btn {
          flex: 1;
          padding: 7px 10px;
          border-radius: 8px;
          border: none;
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
        }
        .btn-primary { background: #f59e0b; color: #111827; }
        .btn-primary:hover { background: #fbbf24; }
        .btn-secondary { background: rgba(255, 255, 255, 0.1); color: #e5e7eb; }
        .btn-secondary:hover { background: rgba(255, 255, 255, 0.18); }
        .err {
          margin-top: 8px;
          font-size: 11px;
          color: #f87171;
          display: none;
        }
      </style>
      <div class="pill" id="pill" title="Proxy Settings (Ctrl+Shift+P)">
        <span class="dot" id="dot"></span>
        <span id="pill-text">Proxy: Direct</span>
      </div>
      <div class="panel" id="panel">
        <div class="header">
          <span class="title">SOCKS5 / HTTP Proxy</span>
          <span class="hint">Ctrl+Shift+P</span>
        </div>
        <input class="input" id="proxy-input" placeholder="socks5://127.0.0.1:10808" />
        <div class="presets">
          <button class="chip" data-val="socks5://127.0.0.1:10808">v2rayN :10808</button>
          <button class="chip" data-val="socks5://127.0.0.1:1080">SOCKS5 :1080</button>
          <button class="chip" data-val="http://127.0.0.1:7890">HTTP :7890</button>
        </div>
        <div class="actions">
          <button class="btn btn-secondary" id="btn-direct">Direct</button>
          <button class="btn btn-primary" id="btn-save">Save &amp; Restart</button>
        </div>
        <div class="err" id="err"></div>
      </div>
    `;

    document.body.appendChild(host);

    const pill = shadow.getElementById("pill");
    const dot = shadow.getElementById("dot");
    const pillText = shadow.getElementById("pill-text");
    const panel = shadow.getElementById("panel");
    const input = shadow.getElementById("proxy-input");
    const btnDirect = shadow.getElementById("btn-direct");
    const btnSave = shadow.getElementById("btn-save");
    const errEl = shadow.getElementById("err");

    function updateStatus(url) {
      if (url) {
        dot.classList.add("active");
        pillText.textContent = url.replace(/^socks5:\/\//i, "SOCKS5 ");
      } else {
        dot.classList.remove("active");
        pillText.textContent = "Proxy: Direct";
      }
      input.value = url || "";
    }

    invoke("get_proxy_config")
      .then((url) => updateStatus(url || ""))
      .catch(() => {});

    function togglePanel() {
      panel.classList.toggle("open");
      if (panel.classList.contains("open")) {
        errEl.style.display = "none";
        input.focus();
      }
    }

    pill.addEventListener("click", togglePanel);

    window.addEventListener("keydown", (e) => {
      if (e.ctrlKey && e.shiftKey && (e.key === "P" || e.key === "p")) {
        e.preventDefault();
        togglePanel();
      }
    });

    shadow.querySelectorAll(".chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        input.value = chip.getAttribute("data-val") || "";
        errEl.style.display = "none";
      });
    });

    function applyProxy(proxyUrl) {
      errEl.style.display = "none";
      invoke("set_proxy_config", { proxyUrl }).catch((err) => {
        errEl.textContent = String(err || "Failed to save proxy");
        errEl.style.display = "block";
      });
    }

    btnDirect.addEventListener("click", () => applyProxy(""));
    btnSave.addEventListener("click", () => {
      applyProxy(normalizeProxyInput(input.value));
    });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        applyProxy(normalizeProxyInput(input.value));
      } else if (e.key === "Escape") {
        panel.classList.remove("open");
      }
    });
  }

  mountUI();
})();
