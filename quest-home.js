"use strict";

// 出題と保存は本体に任せ、画面の移動と表示をまとめる。
(function exposeQuestHome(root) {
  const AREAS = [
    { nav: "business", title: "宅建業法", match: /宅建業法/ },
    { nav: "rights", title: "権利関係", match: /権利/ },
    { nav: "restrictions", title: "法令上の制限", match: /法令/ },
    { nav: "tax", title: "税・その他", match: /税|その他/ }
  ];
  const PAGE_TITLES = {
    businessMasteryPanel: "宅建業法", rightsMasteryPanel: "権利関係", restrictionMasteryPanel: "法令上の制限",
    passPlanPanel: "模試と計画", tax: "税・その他", laws: "法令上の制限", vocabularyPanel: "用語", reformPanel: "法改正", calculationDrillPanel: "計算・金額",
    questCard: "復習", practicalDrillPanel: "復習", progressDrawer: "記録", themeDrawer: "学習範囲",
    subjectNavigator: "科目別メニュー", todayCommandPanel: "今日の指示"
  };

  function unitDone(unit) {
    return unit.total > 0 && unit.contacted >= unit.total;
  }

  function pathWindow(units, size) {
    const here = Math.max(0, units.findIndex((unit) => unit.active));
    const start = Math.max(0, Math.min(here - 1, units.length - size));
    return units.slice(start, start + size).map((unit, index) => ({ unit, number: start + index + 1 }));
  }

  function areaProgress(regions, area) {
    const units = regions.filter((region) => area.match.test(region.label)).flatMap((region) => region.units || [])
      .filter((unit) => !unit.optional);
    return { done: units.filter(unitDone).length, total: units.length };
  }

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
    root.TAKKEN_FEEL?.study(page === "calculationDrillPanel" ||
      (name === "play" && root.TAKKEN_QUEST_PROVIDER.canStart()));
  }

  function primaryAction() {
    const start = $("#todayCommandStartButton");
    const resume = $('#studyModeNav [data-study-nav="today"]');
    if (resume && start?.dataset.commandAction === "resume") return { button: resume, label: "つづきから再開" };
    if (shown($("#todayCommandMinutesActions"))) return { button: $("#questHomeToday"), label: "学習時間を記録" };
    const review = $("#todaySpacedReviewButton");
    if (shown(review)) return { button: review, label: review.textContent.trim() };
    if (shown(start)) return { button: start, label: start.textContent.trim() };
    return { button: null, label: "今日の指示を見る" };
  }

  /* ---- ホームの中身 ---- */

  let previousPath = "";
  function renderPath(regions) {
    const list = $("#questHomePath");
    const region = regions.find((item) => (item.units || []).some((unit) => unit.active)) || regions[0];
    if (!list || !region) return;
    const area = areaOf(region.label);
    $("#questHomeRegion").textContent = area.title;
    $("#questRoadMap").dataset.area = area.nav;
    const units = region.units.filter((unit) => !unit.optional);
    $("#questHomeRegionCount").textContent = regions.every((r) => r.units.every((unit) => unit.optional || unitDone(unit)))
      ? "全単元クリア" : `${units.filter(unitDone).length} / ${units.length} 単元`;
    const canStart = root.TAKKEN_QUEST_PROVIDER.canStart();
    $("#questAreaToggle").disabled = !canStart;
    const steps = pathWindow(units, 5);
    // 再描画でフォーカスを外さない。
    const path = JSON.stringify([canStart, steps]);
    if (path === previousPath && list.childElementCount) return;
    previousPath = path;
    list.replaceChildren(...steps.map(({ unit, number }) => {
      const item = el("li", "quest-home-step");
      item.dataset.here = String(Boolean(unit.active));
      const state = root.TAKKEN_QUEST_MAP?.unitState(unit) || "new";
      const node = el("button", "quest-node");
      node.type = "button";
      node.dataset.state = state;
      node.dataset.here = String(Boolean(unit.active));
      node.disabled = !canStart;
      const label = String(unit.label || "").replace(/^\d+-\d+\s*/, "");
      const progress = unit.total ? Math.min(1, unit.contacted / unit.total) : 0;
      node.setAttribute("aria-label", `${number}. ${label}、${unit.active ? "いまここ、" : ""}${unit.total}問中${unit.contacted}問に挑戦済み`);
      if (unit.active) {
        node.setAttribute("aria-current", "step");
        node.dataset.hint = `${unit.resume ? "単元の続き" : "いまここ"} ${unit.contacted}/${unit.total}問`;
      }
      const mark = el("span", "quest-node-mark");
      mark.style.setProperty("--progress", `${Math.round(progress * 100)}%`);
      if (unit.active || state === "retained") {
        mark.innerHTML = '<svg viewBox="0 0 32 32" aria-hidden="true"><use href="#q-star"/></svg>';
      } else {
        mark.textContent = state === "read" ? "✓" : String(number);
      }
      node.append(mark, el("span", "quest-home-step-label", label));
      node.addEventListener("click", () => {
        if (root.TAKKEN_QUEST_PROVIDER.start(unit.chapterIndex)) openChapter();
      });
      item.append(node);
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
    const { label } = primaryAction();
    $("#questTodayHint").textContent = shown($("#todayCommandMinutesActions")) ? "学習時間を記録"
      : shown($("#todayCommandPracticalButton")) ? "メニューを選ぶ"
      : $("#todayCommandPanel").classList.contains("is-complete") ? "本日分クリア" : "課題を確認";
    const title = text("#todayCommandTitle");
    const daily = /^残り\d+問をノック開始$/.test(label) && title.includes("残り");
    const nextUnit = title === label && title.endsWith("の未接触単元へ");
    $("#questHomeTitle").textContent = nextUnit ? title.replace(/の未接触単元へ$/, "") : daily ? title.replace(/^今日の/, "") : title;
    $("#questHomeStart").textContent = nextUnit ? "次の単元へ" : daily || title === label ? "スタート" : label;
    const recent = root.TAKKEN_QUEST_PROVIDER.recent();
    $(".quest-home-kicker").textContent = recent
      ? recent.unit ? "単元の続き" : recent.slot === "mock" ? "模試の続き" : "練習の続き"
      : "今日のクエスト";
    if (recent) {
      $("#questHomeTitle").textContent = recent.title;
      $("#questHomeStart").textContent = "つづきから再開";
    }
    const week = root.TAKKEN_FEEL?.weekRow?.();
    if (week) $("#questHomeWeek").replaceChildren(week);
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
    const complete = drill ? shown($("#practicalDrillComplete")) : Boolean($("[data-quiz-result-view]"));
    const progress = readProgress(text(drill ? "#practicalDrillProgress" : "#roundLabel"));
    const answered = drill ? !$("#practicalDrillFeedback").hidden : !$("#feedbackBox").hidden;
    const count = complete ? 1 : progress ? Math.max(0, progress.position - 1 + Number(answered)) : 0;
    const total = complete ? 1 : progress?.total || 1;
    const track = $(".quest-play-track");
    track.setAttribute("aria-valuemax", String(total));
    track.setAttribute("aria-valuenow", String(count));
    $("#questPlayFill").style.width = `${count / total * 100}%`;
    $("#questPlayCount").textContent = complete ? "完了" : progress ? `${progress.position}/${progress.total}` : "";
    $("#questPlaySound").setAttribute("aria-pressed", $("#feelSoundToggle")?.getAttribute("aria-pressed") || "true");
    $("#questPlaySound").setAttribute("aria-label", $("#feelSoundToggle")?.getAttribute("aria-label") || "効果音");
    const time = !drill && !complete && root.TAKKEN_QUEST_PROVIDER.timer();
    const mock = Boolean(time);
    $("#questMockTime").hidden = !mock;
    $("#questMockTime").textContent = time || "";
    $("#questMockTime").dataset.over = String(Boolean(time && time.startsWith("超過")));
    $("#questPlayClose").setAttribute("aria-label", complete ? "ホームへ戻る" : "中断してホームへ戻る。途中の問題は保存される");
    const stage = $("#questStage");
    stage.hidden = !progress || mock;
    const retry = drill && $("#practicalDrillStage").dataset.stage === "retry";
    const unit = !drill && $("#roundLabel").dataset.unit;
    $("#questStageLeft").textContent = complete ? "おつかれさま！" : unit || (answered
      ? "答えを確認しよう" : retry ? "もう一度、解いてみよう" : "答えを選んでね");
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
    const { questPlay, questPage } = document.body.dataset;
    if (!root.TAKKEN_QUEST_PROVIDER.pause(questPlay, questPage) && view()) return;
    showHome();
  }

  function showHome() {
    if ($("#practicalDrillPanel")) $("#practicalDrillPanel").open = false;
    setView("home");
    showAreas(false);
    render();
    root.scrollTo(0, 0);
  }

  function openDrill() {
    if (view() === "play" && document.body.dataset.questPlay === "drill") return;
    $("#practicalDrillPanel").open = true;
    setView("play", { play: "drill", sections: [$("#practicalDrillPanel")] });
    renderPlay();
    root.TAKKEN_ANSWER_CHECK?.restoreChoice();
    root.scrollTo(0, 0);
  }

  function openChapter() {
    setView("play", { play: "chapter", sections: [$(".study-shell")] });
    renderPlay();
    root.TAKKEN_ANSWER_CHECK?.restoreChoice();
    root.scrollTo(0, 0);
  }

  function openPage(section) {
    const inner = section.closest("#progressDrawer");
    const outer = section.closest(".app-root > *");
    if (!outer) return;
    const id = inner ? "progressDrawer" : section.id === "taxAuthoredTen" ? "tax"
      : section.matches(".restriction-catchup") ? "laws" : outer.id || (outer.matches(".public-mode-note") ? "settings" : outer.className);
    const page = inner ? "progress" : id;
    if (view() === "page" && document.body.dataset.questPage === page) return;
    const sections = page === "settings" ? [$("#questSoundSetting"), outer, $("#storageNotice"), $(".app-footer")]
      : ["questCard", "practicalDrillPanel"].includes(id) || outer.matches(".quest-card") ? [$(".quest-card"), $("#practicalDrillPanel")]
        : [outer];
    setView("page", { page, sections });
    $("#questPageTitle").textContent = page === "settings" ? "保存と設定" : PAGE_TITLES[id] || (outer.matches(".quest-card") ? "復習" : "メニュー");
    const tab = outer.matches(".quest-card, #practicalDrillPanel") ? "review"
      : ({ passPlanPanel: "exam", vocabularyPanel: "vocabulary", progress: "progress", settings: "settings" })[page];
    if (tab) $("#questPageTitle").prepend($('[data-home-nav="' + tab + '"] svg').cloneNode(true));
    root.scrollTo(0, 0);
  }

  function showAll() {
    root.TAKKEN_FEEL?.study(true);
    clearCurrent();
    delete document.body.dataset.questView;
    delete document.body.dataset.questPlay;
    delete document.body.dataset.questPage;
    root.scrollTo(0, 0);
  }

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
      if (changed && document.body.dataset.questPage !== "passPlanPanel") return undefined;
      return original.apply(this, args);
    };
  }

  function showAreas(show) {
    $("#questAreaToggle").setAttribute("aria-expanded", String(show));
    $("#questAreaPicker").hidden = !show;
    if (!show) return;
    const provider = root.TAKKEN_QUEST_PROVIDER;
    const option = (title, detail, launch) => {
      const button = el("button", "", title);
      button.type = "button";
      button.append(el("small", "", detail));
      button.onclick = launch;
      return button;
    };
    $("#questAreaUnits").replaceChildren(...provider.regions().map(({ label, units }) => {
      const saved = units.filter((item) => item.resume).sort((a, b) => b.savedAt - a.savedAt)[0];
      const unit = saved || units.find((item) => item.active) || units.find((item) => !item.optional && !unitDone(item)) || units[0];
      const detail = unit.savedNumber ? `${unit.label}　${unit.savedNumber}問目から` : unit.label;
      return option(areaOf(label).title, detail, () => {
        if (provider.start(unit.chapterIndex)) openChapter();
      });
    }));
    const sessions = provider.sessions();
    $("#questPaused").hidden = !sessions.length;
    $("#questPaused > div").replaceChildren(...sessions.map(({ slot, title, count }) =>
      option(title, count, () => provider.resume(slot))));
  }

  function go(destination) {
    if (destination === "exam") {
      // 問題を選ぶまでは進行中の状態を保つ。
      const plan = $("#passPlanPanel");
      plan.open = false;
      openPage(plan);
      $("#questExamMenu").setAttribute("data-quest-current", "");
      $("#questExamStart").focus({ preventScroll: true });
      return;
    }
    document.querySelector(`#studyModeNav [data-study-nav="${destination}"], #subjectNavigator [data-study-nav="${destination}"]`)?.click();
  }

  function start() {
    const recent = root.TAKKEN_QUEST_PROVIDER.recent();
    if (recent) return root.TAKKEN_QUEST_PROVIDER.resume(recent.slot);
    const { button } = primaryAction();
    if (button) button.click();
    else openPage($("#todayCommandPanel"));
  }

  function leavePlay() {
    if (document.body.dataset.questPlay === "drill" && shown($("#practicalDrillComplete"))) $("#practicalDrillExitButton").click();
    open();
  }

  function watch() {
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
    ["#todayCommandPanel", "#studyModeNav", ".progression-hud", "#practicalDrillProgress", "#practicalDrillStage", "#practicalDrillFeedback", "#practicalDrillComplete", "#roundLabel", "#feedbackBox", "#feelSoundToggle", "#choices"].forEach((selector) => {
      const target = $(selector);
      if (target) observer.observe(target, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["hidden", "disabled", "data-count", "style", "aria-pressed"] });
    });
  }

  function bind() {
    if (!$("#questHome")) return;
    $("#questSaveWarning button").onclick = () => { $("#questSaveWarning").hidden = true; };
    $("#questHomeStart").addEventListener("click", start);
    $("#questHomeToday").addEventListener("click", () => openPage($("#todayCommandPanel")));
    $("#questAreaToggle").onclick = () => showAreas($("#questAreaPicker").hidden);
    $("#questHomeTop").addEventListener("click", () => {
      root.scrollTo(0, 0);
      $("#questHomeStart").focus({ preventScroll: true });
    });
    document.querySelectorAll("[data-home-nav]").forEach((button) => {
      button.addEventListener("click", () => go(button.dataset.homeNav));
    });
    $("#questHomeMap").addEventListener("click", () => root.TAKKEN_QUEST_MAP?.openMap());
    $("#questHomeReturn")?.addEventListener("click", open);
    $("#questPageBack").addEventListener("click", open);
    $("#questExamDrill").addEventListener("click", () => {
      openPage($("#todayCommandPanel"));
      $("#officialDrillOpenButton").click();
    });
    $("#questPlayClose").addEventListener("click", leavePlay);
    $("#practicalDrillPanel > summary").addEventListener("click", (event) => {
      if (view() === "page" && !$("#practicalDrillPanel").open &&
          root.TAKKEN_QUEST_PROVIDER.resumeDrill()) event.preventDefault();
    });
    $("#questPlaySound").addEventListener("click", () => $("#feelSoundToggle")?.click());
    $("#questShowAll").addEventListener("click", showAll);
    // タブの再読み込みでも「×」と同じ位置から再開する。
    document.addEventListener("visibilitychange", () => {
      if (view() === "play") root.TAKKEN_QUEST_PROVIDER.visibility(document.body.dataset.questPlay);
    });
    root.addEventListener("pagehide", (event) => {
      if (view() !== "play") return;
      if (event.persisted) open();
      else root.TAKKEN_QUEST_PROVIDER.pause(document.body.dataset.questPlay);
    });
    document.addEventListener("click", (event) => {
      if (!view() || !event.target.closest?.(".quest-map .quest-node")) return;
      root.setTimeout(() => { if (!$(".quest-map")) openChapter(); }, 0);
    });
    watch();
    followScroll();
    if ("scrollRestoration" in root.history) root.history.scrollRestoration = "manual";
    // 検証用の別保存は ?view=home で通常のホームを表示する。
    const params = new URLSearchParams(root.location.search);
    if ((params.get("view") || (params.has("review") || params.has("sandbox") ? "all" : "home")) === "all") return;
    open();
  }

  if (document.readyState === "complete") bind();
  else root.addEventListener("DOMContentLoaded", bind, { once: true });

  root.TAKKEN_QUEST_HOME = {
    ...api, open, showHome, showAll, isOpen, view,
    showDrill() { if (view()) openDrill(); },
    showChapter() { if (view()) openChapter(); }
  };
})(typeof window !== "undefined" ? window : null);
