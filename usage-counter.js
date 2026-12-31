"use strict";

// 閲覧数と「続けて使われているか」を、GoatCounter（Cookieなし・個人を追わない）で匿名に数える。
// 送るのはページの場所（クエリとハッシュは送らない）と、決まった名前の出来事だけ。
// 学習の中身・メモ・セーブ・引継ぎリンクの中身は送らない。サイトコードが空のあいだは何も送らない。
(function exposeUsageCounter(root) {
  // GoatCounterで作ったサイトのコード（〇〇.goatcounter.com の〇〇）。空なら送信しない。
  // 入れるときは index.html の Content-Security-Policy の img-src に同じホストを足す（監査で確認）。
  const GOATCOUNTER_CODE = "takken-quest";
  const PRODUCTION_HOST = "regal753.github.io";
  const ONCE_KEY = "takken-battle-usage-once-v1";
  const EVENTS = Object.freeze(["study-day", "quest-complete", "streak-3", "streak-7", "streak-30", "streak-100"]);
  const CODE_PATTERN = /^[a-z0-9][a-z0-9-]{0,62}$/;

  function endpointFor(code) {
    return CODE_PATTERN.test(String(code || "")) ? `https://${code}.goatcounter.com/count` : "";
  }

  // ハッシュには引継ぎリンクのセーブが入ることがあるので、場所はパスだけにする。
  function pagePath(locationLike) {
    const path = String(locationLike?.pathname || "/");
    return path.startsWith("/") ? path : `/${path}`;
  }

  function referrerOrigin(referrer) {
    try {
      const url = new URL(String(referrer || ""));
      return url.protocol === "https:" || url.protocol === "http:" ? url.origin : "";
    } catch {
      return "";
    }
  }

  function countUrl(endpoint, { path, event = false, title = "", referrer = "", screen = "" }) {
    if (!endpoint) return "";
    const params = new URLSearchParams({ p: path });
    if (event) params.set("e", "true");
    if (title) params.set("t", title);
    if (referrer) params.set("r", referrer);
    if (screen) params.set("s", screen);
    params.set("rnd", Math.random().toString(36).slice(2, 10));
    return `${endpoint}?${params.toString()}`;
  }

  function allowed({ code, hostname, webdriver, doNotTrack, globalPrivacyControl = false, search }) {
    return Boolean(endpointFor(code)) && hostname === PRODUCTION_HOST && !webdriver &&
      doNotTrack !== "1" && globalPrivacyControl !== true && !reviewOrSandbox(search);
  }

  function reviewOrSandbox(search) {
    try {
      const params = new URLSearchParams(String(search || ""));
      return params.has("review") || params.has("sandbox");
    } catch {
      return true;
    }
  }

  const api = { GOATCOUNTER_CODE, PRODUCTION_HOST, EVENTS, endpointFor, pagePath, referrerOrigin, countUrl, allowed };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (!root || typeof document === "undefined") return;

  const endpoint = endpointFor(GOATCOUNTER_CODE);
  const enabled = () => allowed({
    code: GOATCOUNTER_CODE,
    hostname: root.location?.hostname,
    webdriver: root.navigator?.webdriver,
    doNotTrack: root.navigator?.doNotTrack,
    globalPrivacyControl: root.navigator?.globalPrivacyControl,
    search: root.location?.search
  });

  function send(path, options = {}) {
    if (!enabled()) return;
    const url = countUrl(endpoint, { path, ...options });
    if (!url) return;
    const pixel = new Image();
    pixel.referrerPolicy = "no-referrer";
    pixel.src = url;
  }

  function readOnce() {
    try {
      const raw = JSON.parse(root.localStorage.getItem(ONCE_KEY) || "null");
      return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
    } catch {
      return {};
    }
  }

  // 同じ出来事は、日ごと（study-day・quest-complete）または一度きり（連続日数の節目）だけ数える。
  function event(name, day = "") {
    if (!EVENTS.includes(name) || !enabled()) return;
    const once = readOnce();
    const key = name.startsWith("streak-") ? name : `${name}:${day}`;
    if (once[key]) return;
    once[key] = true;
    const keys = Object.keys(once);
    if (keys.length > 120) keys.slice(0, keys.length - 120).forEach((old) => delete once[old]);
    try {
      root.localStorage.setItem(ONCE_KEY, JSON.stringify(once));
    } catch {
      return;
    }
    send(name, { event: true });
  }

  function pageview() {
    send(pagePath(root.location), {
      title: "宅建クエスト",
      referrer: referrerOrigin(document.referrer),
      screen: `${root.screen?.width || 0},${root.screen?.height || 0},${root.devicePixelRatio || 1}`
    });
  }

  if (document.readyState === "complete") root.setTimeout(pageview, 0);
  else root.addEventListener("load", pageview, { once: true });

  root.TAKKEN_USAGE = { ...api, event, enabled };
})(typeof window !== "undefined" ? window : null);
