"use strict";

// チェック時だけ記録。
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

  function sheetButtons({ correct = false, canAskConfidence = false } = {}) {
    if (correct && canAskConfidence) {
      return [
        { id: "confident", label: "根拠まで言えた", primary: true },
        { id: "uncertain", label: "迷った", primary: false }
      ];
    }
    return [{ id: "next", label: "続ける", primary: true }];
  }

  function kindFor(dataset = {}) {
    if (dataset.questView !== "play") return "";
    return dataset.questPlay === "drill" ? "drill" : dataset.questPlay === "chapter" ? "chapter" : "";
  }

  const api = { KINDS, sheetButtons, kindFor };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof document === "undefined") return;

  const $ = (selector, scope = document) => scope.querySelector(selector);
  const currentKind = () => kindFor(document.body.dataset);
  const state = { pending: null, question: "", index: -1, bypass: false, details: false, sheet: null, advancing: false, actionKey: "" };

  function choicesOf(kind) {
    const spec = KINDS[kind];
    const box = spec && $(spec.choices);
    if (!box || box.hidden || (kind === "drill" && $("#practicalDrillSession").hidden)) return [];
    return [...box.querySelectorAll(spec.choice)];
  }

  function answered(kind) {
    return !$(KINDS[kind].feedback).hidden && choicesOf(kind).some((button) =>
      button.matches(".is-correct, .is-mock-selected"));
  }

  function choiceText(button) {
    const copy = button?.querySelector(".practical-choice-copy, .choice-text");
    return (copy || button)?.textContent.replace(/\s+/g, " ").trim() || "";
  }

  function ensureSheet() {
    if (state.sheet) return state.sheet;
    const sheet = $(".qcheck");
    sheet.addEventListener("click", onSheetClick);
    const resize = () => document.documentElement.style.setProperty("--sheet-h", sheet.offsetHeight + "px");
    if (root.ResizeObserver) new ResizeObserver(resize).observe(sheet);
    else root.addEventListener("resize", resize);
    state.sheet = sheet;
    return sheet;
  }

  function actions(items, disabled = false) {
    const box = $(".qcheck-actions", state.sheet);
    // 再描画時にフォーカスを維持。
    const key = items.map((item) => item.id + item.label).join();
    if (key !== state.actionKey) {
      state.actionKey = key;
      box.replaceChildren(...items.map((item) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = `qcheck-btn ${item.primary ? "qcheck-primary" : "qcheck-ghost"}`;
        button.dataset.qcheck = item.id;
        button.textContent = item.label;
        return button;
      }));
    }
    for (const button of box.querySelectorAll("button")) button.disabled = disabled;
  }

  function setSelection(button, selected) {
    button.classList.toggle("is-qcheck-pending", selected);
    if (!button.disabled && button.getAttribute("aria-pressed") !== String(selected)) {
      button.setAttribute("aria-pressed", String(selected));
    }
  }

  function render() {
    const kind = currentKind();
    const choices = choicesOf(kind);
    const done = kind && answered(kind);
    // 次問の保存に失敗した場合は同じ解答のまま再試行できる。
    if (state.advancing && done && !$(KINDS[kind].next).disabled) state.advancing = false;
    if (state.advancing && !done) {
      state.advancing = false;
      if (kind) root.TAKKEN_FEEL?.finishResult(Boolean(kind === "chapter"
        ? $("[data-chapter-result], [data-daily-quest-result]") : !$("#practicalDrillComplete").hidden));
    }
    const active = Boolean(kind && choices.length);
    document.body.classList.toggle("qcheck-on", active);
    if (!done) state.details = false;
    document.body.classList.toggle("qcheck-details", state.details);
    if (!active) {
      if (state.pending) setSelection(state.pending, false);
      state.pending = null;
      if (state.sheet) {
        state.sheet.hidden = true;
        state.sheet.dataset.reward = "";
      }
      return;
    }
    const sheet = ensureSheet();
    if (state.pending && !state.pending.isConnected && state.question === root.TAKKEN_QUEST_PROVIDER.choiceKey(kind)) {
      const replacement = choices[state.index];
      state.pending = replacement && choiceText(replacement) === choiceText(state.pending) ? replacement : null;
    }
    if (done || !choices.includes(state.pending) || state.pending?.disabled) state.pending = null;
    choices.forEach((button) => setSelection(button, button === state.pending));
    if (!done) {
      sheet.dataset.state = state.pending ? "ready" : "idle";
      sheet.dataset.reward = "";
      actions([{ id: "check", label: "チェック", primary: true }], !state.pending);
      // 事前入力を優先。
      sheet.hidden = !choices.some((button) => !button.disabled);
      return;
    }

    sheet.hidden = false;
    const exam = choices.some((button) => button.classList.contains("is-mock-selected"));
    const correctButton = choices.find((button) => button.classList.contains("is-correct"));
    const correct = !exam && correctButton?.getAttribute("aria-pressed") === "true";
    sheet.dataset.state = exam ? "recorded" : correct ? "correct" : "wrong";
    $(".qcheck-mark", sheet).textContent = exam ? "∙∙∙" : correct ? "✓" : "×";
    $(".qcheck-verdict", sheet).textContent = exam ? "解答を記録しました" : correct ? "正解！" : "おしい！";
    $(".qcheck-reward", sheet).textContent = correct ? sheet.dataset.reward || "" : "";
    const answer = $(".qcheck-answer", sheet);
    answer.hidden = exam || correct || state.details;
    const copy = answer.hidden ? "" : `正解：${choices.indexOf(correctButton) + 1}. ${choiceText(correctButton).replace(/^\d+\.\s+/, "")}`;
    if (answer.textContent !== copy) {
      answer.textContent = copy;
      answer.scrollTop = 0;
    }
    const more = $(".qcheck-more", sheet);
    more.hidden = exam;
    more.textContent = state.details ? "解説を閉じる" : "くわしく見る";
    more.setAttribute("aria-expanded", String(state.details));
    more.setAttribute("aria-controls", KINDS[kind].feedback.slice(1));
    const items = sheetButtons({ correct, canAskConfidence: !exam && canAskConfidence(kind) });
    if (exam) items[0].label = $("#dockNextLabel").textContent;
    actions(items, state.advancing);
    const primary = $(".qcheck-primary", sheet);
    if (answer.hidden) primary.removeAttribute("aria-describedby");
    else primary.setAttribute("aria-describedby", answer.id);
  }

  function canAskConfidence(kind) {
    if (kind === "drill") return !$(KINDS.drill.confidence).hidden;
    const unsure = $(KINDS.chapter.unsure);
    return Boolean(unsure && !unsure.hidden && !unsure.disabled);
  }

  function onSheetClick(event) {
    const action = event.target.closest("[data-qcheck]")?.dataset.qcheck;
    const kind = currentKind();
    if (!action || !kind || state.advancing) return;
    if (action === "check") {
      const button = state.pending;
      if (!button || button.disabled || !choicesOf(kind).includes(button)) return;
      state.pending = null;
      state.bypass = true;
      try { button.click(); } finally { state.bypass = false; }
      render();
      if (!answered(kind)) return;
      // 押した場所だけ二度押しを受け止め、別位置やキー操作は待たせない。
      if (event.detail || event.pointerType) {
        const box = $(".qcheck-actions", state.sheet);
        const { left, top } = box.getBoundingClientRect();
        const guard = document.createElement("span");
        guard.className = "qcheck-guard";
        guard.style.clipPath = `circle(44px at ${event.clientX - left}px ${event.clientY - top}px)`;
        box.append(guard);
        root.setTimeout(() => guard.remove(), 400);
      }
      root.requestAnimationFrame(() => {
        if (currentKind() !== kind || !answered(kind) || state.details) return;
        $(".qcheck-primary", state.sheet)?.focus({ preventScroll: true });
        const selected = choicesOf(kind).find((choice) => choice.matches('[aria-pressed="true"], .is-mock-selected'));
        // 判定欄の高さが確定してから位置を調整。
        root.requestAnimationFrame(() => {
          if (currentKind() === kind && !state.details && selected?.isConnected && !state.sheet.hidden) {
            selected.scrollIntoView({ block: "nearest", behavior: "instant" });
          }
        });
      });
      return;
    }
    if (!answered(kind)) return;
    if (action === "more") {
      state.details = !state.details;
      render();
      const target = state.details ? $(KINDS[kind].feedback) : choicesOf(kind).find((b) => b.matches('[aria-pressed="true"]'));
      target?.scrollIntoView({ block: state.details ? "start" : "center", behavior: root.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
      if (state.details) target?.focus({ preventScroll: true });
      return;
    }
    if (kind === "drill" && action !== "next") {
      $(`[data-practical-confidence="${action}"]`, $(KINDS.drill.confidence))?.click();
    } else if (action === "uncertain") {
      $(KINDS.chapter.unsure)?.click();
    }
    const next = $(KINDS[kind].next);
    if (!next || next.disabled) return;
    state.advancing = true;
    next.click();
    root.requestAnimationFrame(() => {
      if (answered(kind) && !next.disabled) state.advancing = false;
      else root.scrollTo(0, 0);
      render();
    });
  }

  function onChoiceClick(event) {
    if (state.bypass) return;
    const kind = currentKind();
    if (!kind) return;
    const spec = KINDS[kind];
    const button = event.target.closest?.(spec.choice);
    if (!button || !button.closest(spec.choices) || button.disabled || answered(kind)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    choicesOf(kind).forEach((choice) => choice.removeAttribute("data-previous-choice"));
    state.pending = state.pending === button ? null : button;
    state.question = root.TAKKEN_QUEST_PROVIDER.choiceKey(kind);
    state.edited = true;
    state.index = choicesOf(kind).indexOf(button);
    if (state.pending && (kind !== "chapter" || root.TAKKEN_QUEST_PROVIDER.canStart())) root.TAKKEN_FEEL?.onSelect();
    root.TAKKEN_QUEST_PROVIDER.draftChoice(kind, choiceText(state.pending));
    render();
  }

  function onKey(event) {
    const kind = currentKind();
    if (!kind || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.isComposing ||
        event.target.closest?.("input, textarea, select, a, summary, dialog, [contenteditable], .rule-feedback") ||
        $(".feel-result, .quest-map, dialog[open]") || !state.sheet || state.sheet.hidden) return;
    if (/^[1-4]$/.test(event.key)) {
      const choice = choicesOf(kind)[Number(event.key) - 1];
      if (choice && !choice.disabled) {
        event.preventDefault();
        if (event.repeat) return;
        choice.click();
        choice.focus({ preventScroll: true });
        const rect = choice.getBoundingClientRect();
        if (rect.top < $(".quest-play-bar").offsetHeight || rect.bottom > state.sheet.getBoundingClientRect().top) {
          choice.scrollIntoView({ block: "center" });
        }
      }
    } else if (event.key === "Enter") {
      if (event.repeat) { event.preventDefault(); return; }
      if (event.target.closest?.("button") && !event.target.closest?.(".is-qcheck-pending")) return;
      const primary = $(".qcheck-primary:enabled", state.sheet);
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
    ["#practicalDrillSession", "#choices", "#feedbackBox", "#dockUnsureButton", "#nextButton"].forEach((selector) => {
      const target = $(selector);
      if (target) observer.observe(target, { subtree: true, childList: true, attributes: true, attributeFilter: ["hidden", "class", "disabled", "aria-pressed"] });
    });
    render();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot, { once: true });
  else boot();

  root.TAKKEN_ANSWER_CHECK = {
    ...api, render, isOn: () => Boolean(currentKind()),
    edited: () => state.edited,
    pendingText: () => choiceText(state.pending || choicesOf(currentKind()).find((button) => button.hasAttribute("data-previous-choice"))),
    restoreChoice() {
      const kind = currentKind();
      state.advancing = false;
      const text = kind && root.TAKKEN_QUEST_PROVIDER.choice(kind);
      state.edited = false;
      // 中断前の候補は目印だけにする。再度選ぶまで Enter でも確定しない。
      state.pending = null;
      for (const button of choicesOf(kind)) {
        button.toggleAttribute("data-previous-choice", Boolean(text && !button.disabled && choiceText(button) === text));
      }
      state.details = false;
      render();
    }
  };
})(typeof window !== "undefined" ? window : globalThis);
