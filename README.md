# CSGOPREMIER Desktop Client

A lightweight, native Windows desktop client for [csgopremier.com](https://csgopremier.com/) built with **Pake (Tauri + WebView2)**.

## Features

- **Automatic Anti-Cheat Launch**: Automatically launches `CSPVerifier` (`csp-verifier.exe`) on startup if it is not already running.
- **Match-Found Foreground Pop-Up**: Brings the window to the foreground (`unminimize` + `show` + temporary `always_on_top` + taskbar flash) when a match is found so you never miss accepting.
- **Built-in SOCKS5 / HTTP Proxy Switcher (`Ctrl+Shift+P`)**: Configure `socks5://`, `socks4://`, or `http://` proxies directly inside the app without rebuilding.
- **CSGOPREMIER Pro Enhancer (`Ctrl+Shift+E`)**:
  - **Auto-Accept Match** & **Auto-Accept Party Invite**
  - **Auto-Copy Server IP** + 1-click **`steam://connect/...`** join button
  - **Match Room Intelligence** (powered by `public-api.csgopremier.com/v1`): Team average Rating & win probability, per-player `K/D · ADR · HS% · Streak · Best Map`, and Team Map Veto comparison
  - **Player & Map Lookup** with color-coded map winrates and recent match ELO deltas
  - **Personal ELO Mini-HUD** & **Focus Mode**

## Build from Source (Windows)

```bash
npm install
npm run build
```

> Requires Rust (`x86_64-pc-windows-gnu` or `msvc`) and Node.js 20+. `postinstall` automatically applies the Tauri Rust customizations via `scripts/apply-patches.js`.
