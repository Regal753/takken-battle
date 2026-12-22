"use strict";

// 冒険のホーム画面。今日やることを1つのボタンにまとめ、進み具合を道のりで見せる。
// 出題や記録の判断は持たない。表示中の「今日の指示」や既存ボタンを読み、押すだけにする。
(function exposeQuestHome(root) {
  const AREAS = [
    { nav: "business", title: "宅建業法", match: /宅建業法/, art: "license-sentinel" },
    { nav: "rights", title: "権利関係", match: /権利/, art: "contract-mimic" },
    { nav: "restrictions", title: "法令上の制限", match: /法令/, art: "law-citadel-boss" },
    { nav: "tax", title: "税・その他", match: /税|その他/, art: "vault-tortoise" }
  ];

  function unitDone(unit) {
    return unit.total > 0 && unit.contacted >= unit.total;
  }

  // いまの単元が見えるよう、同じ分冊の中から前後あわせて size 個を切り出す。
  function pathWindow(units, size) {
    const here = Math.max(0, units.findIndex((unit) => unit.active));
    const start = Math.max(0, Math.min(here - 1, units.length - size));
    return units.slice(start, start + size).map((unit, index) => ({ unit, number: start + index + 1 }));
  }

  function areaProgress(regions, area) {
    const units = regions.filter((region) => area.match.test(region.label)).flatMap((region) => region.units || []);
    return { done: units.filter(unitDone).length, total: units.length };
  }

  const api = { AREAS, unitDone, pathWindow, areaProgress };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (!root || typeof document === "undefined") return;

  const $ = (selector) => document.querySelector(selector);
  const text = (selector) => ($(selector)?.textContent || "").trim();
  const el = (tag, className, content) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (content !== undefined) node.textContent = content;
    return node;
  };
  const shown = (node) => Boolean(node) && !node.hidden && !node.disabled;
  let queued = false;

  const isOpen = () => document.body.classList.contains("quest-home-view");

  function primaryAction() {
    const resume = $('#studyModeNav [data-study-nav="today"]');
    if (resume && /再開/.test(resume.textContent)) return { button: resume, label: "つづきから再開" };
    const review = $("#todaySpacedReviewButton");
    if (shown(review)) return { button: review, label: review.textContent.trim() };
    const start = $("#todayCommandStartButton");
    if (shown(start)) return { button: start, label: start.textContent.trim() };
    return { button: resume, label: "今日の指示を見る" };
  }

  function renderPath(regions) {
    const list = $("#questHomePath");
    const region = regions.find((item) => (item.units || []).some((unit) => unit.active)) || regions[0];
    if (!list || !region) return;
    $("#questHomeRegion").textContent = String(region.label || "").replace(/（.*$/, "");
    const units = region.units || [];
    $("#questHomeRegionCount").textContent = `${units.filter(unitDone).length} / ${units.length} 単元`;
    list.replaceChildren(...pathWindow(units, 5).map(({ unit, number }, index) => {
      const item = el("li", "quest-home-step");
      item.dataset.side = String(index % 4);
      const state = root.TAKKEN_QUEST_MAP?.unitState(unit) || "new";
      const node = el("button", "quest-node");
      node.type = "button";
      node.dataset.state = state;
      node.dataset.here = String(Boolean(unit.active));
      node.disabled = !root.TAKKEN_QUEST_PROVIDER.canStart();
      const label = String(unit.label || "").replace(/^\d+-\d+\s*/, "");
      node.setAttribute("aria-label", `${number}. ${label}${unit.active ? "　いまここ" : ""}`);
      node.append(el("span", "quest-node-mark", state === "retained" ? "★" : state === "read" ? "✓" : String(number)));
      node.addEventListener("click", () => {
        if (!root.TAKKEN_QUEST_PROVIDER.start(unit.chapterIndex)) return;
        leave();
        $("#quizCard")?.scrollIntoView({ block: "start" });
      });
      const caption = el("span", "quest-home-step-label", label);
      caption.setAttribute("aria-hidden", "true");
      item.append(node, caption);
      if (unit.active) {
        const knight = el("img", "quest-home-step-knight");
        knight.src = "./assets/characters/study-knight.webp";
        knight.alt = "";
        item.append(knight);
      }
      return item;
    }));
  }

  function renderAreas(regions) {
    AREAS.forEach((area) => {
      const card = $(`#questHomeAreas [data-home-nav="${area.nav}"]`);
      if (!card) return;
      const { done, total } = areaProgress(regions, area);
      card.querySelector("small").textContent = total ? `${done} / ${total} 単元` : "";
      card.querySelector(".quest-home-area-fill").style.width = `${total ? Math.round((done / total) * 100) : 0}%`;
    });
  }

  function render() {
    queued = false;
    if (!isOpen()) return;
    const action = primaryAction();
    $("#questHomeTitle").textContent = text("#todayCommandTitle");
    $("#questHomeStart").textContent = action.label;
    const streak = Number($("#feelStreak")?.dataset.count) || 0;
    $("#questHomeStreak").textContent = String(streak);
    $("#questHomeStreakChip").dataset.active = String(streak > 0);
    $("#questHomeLevel").textContent = text("#playerLevelText");
    $("#questHomeXp").textContent = text("#xpText");
    $("#questHomeXpFill").style.width = $("#xpFill")?.style.width || "0%";
    const enemy = $("#enemyVisual")?.getAttribute("src");
    if (enemy) $("#questHomeEnemy").setAttribute("src", enemy);
    let regions = [];
    try {
      regions = root.TAKKEN_QUEST_PROVIDER?.regions() || [];
    } catch {
      regions = [];
    }
    renderPath(regions);
    renderAreas(regions);
  }

  function queueRender() {
    if (queued) return;
    queued = true;
    root.requestAnimationFrame(render);
  }

  function open() {
    document.body.classList.add("quest-home-view");
    render();
    root.scrollTo(0, 0);
  }

  function leave() {
    document.body.classList.remove("quest-home-view");
  }

  function go(destination) {
    leave();
    const button = $(`#studyModeNav [data-study-nav="${destination}"], #subjectNavigator [data-study-nav="${destination}"]`);
    button?.click();
  }

  function bind() {
    if (!$("#questHome")) return;
    $("#questHomeStart").addEventListener("click", () => {
      const { button } = primaryAction();
      leave();
      button?.click();
    });
    document.querySelectorAll("[data-home-nav]").forEach((button) => {
      button.addEventListener("click", () => go(button.dataset.homeNav));
    });
    $("#questHomeMap").addEventListener("click", () => root.TAKKEN_QUEST_MAP?.openMap());
    $("#questHomeReturn")?.addEventListener("click", open);
    // 地図から単元を始めたときなど、ホームの外で学習が始まったら学習画面へ切り替える。
    document.addEventListener("click", (event) => {
      if (!isOpen() || !event.target.closest?.(".quest-map .quest-node")) return;
      root.setTimeout(() => {
        if ($(".quest-map")) return;
        leave();
        $("#quizCard")?.scrollIntoView({ block: "start" });
      }, 0);
    });
    const observer = new MutationObserver(queueRender);
    ["#todayCommandPanel", "#studyModeNav", ".progression-hud"].forEach((selector) => {
      const target = $(selector);
      if (target) observer.observe(target, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["hidden", "disabled", "data-count", "style"] });
    });
    // 再読み込みでは前の位置に戻さず、ホームの先頭から始める。
    if ("scrollRestoration" in root.history) root.history.scrollRestoration = "manual";
    open();
  }

  if (document.readyState === "complete") bind();
  else root.addEventListener("DOMContentLoaded", bind, { once: true });

  root.TAKKEN_QUEST_HOME = { ...api, open, leave, isOpen };
})(typeof window !== "undefined" ? window : null);
