"use strict";

// 冒険のホームと画面の切り替え。長い1ページを「ホーム」「1つのメニュー」「問題だけ」に分けて見せる。
// 出題や記録の判断は持たない。表示中の「今日の指示」や既存ボタンを読み、押すだけにする。
(function exposeQuestHome(root) {
  // spots は地図の絵にある広場の中心（左から%、上から%）。手前（下）から奥（上）の順。
  const AREAS = [
    { nav: "business", title: "宅建業法", match: /宅建業法/, art: "license-sentinel", spots: [[29, 85.5], [65, 70.8], [31, 57.2], [65, 43.8], [42.7, 30.7]] },
    { nav: "rights", title: "権利関係", match: /権利/, art: "contract-mimic", spots: [[29, 87.5], [65, 72.8], [31, 59.1], [65, 45.8], [42.6, 32.7]] },
    { nav: "restrictions", title: "法令上の制限", match: /法令/, art: "law-citadel-boss", spots: [[29, 85.5], [65, 70.8], [31, 57.2], [65, 43.8], [42.7, 30.7]] },
    { nav: "tax", title: "税・その他", match: /税|その他/, art: "vault-tortoise", spots: [[29, 85.5], [65, 70.8], [31, 57.2], [65, 43.8], [42.7, 30.7]] }
  ];
  // 開いた欄の id から、上に出すページ名を決める。
  const PAGE_TITLES = {
    businessMasteryPanel: "宅建業法", rightsMasteryPanel: "権利関係", restrictionMasteryPanel: "法令上の制限",
    passPlanPanel: "模試と計画", vocabularyPanel: "用語", reformPanel: "法改正", calculationDrillPanel: "計算・金額",
    questCard: "復習", practicalDrillPanel: "復習", progressDrawer: "記録", themeDrawer: "学習範囲",
    subjectNavigator: "科目別メニュー", todayCommandPanel: "今日の指示"
  };
  const LAUNCH_WINDOW_MS = 1500;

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

  // 「第3問 / 全20問」「読後2問 1/2」などの表示から、何問目かを読む。
  function readProgress(label) {
    const match = String(label || "").match(/(\d+)\s*問?\s*\/\s*全?\s*(\d+)/);
    if (!match || !Number(match[2])) return null;
    return { position: Math.min(Number(match[1]), Number(match[2])), total: Number(match[2]) };
  }

  const areaOf = (label) => AREAS.find((area) => area.match.test(String(label || ""))) || AREAS[0];

  const api = { AREAS, unitDone, pathWindow, areaProgress, readProgress, areaOf };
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
  const view = () => document.body.dataset.questView || "";
  const isOpen = () => view() === "home";
  const drillRunning = () => shown($("#practicalDrillSession")) || shown($("#practicalDrillComplete"));
  let queued = false;
  let lastClick = 0;

  function clearCurrent() {
    document.querySelectorAll("[data-quest-current]").forEach((node) => node.removeAttribute("data-quest-current"));
  }

  function setView(name, { play = "", page = "", sections = [] } = {}) {
    const body = document.body;
    clearCurrent();
    sections.filter(Boolean).forEach((node) => node.setAttribute("data-quest-current", ""));
    body.dataset.questView = name;
    if (play) body.dataset.questPlay = play; else delete body.dataset.questPlay;
    if (page) body.dataset.questPage = page; else delete body.dataset.questPage;
  }

  function primaryAction() {
    const resume = $('#studyModeNav [data-study-nav="today"]');
    if (resume && /再開/.test(resume.textContent)) return { button: resume, label: "つづきから再開" };
    const review = $("#todaySpacedReviewButton");
    if (shown(review)) return { button: review, label: review.textContent.trim() };
    const start = $("#todayCommandStartButton");
    if (shown(start)) return { button: start, label: start.textContent.trim() };
    return { button: null, label: "今日の指示を見る" };
  }

  /* ---- ホームの中身 ---- */

  function renderPath(regions) {
    const list = $("#questHomePath");
    const region = regions.find((item) => (item.units || []).some((unit) => unit.active)) || regions[0];
    if (!list || !region) return;
    const area = areaOf(region.label);
    $("#questHomeRegion").textContent = area.title;
    const map = $("#questRoadMap");
    if (map.dataset.area !== area.nav) {
      map.dataset.area = area.nav;
      map.style.backgroundImage = `url("./assets/quest/map-${area.nav}.webp")`;
    }
    const units = region.units || [];
    $("#questHomeRegionCount").textContent = `${units.filter(unitDone).length} / ${units.length} 単元`;
    list.replaceChildren(...pathWindow(units, area.spots.length).map(({ unit, number }, index) => {
      const [x, y] = area.spots[index];
      const item = el("li", "quest-home-step");
      item.style.setProperty("--x", `${x}%`);
      item.style.setProperty("--y", `${y}%`);
      item.dataset.label = x > 50 ? "left" : "right";
      item.dataset.here = String(Boolean(unit.active));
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
        if (root.TAKKEN_QUEST_PROVIDER.start(unit.chapterIndex)) openChapter();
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

  function renderHome() {
    $("#questHomeTitle").textContent = text("#todayCommandTitle");
    $("#questHomeStart").textContent = primaryAction().label;
    const streak = Number($("#feelStreak")?.dataset.count) || 0;
    $("#questHomeStreak").textContent = String(streak);
    $("#questHomeStreakChip").dataset.active = String(streak > 0);
    $("#questHomeLevel").textContent = text("#playerLevelText");
    $("#questHomeXp").textContent = text("#xpText");
    $("#questHomeXpFill").style.width = $("#xpFill")?.style.width || "0%";
    let regions = [];
    try {
      regions = root.TAKKEN_QUEST_PROVIDER?.regions() || [];
    } catch {
      regions = [];
    }
    renderPath(regions);
    renderAreas(regions);
  }

  /* ---- 問題だけの画面 ---- */

  function renderPlay() {
    const drill = document.body.dataset.questPlay === "drill";
    const complete = drill && shown($("#practicalDrillComplete"));
    const progress = readProgress(text(drill ? "#practicalDrillProgress" : "#roundLabel"));
    const answered = drill ? !$("#practicalDrillFeedback").hidden : !$("#feedbackBox").hidden;
    const done = complete ? 1 : progress ? (progress.position - 1 + Number(answered)) / progress.total : 0;
    $("#questPlayFill").style.width = `${Math.round(done * 100)}%`;
    $("#questPlayCount").textContent = complete ? "完了" : progress ? `${progress.position}/${progress.total}` : "";
    $("#questPlaySound").setAttribute("aria-pressed", $("#feelSoundToggle")?.getAttribute("aria-pressed") || "true");
    $("#questPlaySound").setAttribute("aria-label", $("#feelSoundToggle")?.getAttribute("aria-label") || "効果音");
    if (!drill) return;
    const scope = $("#practicalDrillScope")?.value;
    const area = AREAS.find((item) => item.nav === (scope === "taxOther" || scope === "lawOther" ? "tax" : scope)) || AREAS[0];
    const stage = $("#questStage");
    if (stage.dataset.area !== area.nav) {
      stage.dataset.area = area.nav;
      $("#questStageEnemy").src = `./assets/characters/${area.art}.webp`;
    }
    const left = progress ? progress.total - progress.position + Number(!answered) : 0;
    $("#questStageLeft").textContent = complete || !left ? "突破" : `残り${left}問`;
    $("#questStageEnemy").style.opacity = complete || !left ? "0" : "1";
  }

  function render() {
    queued = false;
    if (view() === "home") renderHome();
    if (view() === "play") renderPlay();
  }

  function queueRender() {
    if (queued) return;
    queued = true;
    root.requestAnimationFrame(render);
  }

  /* ---- 行き来 ---- */

  function open() {
    // 閉じておくと、次に問題が始まったとき（open に戻ったとき）を見分けられる。
    if ($("#practicalDrillPanel")) $("#practicalDrillPanel").open = false;
    setView("home");
    render();
    root.scrollTo(0, 0);
  }

  function openDrill() {
    if (view() === "play" && document.body.dataset.questPlay === "drill") return;
    $("#practicalDrillPanel").open = true;
    setView("play", { play: "drill", sections: [$("#practicalDrillPanel")] });
    renderPlay();
    root.scrollTo(0, 0);
  }

  function openChapter() {
    setView("play", { play: "chapter", sections: [$(".study-shell")] });
    renderPlay();
    root.scrollTo(0, 0);
  }

  function openPage(section) {
    const inner = section.closest("#progressDrawer");
    const outer = section.closest(".app-root > *");
    if (!outer) return;
    const id = inner ? "progressDrawer" : outer.id || (outer.matches(".public-mode-note") ? "settings" : outer.className);
    const page = inner ? "progress" : id;
    if (view() === "page" && document.body.dataset.questPage === page) return;
    const sections = page === "settings" ? [outer, $("#storageNotice"), $(".app-footer")]
      : ["questCard", "practicalDrillPanel"].includes(id) || outer.matches(".quest-card") ? [$(".quest-card"), $("#practicalDrillPanel")]
        : [outer];
    setView("page", { page, sections });
    $("#questPageTitle").textContent = page === "settings" ? "保存と設定" : PAGE_TITLES[id] || (outer.matches(".quest-card") ? "復習" : "メニュー");
    root.scrollTo(0, 0);
  }

  function showAll() {
    clearCurrent();
    delete document.body.dataset.questView;
    delete document.body.dataset.questPlay;
    delete document.body.dataset.questPage;
    root.scrollTo(0, 0);
  }

  // アプリ本体が「ここを見せたい」と送った先に合わせて、出す画面を選ぶ。
  function routeTo(target) {
    if (!view() || !target?.closest?.(".app-root") || target.closest("#questHome")) return;
    if (target.closest("#practicalDrillPanel")) {
      if (drillRunning()) openDrill();
      else openPage(target);
    } else if (target.closest(".battle-card, #quizCard")) {
      if (document.body.dataset.questPlay !== "chapter") openChapter();
    } else if (target.closest("#todayCommandPanel") && document.body.dataset.questPage !== "todayCommandPanel") {
      open();
    } else {
      openPage(target);
    }
  }

  function followScroll() {
    const original = root.Element.prototype.scrollIntoView;
    root.Element.prototype.scrollIntoView = function questScrollIntoView(...args) {
      const before = `${view()}/${document.body.dataset.questPage || ""}`;
      routeTo(this);
      const changed = before !== `${view()}/${document.body.dataset.questPage || ""}`;
      // 画面ごと替わったときは先頭から見せる。大きな欄の途中にある行き先だけは送る。
      if (changed && !this.closest?.("#passPlanPanel")) return undefined;
      return original.apply(this, args);
    };
  }

  function go(destination) {
    document.querySelector(`#studyModeNav [data-study-nav="${destination}"], #subjectNavigator [data-study-nav="${destination}"]`)?.click();
  }

  function start() {
    const { button } = primaryAction();
    if (button) button.click();
    else openPage($("#todayCommandPanel"));
  }

  function leavePlay() {
    if (document.body.dataset.questPlay === "drill" && shown($("#practicalDrillSession"))) $("#practicalDrillCancelButton").click();
    else if (document.body.dataset.questPlay === "drill" && shown($("#practicalDrillComplete"))) $("#practicalDrillExitButton").click();
    open();
  }

  // 模試・事例実戦・単元の続きは、押しても送り先を告げずに問題だけが差し替わる。押す前後を比べて問題の画面へ移る。
  const chapterQuestion = () => `${text("#roundLabel")}|${text(".question-text")}`;
  function followChapterStart(event) {
    const button = event.target.closest?.("[data-quest-current] button");
    if (view() !== "page" || !button || button.closest("#calculationDrillPanel, .official-ledger, .public-mode-note, #storageNotice")) return;
    const label = button.textContent;
    if (/中断|停止/.test(label)) return;
    const before = chapterQuestion();
    root.setTimeout(() => {
      if (view() !== "page" || button.closest("dialog")) return;
      if (chapterQuestion() !== before || /再開|読後残り|続ける|弱点狩り|10問$|一周$/.test(label.trim())) openChapter();
    }, 60);
  }

  function watch() {
    const panel = $("#practicalDrillPanel");
    // 開始・再開のボタンを押した直後に問題の欄が開いたら、問題だけの画面へ移る。
    new MutationObserver(() => {
      if (panel.open && drillRunning() && ["home", "page"].includes(view()) && Date.now() - lastClick < LAUNCH_WINDOW_MS) openDrill();
    }).observe(panel, { attributes: true, attributeFilter: ["open"] });
    // セットを破棄したときなど、問題が無くなったらホームへ戻す。
    const stageChange = new MutationObserver(() => {
      if (document.body.dataset.questPlay !== "drill" || drillRunning()) return;
      root.setTimeout(() => {
        if (document.body.dataset.questPlay === "drill" && !drillRunning()) open();
      }, 120);
    });
    ["#practicalDrillSession", "#practicalDrillComplete"].forEach((selector) => {
      stageChange.observe($(selector), { attributes: true, attributeFilter: ["hidden"] });
    });
    const observer = new MutationObserver(queueRender);
    ["#todayCommandPanel", "#studyModeNav", ".progression-hud", "#practicalDrillProgress", "#practicalDrillFeedback", "#practicalDrillComplete", "#roundLabel", "#feedbackBox", "#feelSoundToggle"].forEach((selector) => {
      const target = $(selector);
      if (target) observer.observe(target, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["hidden", "disabled", "data-count", "style", "aria-pressed"] });
    });
  }

  function bind() {
    if (!$("#questHome")) return;
    document.addEventListener("click", (event) => {
      lastClick = Date.now();
      followChapterStart(event);
    }, true);
    $("#questHomeStart").addEventListener("click", start);
    document.querySelectorAll("[data-home-nav]").forEach((button) => {
      button.addEventListener("click", () => go(button.dataset.homeNav));
    });
    $("#questHomeMap").addEventListener("click", () => root.TAKKEN_QUEST_MAP?.openMap());
    $("#questHomeReturn")?.addEventListener("click", open);
    $("#questPageBack").addEventListener("click", open);
    $("#questPlayClose").addEventListener("click", leavePlay);
    $("#questPlaySound").addEventListener("click", () => $("#feelSoundToggle")?.click());
    $("#questShowAll").addEventListener("click", showAll);
    // 地図から単元を始めたら、地図が閉じたあとに問題の画面へ移る。
    document.addEventListener("click", (event) => {
      if (!view() || !event.target.closest?.(".quest-map .quest-node")) return;
      root.setTimeout(() => { if (!$(".quest-map")) openChapter(); }, 0);
    });
    watch();
    followScroll();
    // 再読み込みでは前の位置に戻さず、ホームの先頭から始める。
    if ("scrollRestoration" in root.history) root.history.scrollRestoration = "manual";
    // ?view=all と確認用の別保存（?review= / ?sandbox=）は、すべてのメニューを1ページで開く。?view=home で通常どおり。
    const params = new URLSearchParams(root.location.search);
    if ((params.get("view") || (params.has("review") || params.has("sandbox") ? "all" : "home")) === "all") return;
    open();
  }

  if (document.readyState === "complete") bind();
  else root.addEventListener("DOMContentLoaded", bind, { once: true });

  root.TAKKEN_QUEST_HOME = { ...api, open, showAll, isOpen, view };
})(typeof window !== "undefined" ? window : null);
