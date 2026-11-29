(function () {
  if (window.__CSGOPREMIER_PRO_DOCK__) return;
  window.__CSGOPREMIER_PRO_DOCK__ = true;

  const isSite = location.hostname.includes("csgopremier.com");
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
        padding: "9px 14px",
        borderRadius: "4px",
        background: "rgba(11, 12, 17, 0.94)",
        color: "#fafe38",
        border: "1px solid rgba(250, 254, 56, 0.45)",
        fontFamily: "Inter, system-ui, sans-serif",
        fontSize: "12px",
        fontWeight: "600",
        letterSpacing: "0.02em",
        boxShadow: "0 10px 28px rgba(0,0,0,0.6)",
        backdropFilter: "blur(10px)",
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
        padding: "8px 16px",
        borderRadius: "4px",
        background: "#fafe38",
        color: "#0b0c11",
        fontFamily: "'Barlow Condensed', Inter, system-ui, sans-serif",
        fontSize: "14px",
        fontWeight: "800",
        fontStyle: "italic",
        letterSpacing: "0.04em",
        textTransform: "uppercase",
        textDecoration: "none",
        boxShadow: "0 0 24px rgba(250, 254, 56, 0.35)",
      });
      document.body.appendChild(btn);
    }
    btn.href = `steam://connect/${ipPort}`;
    btn.textContent = `JOIN SERVER // ${ipPort}`;
  }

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

  let lastAutoAcceptAt = 0;
  let lastPartyAcceptAt = 0;
  let lastCopiedIp = "";

  function checkAutomations() {
    if (!isSite || !document.body) return;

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
            showToast("AUTO-ACCEPTED MATCH");
            break;
          }
        }
      }
    }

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
              showToast("AUTO-ACCEPTED PARTY INVITE");
              break;
            }
          }
        }
      }
    }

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
              .then(() => showToast("COPIED: " + lastCopiedIp))
              .catch(() => {});
          }
        }
      }
    }
  }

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
      count >= 2 ? (first === "win" ? `${count}W` : `${count}L`) : "";
    return { form, streakText };
  }

  function formatWinRatePct(wr) {
    if (wr == null) return 0;
    return wr <= 1 ? Math.round(wr * 100) : Math.round(wr);
  }

  function mapColor(pct) {
    if (pct >= 55) return { bg: "rgba(34,197,94,0.14)", fg: "#4ade80", bd: "rgba(34,197,94,0.4)" };
    if (pct >= 45) return { bg: "rgba(250,254,56,0.12)", fg: "#fafe38", bd: "rgba(250,254,56,0.35)" };
    return { bg: "rgba(239,68,68,0.14)", fg: "#f87171", bd: "rgba(239,68,68,0.4)" };
  }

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
    if (!isSite || !cfg.apiKey || !location.pathname.startsWith("/matches/")) return;
    const matchId = location.pathname.split("/")[2];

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
          winProbText = `TEAM A ${rA} (${probA}%)  //  TEAM B ${rB} (${100 - probA}%)`;
        }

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
              background: "rgba(11, 12, 17, 0.94)",
              border: "1px solid rgba(0, 240, 255, 0.35)",
              borderRadius: "4px",
              padding: "8px 14px",
              color: "#f3f4f6",
              fontFamily: "Inter, system-ui, sans-serif",
              fontSize: "12px",
              backdropFilter: "blur(10px)",
              boxShadow: "0 10px 28px rgba(0,0,0,0.6)",
              maxWidth: "90vw",
            });
            document.body.appendChild(banner);
          }
          const mapsHtml = mapRows
            .slice(0, 5)
            .map(
              (r) =>
                `<span style="margin-right:6px;padding:2px 7px;border-radius:3px;border:1px solid rgba(255,255,255,0.1);background:rgba(255,255,255,0.04)"><b>${r.name}</b>: <span style="color:#00f0ff">${r.pctA ?? "-"}%</span> / <span style="color:#fafe38">${r.pctB ?? "-"}%</span></span>`
            )
            .join("");
          banner.innerHTML = `
            <div style="display:flex;align-items:center;justify-content:space-between;gap:14px">
              <span style="font-weight:700;color:#fafe38;letter-spacing:0.03em">${winProbText || "MATCH INTEL"}</span>
              <button id="csgp-close-banner" style="background:none;border:none;color:#9ca3af;cursor:pointer;font-size:13px">✕</button>
            </div>
            ${mapsHtml ? `<div style="margin-top:6px;font-size:11px;display:flex;flex-wrap:wrap;gap:4px">${mapsHtml}</div>` : ""}
          `;
          const closeBtn = document.getElementById("csgp-close-banner");
          if (closeBtn) closeBtn.onclick = () => banner.remove();
        }
      }
    }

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
        borderRadius: "3px",
        background: "rgba(0, 240, 255, 0.1)",
        border: "1px solid rgba(0, 240, 255, 0.3)",
        color: "#00f0ff",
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

  async function updateMyHud() {
    let hud = document.getElementById("csgp-my-hud");
    if (!isSite || !cfg.showMyHud || !cfg.apiKey || !cfg.myPlayerId) {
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
        bottom: "54px",
        right: "14px",
        zIndex: "2147483640",
        padding: "8px 12px",
        borderRadius: "4px",
        background: "rgba(11, 12, 17, 0.92)",
        border: "1px solid rgba(250, 254, 56, 0.3)",
        color: "#f3f4f6",
        fontFamily: "Inter, system-ui, sans-serif",
        fontSize: "12px",
        backdropFilter: "blur(10px)",
        boxShadow: "0 6px 20px rgba(0,0,0,0.5)",
      });
      document.body.appendChild(hud);
    }

    const sd = info.seasonDetail || {};
    const rating = sd.rating ?? info.player.rating?.rating ?? "-";
    const wr = sd.winRate != null ? formatWinRatePct(sd.winRate) + "%" : "-";
    const { form, streakText } = computeStreak(info.matches);
    hud.innerHTML = `
      <div style="font-weight:700;color:#fafe38">${info.player.username || cfg.myPlayerId} · ${rating} ELO</div>
      <div style="font-size:11px;color:#9ca3af;margin-top:2px">WR: <b style="color:#fff">${wr}</b> · Form: <b style="color:#00f0ff">${form || "-"}</b> ${streakText}</div>
    `;
  }

  // --- Unified Tactical Command Dock (Shadow DOM) ---
  function mountDock() {
    if (!document.body) {
      setTimeout(mountDock, 150);
      return;
    }

    const host = document.createElement("div");
    host.id = "csgp-pro-dock-host";
    const shadow = host.attachShadow({ mode: "closed" });

    shadow.innerHTML = `
      <style>
        * { box-sizing: border-box; font-family: Inter, system-ui, -apple-system, Segoe UI, sans-serif; }
        .dock-bar {
          position: fixed; bottom: 14px; left: 14px; z-index: 2147483647;
          display: inline-flex; align-items: center; gap: 8px;
          padding: 6px 11px; border-radius: 4px;
          background: rgba(11, 12, 17, 0.9);
          border: 1px solid rgba(255, 255, 255, 0.12);
          box-shadow: 0 8px 24px rgba(0, 0, 0, 0.55);
          backdrop-filter: blur(12px);
          cursor: pointer; user-select: none;
          transition: border-color 0.15s, transform 0.15s;
        }
        .dock-bar:hover { border-color: rgba(250, 254, 56, 0.55); transform: translateY(-1px); }
        .brand-tag {
          font-family: 'Barlow Condensed', Inter, sans-serif;
          font-style: italic; font-weight: 800; font-size: 13px;
          letter-spacing: 0.05em; color: #fafe38; text-transform: uppercase;
        }
        .sep { width: 1px; height: 12px; background: rgba(255, 255, 255, 0.14); }
        .status-chip {
          display: inline-flex; align-items: center; gap: 5px;
          font-size: 11px; font-weight: 600; color: #d1d5db;
          max-width: 150px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
        }
        .dot { width: 7px; height: 7px; border-radius: 50%; background: #6b7280; flex-shrink: 0; }
        .dot.on { background: #00f0ff; box-shadow: 0 0 8px rgba(0, 240, 255, 0.8); }

        .drawer {
          position: fixed; bottom: 52px; left: 14px; z-index: 2147483647;
          width: 390px; max-height: 80vh; overflow: hidden;
          display: none; flex-direction: column;
          border-radius: 6px;
          background: rgba(11, 12, 17, 0.96);
          border: 1px solid rgba(255, 255, 255, 0.14);
          box-shadow: 0 18px 44px rgba(0, 0, 0, 0.78);
          backdrop-filter: blur(16px);
          color: #f3f4f6;
        }
        .drawer.open { display: flex; }

        .drawer-head {
          display: flex; align-items: center; justify-content: space-between;
          padding: 11px 14px;
          border-bottom: 1px solid rgba(255, 255, 255, 0.08);
          background: linear-gradient(90deg, rgba(250, 254, 56, 0.07), rgba(0, 240, 255, 0.04));
        }
        .drawer-title {
          font-family: 'Barlow Condensed', Inter, sans-serif;
          font-style: italic; font-weight: 800; font-size: 15px;
          letter-spacing: 0.04em; color: #fafe38; text-transform: uppercase;
        }
        .kbd {
          font-size: 10px; color: #9ca3af; padding: 2px 6px;
          border: 1px solid rgba(255,255,255,0.12); border-radius: 3px;
          background: rgba(255,255,255,0.04);
        }

        .tabs {
          display: grid; grid-template-columns: repeat(4, 1fr);
          border-bottom: 1px solid rgba(255, 255, 255, 0.08);
          background: rgba(255, 255, 255, 0.02);
        }
        .tab {
          padding: 8px 4px; text-align: center; font-size: 11px; font-weight: 700;
          color: #9ca3af; cursor: pointer; border: none; background: transparent;
          border-bottom: 2px solid transparent; transition: color 0.15s, border-color 0.15s;
          text-transform: uppercase; letter-spacing: 0.03em;
        }
        .tab:hover { color: #e5e7eb; }
        .tab.active { color: #00f0ff; border-bottom-color: #00f0ff; background: rgba(0, 240, 255, 0.05); }

        .body { padding: 12px 14px; overflow-y: auto; max-height: 60vh; }
        .pane { display: none; }
        .pane.active { display: block; }

        /* Custom Tactical Toggle Switch */
        .toggle-row {
          display: flex; align-items: center; justify-content: space-between;
          padding: 8px 10px; margin-bottom: 6px; border-radius: 4px;
          background: rgba(255, 255, 255, 0.03);
          border: 1px solid rgba(255, 255, 255, 0.06);
          cursor: pointer; transition: border-color 0.15s;
        }
        .toggle-row:hover { border-color: rgba(255, 255, 255, 0.16); }
        .toggle-label { font-size: 12px; font-weight: 600; color: #e5e7eb; }
        .toggle-sub { font-size: 10.5px; color: #9ca3af; margin-top: 1px; }
        .switch {
          position: relative; width: 34px; height: 18px; flex-shrink: 0;
          background: rgba(255, 255, 255, 0.14); border-radius: 999px;
          transition: background 0.18s;
        }
        .switch::after {
          content: ""; position: absolute; top: 2px; left: 2px;
          width: 14px; height: 14px; border-radius: 50%;
          background: #9ca3af; transition: transform 0.18s, background 0.18s;
        }
        input.hidden-chk { display: none; }
        input.hidden-chk:checked + .switch { background: rgba(0, 240, 255, 0.35); border: 1px solid #00f0ff; }
        input.hidden-chk:checked + .switch::after { transform: translateX(16px); background: #00f0ff; }

        .input {
          width: 100%; padding: 8px 10px; border-radius: 4px;
          border: 1px solid rgba(255, 255, 255, 0.14);
          background: #06070a; color: #fff; font-size: 12px; outline: none;
        }
        .input:focus { border-color: #00f0ff; }
        .btn {
          padding: 7px 12px; border-radius: 4px; border: none;
          font-size: 12px; font-weight: 700; cursor: pointer;
          background: #fafe38; color: #0b0c11; white-space: nowrap;
        }
        .btn:hover { filter: brightness(1.08); }
        .btn-sec { background: rgba(255,255,255,0.08); color: #e5e7eb; border: 1px solid rgba(255,255,255,0.12); }
        .btn-sec:hover { background: rgba(255,255,255,0.15); }
        .flex { display: flex; gap: 6px; margin-top: 8px; }
        .presets { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
        .chip {
          padding: 4px 8px; border-radius: 3px; font-size: 11px; font-weight: 600;
          background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.12);
          color: #d1d5db; cursor: pointer;
        }
        .chip:hover { border-color: #00f0ff; color: #00f0ff; }
        .err { margin-top: 8px; font-size: 11px; color: #f87171; display: none; }

        .stats-box {
          margin-top: 10px; padding: 10px; border-radius: 4px;
          background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.08);
          font-size: 12px;
        }
        .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; margin-top: 8px; }
        .card { background: #06070a; padding: 7px 5px; border-radius: 4px; text-align: center; border: 1px solid rgba(255,255,255,0.06); }
        .card-val { font-size: 13px; font-weight: 800; color: #fafe38; }
        .card-lbl { font-size: 10px; color: #9ca3af; margin-top: 1px; }
        .maps-wrap { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 8px; }
        .map-chip { font-size: 11px; padding: 2px 7px; border-radius: 3px; font-weight: 600; }
        a.dev-link { color: #00f0ff; text-decoration: none; font-size: 11px; font-weight: 600; }
      </style>

      <div class="dock-bar" id="dock-bar" title="CSGOPREMIER Pro Command Center (Ctrl+Shift+E / Ctrl+Shift+P)">
        <span class="brand-tag">⚡ CSGP PRO</span>
        <span class="sep"></span>
        <span class="status-chip"><span class="dot" id="proxy-dot"></span><span id="proxy-label">Direct</span></span>
      </div>

      <div class="drawer" id="drawer">
        <div class="drawer-head">
          <span class="drawer-title">⚡ CSGOPREMIER Command Center</span>
          <span class="kbd">Ctrl+Shift+E</span>
        </div>

        <div class="tabs">
          <button class="tab active" data-tab="auto">Tools</button>
          <button class="tab" data-tab="intel">Intel</button>
          <button class="tab" data-tab="proxy">Proxy</button>
          <button class="tab" data-tab="api">API</button>
        </div>

        <div class="body">
          <!-- TAB 1: AUTOMATION -->
          <div class="pane active" id="pane-auto">
            <label class="toggle-row">
              <div><div class="toggle-label">Auto-Accept Match</div><div class="toggle-sub">اکسپت خودکار هنگام پیدا شدن مچ</div></div>
              <input type="checkbox" class="hidden-chk" id="chk-auto-accept" /><span class="switch"></span>
            </label>
            <label class="toggle-row">
              <div><div class="toggle-label">Auto-Accept Party</div><div class="toggle-sub">قبول خودکار دعوت پارتی</div></div>
              <input type="checkbox" class="hidden-chk" id="chk-auto-party" /><span class="switch"></span>
            </label>
            <label class="toggle-row">
              <div><div class="toggle-label">Auto-Copy IP + Join Button</div><div class="toggle-sub">کپی خودکار IP و دکمه ورود به سرور</div></div>
              <input type="checkbox" class="hidden-chk" id="chk-auto-ip" /><span class="switch"></span>
            </label>
            <label class="toggle-row">
              <div><div class="toggle-label">Match Room Player Stats</div><div class="toggle-sub">نمایش K/D · ADR · HS% کنار اسم بازیکنان</div></div>
              <input type="checkbox" class="hidden-chk" id="chk-room-stats" /><span class="switch"></span>
            </label>
            <label class="toggle-row">
              <div><div class="toggle-label">Team ELO &amp; Map Veto Intel</div><div class="toggle-sub">میانگین ریتینگ دو تیم و مقایسه WinRate مپ‌ها</div></div>
              <input type="checkbox" class="hidden-chk" id="chk-map-veto" /><span class="switch"></span>
            </label>
            <label class="toggle-row">
              <div><div class="toggle-label">Personal ELO Mini-HUD</div><div class="toggle-sub">نمایش ریتینگ و فرم شخصی شما در گوشه صفحه</div></div>
              <input type="checkbox" class="hidden-chk" id="chk-my-hud" /><span class="switch"></span>
            </label>
            <label class="toggle-row">
              <div><div class="toggle-label">Focus Mode</div><div class="toggle-sub">حذف برف و بنرهای مزاحم صفحه</div></div>
              <input type="checkbox" class="hidden-chk" id="chk-focus" /><span class="switch"></span>
            </label>
          </div>

          <!-- TAB 2: PLAYER INTEL -->
          <div class="pane" id="pane-intel">
            <div style="font-size:11.5px;color:#9ca3af;margin-bottom:6px">جستجوی آمار، مپ‌های برتر و ۵ بازی اخیر بازیکن:</div>
            <div class="flex" style="margin-top:0">
              <input class="input" id="lookup-input" placeholder="Player ID or SteamID64" />
              <button class="btn" id="btn-lookup">Search</button>
            </div>
            <div id="lookup-result"></div>
          </div>

          <!-- TAB 3: PROXY -->
          <div class="pane" id="pane-proxy">
            <div style="font-size:11.5px;color:#9ca3af;margin-bottom:6px">تنظیم پروکسی SOCKS5 / HTTP اختصاصی برای برنامه:</div>
            <input class="input" id="proxy-input" placeholder="socks5://127.0.0.1:10808" />
            <div class="presets">
              <button class="chip" data-val="socks5://127.0.0.1:10808">v2rayN :10808</button>
              <button class="chip" data-val="socks5://127.0.0.1:20801">SOCKS5 :20801</button>
              <button class="chip" data-val="socks5://127.0.0.1:1080">SOCKS5 :1080</button>
              <button class="chip" data-val="http://127.0.0.1:7890">HTTP :7890</button>
            </div>
            <div class="flex">
              <button class="btn btn-sec" style="flex:1" id="btn-direct">Direct (بدون پروکسی)</button>
              <button class="btn" style="flex:1" id="btn-save-proxy">Save &amp; Restart</button>
            </div>
            <div class="err" id="proxy-err"></div>
          </div>

          <!-- TAB 4: API & SETUP -->
          <div class="pane" id="pane-api">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
              <span style="font-size:12px;font-weight:600">CSGOPREMIER Public API</span>
              <a class="dev-link" href="/developers">Get API Key ↗</a>
            </div>
            <input class="input" id="api-key" type="password" placeholder="Paste Public API Key" style="margin-bottom:8px" />
            <input class="input" id="my-id" placeholder="Your Player ID or SteamID64 (for Mini-HUD)" />
            <div class="flex">
              <button class="btn" style="width:100%" id="btn-save-key">Save API Settings</button>
            </div>
            <div class="stats-box" style="font-size:11px;color:#9ca3af">
              <b style="color:#e5e7eb">Anti-Cheat:</b> <span style="color:#4ade80">CSPVerifier Auto-Launch Active</span><br/>
              <b style="color:#e5e7eb">Match Alert:</b> <span style="color:#00f0ff">Auto Foreground Pop-Up Active</span>
            </div>
          </div>
        </div>
      </div>
    `;

    document.body.appendChild(host);

    const dockBar = shadow.getElementById("dock-bar");
    const drawer = shadow.getElementById("drawer");
    const proxyDot = shadow.getElementById("proxy-dot");
    const proxyLabel = shadow.getElementById("proxy-label");
    const tabs = shadow.querySelectorAll(".tab");
    const panes = {
      auto: shadow.getElementById("pane-auto"),
      intel: shadow.getElementById("pane-intel"),
      proxy: shadow.getElementById("pane-proxy"),
      api: shadow.getElementById("pane-api"),
    };

    function switchTab(name) {
      tabs.forEach((t) => t.classList.toggle("active", t.dataset.tab === name));
      Object.entries(panes).forEach(([k, p]) => p.classList.toggle("active", k === name));
    }

    tabs.forEach((t) => t.addEventListener("click", () => switchTab(t.dataset.tab)));

    function toggleDrawer(tabName) {
      if (tabName && !drawer.classList.contains("open")) {
        drawer.classList.add("open");
        switchTab(tabName);
      } else if (tabName && drawer.classList.contains("open")) {
        switchTab(tabName);
      } else {
        drawer.classList.toggle("open");
      }
    }

    dockBar.addEventListener("click", () => toggleDrawer());
    window.addEventListener("keydown", (e) => {
      if (e.ctrlKey && e.shiftKey && (e.key === "E" || e.key === "e")) {
        e.preventDefault();
        toggleDrawer();
      } else if (e.ctrlKey && e.shiftKey && (e.key === "P" || e.key === "p")) {
        e.preventDefault();
        toggleDrawer("proxy");
      }
    });

    // Bind toggles
    const bindChk = (id, key, cb) => {
      const el = shadow.getElementById(id);
      el.checked = !!cfg[key];
      el.addEventListener("change", () => {
        cfg[key] = el.checked;
        saveCfg(cfg);
        if (cb) cb();
      });
    };
    bindChk("chk-auto-accept", "autoAccept");
    bindChk("chk-auto-party", "autoAcceptParty");
    bindChk("chk-auto-ip", "autoCopyIp");
    bindChk("chk-room-stats", "showRoomStats");
    bindChk("chk-map-veto", "showMapVeto");
    bindChk("chk-my-hud", "showMyHud", updateMyHud);
    bindChk("chk-focus", "focusMode", applyFocusMode);

    // Proxy pane
    const proxyInput = shadow.getElementById("proxy-input");
    const proxyErr = shadow.getElementById("proxy-err");
    invoke("get_proxy_config")
      .then((url) => {
        if (url) {
          proxyDot.classList.add("on");
          proxyLabel.textContent = url.replace(/^socks5:\/\//i, "SOCKS5 ");
          proxyInput.value = url;
        } else {
          proxyDot.classList.remove("on");
          proxyLabel.textContent = "Direct";
          proxyInput.value = "";
        }
      })
      .catch(() => {});

    shadow.querySelectorAll(".chip").forEach((c) => {
      c.addEventListener("click", () => {
        proxyInput.value = c.dataset.val || "";
        proxyErr.style.display = "none";
      });
    });

    const applyProxy = (proxyUrl) => {
      proxyErr.style.display = "none";
      invoke("set_proxy_config", { proxyUrl }).catch((err) => {
        proxyErr.textContent = String(err || "Failed to save proxy");
        proxyErr.style.display = "block";
      });
    };
    shadow.getElementById("btn-direct").addEventListener("click", () => applyProxy(""));
    shadow.getElementById("btn-save-proxy").addEventListener("click", () =>
      applyProxy(normalizeProxyInput(proxyInput.value))
    );

    // API pane
    const apiKeyInput = shadow.getElementById("api-key");
    const myIdInput = shadow.getElementById("my-id");
    apiKeyInput.value = cfg.apiKey || "";
    myIdInput.value = cfg.myPlayerId || "";
    shadow.getElementById("btn-save-key").addEventListener("click", () => {
      cfg.apiKey = apiKeyInput.value.trim();
      cfg.myPlayerId = myIdInput.value.trim();
      saveCfg(cfg);
      playerCache.clear();
      matchCache.clear();
      lastMatchBannerId = "";
      showToast("API SETTINGS SAVED");
      updateMyHud();
      enrichMatchRoom();
    });

    // Player Intel pane
    const lookupInput = shadow.getElementById("lookup-input");
    const lookupResult = shadow.getElementById("lookup-result");
    async function doLookup() {
      const q = lookupInput.value.trim();
      if (!q) return;
      if (!cfg.apiKey) {
        lookupResult.innerHTML = `<div class="stats-box" style="color:#f87171">ابتدا در تب API کلید خود را از /developers وارد کنید.</div>`;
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

      const recentHtml = (info.matches || [])
        .slice(0, 5)
        .map((m) => {
          const rc = m.ratingChange != null ? (m.ratingChange >= 0 ? `+${m.ratingChange}` : `${m.ratingChange}`) : "";
          const col = m.result === "win" ? "#4ade80" : "#f87171";
          return `<div style="display:flex;justify-content:space-between;font-size:11px;margin-top:4px"><span>${m.map?.name || m.map?.slug || "-"}</span><span style="color:${col};font-weight:700">${(m.result || "").toUpperCase()} ${rc}</span></div>`;
        })
        .join("");

      lookupResult.innerHTML = `
        <div class="stats-box">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <span style="font-weight:800;font-size:13px;color:#fff">${p.username || p.name || q}</span>
            <span style="font-size:11px;color:#00f0ff;font-weight:700">${form} ${streakText}</span>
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
          ${recentHtml ? `<div style="margin-top:8px;padding-top:6px;border-top:1px solid rgba(255,255,255,0.08)">${recentHtml}</div>` : ""}
        </div>
      `;
    }
    shadow.getElementById("btn-lookup").addEventListener("click", doLookup);
    lookupInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") doLookup();
    });
  }

  applyFocusMode();
  mountDock();
  updateMyHud();
  setInterval(checkAutomations, 800);
  setInterval(enrichMatchRoom, 2500);
})();
