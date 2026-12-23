"use strict";

// 問題だけの画面での答え方：選択肢を押すと「選んだ」だけになり、下の「チェック」で答える。
// 答えると下から緑か赤の帯が出て、「続ける」で次へ。くわしい解説は帯の「くわしく見る」で開く。
// 正誤・記録・再出題はアプリ本体のボタンをそのまま押して任せる。問題と解説の文面は変えない。
(function exposeAnswerCheck(root) {
  const KINDS = {
    drill: {
      choices: "#practicalDrillChoices",
      choice: ".practical-drill-choice",
      feedback: "#practicalDrillFeedback",
      next: "#practicalDrillNextButton",
      confidence: "#practicalDrillConfidence"
    },
    chapter: {
      choices: "#choices",
      choice: ".choice-button",
      feedback: "#feedbackBox",
      next: "#nextButton",
      unsure: "#dockUnsureButton"
    }
  };

  // 帯に出すボタン。正解で「言えた／迷った」を選べるときは2つ、それ以外は「続ける」だけ。
  function sheetButtons({ correct = false, canAskConfidence = false } = {}) {
    if (correct && canAskConfidence) {
      return [
        { id: "confident", label: "根拠まで言えた", primary: true },
        { id: "uncertain", label: "迷った", primary: false }
      ];
    }
    return [{ id: "next", label: "続ける", primary: true }];
  }

  // 問題だけの画面で、どちらの問題が出ているか。
  function kindFor(dataset = {}) {
    if (dataset.questView !== "play") return "";
    return dataset.questPlay === "drill" ? "drill" : dataset.questPlay === "chapter" ? "chapter" : "";
  }

  const api = { KINDS, sheetButtons, kindFor };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof document === "undefined") return;

  const $ = (selector, scope = document) => scope.querySelector(selector);
  const state = { pending: -1, pendingKind: "", bypass: false, details: false, sheet: null, answeredKey: "", forced: false };

  function make(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function enabled() {
    // 自動テスト中は従来の答え方のまま（専用の監査だけが force で入れる）。
    return (state.forced || !root.navigator?.webdriver) && Boolean(kindFor(document.body.dataset));
  }

  function currentKind() { return enabled() ? kindFor(document.body.dataset) : ""; }

  function choicesOf(kind) {
    const spec = KINDS[kind];
    const box = spec && $(spec.choices);
    return box ? [...box.querySelectorAll(spec.choice)] : [];
  }

  function answered(kind) {
    const spec = KINDS[kind];
    const feedback = spec && $(spec.feedback);
    return Boolean(feedback && !feedback.hidden && choicesOf(kind).some((button) => button.classList.contains("is-correct")));
  }

  function choiceText(button) {
    const copy = button?.querySelector(".practical-choice-copy, .choice-text");
    return (copy || button)?.textContent.replace(/\s+/g, " ").trim() || "";
  }

  function ensureSheet() {
    if (state.sheet) return state.sheet;
    const sheet = make("div", "qcheck");
    sheet.hidden = true;
    sheet.setAttribute("role", "region");
    sheet.setAttribute("aria-label", "答え合わせ");
    sheet.innerHTML = `
      <div class="qcheck-inner">
        <div class="qcheck-result" aria-live="polite">
          <div class="qcheck-head"><span class="qcheck-mark" aria-hidden="true"></span><strong class="qcheck-verdict"></strong></div>
          <p class="qcheck-answer"></p>
          <button type="button" class="qcheck-more" data-qcheck="more">くわしく見る</button>
        </div>
        <div class="qcheck-actions"></div>
      </div>`;
    sheet.addEventListener("click", onSheetClick);
    document.body.append(sheet);
    state.sheet = sheet;
    return sheet;
  }

  function setBody(on) {
    document.body.classList.toggle("qcheck-on", on);
    document.body.classList.toggle("qcheck-details", on && state.details);
  }

  function render() {
    const kind = currentKind();
    if (!kind) {
      if (state.sheet) state.sheet.hidden = true;
      setBody(false);
      return;
    }
    setBody(true);
    const sheet = ensureSheet();
    const choices = choicesOf(kind);
    const done = answered(kind);
    const key = done ? `${kind}:${($(KINDS[kind].choices)?.textContent || "").slice(0, 240)}` : "";
    if (key !== state.answeredKey) {
      state.answeredKey = key;
      state.details = false;
      setBody(true);
    }
    if (done) state.pending = -1;
    if (state.pendingKind !== kind) { state.pending = -1; state.pendingKind = kind; }
    choices.forEach((button, index) => button.classList.toggle("is-qcheck-pending", !done && index === state.pending));
    const actions = $(".qcheck-actions", sheet);
    if (!done) {
      sheet.dataset.state = state.pending >= 0 ? "ready" : "idle";
      const check = make("button", "qcheck-btn qcheck-primary", "チェック");
      check.type = "button";
      check.dataset.qcheck = "check";
      check.disabled = state.pending < 0;
      actions.replaceChildren(check);
      // 選択肢が押せない（解く前の手応えや全肢チェックが先）ときは、帯を出さずに本体の案内を見せる。
      sheet.hidden = !choices.some((button) => !button.disabled);
      return;
    }
    const selected = choices.find((button) => button.getAttribute("aria-pressed") === "true") || choices.find((button) => button.classList.contains("is-wrong"));
    const correctButton = choices.find((button) => button.classList.contains("is-correct"));
    const correct = Boolean(selected && selected === correctButton);
    sheet.hidden = false;
    sheet.dataset.state = correct ? "correct" : "wrong";
    $(".qcheck-mark", sheet).textContent = correct ? "✓" : "✕";
    $(".qcheck-verdict", sheet).textContent = correct ? "正解！" : "おしい！";
    const answer = $(".qcheck-answer", sheet);
    answer.hidden = correct;
    answer.textContent = correct ? "" : `正解：${choiceText(correctButton)}`;
    const more = $(".qcheck-more", sheet);
    more.textContent = state.details ? "解説を閉じる" : "くわしく見る";
    more.setAttribute("aria-expanded", String(state.details));
    actions.replaceChildren(...sheetButtons({ correct, canAskConfidence: canAskConfidence(kind) }).map((item) => {
      const button = make("button", `qcheck-btn ${item.primary ? "qcheck-primary" : "qcheck-ghost"}`, item.label);
      button.type = "button";
      button.dataset.qcheck = item.id;
      return button;
    }));
  }

  function canAskConfidence(kind) {
    // 解説の欄は帯の裏で隠しているので、見た目ではなく hidden で判断する。
    if (kind === "drill") {
      const group = $(KINDS.drill.confidence);
      return Boolean(group && !group.hidden);
    }
    const unsure = $(KINDS.chapter.unsure);
    return Boolean(unsure && !unsure.hidden && !unsure.disabled);
  }

  function clickNext(kind) {
    const next = $(KINDS[kind].next);
    if (next && !next.disabled) next.click();
  }

  function onSheetClick(event) {
    const action = event.target.closest("[data-qcheck]")?.dataset.qcheck;
    const kind = currentKind();
    if (!action || !kind) return;
    if (action === "check") {
      const button = choicesOf(kind)[state.pending];
      if (!button || button.disabled) return;
      state.pending = -1;
      state.bypass = true;
      try { button.click(); } finally { state.bypass = false; }
      root.requestAnimationFrame(() => {
        render();
        $(".qcheck-actions button", state.sheet)?.focus({ preventScroll: true });
      });
      return;
    }
    if (action === "more") {
      state.details = !state.details;
      setBody(true);
      render();
      if (state.details) $(KINDS[kind].feedback)?.scrollIntoView({ block: "start", behavior: "smooth" });
      return;
    }
    if (action === "confident" && kind === "drill") {
      $('[data-practical-confidence="confident"]', $(KINDS.drill.confidence))?.click();
    }
    if (action === "uncertain") {
      if (kind === "drill") $('[data-practical-confidence="uncertain"]', $(KINDS.drill.confidence))?.click();
      else $(KINDS.chapter.unsure)?.click();
    }
    root.requestAnimationFrame(() => {
      clickNext(kind);
      root.scrollTo(0, 0);
      root.requestAnimationFrame(render);
    });
  }

  // 選択肢を押しても、すぐには答えない。選んだ印だけ付けて「チェック」を待つ。
  function onChoiceClick(event) {
    if (state.bypass) return;
    const kind = currentKind();
    if (!kind) return;
    const spec = KINDS[kind];
    const button = event.target.closest?.(spec.choice);
    if (!button || !button.closest(spec.choices) || button.disabled || answered(kind)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const index = choicesOf(kind).indexOf(button);
    state.pending = state.pending === index ? -1 : index;
    render();
  }

  function onKey(event) {
    const kind = currentKind();
    if (!kind || event.defaultPrevented || event.target.closest?.("input, textarea, select, a")) return;
    if (event.key === "Enter" && state.sheet && !state.sheet.hidden && !event.target.closest?.(".qcheck, button")) {
      const primary = $(".qcheck-primary:not(:disabled)", state.sheet);
      if (primary) { event.preventDefault(); primary.click(); }
    }
  }

  let queued = false;
  function queueRender() {
    if (queued) return;
    queued = true;
    root.requestAnimationFrame(() => { queued = false; render(); });
  }

  function boot() {
    document.addEventListener("click", onChoiceClick, true);
    document.addEventListener("keydown", onKey);
    const observer = new MutationObserver(queueRender);
    observer.observe(document.body, { attributes: true, attributeFilter: ["data-quest-view", "data-quest-play"] });
    ["#practicalDrillChoices", "#practicalDrillFeedback", "#practicalDrillConfidence", "#choices", "#feedbackBox", "#dockUnsureButton"].forEach((selector) => {
      const target = $(selector);
      if (target) observer.observe(target, { subtree: true, childList: true, attributes: true, attributeFilter: ["hidden", "class", "disabled", "aria-pressed"] });
    });
    render();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot, { once: true });
  else boot();

  function force(on = true) { state.forced = Boolean(on); render(); }

  root.TAKKEN_ANSWER_CHECK = { ...api, render, force, isOn: () => Boolean(currentKind()) };
})(typeof window !== "undefined" ? window : globalThis);
