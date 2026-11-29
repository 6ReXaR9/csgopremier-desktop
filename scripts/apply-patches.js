const fs = require("fs");
const path = require("path");

const tauriDir = path.join(__dirname, "..", "node_modules", "pake-cli", "src-tauri");
if (!fs.existsSync(tauriDir)) {
  console.error("[apply-patches] pake-cli src-tauri not found; run npm install first.");
  process.exit(1);
}

function patchFile(relPath, marker, transform) {
  const fullPath = path.join(tauriDir, relPath);
  const src = fs.readFileSync(fullPath, "utf8");
  if (src.includes(marker)) {
    console.log(`[apply-patches] ${relPath}: already patched`);
    return;
  }
  const next = transform(src);
  if (next === src) {
    throw new Error(`[apply-patches] Failed to match target in ${relPath}`);
  }
  fs.writeFileSync(fullPath, next, "utf8");
  console.log(`[apply-patches] ${relPath}: patched`);
}

// 1. capabilities/default.json
patchFile("capabilities/default.json", "allow-focus-match-window", (src) =>
  src.replace(
    '"allow-reveal-download",',
    '"allow-reveal-download",\n    "allow-focus-match-window",\n    "allow-get-proxy-config",\n    "allow-set-proxy-config",'
  )
);

// 2. build.rs
patchFile("build.rs", "focus_match_window", (src) =>
  src.replace(
    '"reveal_download",',
    '"reveal_download",\n            "focus_match_window",\n            "get_proxy_config",\n            "set_proxy_config",'
  )
);

// 3. src/app/invoke.rs
patchFile("src/app/invoke.rs", "pub fn focus_match_window", (src) =>
  src.replace(
    "    let _ = app.save_window_state(flags);\n    app.exit(0);\n}",
    `    let _ = app.save_window_state(flags);
    app.exit(0);
}

#[command]
pub fn focus_match_window(window: WebviewWindow) {
    let _ = window.unminimize();
    let _ = window.show();
    let _ = window.set_always_on_top(true);
    let _ = window.set_focus();
    let _ = window.request_user_attention(Some(tauri::UserAttentionType::Critical));

    let window_clone = window.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(tokio::time::Duration::from_millis(2500)).await;
        let _ = window_clone.set_always_on_top(false);
    });
}

fn proxy_config_path(app: &AppHandle) -> Option<std::path::PathBuf> {
    app.path()
        .app_local_data_dir()
        .ok()
        .map(|dir| dir.join("proxy.txt"))
}

pub fn read_saved_proxy_url(app: &AppHandle) -> Option<String> {
    let path = proxy_config_path(app)?;
    if !path.exists() {
        return None;
    }
    std::fs::read_to_string(path)
        .ok()
        .map(|s| s.trim().to_string())
}

#[command]
pub fn get_proxy_config(app: AppHandle) -> String {
    read_saved_proxy_url(&app).unwrap_or_default()
}

#[command]
pub fn set_proxy_config(app: AppHandle, proxy_url: String) -> Result<(), String> {
    let trimmed = proxy_url.trim().to_string();
    if !trimmed.is_empty() {
        let parsed = Url::parse(&trimmed).map_err(|e| format!("Invalid proxy URL: {e}"))?;
        if !matches!(parsed.scheme(), "http" | "https" | "socks5" | "socks4") {
            return Err("Proxy scheme must be socks5://, socks4://, http://, or https://".into());
        }
        if parsed.host_str().is_none() {
            return Err("Proxy URL must include a host".into());
        }
    }

    let path = proxy_config_path(&app).ok_or("Could not resolve app data directory")?;
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| format!("Failed to create config dir: {e}"))?;
    }
    std::fs::write(&path, &trimmed).map_err(|e| format!("Failed to save proxy config: {e}"))?;

    app.restart();
}`
  )
);

// 4. src/app/window.rs
patchFile("src/app/window.rs", "read_saved_proxy_url", (src) => {
  let out = src.replace(
    '        "socks5" => Some(1080),',
    '        "socks5" | "socks4" => Some(1080),'
  );
  out = out.replace(
    '        "http" | "socks5" => Some(format!("--proxy-server={scheme}://{host}:{port}")),',
    '        "http" | "socks5" | "socks4" => Some(format!("--proxy-server={scheme}://{host}:{port}")),'
  );
  out = out.replace(
    "    // Windows and Linux: set data_directory before proxy_url",
    "    let effective_proxy_url = crate::app::invoke::read_saved_proxy_url(app)\n        .unwrap_or_else(|| config.proxy_url.clone());\n\n    // Windows and Linux: set data_directory before proxy_url"
  );
  out = out.replaceAll("config.proxy_url", "effective_proxy_url");
  return out;
});

// 5. src/lib.rs
patchFile("src/lib.rs", "launch_anticheat", (src) => {
  let out = src.replace(
    "        clear_dock_badge, close_notification, download_file, increment_dock_badge, quit_app,",
    "        clear_dock_badge, close_notification, download_file, focus_match_window,\n        get_proxy_config, increment_dock_badge, quit_app,"
  );
  out = out.replace(
    "        set_dock_badge_label, set_title_bar_color, set_zoom, update_theme_mode, webview_navigate,",
    "        set_dock_badge_label, set_proxy_config, set_title_bar_color, set_zoom,\n        update_theme_mode, webview_navigate,"
  );
  out = out.replace(
    "fn is_placeholder_startup_url(url: &Url) -> bool {",
    `#[cfg(target_os = "windows")]
fn launch_anticheat() {
    use std::os::windows::process::CommandExt;
    use std::path::Path;
    use std::process::Command;

    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let exe_path = Path::new(r"C:\\Users\\FSOS\\AppData\\Local\\CSPVerifier\\csp-verifier.exe");
    let work_dir = Path::new(r"C:\\Users\\FSOS\\AppData\\Local\\CSPVerifier");

    if !exe_path.exists() {
        return;
    }

    if let Ok(output) = Command::new("tasklist")
        .args(["/FI", "IMAGENAME eq csp-verifier.exe", "/NH"])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
    {
        let stdout = String::from_utf8_lossy(&output.stdout);
        if stdout.to_ascii_lowercase().contains("csp-verifier.exe") {
            return;
        }
    }

    match Command::new(exe_path).current_dir(work_dir).spawn() {
        Ok(_) => {}
        Err(err) if err.raw_os_error() == Some(740) => {
            let _ = Command::new("powershell")
                .args([
                    "-NoProfile",
                    "-WindowStyle",
                    "Hidden",
                    "-Command",
                    "Start-Process -FilePath 'C:\\\\Users\\\\FSOS\\\\AppData\\\\Local\\\\CSPVerifier\\\\csp-verifier.exe' -WorkingDirectory 'C:\\\\Users\\\\FSOS\\\\AppData\\\\Local\\\\CSPVerifier'",
                ])
                .creation_flags(CREATE_NO_WINDOW)
                .spawn();
        }
        Err(_) => {}
    }
}

fn is_placeholder_startup_url(url: &Url) -> bool {`
  );
  out = out.replace(
    "            reveal_download,\n        ])\n        .setup(move |app| {",
    "            reveal_download,\n            focus_match_window,\n            get_proxy_config,\n            set_proxy_config,\n        ])\n        .setup(move |app| {\n            #[cfg(target_os = \"windows\")]\n            std::thread::spawn(launch_anticheat);"
  );
  return out;
});
