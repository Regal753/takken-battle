"use strict";

// ホーム：開いたら最初に出る画面。上に連続日数とレベル、「今日のレッスン」の大きなボタン、
// その下に4分冊・45単元の道のり。単元を押すと、その単元の問題をレッスン画面で1問ずつ解く。
// 学習の判定・記録はアプリ本体のまま。ここは本体の数字を読んで並べ、本体の開始ボタンを押すだけ。
(function exposeHome(root) {
  const OFFSETS = [0, 46, 70, 46, 0, -46, -70, -46];
  const TONES = ["green", "blue", "purple", "orange"];

  // 道のりの左右の振れ幅（px）。単元ごとに順番に振る。
  function nodeOffset(index) {
    const i = ((Number(index) || 0) % OFFSETS.length + OFFSETS.length) % OFFSETS.length;
    return OFFSETS[i];
  }

  // 分冊の見出し「第1分冊 宅建業法（11単元・300問）」を、題名と数に分ける。
  function splitRegionLabel(label = "") {
    const text = String(label);
    const match = text.match(/^(.*?)（(.*)）\s*$/);
    return match ? { title: match[1].trim(), note: match[2].trim() } : { title: text.trim(), note: "" };
  }

  function nodeState(unit = {}) {
    const total = Number(unit.total) || 0;
    const contacted = Number(unit.contacted) || 0;
    const retained = Number(unit.retained) || 0;
    if (total > 0 && retained >= total) return "retained";
    if (total > 0 && contacted >= total) return "read";
    if (contacted > 0) return "started";
    return "new";
  }

  // 「ここから」の吹き出しを付ける単元：今解いている単元、なければ最初の読み終えていない単元。
  function currentUnitKey(regions = []) {
    const units = regions.flatMap((region) => region.units || []);
    const active = units.find((unit) => unit.active);
    if (active) return active.chapterIndex;
    const next = units.find((unit) => !["read", "retained"].includes(nodeState(unit)));
    return next ? next.chapterIndex : (units[0]?.chapterIndex ?? -1);
  }

  // 今日のボタンを押したあと、レッスン画面（1問ずつ）で開いてよい行き先か。
  function quizRoute({ routeAction = "", commandAction = "" } = {}) {
    if (commandAction) return false;
    return !routeAction || routeAction === "unit" || routeAction === "review";
  }

  const api = { nodeOffset, splitRegionLabel, nodeState, currentUnitKey, quizRoute };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof document === "undefined") return;

  const view = { el: null, back: null, on: false, openUnit: -1 };

  function make(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function text(selector) { return (document.querySelector(selector)?.textContent || "").trim(); }

  function build() {
    const appRoot = document.querySelector(".app-root");
    if (!appRoot) return null;
    const el = make("section", "home");
    el.setAttribute("aria-label", "ホーム");
    el.addEventListener("click", onClick);
    appRoot.prepend(el);
    const back = make("button", "home-back", "🏠 ホーム");
    back.type = "button";
    back.hidden = true;
    back.addEventListener("click", () => show());
    document.body.append(back);
    view.back = back;
    return el;
  }

  function chip(className, icon, value, label) {
    const node = make("span", `home-chip ${className}`);
    node.setAttribute("aria-label", label);
    const i = make("span", "home-chip-icon", icon);
    i.setAttribute("aria-hidden", "true");
    const v = make("strong", "home-chip-value", value);
    v.setAttribute("aria-hidden", "true");
    node.append(i, v);
    return node;
  }

  function render() {
    if (!view.el) return;
    const streak = Number(document.querySelector("#feelStreak")?.dataset.count || 0);
    const levelText = text("#playerLevelText") || "Lv.1";
    const level = (levelText.match(/Lv\.?\s*(\d+)/) || [])[1] || "1";
    const crystal = (text("#crystalText").match(/(\d[\d,]*)/) || [])[1] || "0";
    const top = make("header", "home-top");
    const mapButton = make("button", "home-map", "🗺");
    mapButton.type = "button";
    mapButton.dataset.home = "map";
    mapButton.setAttribute("aria-label", "冒険マップと実績を開く");
    top.append(
      chip("home-streak", "🔥", String(streak), `連続学習 ${streak}日`),
      chip("home-level", "⭐", `Lv.${level}`, levelText),
      chip("home-crystal", "💎", crystal, `知識C ${crystal}`),
      mapButton
    );

    const hero = make("div", "home-hero");
    const kicker = make("p", "home-hero-kicker", text("#todayCommandKicker").replace(/^今やる・/, "") || "今日のレッスン");
    const title = make("h2", "home-hero-title", text("#todayCommandTitle") || "次の単元を解く");
    const xp = make("div", "home-xp");
    const fill = make("span", "home-xp-fill");
    fill.style.width = document.querySelector("#xpFill")?.style.width || "0%";
    xp.append(fill);
    const xpLabel = make("p", "home-xp-label", `${levelText}　${text("#xpText")}`);
    const start = make("button", "home-start", text("#todayCommandStartButton") || "はじめる");
    start.type = "button";
    start.dataset.home = "today";
    hero.append(kicker, title, xp, xpLabel, start);

    const path = make("div", "home-path");
    const regions = root.TAKKEN_QUEST_PROVIDER?.regions?.() || [];
    const current = currentUnitKey(regions);
    let step = 0;
    regions.forEach((region, regionIndex) => {
      const tone = TONES[regionIndex % TONES.length];
      const units = region.units || [];
      const label = splitRegionLabel(region.label);
      const banner = make("div", `home-region home-tone-${tone}`);
      const done = units.filter((unit) => ["read", "retained"].includes(nodeState(unit))).length;
      banner.append(
        make("p", "home-region-kicker", `ステージ ${regionIndex + 1}`),
        make("h3", "home-region-title", label.title),
        make("p", "home-region-note", `${done} / ${units.length} 単元を読み終えた`)
      );
      path.append(banner);
      const lane = make("ol", `home-lane home-tone-${tone}`);
      units.forEach((unit) => {
        const state = nodeState(unit);
        const item = make("li", "home-step");
        item.style.setProperty("--x", `${nodeOffset(step)}px`);
        step += 1;
        const node = make("button", "home-node");
        node.type = "button";
        node.dataset.state = state;
        node.dataset.chapter = String(unit.chapterIndex);
        node.setAttribute("aria-label", `${unit.label}（${state === "retained" ? "定着" : state === "read" ? "読み終えた" : state === "started" ? "途中" : "未挑戦"}）`);
        node.setAttribute("aria-expanded", String(view.openUnit === unit.chapterIndex));
        const icon = make("span", "home-node-icon", state === "retained" ? "👑" : state === "read" ? "✓" : "★");
        icon.setAttribute("aria-hidden", "true");
        node.append(icon);
        if (unit.chapterIndex === current) {
          item.classList.add("is-current");
          const bubble = make("span", "home-bubble", "ここから");
          bubble.setAttribute("aria-hidden", "true");
          item.append(bubble);
        }
        item.append(node);
        if (view.openUnit === unit.chapterIndex) {
          const pop = make("div", `home-pop home-tone-${tone}`);
          pop.append(
            make("strong", "home-pop-title", unit.label),
            make("p", "home-pop-note", `読後 ${unit.contacted} / ${unit.total}問・定着 ${unit.retained}問`)
          );
          const go = make("button", "home-pop-start", state === "new" ? "はじめる" : "つづける");
          go.type = "button";
          go.dataset.home = "unit";
          go.dataset.chapter = String(unit.chapterIndex);
          pop.append(go);
          item.append(pop);
        }
        lane.append(item);
      });
      path.append(lane);
    });

    const all = make("button", "home-all", "すべての学習メニューを見る");
    all.type = "button";
    all.dataset.home = "all";
    view.el.replaceChildren(top, hero, path, all);
  }

  function setMode(on) {
    view.on = on;
    document.documentElement.classList.toggle("home-mode", on);
    if (view.el) view.el.hidden = !on;
    if (view.back) view.back.hidden = on || Boolean(root.TAKKEN_LESSON?.isOpen?.());
  }

  function show({ scrollToCurrent = false } = {}) {
    if (!view.el) view.el = build();
    if (!view.el) return false;
    render();
    setMode(true);
    root.scrollTo?.(0, 0);
    if (scrollToCurrent) {
      root.requestAnimationFrame?.(() => view.el.querySelector(".home-step.is-current")?.scrollIntoView({ block: "center" }));
    }
    return true;
  }

  function hide() {
    setMode(false);
  }

  function afterStart(intent) {
    root.requestAnimationFrame?.(() => root.requestAnimationFrame?.(() => {
      if (root.TAKKEN_LESSON?.isOpen?.()) return;
      if (intent === "quiz" && root.TAKKEN_LESSON?.open?.({ kind: "quiz", force: true })) return;
      hide();
    }));
  }

  function onClick(event) {
    const node = event.target.closest(".home-node");
    if (node) {
      const chapter = Number(node.dataset.chapter);
      view.openUnit = view.openUnit === chapter ? -1 : chapter;
      render();
      view.el.querySelector(`.home-node[data-chapter="${chapter}"]`)?.focus({ preventScroll: true });
      return;
    }
    const action = event.target.closest("[data-home]")?.dataset.home;
    if (!action) return;
    if (action === "map") { root.TAKKEN_QUEST_MAP?.openMap?.(); return; }
    if (action === "all") { hide(); root.scrollTo?.(0, 0); return; }
    if (action === "today") {
      const button = document.querySelector("#todayCommandStartButton");
      if (!button) { hide(); return; }
      const intent = quizRoute({ routeAction: button.dataset.routeAction, commandAction: button.dataset.commandAction }) ? "quiz" : "drill";
      button.click();
      afterStart(intent);
      return;
    }
    if (action === "unit") {
      const chapter = Number(event.target.closest("[data-chapter]").dataset.chapter);
      view.openUnit = -1;
      const started = root.TAKKEN_QUEST_PROVIDER?.start?.(chapter);
      if (!started) { hide(); return; }
      afterStart("quiz");
    }
  }

  document.addEventListener("takken-lesson-close", (event) => {
    const reason = event.detail?.reason;
    if (reason === "classic" || reason === "handoff") { hide(); return; }
    if (view.on) show();
  });

  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && view.on) render(); });

  function boot() {
    if (root.navigator?.webdriver) return;
    // 本体の描画が終わってから数字を読む。
    root.setTimeout(() => { if (!root.TAKKEN_LESSON?.isOpen?.()) show(); }, 0);
    // 連続日数などは少し遅れて描かれるので、もう一度読む。
    root.setTimeout(() => { if (view.on) render(); }, 1500);
  }

  if (document.readyState === "complete") boot();
  else root.addEventListener("load", boot, { once: true });

  root.TAKKEN_HOME = { ...api, show, hide, render, isOn: () => view.on };
})(typeof window !== "undefined" ? window : globalThis);
