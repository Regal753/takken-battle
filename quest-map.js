"use strict";

// 冒険マップ（4分冊・45単元を道のりで見せる）と実績（バッジ）。
// 学習の判定はアプリ本体の数え方（読後・定着）をそのまま読むだけで、主セーブには書かない。
// 実績の解除記録は手触りの記録と同じく別キーに置く。
(function exposeQuestMap(root) {
  const STORAGE_KEY = "takken-battle-achievements-v1";
  const ACHIEVEMENTS = [
    { id: "first", icon: "⚔️", title: "初陣", text: "はじめて1問解いた", test: (c) => c.answers >= 1 },
    { id: "answers-100", icon: "📜", title: "百問の旅人", text: "合計100問解いた", test: (c) => c.answers >= 100 },
    { id: "answers-500", icon: "📚", title: "五百問の踏破者", text: "合計500問解いた", test: (c) => c.answers >= 500 },
    { id: "answers-1000", icon: "🏰", title: "千問の城主", text: "合計1000問解いた", test: (c) => c.answers >= 1000 },
    { id: "combo-10", icon: "⚡", title: "十連撃", text: "10問連続で正解した", test: (c) => c.combo >= 10 },
    { id: "perfect", icon: "🌟", title: "パーフェクト", text: "10問の区切りを全問正解した", test: (c) => c.perfect },
    { id: "streak-3", icon: "🔥", title: "三日坊主を越えた", text: "3日連続で学習した", test: (c) => c.streak >= 3 },
    { id: "streak-7", icon: "🔥", title: "一週間の炎", text: "7日連続で学習した", test: (c) => c.streak >= 7 },
    { id: "streak-30", icon: "🔥", title: "一か月の炎", text: "30日連続で学習した", test: (c) => c.streak >= 30 },
    { id: "streak-100", icon: "👑", title: "百日の炎", text: "100日連続で学習した", test: (c) => c.streak >= 100 },
    { id: "freeze", icon: "🧊", title: "守りの氷", text: "フリーズで休んだ日を守った", test: (c) => c.frozenDays >= 1 },
    { id: "chest-10", icon: "🎁", title: "宝箱あつめ", text: "宝箱を10個開けた", test: (c) => c.chestsOpened >= 10 },
    { id: "regions-all", icon: "🧭", title: "四分野の旅", text: "4つの分野すべてで問題を解いた", test: (c) => c.regionsTouched >= 4 },
    { id: "region-clear", icon: "🏳️", title: "一国制覇", text: "1つの分冊の全単元を読後まで終えた", test: (c) => c.regionsCleared >= 1 },
    { id: "units-all", icon: "🗺️", title: "全土踏破", text: "45単元すべてを読後まで終えた", test: (c) => c.unitsTotal > 0 && c.unitsContacted >= c.unitsTotal },
    { id: "retained-half", icon: "💎", title: "定着の守人", text: "全単元の半分を定着させた", test: (c) => c.unitsTotal > 0 && c.unitsRetained * 2 >= c.unitsTotal }
  ];

  // マップと実績に使う数字を、アプリ本体が渡す単元の状態から作る。
  function summarize(regions = [], totals = {}, feel = {}) {
    const units = regions.flatMap((region) => region.units || []);
    return {
      answers: Math.max(0, Number(totals.answers) || 0),
      chestsOpened: Math.max(0, Number(totals.chestsOpened) || 0),
      combo: Math.max(0, Number(feel.combo) || 0),
      perfect: Boolean(feel.perfect),
      streak: Math.max(0, Number(feel.streak) || 0),
      frozenDays: Math.max(0, Number(feel.frozenDays) || 0),
      unitsTotal: units.length,
      unitsContacted: units.filter((unit) => unit.total > 0 && unit.contacted >= unit.total).length,
      unitsRetained: units.filter((unit) => unit.total > 0 && unit.retained >= unit.total).length,
      regionsTouched: regions.filter((region) => (region.units || []).some((unit) => unit.contacted > 0)).length,
      regionsCleared: regions.filter((region) => (region.units || []).length > 0 &&
        region.units.every((unit) => unit.total > 0 && unit.contacted >= unit.total)).length
    };
  }

  function newlyUnlocked(context, unlocked = {}) {
    return ACHIEVEMENTS.filter((item) => !unlocked[item.id] && item.test(context));
  }

  function unitState(unit) {
    if (unit.total > 0 && unit.retained >= unit.total) return "retained";
    if (unit.total > 0 && unit.contacted >= unit.total) return "read";
    if (unit.contacted > 0) return "started";
    return "new";
  }

  const api = { STORAGE_KEY, ACHIEVEMENTS, summarize, newlyUnlocked, unitState };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (!root || typeof document === "undefined") return;

  const reducedMotion = () => root.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  let unlocked = readUnlocked();
  let mapCard = null;
  let returnFocus = null;

  function readUnlocked() {
    try {
      const raw = JSON.parse(root.localStorage.getItem(STORAGE_KEY) || "null");
      const ids = new Set(ACHIEVEMENTS.map((item) => item.id));
      return Object.fromEntries(Object.entries(raw && typeof raw === "object" ? raw : {})
        .filter(([id, day]) => ids.has(id) && /^\d{4}-\d{2}-\d{2}$/.test(String(day))));
    } catch {
      return {};
    }
  }

  function writeUnlocked() {
    try {
      root.localStorage.setItem(STORAGE_KEY, JSON.stringify(unlocked));
    } catch {
      // 実績の記録は任意。保存できなくても学習には影響しない。
    }
  }

  const provider = () => root.TAKKEN_QUEST_PROVIDER || null;
  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  function toast(item) {
    if (reducedMotion()) return;
    const node = el("div", "quest-achievement-toast");
    node.setAttribute("aria-hidden", "true");
    node.append(el("span", "quest-achievement-icon", item.icon), el("strong", "", `実績解除：${item.title}`));
    document.body.append(node);
    root.setTimeout(() => node.remove(), 2600);
  }

  // 解答の直後に呼ぶ。新しく条件を満たした実績だけを記録して知らせる。
  function check(feel = {}) {
    const source = provider();
    if (!source) return [];
    let context;
    try {
      context = summarize(source.regions(), source.totals(), feel);
    } catch {
      return [];
    }
    const fresh = newlyUnlocked(context, unlocked);
    if (!fresh.length) return [];
    const day = /^\d{4}-\d{2}-\d{2}$/.test(String(feel.today || "")) ? feel.today : new Date().toISOString().slice(0, 10);
    fresh.forEach((item) => { unlocked[item.id] = day; });
    writeUnlocked();
    fresh.slice(0, 2).forEach((item, index) => root.setTimeout(() => toast(item), 900 + index * 1400));
    return fresh;
  }

  function closeMap() {
    if (!mapCard) return;
    setBackgroundInert(false);
    mapCard.remove();
    mapCard = null;
    document.removeEventListener("keydown", onMapKey, true);
    if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
    returnFocus = null;
  }

  // 開いている間はキーボードの移動をマップの中だけで回し、後ろの学習画面を操作させない。
  function onMapKey(event) {
    if (event.key === "Escape") {
      event.preventDefault();
      closeMap();
      return;
    }
    if (event.key !== "Tab" || !mapCard) return;
    const focusable = [...mapCard.querySelectorAll("button:not([disabled])")];
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const inside = mapCard.contains(document.activeElement);
    if (event.shiftKey && (document.activeElement === first || !inside)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (document.activeElement === last || !inside)) {
      event.preventDefault();
      first.focus();
    }
  }

  // 後ろの学習画面を読み上げ・操作の対象から外す（マップを閉じると戻す）。
  function setBackgroundInert(inert) {
    [...document.body.children].forEach((child) => {
      if (child === mapCard || child.classList?.contains("quest-achievement-toast")) return;
      if (inert) {
        if (!child.hasAttribute("inert")) {
          child.setAttribute("inert", "");
          child.dataset.questMapInert = "true";
        }
      } else if (child.dataset?.questMapInert === "true") {
        child.removeAttribute("inert");
        delete child.dataset.questMapInert;
      }
    });
  }

  function regionTitle(label) {
    return String(label || "").replace(/（.*$/, "");
  }

  function renderRegion(region, canStart) {
    const units = region.units || [];
    const read = units.filter((unit) => unitState(unit) !== "new" && unitState(unit) !== "started").length;
    const section = el("section", "quest-region");
    section.dataset.area = window.TAKKEN_QUEST_HOME?.areaOf(region.label).nav || "";
    const head = el("div", "quest-region-head");
    head.append(el("h3", "", regionTitle(region.label)), el("span", "", `読後 ${read}/${units.length}`));
    const bar = el("div", "quest-region-bar");
    bar.setAttribute("aria-hidden", "true");
    const fill = el("div");
    fill.style.width = `${units.length ? Math.round((read / units.length) * 100) : 0}%`;
    bar.append(fill);
    const path = el("ol", "quest-path");
    units.forEach((unit, index) => {
      const state = unitState(unit);
      const item = el("li", "quest-node-wrap");
      item.dataset.side = String(index % 4);
      const node = el("button", "quest-node");
      node.type = "button";
      node.dataset.state = state;
      node.dataset.here = String(Boolean(unit.active));
      node.disabled = !canStart;
      const stateLabel = { retained: "定着", read: "読後完了", started: "途中", new: "未挑戦" }[state];
      node.setAttribute("aria-label", `${index + 1}. ${unit.label}　${stateLabel}　読後${unit.contacted}/${unit.total}${unit.active ? "　いまここ" : ""}`);
      node.append(el("span", "quest-node-mark", state === "retained" ? "★" : state === "read" ? "✓" : String(index + 1)));
      node.addEventListener("click", () => {
        if (!provider()?.start(unit.chapterIndex)) return;
        closeMap();
      });
      const label = el("span", "quest-node-label", unit.label);
      label.setAttribute("aria-hidden", "true");
      item.append(node, label);
      if (unit.active) item.append(el("span", "quest-node-here", "いまここ"));
      path.append(item);
    });
    section.append(head, bar, path);
    return section;
  }

  function renderAchievements() {
    const section = el("section", "quest-achievements");
    const count = ACHIEVEMENTS.filter((item) => unlocked[item.id]).length;
    section.append(el("h3", "", `実績 ${count}/${ACHIEVEMENTS.length}`));
    const grid = el("ul", "quest-badges");
    ACHIEVEMENTS.forEach((item) => {
      const badge = el("li", "quest-badge");
      badge.dataset.unlocked = String(Boolean(unlocked[item.id]));
      badge.append(el("span", "quest-badge-icon", unlocked[item.id] ? item.icon : "🔒"), el("strong", "", item.title), el("small", "", item.text));
      grid.append(badge);
    });
    section.append(grid);
    return section;
  }

  function openMap() {
    const source = provider();
    if (!source) return;
    closeMap();
    let regions = [];
    try {
      regions = source.regions();
    } catch {
      regions = [];
    }
    const canStart = source.canStart();
    const summary = summarize(regions, {}, {});
    const card = el("div", "quest-map");
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-modal", "true");
    card.setAttribute("aria-labelledby", "questMapTitle");
    const panel = el("div", "quest-map-panel");
    const header = el("div", "quest-map-header");
    const title = el("h2", "", "冒険マップ");
    title.id = "questMapTitle";
    const close = el("button", "quest-map-close", "閉じる");
    close.type = "button";
    close.addEventListener("click", closeMap);
    header.append(title, close);
    const lead = el("p", "quest-map-lead", canStart
      ? `45単元のうち読後 ${summary.unitsContacted}・定着 ${summary.unitsRetained}。単元を押すと、そこから挑戦できます。`
      : "時間演習中は単元を移れません。演習が終わると、ここから挑戦できます。");
    panel.append(header, lead);
    regions.forEach((region) => panel.append(renderRegion(region, canStart)));
    const legend = el("p", "quest-map-legend", "★ 定着　✓ 読後完了　数字 未完了");
    legend.setAttribute("aria-hidden", "true");
    panel.append(legend, renderAchievements());
    card.append(panel);
    card.addEventListener("click", (event) => { if (event.target === card) closeMap(); });
    returnFocus = document.activeElement;
    document.body.append(card);
    mapCard = card;
    setBackgroundInert(true);
    document.addEventListener("keydown", onMapKey, true);
    close.focus({ preventScroll: true });
    // 「いまここ」が見える位置までパネルの中だけを送る（後ろのページは動かさない）。
    const here = panel.querySelector('.quest-node[data-here="true"]');
    // offsetTop は各行（position: relative）からの距離なので、パネルからの位置は画面上の座標の差で求める。
    if (here) {
      const offset = here.getBoundingClientRect().top - panel.getBoundingClientRect().top + panel.scrollTop;
      panel.scrollTop = Math.max(0, offset - panel.clientHeight / 2);
    }
  }

  function clearAchievements() {
    unlocked = {};
    writeUnlocked();
  }

  function bind() {
    document.querySelector("#questMapButton")?.addEventListener("click", openMap);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bind, { once: true });
  else bind();

  root.TAKKEN_QUEST_MAP = { ...api, check, openMap, closeMap, clearAchievements, unlocked: () => ({ ...unlocked }) };
})(typeof window !== "undefined" ? window : null);
