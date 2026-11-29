(function () {
  if (!location.hostname.includes("csgopremier.com")) return;
  if (window.__CSGOPREMIER_MATCH_ALERT__) return;
  window.__CSGOPREMIER_MATCH_ALERT__ = true;

  let lastTriggerAt = 0;
  const COOLDOWN_MS = 10000;

  function triggerMatchFocus(reason) {
    const now = Date.now();
    if (now - lastTriggerAt < COOLDOWN_MS) return;
    lastTriggerAt = now;

    try {
      if (
        window.__PAKE_NATIVE__ &&
        window.__PAKE_NATIVE__.core &&
        typeof window.__PAKE_NATIVE__.core.invoke === "function"
      ) {
        window.__PAKE_NATIVE__.core.invoke("focus_match_window").catch(() => {});
      }
    } catch (_) {}
  }

  // 1. Intercept Web Notifications (e.g. "Match Found!", "Game Ready")
  if (typeof window.Notification === "function") {
    const NativeNotification = window.Notification;
    const matchRegex = /\b(match|found|ready|accept|game)\b/i;

    const WrappedNotification = function (title, options) {
      const text = `${title || ""} ${(options && options.body) || ""}`;
      if (matchRegex.test(text)) {
        triggerMatchFocus("notification");
      }
      return new NativeNotification(title, options);
    };
    WrappedNotification.prototype = NativeNotification.prototype;
    Object.defineProperty(WrappedNotification, "permission", {
      get: () => NativeNotification.permission,
    });
    WrappedNotification.requestPermission =
      NativeNotification.requestPermission.bind(NativeNotification);
    window.Notification = WrappedNotification;
  }

  // 2. Watch document.title changes (e.g. flashing "MATCH FOUND!" or "ACCEPT")
  const titleMatchRegex = /\b(match\s*found|match\s*ready|accept\s*match|game\s*ready)\b/i;
  let lastTitle = document.title;
  setInterval(() => {
    if (document.title !== lastTitle) {
      lastTitle = document.title;
      if (titleMatchRegex.test(lastTitle)) {
        triggerMatchFocus("title");
      }
    }
  }, 500);

  // 3. Watch HTMLAudioElement playback for match-ready sound cues
  if (window.HTMLAudioElement && HTMLAudioElement.prototype.play) {
    const origPlay = HTMLAudioElement.prototype.play;
    const audioRegex = /(match|found|accept|ready)/i;
    HTMLAudioElement.prototype.play = function () {
      try {
        const src = this.currentSrc || this.src || "";
        if (audioRegex.test(src)) {
          triggerMatchFocus("audio");
        }
      } catch (_) {}
      return origPlay.apply(this, arguments);
    };
  }

  // 4. Watch DOM for visible Accept button or Match Found modal/dialog
  const acceptBtnRegex = /^\s*accept(\s+match)?\s*$/i;
  const modalTextRegex = /\b(match\s+found|match\s+ready|accept\s+your\s+match)\b/i;

  function isVisible(el) {
    if (!el || !(el instanceof HTMLElement)) return false;
    if (el.offsetParent === null && getComputedStyle(el).position !== "fixed") {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function scanForMatchPrompt() {
    const buttons = document.querySelectorAll("button, [role='button']");
    for (const btn of buttons) {
      if (btn.disabled) continue;
      const text = (btn.innerText || btn.textContent || "").trim();
      if (acceptBtnRegex.test(text) && isVisible(btn)) {
        triggerMatchFocus("accept-button");
        return;
      }
    }

    const dialogs = document.querySelectorAll(
      "[role='dialog'], [role='alertdialog'], [data-state='open']"
    );
    for (const dialog of dialogs) {
      const text = (dialog.innerText || "").trim();
      if (modalTextRegex.test(text) && isVisible(dialog)) {
        triggerMatchFocus("match-dialog");
        return;
      }
    }
  }

  let scanTimer = null;
  function scheduleScan() {
    if (scanTimer) return;
    scanTimer = setTimeout(() => {
      scanTimer = null;
      scanForMatchPrompt();
    }, 150);
  }

  function startObserver() {
    if (!document.body) {
      setTimeout(startObserver, 200);
      return;
    }
    const observer = new MutationObserver(scheduleScan);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class", "style", "data-state", "aria-hidden"],
    });
  }

  startObserver();
})();
