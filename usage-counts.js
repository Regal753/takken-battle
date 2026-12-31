"use strict";

(() => {
  const windowObject = window;
  const location = windowObject.location;
  const search = new URLSearchParams(location.search);
  const document = windowObject.document;
  const website = document.querySelector('meta[name="takken-usage-site"]')?.content.trim();
  if (document.querySelector('meta[name="takken-runtime"]')?.content !== "public-static" ||
      location.origin !== "https://regal753.github.io" ||
      !["/takken-battle/", "/takken-battle/index.html"].includes(location.pathname) ||
      !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(website || "") ||
      search.has("review") || search.has("sandbox") || location.hash ||
      windowObject.navigator.globalPrivacyControl === true ||
      ["1", "yes"].includes(windowObject.navigator.doNotTrack)) return;

  const endpoint = "https://gateway.umami.is/api/send";
  const key = "takken-usage-counts-v1:";
  const sent = new Set();
  function count(name) {
    if (sent.has(name)) return;
    sent.add(name);
    try {
      const session = windowObject.sessionStorage;
      if (session.getItem(key + name)) return;
      session.setItem(key + name, "1");
      // Never pass page state or derive payload fields from the browser URL.
      // Keep this isolated from the save, import, and legacy log pipelines.
      void windowObject.fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "event",
          payload: {
            website, hostname: "regal753.github.io",
            url: "/takken-battle/", name
          }
        }),
        credentials: "omit",
        referrerPolicy: "no-referrer",
        keepalive: true
      }).catch(() => {});
    } catch {
      // If storage is unavailable, skip measurement; learning still works.
    }
  }
  windowObject.TAKKEN_USAGE_COUNTS = Object.freeze({
    open: () => count("app_open"),
    firstAnswer: () => count("first_answer")
  });
})();
