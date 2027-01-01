"use strict";

// 進捗は本体から取得し、実績だけを別保存。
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
    const units = regions.flatMap((region) => region.units || []).filter((unit) => !unit.optional);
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
        region.units.every((unit) => unit.optional || (unit.total > 0 && unit.contacted >= unit.total))).length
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

  function validAchievements(raw) {
    const ids = new Set(ACHIEVEMENTS.map((item) => item.id));
    return Object.fromEntries(Object.entries(raw && typeof raw === "object" ? raw : {})
      .filter(([id, day]) => ids.has(id) && typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day)));
  }

  function readUnlocked() {
    try {
      return validAchievements(JSON.parse(root.localStorage.getItem(STORAGE_KEY) || "null"));
    } catch {
      return {};
    }
  }

  function writeUnlocked() {
    try {
      root.localStorage.setItem(STORAGE_KEY, JSON.stringify(unlocked));
      return true;
    } catch {
      // 実績の記録は任意。保存できなくても学習には影響しない。
      return false;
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
    unlocked = readUnlocked();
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
    const required = units.filter((u) => !u.optional);
    const read = required.filter((u) => u.total && u.contacted >= u.total).length;
    const section = el("section", "quest-region");
    section.dataset.area = window.TAKKEN_QUEST_HOME?.areaOf(region.label).nav || "";
    const head = el("div", "quest-region-head");
    head.append(el("h3", "", regionTitle(region.label)), el("span", "", `完了 ${read}/${required.length}`));
    const bar = el("div", "quest-region-bar");
    bar.setAttribute("aria-hidden", "true");
    const fill = el("div");
    fill.style.width = `${required.length ? Math.round((read / required.length) * 100) : 0}%`;
    bar.append(fill);
    const path = el("ol", "quest-path");
    units.forEach((unit, index) => {
      const state = unitState(unit);
      const item = el("li", "quest-node-wrap");
      const node = el("button", "quest-node");
      node.type = "button";
      node.dataset.state = state;
      node.dataset.here = String(Boolean(unit.active));
      node.disabled = !canStart;
      if (unit.active) node.setAttribute("aria-current", "step");
      node.append(el("span", "quest-node-mark", state === "retained" ? "★" : state === "read" ? "✓" : String(index + 1)));
      node.addEventListener("click", () => {
        if (!provider()?.start(unit.chapterIndex)) return;
        closeMap();
      });
      const label = el("span", "quest-node-label", unit.label);
      const status = { new: "未挑戦", started: "途中", read: "完了", retained: "定着" }[state];
      label.append(el("small", "", `${unit.optional ? "免除・任意　" : ""}${status}　${unit.contacted} / ${unit.total}問`));
      node.append(label);
      if (unit.active) node.append(el("span", "quest-node-here", unit.resume ? "つづき" : "いまここ"));
      item.append(node);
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
    const card = document.querySelector("#questMapTemplate").content.firstElementChild.cloneNode(true);
    const panel = card.firstElementChild;
    const close = panel.querySelector(".quest-map-close");
    close.addEventListener("click", closeMap);
    panel.querySelector(".quest-map-lead").textContent = canStart
      ? `全${summary.unitsTotal}単元　完了 ${summary.unitsContacted}　定着 ${summary.unitsRetained}`
      : "時間演習中は単元を移れません。";
    regions.forEach((region) => panel.append(renderRegion(region, canStart)));
    panel.append(renderAchievements());
    const sections = panel.querySelectorAll("section");
    panel.querySelectorAll("nav button").forEach((button, i) => {
      button.onclick = () => {
        const target = sections[i];
        if (!target) return;
        target.tabIndex = -1;
        target.focus({ preventScroll: true });
        target.scrollIntoView({ block: "start" });
      };
    });
    card.addEventListener("click", (event) => { if (event.target === card) closeMap(); });
    returnFocus = document.activeElement;
    document.body.append(card);
    mapCard = card;
    setBackgroundInert(true);
    document.addEventListener("keydown", onMapKey, true);
    close.focus({ preventScroll: true });
    const here = panel.querySelector('.quest-node[data-here="true"]');
    if (here) {
      const offset = here.getBoundingClientRect().top - panel.getBoundingClientRect().top + panel.scrollTop;
      panel.scrollTop = Math.max(0, offset - (panel.clientHeight + panel.firstElementChild.offsetHeight - here.offsetHeight) / 2);
    }
  }

  function clearAchievements() {
    unlocked = {};
    writeUnlocked();
  }

  function bind() {
    root.addEventListener("storage", (event) => {
      if (event.key === STORAGE_KEY) unlocked = readUnlocked();
    });
    document.querySelector("#questMapButton")?.addEventListener("click", openMap);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bind, { once: true });
  else bind();

  function importAchievements(data) {
    unlocked = readUnlocked();
    for (const [id, day] of Object.entries(validAchievements(data))) {
      if (!unlocked[id] || day < unlocked[id]) unlocked[id] = day;
    }
    return writeUnlocked();
  }

  root.TAKKEN_QUEST_MAP = { ...api, check, openMap, closeMap, clearAchievements, importAchievements, unlocked: readUnlocked };
})(typeof window !== "undefined" ? window : null);
