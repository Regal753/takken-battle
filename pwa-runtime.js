"use strict";

(() => {
  const VERSION = "20270102-material-fix-3eb929bd7e44";
  const scope = document.currentScript?.dataset.scope || "./";
  const BANNER_ID = "pwaUpdateNotice";
  const UPDATE_CHECK_INTERVAL_MS = 60_000;
  let reloadRequested = false;
  let registration = null;
  let checkInFlight = null;
  let checkAgain = false;
  let lastCheckAt = -Infinity;

  const canLeavePage = () => {
    if (window.dispatchEvent(new Event("takken:before-pwa-update", { cancelable: true }))) return true;
    reloadRequested = false;
    const notice = document.getElementById(BANNER_ID);
    if (notice) {
      notice.querySelector("p").textContent = "保存できていない変更があります。保存欄を確認してJSONでバックアップし、保存エラーを解消してから更新してください。";
      notice.querySelector("button").disabled = false;
    }
    return false;
  };

  const showUpdateNotice = (registration) => {
    if (!registration?.waiting || document.getElementById(BANNER_ID)) return;
    const notice = document.createElement("section");
    notice.id = BANNER_ID;
    notice.className = "pwa-update-notice";
    notice.setAttribute("role", "status");
    const message = document.createElement("p");
    message.textContent = "新しい教材データを取得済みです。区切りのよい所で更新してください。";
    notice.append(message);
    const reload = document.createElement("button");
    reload.type = "button";
    reload.textContent = "自分で更新する";
    reload.addEventListener("click", () => {
      if (!canLeavePage()) return;
      reload.disabled = true;
      reloadRequested = true;
      if (registration.waiting) registration.waiting.postMessage({ type: "TAKKEN_SKIP_WAITING" });
      // Another tab may already have activated this notice's waiting worker.
      // Keep this tab open until its own explicit click, then use that worker.
      else window.location.reload();
    });
    notice.append(reload);
    const later = document.createElement("button");
    later.type = "button";
    later.textContent = "あとで";
    notice.append(later);
    document.body.append(notice);

    const bars = document.querySelectorAll("#answerDock, .qcheck, .quest-home-tabs");
    const position = () => {
      let top = window.innerHeight;
      for (const bar of bars) {
        const rect = bar.getBoundingClientRect();
        if (rect.height && rect.top > 0) top = Math.min(top, rect.top);
      }
      notice.style.bottom = `${Math.ceil(window.innerHeight - top + 12)}px`;
      notice.style.maxHeight = `${Math.max(48, top - 24)}px`;
    };
    const observer = bars.length && new ResizeObserver(position);
    bars.forEach(bar => observer.observe(bar));
    position();
    window.addEventListener("resize", position, { passive: true });
    later.addEventListener("click", () => {
      if (reloadRequested) return;
      window.removeEventListener("resize", position);
      if (observer) observer.disconnect();
      notice.style.display = "none";
    });
  };

  if (!("serviceWorker" in navigator) || !window.isSecureContext) return;

  window.addEventListener("load", () => {
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (reloadRequested && canLeavePage()) window.location.reload();
    });
    const checkForUpdate = () => {
      if (reloadRequested || navigator.onLine === false || document.visibilityState === "hidden") return;
      if (checkInFlight) { checkAgain = true; return; }
      if (Date.now() - lastCheckAt < UPDATE_CHECK_INTERVAL_MS) return;
      lastCheckAt = Date.now();
      checkInFlight = (async () => {
        if (!registration) {
          registration = await navigator.serviceWorker.register(`${scope}service-worker.js?v=${VERSION}`, {
            scope, updateViaCache: "none"
          });
          registration.addEventListener("updatefound", () => {
            const installing = registration.installing;
            if (!installing) return;
            installing.addEventListener("statechange", () => {
              if (installing.state === "installed" && navigator.serviceWorker.controller) {
                showUpdateNotice(registration);
              }
            });
          });
        } else {
          await registration.update();
        }
        showUpdateNotice(registration);
      })().catch(() => {
        // Offline/blocked registration must be retryable on the next reconnect.
        // Checking never activates a worker or reloads an unfinished answer.
        lastCheckAt = -Infinity;
      }).finally(() => {
        checkInFlight = null;
        if (checkAgain) { checkAgain = false; checkForUpdate(); }
      });
    };
    window.addEventListener("offline", () => { lastCheckAt = -Infinity; });
    window.addEventListener("online", checkForUpdate);
    window.addEventListener("pageshow", checkForUpdate);
    document.addEventListener("visibilitychange", checkForUpdate);
    checkForUpdate();
  });
})();
