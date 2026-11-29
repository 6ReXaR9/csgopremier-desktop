(function () {
  if (!location.hostname.includes("csgopremier.com")) return;
  if (window.__CSGOPREMIER_ENHANCER__) return;
  window.__CSGOPREMIER_ENHANCER__ = true;

  const STORAGE_KEY = "csgopremier_enhancer_cfg_v2";
  const API_BASE = "https://public-api.csgopremier.com/v1";

  const defaultCfg = {
    apiKey: "",
    myPlayerId: "",
    autoAccept: false,
    autoAcceptParty: false,
    autoCopyIp: true,
    showRoomStats: true,
    showMapVeto: true,
    showMyHud: false,
    focusMode: false,
  };

  function loadCfg() {
    try {
      return Object.assign(
        {},
        defaultCfg,
        JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}")
      );
    } catch (_) {
      return { ...defaultCfg };
    }
  }

  function saveCfg(next) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch (_) {}
  }

  let cfg = loadCfg();
  const playerCache = new Map();
  const matchCache = new Map();

  async function apiGet(path) {
    if (!cfg.apiKey) throw new Error("API key not set");
    const res = await fetch(API_BASE + path, {
      headers: {
        Authorization: "Bearer " + cfg.apiKey.trim(),
        "X-API-Key": cfg.apiKey.trim(),
      },
    });
    if (!res.ok) throw new Error(`API ${res.status}`);
    return res.json();
  }

  async function fetchPlayerFull(identifier) {
    const key = String(identifier || "").trim().toLowerCase();
    if (!key) return null;
    if (playerCache.has(key)) return playerCache.get(key);

    const p = (async () => {
      try {
        const isSteamId = /^7656119\d{10}$/.test(key);
        const playerRes = isSteamId
          ? await apiGet(`/players/steam/${key}`)
          : await apiGet(`/players/${encodeURIComponent(key)}`);
        const player = playerRes.data || playerRes;
        if (!player || !player.id) return null;

        const [seasonsRes, matchesRes] = await Promise.all([
          apiGet(`/players/${player.id}/seasons`).catch(() => null),
          apiGet(`/players/${player.id}/matches?limit=15`).catch(() => null),
        ]);

        const seasons = (seasonsRes && seasonsRes.data) || [];
        let seasonDetail = seasons[0] || null;
        if (seasonDetail && seasonDetail.season && seasonDetail.season.number != null) {
          const detailRes = await apiGet(
            `/players/${player.id}/seasons/${seasonDetail.season.number}`
          ).catch(() => null);
          if (detailRes && (detailRes.data || detailRes.maps)) {
            seasonDetail = detailRes.data || detailRes;
          }
        }

        const matches = (matchesRes && matchesRes.data) || [];
        return { player, seasonDetail, matches };
      } catch (_) {
        return null;
      }
    })();

    playerCache.set(key, p);
    return p;
  }

  async function fetchMatchDetail(matchId) {
    if (!matchId || !cfg.apiKey) return null;
    if (matchCache.has(matchId)) return matchCache.get(matchId);
    const p = apiGet(`/matches/${encodeURIComponent(matchId)}`)
      .then((r) => r.data || r)
      .catch(() => null);
    matchCache.set(matchId, p);
    return p;
  }

  // --- Toast & Join Button ---
  function showToast(msg) {
    if (!document.body) return;
    let el = document.getElementById("csgp-enhancer-toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "csgp-enhancer-toast";
      Object.assign(el.style, {
        position: "fixed",
        top: "16px",
        right: "16px",
        zIndex: "2147483647",
        padding: "10px 14px",
        borderRadius: "10px",
        background: "rgba(17, 24, 39, 0.94)",
        color: "#f9fafb",
        border: "1px solid rgba(245, 158, 11, 0.55)",
        fontSize: "12px",
        fontWeight: "600",
        boxShadow: "0 10px 28px rgba(0,0,0,0.5)",
        transition: "opacity 0.2s",
        pointerEvents: "none",
      });
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.style.opacity = "1";
    clearTimeout(el._t);
    el._t = setTimeout(() => {
      el.style.opacity = "0";
    }, 3200);
  }

  function showJoinServerButton(ipPort) {
    if (!document.body) return;
    let btn = document.getElementById("csgp-join-server-btn");
    if (!btn) {
      btn = document.createElement("a");
      btn.id = "csgp-join-server-btn";
      Object.assign(btn.style, {
        position: "fixed",
        bottom: "14px",
        right: "14px",
        zIndex: "2147483647",
        padding: "8px 14px",
        borderRadius: "999px",
        background: "#22c55e",
        color: "#052e16",
        fontSize: "12px",
        fontWeight: "800",
        textDecoration: "none",
        boxShadow: "0 6px 20px rgba(34,197,94,0.45)",
      });
      document.body.appendChild(btn);
    }
    btn.href = `steam://connect/${ipPort}`;
    btn.textContent = `🎮 Join ${ipPort}`;
  }

  // --- Focus Mode CSS ---
  function applyFocusMode() {
    let style = document.getElementById("csgp-focus-style");
    if (cfg.focusMode) {
      if (!style) {
        style = document.createElement("style");
        style.id = "csgp-focus-style";
        style.textContent = `
          [data-season-parts] canvas, .snow, [class*="snow"], [class*="promo"], [class*="banner"] {
            display: none !important;
          }
        `;
        document.head && document.head.appendChild(style);
      }
    } else if (style) {
      style.remove();
    }
  }

  // --- Automations (Repeek + Tapit) ---
  let lastAutoAcceptAt = 0;
  let lastPartyAcceptAt = 0;
  let lastCopiedIp = "";

  function checkAutomations() {
    if (!document.body) return;

    // 1. Auto-Accept Match
    if (cfg.autoAccept && Date.now() - lastAutoAcceptAt > 8000) {
      const buttons = document.querySelectorAll("button, [role='button']");
      for (const btn of buttons) {
        if (btn.disabled) continue;
        const txt = (btn.innerText || btn.textContent || "").trim();
        if (/^\s*accept(\s+match)?\s*$/i.test(txt)) {
          const r = btn.getBoundingClientRect();
          if (r.width > 0 && r.height > 0) {
            lastAutoAcceptAt = Date.now();
            btn.click();
            showToast("⚡ Auto-Accepted Match!");
            break;
          }
        }
      }
    }

    // 2. Auto-Accept Party Invite
    if (cfg.autoAcceptParty && Date.now() - lastPartyAcceptAt > 5000) {
      const dialogs = document.querySelectorAll("[role='dialog'], [role='alertdialog']");
      for (const d of dialogs) {
        const dText = (d.innerText || "").toLowerCase();
        if (dText.includes("party") && dText.includes("invite")) {
          const btns = d.querySelectorAll("button");
          for (const b of btns) {
            if (/^\s*(accept|join)\s*$/i.test((b.innerText || "").trim())) {
              lastPartyAcceptAt = Date.now();
              b.click();
              showToast("🤝 Auto-Accepted Party Invite!");
              break;
            }
          }
        }
      }
    }

    // 3. Auto-Copy Server IP + Join Button
    if (cfg.autoCopyIp) {
      const bodyText = document.body.innerText || "";
      const m = bodyText.match(/\bconnect\s+((?:\d{1,3}\.){3}\d{1,3}:\d{2,5})\b/i);
      if (m) {
        showJoinServerButton(m[1]);
        if (m[0] !== lastCopiedIp) {
          lastCopiedIp = m[0];
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard
              .writeText(lastCopiedIp)
              .then(() => showToast("📋 Copied: " + lastCopiedIp))
              .catch(() => {});
          }
        }
      }
    }
  }

  // --- Helpers for Streak & Mappio Map Color Coding ---
  function computeStreak(matches) {
    const comp = (matches || []).filter(
      (m) => m.result === "win" || m.result === "loss"
    );
    if (!comp.length) return { form: "", streakText: "" };
    const form = comp
      .slice(0, 5)
      .map((m) => (m.result === "win" ? "W" : "L"))
      .join("");
    const first = comp[0].result;
    let count = 0;
    for (const m of comp) {
      if (m.result === first) count++;
      else break;
    }
    const streakText =
      count >= 2 ? (first === "win" ? `🔥${count}W` : `❄️${count}L`) : "";
    return { form, streakText };
  }

  function formatWinRatePct(wr) {
    if (wr == null) return 0;
    return wr <= 1 ? Math.round(wr * 100) : Math.round(wr);
  }

  function mapColor(pct) {
    if (pct >= 55) return { bg: "rgba(34,197,94,0.18)", fg: "#4ade80", bd: "rgba(34,197,94,0.4)" };
    if (pct >= 45) return { bg: "rgba(234,179,8,0.18)", fg: "#facc15", bd: "rgba(234,179,8,0.4)" };
    return { bg: "rgba(239,68,68,0.18)", fg: "#f87171", bd: "rgba(239,68,68,0.4)" };
  }

  // --- Match Room Enrichment (Repeek Team ELO + Tapit Streaks + Mappio Map Veto) ---
  const enrichedElements = new WeakSet();
  let lastMatchBannerId = "";
  const RESERVED_PATHS = new Set([
    "", "rankings", "cash-ladder", "tournaments", "hubs", "season-pass",
    "how-to-play-csgo", "how-to-connect", "custom-maps", "matches",
    "custom-game", "danger-zone", "bounties", "missions", "skin-database",
    "armory", "buy-pp", "overwatch", "changelog", "developers", "about",
    "bans", "contact", "terms", "privacy", "blog", "profile", "payments",
    "inventory", "payout", "premium", "support", "offers", "case-battles", "market",
  ]);

  async function enrichMatchRoom() {
    if (!cfg.apiKey || !location.pathname.startsWith("/matches/")) return;
    const matchId = location.pathname.split("/")[2];

    // A. Team ELO + Win Probability + Mappio Veto Banner
    if (cfg.showMapVeto && matchId && matchId !== lastMatchBannerId) {
      lastMatchBannerId = matchId;
      const matchData = await fetchMatchDetail(matchId);
      if (matchData && Array.isArray(matchData.players)) {
        const teamA = matchData.players.filter((p) => p.team === "A" && p.player);
        const teamB = matchData.players.filter((p) => p.team === "B" && p.player);

        const [fullA, fullB] = await Promise.all([
          Promise.all(teamA.map((p) => fetchPlayerFull(p.player.id))),
          Promise.all(teamB.map((p) => fetchPlayerFull(p.player.id))),
        ]);

        const avgRating = (arr) => {
          const vals = arr
            .map((x) => x && (x.seasonDetail?.rating ?? x.player?.rating?.rating))
            .filter((v) => typeof v === "number" && v > 0);
          return vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : null;
        };

        const rA = avgRating(fullA);
        const rB = avgRating(fullB);
        let winProbText = "";
        if (rA && rB) {
          const probA = Math.round((1 / (1 + Math.pow(10, (rB - rA) / 2500))) * 100);
          winProbText = `Team A Avg: ${rA} (${probA}%) vs Team B Avg: ${rB} (${100 - probA}%)`;
        }

        // Aggregate map winrates per team (Mappio style)
        const mapAgg = new Map();
        const addTeamMaps = (arr, side) => {
          for (const item of arr) {
            const maps = item?.seasonDetail?.maps || [];
            for (const m of maps) {
              const name = m.map?.name || m.map?.slug;
              if (!name) continue;
              if (!mapAgg.has(name)) mapAgg.set(name, { aW: 0, aG: 0, bW: 0, bG: 0 });
              const rec = mapAgg.get(name);
              const games = (m.wins || 0) + (m.losses || 0);
              if (side === "A") { rec.aW += m.wins || 0; rec.aG += games; }
              else { rec.bW += m.wins || 0; rec.bG += games; }
            }
          }
        };
        addTeamMaps(fullA, "A");
        addTeamMaps(fullB, "B");

        const mapRows = [];
        for (const [name, rec] of mapAgg.entries()) {
          const pctA = rec.aG ? Math.round((rec.aW / rec.aG) * 100) : null;
          const pctB = rec.bG ? Math.round((rec.bW / rec.bG) * 100) : null;
          if (pctA !== null || pctB !== null) {
            mapRows.push({ name, pctA, pctB, diff: (pctA ?? 50) - (pctB ?? 50) });
          }
        }
        mapRows.sort((x, y) => y.diff - x.diff);

        if (winProbText || mapRows.length) {
          let banner = document.getElementById("csgp-match-intel-banner");
          if (!banner) {
            banner = document.createElement("div");
            banner.id = "csgp-match-intel-banner";
            Object.assign(banner.style, {
              position: "fixed",
              top: "14px",
              left: "50%",
              transform: "translateX(-50%)",
              zIndex: "2147483640",
              background: "rgba(15, 18, 25, 0.94)",
              border: "1px solid rgba(245, 158, 11, 0.4)",
              borderRadius: "10px",
              padding: "8px 14px",
              color: "#f3f4f6",
              fontSize: "12px",
              backdropFilter: "blur(8px)",
              boxShadow: "0 8px 24px rgba(0,0,0,0.55)",
              maxWidth: "90vw",
            });
            document.body.appendChild(banner);
          }
          const mapsHtml = mapRows
            .slice(0, 5)
            .map(
              (r) =>
                `<span style="margin-right:8px;padding:2px 6px;border-radius:5px;background:rgba(255,255,255,0.06)"><b>${r.name}</b>: A ${r.pctA ?? "-"}% / B ${r.pctB ?? "-"}%</span>`
            )
            .join("");
          banner.innerHTML = `
            <div style="display:flex;align-items:center;justify-content:space-between;gap:12px">
              <span style="font-weight:700;color:#fbbf24">⚡ ${winProbText || "Match Intel"}</span>
              <button id="csgp-close-banner" style="background:none;border:none;color:#9ca3af;cursor:pointer;font-size:13px">✕</button>
            </div>
            ${mapsHtml ? `<div style="margin-top:5px;font-size:11px;display:flex;flex-wrap:wrap;gap:4px">${mapsHtml}</div>` : ""}
          `;
          const closeBtn = document.getElementById("csgp-close-banner");
          if (closeBtn) closeBtn.onclick = () => banner.remove();
        }
      }
    }

    // B. Inline Player Badges (K/D, ADR, HS%, Streak, Best Map)
    if (!cfg.showRoomStats) return;
    const links = document.querySelectorAll('a[href^="/"]');
    for (const a of links) {
      if (enrichedElements.has(a)) continue;
      const href = a.getAttribute("href") || "";
      const seg = href.split("?")[0].split("#")[0].replace(/^\/+/, "");
      if (!seg || seg.includes("/") || RESERVED_PATHS.has(seg.toLowerCase())) continue;
      if (!a.innerText || a.innerText.trim().length < 2) continue;
      enrichedElements.add(a);

      const info = await fetchPlayerFull(seg);
      if (!info || !info.seasonDetail) continue;
      const st = info.seasonDetail.stats || info.seasonDetail;
      if (!st || typeof st.kdRatio !== "number") continue;

      const kd = st.kdRatio.toFixed(2);
      const adr = st.adr != null ? Math.round(st.adr) : "-";
      const hs = st.headshotRate != null ? Math.round(st.headshotRate * 100) + "%" : "-";
      const { streakText } = computeStreak(info.matches);

      const maps = (info.seasonDetail.maps || [])
        .filter((m) => (m.wins || 0) + (m.losses || 0) >= 3)
        .sort((x, y) => formatWinRatePct(y.winRate) - formatWinRatePct(x.winRate));
      const bestMap = maps[0]
        ? `${maps[0].map?.name || maps[0].map?.slug} ${formatWinRatePct(maps[0].winRate)}%`
        : "";

      const badge = document.createElement("span");
      Object.assign(badge.style, {
        display: "inline-flex",
        alignItems: "center",
        gap: "5px",
        marginLeft: "6px",
        padding: "1px 6px",
        borderRadius: "5px",
        background: "rgba(245, 158, 11, 0.16)",
        border: "1px solid rgba(245, 158, 11, 0.35)",
        color: "#fbbf24",
        fontSize: "11px",
        fontWeight: "600",
        verticalAlign: "middle",
      });
      badge.textContent = [
        `K/D ${kd}`,
        `ADR ${adr}`,
        `HS ${hs}`,
        streakText,
        bestMap ? `★ ${bestMap}` : "",
      ]
        .filter(Boolean)
        .join(" · ");
      a.appendChild(badge);
    }
  }

  // --- Personal ELO HUD (Tapit Streamer Widget) ---
  async function updateMyHud() {
    let hud = document.getElementById("csgp-my-hud");
    if (!cfg.showMyHud || !cfg.apiKey || !cfg.myPlayerId) {
      if (hud) hud.remove();
      return;
    }
    const info = await fetchPlayerFull(cfg.myPlayerId);
    if (!info || !info.player) return;

    if (!hud) {
      hud = document.createElement("div");
      hud.id = "csgp-my-hud";
      Object.assign(hud.style, {
        position: "fixed",
        bottom: "52px",
        right: "14px",
        zIndex: "2147483640",
        padding: "8px 12px",
        borderRadius: "10px",
        background: "rgba(15, 18, 25, 0.92)",
        border: "1px solid rgba(255,255,255,0.14)",
        color: "#f3f4f6",
        fontSize: "12px",
        backdropFilter: "blur(8px)",
        boxShadow: "0 6px 20px rgba(0,0,0,0.45)",
      });
      document.body.appendChild(hud);
    }

    const sd = info.seasonDetail || {};
    const rating = sd.rating ?? info.player.rating?.rating ?? "-";
    const wr = sd.winRate != null ? formatWinRatePct(sd.winRate) + "%" : "-";
    const { form, streakText } = computeStreak(info.matches);
    hud.innerHTML = `
      <div style="font-weight:700;color:#fbbf24">${info.player.username || cfg.myPlayerId} · ${rating} ELO</div>
      <div style="font-size:11px;color:#d1d5db;margin-top:2px">WR: ${wr} · Form: ${form || "-"} ${streakText}</div>
    `;
  }

  // --- Enhancer Floating Panel (Shadow DOM) ---
  function mountUI() {
    if (!document.body) {
      setTimeout(mountUI, 150);
      return;
    }

    const host = document.createElement("div");
    host.id = "csgp-enhancer-host";
    const shadow = host.attachShadow({ mode: "closed" });

    shadow.innerHTML = `
      <style>
        * { box-sizing: border-box; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; }
        .pill {
          position: fixed; bottom: 14px; left: 195px; z-index: 2147483647;
          display: flex; align-items: center; gap: 6px; padding: 6px 12px;
          border-radius: 999px; background: rgba(18, 20, 26, 0.88);
          color: #fbbf24; border: 1px solid rgba(245, 158, 11, 0.35);
          font-size: 12px; font-weight: 600; cursor: pointer;
          backdrop-filter: blur(8px); box-shadow: 0 4px 16px rgba(0, 0, 0, 0.45);
          user-select: none;
        }
        .pill:hover { border-color: rgba(245, 158, 11, 0.75); }
        .panel {
          position: fixed; bottom: 54px; left: 14px; z-index: 2147483647;
          width: 375px; max-height: 80vh; overflow-y: auto; padding: 14px;
          border-radius: 12px; background: #13161d; color: #f3f4f6;
          border: 1px solid rgba(255, 255, 255, 0.14);
          box-shadow: 0 14px 36px rgba(0, 0, 0, 0.72); display: none;
        }
        .panel.open { display: block; }
        .header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
        .title { font-size: 13px; font-weight: 700; color: #fbbf24; }
        .hint { font-size: 11px; color: #9ca3af; }
        .row { display: flex; justify-content: space-between; align-items: center; padding: 5px 0; font-size: 12px; cursor: pointer; }
        .section { margin-top: 10px; padding-top: 10px; border-top: 1px solid rgba(255,255,255,0.08); }
        .input {
          width: 100%; padding: 7px 10px; border-radius: 8px;
          border: 1px solid rgba(255, 255, 255, 0.16);
          background: #0b0d12; color: #fff; font-size: 12px; outline: none;
        }
        .input:focus { border-color: #f59e0b; }
        .btn {
          padding: 6px 10px; border-radius: 8px; border: none;
          font-size: 12px; font-weight: 600; cursor: pointer;
          background: #f59e0b; color: #111827; white-space: nowrap;
        }
        .btn:hover { background: #fbbf24; }
        .flex { display: flex; gap: 6px; margin-top: 6px; }
        .stats-box {
          margin-top: 10px; padding: 10px; border-radius: 8px;
          background: rgba(255,255,255,0.04); font-size: 12px; line-height: 1.5;
        }
        .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; margin-top: 6px; }
        .card { background: rgba(0,0,0,0.32); padding: 6px; border-radius: 6px; text-align: center; }
        .card-val { font-size: 13px; font-weight: 700; color: #fbbf24; }
        .card-lbl { font-size: 10px; color: #9ca3af; }
        .maps-wrap { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 8px; }
        .map-chip { font-size: 11px; padding: 2px 7px; border-radius: 5px; font-weight: 600; }
        a.dev-link { color: #60a5fa; text-decoration: none; font-size: 11px; }
      </style>
      <div class="pill" id="pill" title="CSGOPREMIER Pro Enhancer (Ctrl+Shift+E)">⚡ Enhancer</div>
      <div class="panel" id="panel">
        <div class="header">
          <span class="title">⚡ Pro Enhancer (Repeek + Tapit + Mappio)</span>
          <span class="hint">Ctrl+Shift+E</span>
        </div>

        <label class="row"><span>Auto-Accept Match (اکسپت خودکار)</span><input type="checkbox" id="chk-auto-accept" /></label>
        <label class="row"><span>Auto-Accept Party Invite</span><input type="checkbox" id="chk-auto-party" /></label>
        <label class="row"><span>Auto-Copy IP + Join Button</span><input type="checkbox" id="chk-auto-ip" /></label>
        <label class="row"><span>Match Room Player Stats</span><input type="checkbox" id="chk-room-stats" /></label>
        <label class="row"><span>Team ELO &amp; Map Veto Intel</span><input type="checkbox" id="chk-map-veto" /></label>
        <label class="row"><span>Personal ELO Mini-HUD</span><input type="checkbox" id="chk-my-hud" /></label>
        <label class="row"><span>Focus Mode (حذف افکت‌های مزاحم)</span><input type="checkbox" id="chk-focus" /></label>

        <div class="section">
          <div class="row" style="padding-top:0;cursor:default">
            <span>Public API Key &amp; Your ID</span>
            <a class="dev-link" href="/developers">Get Key</a>
          </div>
          <div class="flex">
            <input class="input" id="api-key" type="password" placeholder="API Key (/developers)" />
            <input class="input" id="my-id" placeholder="Your ID / SteamID64" style="max-width:130px" />
            <button class="btn" id="btn-save-key">Save</button>
          </div>
        </div>

        <div class="section">
          <div style="font-size:12px;font-weight:600;margin-bottom:4px">Player &amp; Map Lookup (آمار + مپ‌های برتر)</div>
          <div class="flex">
            <input class="input" id="lookup-input" placeholder="Player ID or SteamID64" />
            <button class="btn" id="btn-lookup">Search</button>
          </div>
          <div id="lookup-result"></div>
        </div>
      </div>
    `;

    document.body.appendChild(host);

    const pill = shadow.getElementById("pill");
    const panel = shadow.getElementById("panel");
    const chkAccept = shadow.getElementById("chk-auto-accept");
    const chkParty = shadow.getElementById("chk-auto-party");
    const chkIp = shadow.getElementById("chk-auto-ip");
    const chkRoom = shadow.getElementById("chk-room-stats");
    const chkVeto = shadow.getElementById("chk-map-veto");
    const chkHud = shadow.getElementById("chk-my-hud");
    const chkFocus = shadow.getElementById("chk-focus");
    const apiKeyInput = shadow.getElementById("api-key");
    const myIdInput = shadow.getElementById("my-id");
    const btnSaveKey = shadow.getElementById("btn-save-key");
    const lookupInput = shadow.getElementById("lookup-input");
    const btnLookup = shadow.getElementById("btn-lookup");
    const lookupResult = shadow.getElementById("lookup-result");

    chkAccept.checked = cfg.autoAccept;
    chkParty.checked = cfg.autoAcceptParty;
    chkIp.checked = cfg.autoCopyIp;
    chkRoom.checked = cfg.showRoomStats;
    chkVeto.checked = cfg.showMapVeto;
    chkHud.checked = cfg.showMyHud;
    chkFocus.checked = cfg.focusMode;
    apiKeyInput.value = cfg.apiKey || "";
    myIdInput.value = cfg.myPlayerId || "";

    const bindToggle = (el, key, cb) => {
      el.addEventListener("change", () => {
        cfg[key] = el.checked;
        saveCfg(cfg);
        if (cb) cb();
      });
    };

    bindToggle(chkAccept, "autoAccept");
    bindToggle(chkParty, "autoAcceptParty");
    bindToggle(chkIp, "autoCopyIp");
    bindToggle(chkRoom, "showRoomStats");
    bindToggle(chkVeto, "showMapVeto");
    bindToggle(chkHud, "showMyHud", updateMyHud);
    bindToggle(chkFocus, "focusMode", applyFocusMode);

    btnSaveKey.addEventListener("click", () => {
      cfg.apiKey = apiKeyInput.value.trim();
      cfg.myPlayerId = myIdInput.value.trim();
      saveCfg(cfg);
      playerCache.clear();
      matchCache.clear();
      lastMatchBannerId = "";
      showToast("🔑 Settings saved!");
      updateMyHud();
      enrichMatchRoom();
    });

    function toggle() {
      panel.classList.toggle("open");
    }
    pill.addEventListener("click", toggle);
    window.addEventListener("keydown", (e) => {
      if (e.ctrlKey && e.shiftKey && (e.key === "E" || e.key === "e")) {
        e.preventDefault();
        toggle();
      }
    });

    async function doLookup() {
      const q = lookupInput.value.trim();
      if (!q) return;
      if (!cfg.apiKey) {
        lookupResult.innerHTML = `<div class="stats-box" style="color:#f87171">اول API Key خود را از بخش Developers بگیرید و بالا وارد کنید.</div>`;
        return;
      }
      lookupResult.innerHTML = `<div class="stats-box">Loading...</div>`;
      const info = await fetchPlayerFull(q);
      if (!info || !info.player) {
        lookupResult.innerHTML = `<div class="stats-box" style="color:#f87171">بازیکن پیدا نشد یا API Key نامعتبر است.</div>`;
        return;
      }
      const p = info.player;
      const sd = info.seasonDetail || {};
      const st = sd.stats || {};
      const kd = typeof st.kdRatio === "number" ? st.kdRatio.toFixed(2) : "-";
      const adr = st.adr != null ? Math.round(st.adr) : "-";
      const hs = st.headshotRate != null ? Math.round(st.headshotRate * 100) + "%" : "-";
      const wr = sd.winRate != null ? formatWinRatePct(sd.winRate) + "%" : "-";
      const games = sd.matches ?? st.gamesTracked ?? "-";
      const rating = sd.rating ?? p.rating?.rating ?? "-";
      const { form, streakText } = computeStreak(info.matches);

      const mapsHtml = (sd.maps || [])
        .filter((m) => (m.wins || 0) + (m.losses || 0) > 0)
        .sort((a, b) => formatWinRatePct(b.winRate) - formatWinRatePct(a.winRate))
        .slice(0, 6)
        .map((m) => {
          const pct = formatWinRatePct(m.winRate);
          const c = mapColor(pct);
          const total = (m.wins || 0) + (m.losses || 0);
          return `<span class="map-chip" style="background:${c.bg};color:${c.fg};border:1px solid ${c.bd}">${m.map?.name || m.map?.slug} ${pct}% (${total})</span>`;
        })
        .join("");

      const recentMatchesHtml = (info.matches || [])
        .slice(0, 5)
        .map((m) => {
          const rc = m.ratingChange != null ? (m.ratingChange >= 0 ? `+${m.ratingChange}` : `${m.ratingChange}`) : "";
          const col = m.result === "win" ? "#4ade80" : "#f87171";
          return `<div style="display:flex;justify-content:space-between;font-size:11px;margin-top:3px"><span>${m.map?.name || m.map?.slug || "-"} (${m.mode || ""})</span><span style="color:${col};font-weight:700">${(m.result || "").toUpperCase()} ${rc}</span></div>`;
        })
        .join("");

      lookupResult.innerHTML = `
        <div class="stats-box">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <span style="font-weight:700;font-size:13px">${p.username || p.name || q}</span>
            <span style="font-size:11px;color:#d1d5db">${form} ${streakText}</span>
          </div>
          <div class="grid">
            <div class="card"><div class="card-val">${rating}</div><div class="card-lbl">Rating</div></div>
            <div class="card"><div class="card-val">${wr}</div><div class="card-lbl">WinRate</div></div>
            <div class="card"><div class="card-val">${kd}</div><div class="card-lbl">K/D</div></div>
            <div class="card"><div class="card-val">${adr}</div><div class="card-lbl">ADR</div></div>
            <div class="card"><div class="card-val">${hs}</div><div class="card-lbl">HS%</div></div>
            <div class="card"><div class="card-val">${games}</div><div class="card-lbl">Matches</div></div>
          </div>
          ${mapsHtml ? `<div class="maps-wrap">${mapsHtml}</div>` : ""}
          ${recentMatchesHtml ? `<div style="margin-top:8px;padding-top:6px;border-top:1px solid rgba(255,255,255,0.08)">${recentMatchesHtml}</div>` : ""}
        </div>
      `;
    }

    btnLookup.addEventListener("click", doLookup);
    lookupInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") doLookup();
    });
  }

  applyFocusMode();
  mountUI();
  updateMyHud();
  setInterval(checkAutomations, 800);
  setInterval(enrichMatchRoom, 2500);
})();
