"use strict";

// レッスン画面：ノックの1問を全画面で出し、選ぶ→チェック→下から結果の帯→続ける、で進める。
// 正誤・記録・再出題はアプリ本体の関数（TAKKEN_LESSON_PROVIDER）にそのまま任せ、
// この画面は本体が描いた問題文と選択肢を写して見せるだけ。問題・解説の文面は変えない。
(function exposeLesson(root) {
  const PREF_KEY = "takken-battle-lesson-v1";
  const QUIZ_LESSON_SIZE = 10;
  // 種類ごとの、本体の画面の要素。
  const SOURCES = {
    drill: {
      prompt: "#practicalDrillPrompt",
      choices: "#practicalDrillChoices .practical-drill-choice",
      detail: ["#practicalDrillReasoning", "#practicalDrillSources"]
    },
    quiz: {
      prompt: "#questionText",
      choices: "#choices .choice-button",
      detail: ["#feedbackBox .answer-grid", "#explainText"]
    }
  };

  // 進み具合のバー（0〜1）。解答済みの問題も1問として数える。
  function progressRatio({ position = 0, total = 0, answered = false } = {}) {
    const all = Math.max(0, Number(total) || 0);
    if (!all) return 0;
    const done = Math.min(all, Math.max(0, Number(position) || 0) + (answered ? 1 : 0));
    return done / all;
  }

  // 結果の帯に出すボタン。正解で手応えがまだなら「言えた／迷った」の2つ、それ以外は「続ける」1つ。
  function sheetActions(attempt) {
    if (!attempt) return [];
    if (attempt.correct && !attempt.confidence) {
      return [
        { id: "confident", label: "根拠まで言えた", primary: true },
        { id: "uncertain", label: "迷った", primary: false }
      ];
    }
    return [{ id: "next", label: "続ける", primary: true }];
  }

  // 完了画面の数字。初回の解答だけで正答率を出す（再出題の分は数えない）。
  function lessonSummary(log = [], startedAt = 0, finishedAt = 0) {
    const first = new Map();
    log.forEach((entry) => { if (entry && entry.id && !first.has(entry.id)) first.set(entry.id, Boolean(entry.correct)); });
    const answered = first.size;
    const correct = [...first.values()].filter(Boolean).length;
    const seconds = Math.max(0, Math.round(((finishedAt || 0) - (startedAt || 0)) / 1000));
    return {
      answered,
      correct,
      accuracy: answered ? Math.round((correct / answered) * 100) : 0,
      retried: log.length - answered,
      time: `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`
    };
  }

  function completeTitle(summary) {
    if (summary.answered && summary.correct === summary.answered) return "パーフェクト！";
    if (summary.accuracy >= 80) return "レッスン完了！";
    return "おつかれさま！";
  }

  const api = { progressRatio, sheetActions, lessonSummary, completeTitle, PREF_KEY, QUIZ_LESSON_SIZE };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof document === "undefined") return;

  const view = {
    el: null,
    open: false,
    kind: "drill",
    busy: false,
    log: [],
    startedAt: 0,
    selected: -1,
    detailOpen: false,
    combo: 0,
    lastAttemptKey: "",
    returnFocus: null
  };

  function provider(kind = view.kind) { return root.TAKKEN_LESSON_PROVIDER?.[kind] || null; }
  function sources() { return SOURCES[view.kind] || SOURCES.drill; }

  // quiz は本体に「全何問」がないので、このレッスンの10問で数える。
  function snapshotOf(kind = view.kind) {
    const snap = provider(kind)?.snapshot();
    if (!snap || kind !== "quiz") return snap;
    const answeredHere = view.open && view.kind === "quiz" ? view.log.length : 0;
    return {
      ...snap,
      position: Math.max(0, answeredHere - (snap.attempt ? 1 : 0)),
      total: QUIZ_LESSON_SIZE,
      retry: false,
      vocabulary: false
    };
  }

  function readPref() {
    try { return JSON.parse(root.localStorage.getItem(PREF_KEY) || "{}") || {}; } catch { return {}; }
  }

  function writePref(pref) {
    try { root.localStorage.setItem(PREF_KEY, JSON.stringify(pref)); } catch { /* 保存できなくても動く */ }
  }

  function make(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  // 本体の要素を写す。idは重複させない。
  function cloneContent(source) {
    const holder = document.createDocumentFragment();
    if (!source) return holder;
    [...source.childNodes].forEach((child) => {
      const copy = child.cloneNode(true);
      if (copy.nodeType === 1) {
        copy.removeAttribute("id");
        copy.querySelectorAll?.("[id]").forEach((node) => node.removeAttribute("id"));
      }
      holder.append(copy);
    });
    return holder;
  }

  function classicChoices() {
    return [...document.querySelectorAll(sources().choices)];
  }

  function visibleForecastButtons() {
    if (view.kind !== "drill") return [];
    const group = document.querySelector("#practicalDrillForecast");
    if (!group || group.hidden) return [];
    return [...group.querySelectorAll("[data-practical-forecast]")].filter((button) => !button.hidden);
  }

  function build() {
    const el = make("div", "lesson");
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-modal", "true");
    el.setAttribute("aria-label", "レッスン");
    el.hidden = true;
    el.innerHTML = `
      <header class="lesson-top">
        <button type="button" class="lesson-close" data-lesson="close" aria-label="一時停止して閉じる">✕</button>
        <div class="lesson-bar" role="progressbar" aria-label="このセットの進み具合" aria-valuemin="0" aria-valuemax="100"><span class="lesson-bar-fill"></span></div>
        <span class="lesson-combo" aria-live="polite"></span>
      </header>
      <main class="lesson-body" tabindex="-1">
        <p class="lesson-kind"></p>
        <div class="lesson-prompt"></div>
        <div class="lesson-forecast" hidden>
          <p class="lesson-forecast-title">解く前に、手応えは？</p>
          <div class="lesson-forecast-row"></div>
        </div>
        <div class="lesson-choices" role="radiogroup" aria-label="選択肢"></div>
        <button type="button" class="lesson-classic" data-lesson="classic">詳しい画面で解く</button>
      </main>
      <footer class="lesson-foot" data-state="idle">
        <div class="lesson-sheet" aria-live="polite">
          <div class="lesson-sheet-head">
            <span class="lesson-sheet-mark" aria-hidden="true"></span>
            <strong class="lesson-verdict"></strong>
          </div>
          <p class="lesson-answer"></p>
          <p class="lesson-explain"></p>
          <button type="button" class="lesson-more" data-lesson="more" aria-expanded="false">くわしく見る</button>
          <div class="lesson-detail" hidden></div>
        </div>
        <div class="lesson-actions"></div>
      </footer>
      <section class="lesson-done" hidden>
        <p class="lesson-done-badge" aria-hidden="true">🏁</p>
        <h2 class="lesson-done-title"></h2>
        <div class="lesson-done-stats"></div>
        <button type="button" class="lesson-btn lesson-btn-primary" data-lesson="finish">続ける</button>
      </section>`;
    el.addEventListener("click", onClick);
    el.addEventListener("keydown", onKey);
    document.body.append(el);
    return el;
  }

  function q(selector) { return view.el.querySelector(selector); }

  function setBackground(inert) {
    const app = document.querySelector(".app-root");
    if (app) {
      if (inert) { app.setAttribute("inert", ""); app.setAttribute("aria-hidden", "true"); } else { app.removeAttribute("inert"); app.removeAttribute("aria-hidden"); }
    }
    document.documentElement.classList.toggle("lesson-open", inert);
  }

  function canOpen(snap) {
    return Boolean(snap && snap.active && !snap.mock && !(snap.grounding && !snap.attempt));
  }

  function open({ force = false, kind = "drill" } = {}) {
    if (!SOURCES[kind]) return false;
    const source = provider(kind);
    if (!source) return false;
    const snap = source.snapshot();
    if (!canOpen(snap)) return false;
    if (!force && (root.navigator?.webdriver || readPref().classic)) return false;
    if (!view.el) view.el = build();
    if (view.open && view.kind !== kind) close();
    view.kind = kind;
    if (!view.open) {
      view.log = [];
      view.startedAt = Date.now();
      view.combo = 0;
      view.returnFocus = document.activeElement;
    }
    view.open = true;
    view.selected = -1;
    view.detailOpen = false;
    view.lastAttemptKey = "";
    view.el.hidden = false;
    q(".lesson-done").hidden = true;
    setBackground(true);
    render();
    root.requestAnimationFrame?.(() => focusFirst());
    return true;
  }

  function close({ pause = false, reason = "" } = {}) {
    if (!view.el || !view.open) return;
    view.open = false;
    view.el.hidden = true;
    setBackground(false);
    if (pause) provider()?.pause?.();
    const target = view.returnFocus;
    view.returnFocus = null;
    if (!pause && target?.isConnected) target.focus?.({ preventScroll: true });
    document.dispatchEvent(new CustomEvent("takken-lesson-close", { detail: { kind: view.kind, reason: reason || (pause ? "pause" : "close"), answered: view.log.length } }));
  }

  function focusFirst() {
    if (!view.open) return;
    const target = q(".lesson-foot").dataset.state === "correct" || q(".lesson-foot").dataset.state === "wrong"
      ? q(".lesson-actions button")
      : q(".lesson-forecast:not([hidden]) button") || q(".lesson-choice:not(:disabled)") || q(".lesson-body");
    target?.focus?.({ preventScroll: true });
  }

  function attemptKey(snap) {
    return snap.attempt ? `${snap.stage}:${snap.position}:${snap.questionId}` : "";
  }

  function render() {
    if (!view.open) return;
    const source = provider();
    const snap = snapshotOf();
    if (!snap) { close(); return; }
    const quizDone = view.kind === "quiz" && view.log.length >= QUIZ_LESSON_SIZE && !snap.attempt;
    if (!snap.active || quizDone) {
      if ((snap.stage === "complete" || view.kind === "quiz") && view.log.length) showDone();
      else close();
      return;
    }
    if (snap.grounding && !snap.attempt) {
      // 根拠チェック・全肢チェックは本体の画面でしかできないので、そちらへ戻す。
      close({ reason: "handoff" });
      source.notice?.("この問題は先にチェックがあるので、詳しい画面で解きます。");
      return;
    }
    q(".lesson-done").hidden = true;
    q(".lesson-body").hidden = false;
    q(".lesson-foot").hidden = false;

    const ratio = progressRatio({ position: snap.position, total: snap.total, answered: Boolean(snap.attempt) });
    q(".lesson-bar-fill").style.width = `${Math.round(ratio * 100)}%`;
    q(".lesson-bar").setAttribute("aria-valuenow", String(Math.round(ratio * 100)));
    q(".lesson-bar").classList.toggle("is-retry", snap.retry);
    const combo = q(".lesson-combo");
    combo.textContent = view.combo >= 2 ? `🔥 ${view.combo}` : "";
    combo.classList.toggle("is-hot", view.combo >= 5);
    q(".lesson-kind").textContent = snap.retry ? "まちがえた問題をもう一度"
      : snap.vocabulary ? "この用語の意味は？"
        : view.kind === "quiz" ? `${snap.label ? `${snap.label}・` : ""}${snap.position + 1}問目 / ${snap.total}問`
          : `第${snap.position + 1}問 / 全${snap.total}問`;

    q(".lesson-prompt").replaceChildren(cloneContent(document.querySelector(sources().prompt)));

    const forecastButtons = snap.attempt ? [] : visibleForecastButtons();
    const needsForecast = forecastButtons.length > 0 && !forecastButtons.some((button) => button.getAttribute("aria-pressed") === "true");
    const forecast = q(".lesson-forecast");
    forecast.hidden = forecastButtons.length === 0;
    q(".lesson-forecast-row").replaceChildren(...forecastButtons.map((button) => {
      const chip = make("button", "lesson-chip", button.textContent.trim());
      chip.type = "button";
      chip.dataset.lessonForecast = button.dataset.practicalForecast;
      const pressed = button.getAttribute("aria-pressed") === "true";
      chip.setAttribute("aria-pressed", String(pressed));
      chip.classList.toggle("is-selected", pressed);
      return chip;
    }));

    const choices = classicChoices();
    q(".lesson-choices").replaceChildren(...choices.map((button, index) => {
      const card = make("button", "lesson-choice");
      card.type = "button";
      card.dataset.lessonChoice = String(index);
      card.setAttribute("role", "radio");
      const key = make("span", "lesson-choice-key", String(index + 1));
      key.setAttribute("aria-hidden", "true");
      const body = make("span", "lesson-choice-text");
      // 選択肢ごとの前提はボタンの外（包む要素）にあるので、前提を先に写してから本文を写す。
      const premise = button.closest(".practical-choice-option")?.querySelector(".practical-choice-premise");
      if (premise) {
        const line = make("span", "lesson-choice-premise");
        line.append(cloneContent(premise));
        body.append(line);
      }
      body.append(cloneContent(button));
      body.querySelectorAll(".practical-choice-number, .practical-choice-marker, .choice-number").forEach((node) => node.remove());
      card.append(key, body);
      const locked = Boolean(snap.attempt) || needsForecast;
      card.disabled = locked;
      const chosen = snap.attempt ? snap.attempt.selected === index : view.selected === index;
      card.setAttribute("aria-checked", String(chosen));
      card.classList.toggle("is-selected", chosen);
      if (snap.attempt) {
        card.classList.toggle("is-correct", snap.correctIndex === index);
        card.classList.toggle("is-wrong", snap.attempt.selected === index && !snap.attempt.correct);
      }
      return card;
    }));

    const foot = q(".lesson-foot");
    const actions = q(".lesson-actions");
    if (!snap.attempt) {
      foot.dataset.state = view.selected >= 0 ? "ready" : "idle";
      q(".lesson-verdict").textContent = "";
      const check = make("button", "lesson-btn lesson-btn-primary", "チェック");
      check.type = "button";
      check.dataset.lesson = "check";
      check.disabled = view.selected < 0 || needsForecast;
      actions.replaceChildren(check);
      q(".lesson-detail").hidden = true;
      view.detailOpen = false;
      return;
    }

    const key = attemptKey(snap);
    if (key !== view.lastAttemptKey) {
      view.lastAttemptKey = key;
      view.detailOpen = false;
    }
    foot.dataset.state = snap.attempt.correct ? "correct" : "wrong";
    q(".lesson-sheet-mark").textContent = snap.attempt.correct ? "✓" : "✕";
    q(".lesson-verdict").textContent = snap.attempt.correct ? "正解！" : "おしい！";
    const answer = q(".lesson-answer");
    answer.hidden = snap.attempt.correct;
    answer.textContent = snap.attempt.correct ? "" : `正解：${snap.answerText}`;
    q(".lesson-explain").textContent = snap.explain;
    const more = q(".lesson-more");
    more.setAttribute("aria-expanded", String(view.detailOpen));
    more.textContent = view.detailOpen ? "くわしい解説を閉じる" : "くわしく見る";
    const detail = q(".lesson-detail");
    detail.hidden = !view.detailOpen;
    if (view.detailOpen) {
      detail.replaceChildren(...sources().detail.map((selector) => {
        const part = make("div", "lesson-detail-part");
        part.append(cloneContent(document.querySelector(selector)));
        return part;
      }));
    }
    actions.replaceChildren(...sheetActions(snap.attempt).map((action) => {
      const button = make("button", `lesson-btn ${action.primary ? "lesson-btn-primary" : "lesson-btn-ghost"}`, action.label);
      button.type = "button";
      button.dataset.lesson = action.id;
      return button;
    }));
  }

  function showDone() {
    const summary = lessonSummary(view.log, view.startedAt, Date.now());
    q(".lesson-body").hidden = true;
    q(".lesson-foot").hidden = true;
    q(".lesson-bar-fill").style.width = "100%";
    const done = q(".lesson-done");
    done.hidden = false;
    q(".lesson-done-title").textContent = completeTitle(summary);
    const streak = Number(document.querySelector("#feelStreak")?.dataset.count || 0);
    const stat = (label, value, tone) => {
      const card = make("div", `lesson-stat lesson-stat-${tone}`);
      card.append(make("span", "lesson-stat-label", label), make("strong", "lesson-stat-value", value));
      return card;
    };
    q(".lesson-done-stats").replaceChildren(
      stat("正答率", `${summary.accuracy}%`, "green"),
      stat("解いた問題", `${summary.answered}問`, "blue"),
      stat("時間", summary.time, "amber"),
      stat("連続日数", `${streak}日`, "red")
    );
    root.requestAnimationFrame?.(() => q(".lesson-done button")?.focus({ preventScroll: true }));
  }

  function choose(index) {
    const snap = snapshotOf();
    if (view.busy || !snap?.active || snap.attempt) return;
    const count = classicChoices().length;
    if (!Number.isInteger(index) || index < 0 || index >= count) return;
    view.selected = view.selected === index ? -1 : index;
    render();
    q(`.lesson-choice[data-lesson-choice="${index}"]`)?.focus({ preventScroll: true });
  }

  function check() {
    const source = provider();
    const snap = snapshotOf();
    if (view.busy || !snap?.active || snap.attempt || view.selected < 0) return;
    const questionId = snap.questionId;
    source.answer(view.selected);
    const after = source.snapshot();
    if (!after.attempt) {
      // 保存に失敗したときは本体が理由を出しているので、そちらを見せる。
      close({ reason: "handoff" });
      return;
    }
    view.log.push({ id: questionId, correct: after.attempt.correct });
    view.combo = after.attempt.correct ? view.combo + 1 : 0;
    view.selected = -1;
    render();
    const foot = q(".lesson-foot");
    foot.classList.remove("is-rise");
    void foot.offsetWidth;
    foot.classList.add("is-rise");
    root.requestAnimationFrame?.(() => focusFirst());
  }

  async function advance(confidence) {
    const source = provider();
    const snap = source?.snapshot();
    if (view.busy || !snap?.active || !snap.attempt) return;
    if (view.kind === "quiz") {
      // 本体は正解を「言えた」で記録済み。迷ったときだけ記録を直す。
      if (confidence === "uncertain") source.confidence("unsure");
    } else {
      if (confidence) source.confidence(confidence);
      const mid = source.snapshot();
      if (mid.attempt && mid.attempt.correct && !mid.attempt.confidence) { render(); return; }
    }
    view.busy = true;
    q(".lesson-actions")?.querySelectorAll("button").forEach((button) => { button.disabled = true; });
    try {
      await source.next();
    } finally {
      view.busy = false;
    }
    view.selected = -1;
    view.detailOpen = false;
    render();
    if (view.open) q(".lesson-body").scrollTop = 0;
    root.requestAnimationFrame?.(() => focusFirst());
  }

  function forecast(value) {
    const source = provider();
    if (!source) return;
    source.forecast(value);
    render();
  }

  function onClick(event) {
    const choice = event.target.closest("[data-lesson-choice]");
    if (choice && !choice.disabled) { choose(Number(choice.dataset.lessonChoice)); return; }
    const chip = event.target.closest("[data-lesson-forecast]");
    if (chip) { forecast(chip.dataset.lessonForecast); return; }
    const action = event.target.closest("[data-lesson]")?.dataset.lesson;
    if (!action) return;
    if (action === "close") close({ pause: true });
    else if (action === "classic") { writePref({ ...readPref(), classic: true }); close({ reason: "classic" }); }
    else if (action === "check") check();
    else if (action === "next") advance("");
    else if (action === "confident" || action === "uncertain") advance(action);
    else if (action === "more") { view.detailOpen = !view.detailOpen; render(); }
    else if (action === "finish") close({ reason: "finish" });
  }

  function onKey(event) {
    if (event.key === "Escape") { event.preventDefault(); close({ pause: true }); return; }
    if (event.key === "Tab") {
      const items = [...view.el.querySelectorAll("button:not(:disabled), a[href], [tabindex='0']")]
        .filter((node) => !node.closest("[hidden]"));
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      return;
    }
    if (event.target.closest?.("a")) return;
    const snap = snapshotOf();
    if (!snap?.active) return;
    if (!snap.attempt && /^[1-4]$/.test(event.key)) { event.preventDefault(); choose(Number(event.key) - 1); return; }
    if (event.key === "Enter" && !event.target.closest?.(".lesson-actions, .lesson-top, .lesson-more, .lesson-classic, .lesson-forecast")) {
      event.preventDefault();
      if (!snap.attempt) check();
      else if (sheetActions(snap.attempt).length === 1) advance("");
    }
  }

  // 本体の画面の「一時停止」の横に、レッスン画面へ戻るボタンを置く。
  function mountResumeButton() {
    const pause = [...document.querySelectorAll("#practicalDrillSession button")]
      .find((button) => /一時停止/.test(button.textContent || ""));
    if (!pause || document.querySelector(".lesson-resume")) return;
    const button = make("button", "lesson-resume", "レッスン画面で解く");
    button.type = "button";
    button.addEventListener("click", () => {
      const pref = readPref();
      if (pref.classic) writePref({ ...pref, classic: false });
      open({ force: true });
    });
    pause.parentElement?.prepend(button);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mountResumeButton, { once: true });
  else mountResumeButton();

  root.TAKKEN_LESSON = { ...api, open, close, render, isOpen: () => view.open, kind: () => view.kind };
})(typeof window !== "undefined" ? window : globalThis);
