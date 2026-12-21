"use strict";

// 解答の手触り（効果音・正解の弾み・連続日数・結果カード）。
// 学習内容と保存セーブには触れない。音はWeb Audio APIで合成し、外部素材を使わない。
// 端末設定（ミュート・日別の手触り記録）は主セーブと別のキーへ置き、読めなくても学習は止めない。
(function exposeFeel(root) {
  const VERSION = 1;
  const STORAGE_KEY = "takken-battle-feel-v1";
  const DAY_LIMIT = 45;
  const RESULT_EVERY = 10;
  // 長調の音階で、連続正解ごとに一段ずつ上がる（8連目で1オクターブ上に到達）。
  const SCALE_STEPS = [0, 2, 4, 5, 7, 9, 11, 12];
  const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

  function comboSemitones(combo) {
    const index = Math.min(SCALE_STEPS.length - 1, Math.max(0, (Number(combo) || 1) - 1));
    return SCALE_STEPS[index];
  }

  function shiftDay(dayKey, delta) {
    const [year, month, day] = dayKey.split("-").map(Number);
    const date = new Date(Date.UTC(year, month - 1, day + delta));
    return date.toISOString().slice(0, 10);
  }

  // 今日か昨日まで途切れずに学習した日数。今日がまだなら昨日までの連続を「未更新」で返す。
  function streakFromDays(dayKeys, today) {
    if (!DAY_PATTERN.test(String(today || ""))) return { count: 0, activeToday: false };
    const days = new Set((Array.isArray(dayKeys) ? dayKeys : []).filter((day) => DAY_PATTERN.test(String(day))));
    const activeToday = days.has(today);
    let cursor = activeToday ? today : shiftDay(today, -1);
    let count = 0;
    while (days.has(cursor) && count < 3660) {
      count += 1;
      cursor = shiftDay(cursor, -1);
    }
    return { count, activeToday };
  }

  function shouldShowResult({ sessionAnswers = 0, questComplete = false } = {}) {
    return Boolean(questComplete) || (sessionAnswers > 0 && sessionAnswers % RESULT_EVERY === 0);
  }

  function normalizeStore(raw) {
    const store = { version: VERSION, muted: false, days: {} };
    if (!raw || typeof raw !== "object") return store;
    store.muted = raw.muted === true;
    const entries = Object.entries(raw.days && typeof raw.days === "object" ? raw.days : {})
      .filter(([day]) => DAY_PATTERN.test(day))
      .sort(([left], [right]) => left.localeCompare(right))
      .slice(-DAY_LIMIT);
    entries.forEach(([day, value]) => {
      store.days[day] = {
        answers: Math.max(0, Math.floor(Number(value?.answers) || 0)),
        correct: Math.max(0, Math.floor(Number(value?.correct) || 0)),
        xp: Math.max(0, Math.floor(Number(value?.xp) || 0))
      };
    });
    return store;
  }

  const api = { VERSION, STORAGE_KEY, RESULT_EVERY, SCALE_STEPS, comboSemitones, streakFromDays, shouldShowResult, normalizeStore };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (!root || typeof document === "undefined") return;

  const reducedMotion = () => root.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  // 自動テスト中は結果カードを自動で開かない（既存の操作検証を塞がないため）。音と弾みは残す。
  const automated = () => Boolean(root.navigator?.webdriver);
  let store = readStore();
  let audio = null;
  let sessionAnswers = 0;
  let sessionCorrect = 0;
  let sessionXp = 0;
  let sessionCombo = 0;
  let sessionChest = false;
  let lastDays = [];
  let lastToday = "";
  let resultCard = null;
  let returnFocus = null;

  function readStore() {
    try {
      return normalizeStore(JSON.parse(root.localStorage.getItem(STORAGE_KEY) || "null"));
    } catch {
      return normalizeStore(null);
    }
  }

  function writeStore() {
    try {
      root.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    } catch {
      // 手触りの記録は任意。保存できなくても学習の主セーブには影響しない。
    }
  }

  function context() {
    if (store.muted) return null;
    const AudioContext = root.AudioContext || root.webkitAudioContext;
    if (!AudioContext) return null;
    try {
      audio = audio || new AudioContext();
      if (audio.state === "suspended") audio.resume();
    } catch {
      audio = null;
    }
    return audio;
  }

  function tone(ctx, { frequency, start = 0, length = 0.22, type = "triangle", volume = 0.18, slideTo = 0 }) {
    const at = ctx.currentTime + start;
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, at);
    if (slideTo) oscillator.frequency.exponentialRampToValueAtTime(slideTo, at + length);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(volume, at + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    oscillator.connect(gain).connect(ctx.destination);
    oscillator.start(at);
    oscillator.stop(at + length + 0.02);
  }

  const SOUNDS = {
    correct(ctx, combo) {
      // 「ポロン」：根音と5度上を短く重ねる。連続正解で音階を一段ずつ上げる。
      const base = 784 * 2 ** (comboSemitones(combo) / 12);
      tone(ctx, { frequency: base, length: 0.16, volume: 0.16 });
      tone(ctx, { frequency: base * 1.5, start: 0.075, length: 0.26, volume: 0.15 });
      tone(ctx, { frequency: base * 3, start: 0.075, length: 0.18, type: "sine", volume: 0.04 });
    },
    wrong(ctx) {
      tone(ctx, { frequency: 233, length: 0.2, type: "square", volume: 0.05, slideTo: 175 });
      tone(ctx, { frequency: 175, start: 0.12, length: 0.26, type: "triangle", volume: 0.09, slideTo: 147 });
    },
    fanfare(ctx) {
      [523, 659, 784, 1047].forEach((frequency, index) => {
        tone(ctx, { frequency, start: index * 0.09, length: index === 3 ? 0.5 : 0.18, volume: 0.14 });
      });
      tone(ctx, { frequency: 1568, start: 0.27, length: 0.45, type: "sine", volume: 0.05 });
    },
    chest(ctx) {
      [1319, 1568, 2093, 2637].forEach((frequency, index) => {
        tone(ctx, { frequency, start: 0.18 + index * 0.05, length: 0.16, type: "sine", volume: 0.06 });
      });
    }
  };

  function play(name, value) {
    const ctx = context();
    if (!ctx) return;
    try {
      SOUNDS[name](ctx, value);
    } catch {
      // 音が鳴らない端末でも解答処理は続ける。
    }
  }

  function pulse(correct) {
    const body = document.body;
    if (!body || reducedMotion()) return;
    body.classList.remove("feel-pulse-correct", "feel-pulse-wrong");
    void body.offsetWidth;
    body.classList.add(correct ? "feel-pulse-correct" : "feel-pulse-wrong");
    root.setTimeout(() => body.classList.remove("feel-pulse-correct", "feel-pulse-wrong"), 900);
  }

  function popXp(xp, anchor) {
    if (!xp || reducedMotion()) return;
    const pop = document.createElement("span");
    pop.className = "feel-xp-pop";
    pop.setAttribute("aria-hidden", "true");
    pop.textContent = `+${xp} EXP`;
    const rect = anchor?.getBoundingClientRect?.();
    pop.style.left = `${Math.round(rect ? rect.left + rect.width / 2 : root.innerWidth / 2)}px`;
    pop.style.top = `${Math.round(rect ? rect.top : root.innerHeight / 3)}px`;
    document.body.append(pop);
    root.setTimeout(() => pop.remove(), 1100);
  }

  function streakDays() {
    return [...new Set([...lastDays, ...Object.keys(store.days).filter((day) => store.days[day].answers > 0)])];
  }

  function renderStreak() {
    const badge = document.querySelector("#feelStreak");
    if (!badge || !lastToday) return;
    const streak = streakFromDays(streakDays(), lastToday);
    badge.dataset.active = String(streak.activeToday);
    badge.querySelector(".feel-streak-count").textContent = String(streak.count);
    badge.setAttribute("aria-label", streak.activeToday
      ? `${streak.count}日連続で学習中`
      : streak.count ? `${streak.count}日連続。今日1問解くと記録が伸びます` : "連続学習 0日。今日1問解くと記録が始まります");
  }

  function syncStreak(dayKeys, today) {
    lastDays = Array.isArray(dayKeys) ? dayKeys : [];
    if (DAY_PATTERN.test(String(today || ""))) lastToday = today;
    renderStreak();
  }

  function renderSoundToggle() {
    const button = document.querySelector("#feelSoundToggle");
    if (!button) return;
    button.setAttribute("aria-pressed", String(!store.muted));
    button.setAttribute("aria-label", store.muted ? "効果音を鳴らす" : "効果音を消す");
    button.dataset.muted = String(store.muted);
  }

  function randomTip() {
    const cards = Object.values(root.TAKKEN_RULE_CARDS || {});
    const facts = cards.flatMap((card) => (card.numbers || []).map((fact) => ({ title: card.title, text: fact.text })));
    return facts.length ? facts[Math.floor(Math.random() * facts.length)] : null;
  }

  function closeResult() {
    if (!resultCard) return;
    resultCard.remove();
    resultCard = null;
    document.removeEventListener("keydown", onResultKey, true);
    if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
    returnFocus = null;
  }

  function onResultKey(event) {
    if (event.key === "Escape") {
      event.preventDefault();
      closeResult();
    } else if (event.key === "Tab" && resultCard) {
      event.preventDefault();
      resultCard.querySelector(".feel-result-continue")?.focus();
    }
  }

  function countUp(element, target) {
    if (reducedMotion()) {
      element.textContent = String(target);
      return;
    }
    const started = root.performance.now();
    const step = (now) => {
      const progress = Math.min(1, (now - started) / 700);
      element.textContent = String(Math.round(target * (1 - (1 - progress) ** 3)));
      if (progress < 1 && element.isConnected) root.requestAnimationFrame(step);
    };
    root.requestAnimationFrame(step);
  }

  function showResult({ questComplete, progression }) {
    closeResult();
    const accuracy = sessionAnswers ? Math.round((sessionCorrect / sessionAnswers) * 100) : 0;
    const streak = streakFromDays(streakDays(), lastToday);
    const tip = sessionChest || Math.random() < 0.35 ? randomTip() : null;
    const card = document.createElement("div");
    card.className = "feel-result";
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-modal", "true");
    card.setAttribute("aria-labelledby", "feelResultTitle");
    const panel = document.createElement("div");
    panel.className = "feel-result-panel";
    const title = document.createElement("h2");
    title.id = "feelResultTitle";
    title.textContent = questComplete ? "今日のクエスト完走！" : `${sessionAnswers}問クリア！`;
    const stats = document.createElement("div");
    stats.className = "feel-result-stats";
    const stat = (label, value, suffix, tone) => {
      const box = document.createElement("div");
      box.className = `feel-result-stat is-${tone}`;
      const name = document.createElement("span");
      name.textContent = label;
      const number = document.createElement("strong");
      const amount = document.createElement("b");
      amount.textContent = "0";
      number.append(amount, suffix);
      box.append(name, number);
      stats.append(box);
      countUp(amount, value);
    };
    stat("獲得EXP", sessionXp, "", "xp");
    stat("正答率", accuracy, "%", "accuracy");
    stat("連続学習", streak.count, "日", "streak");
    panel.append(title, stats);
    if (progression && Number.isFinite(progression.fill)) {
      const level = document.createElement("div");
      level.className = "feel-result-level";
      const label = document.createElement("span");
      label.textContent = `Lv.${progression.level}　次まで ${Math.max(0, progression.needed - progression.currentXp)} EXP`;
      const track = document.createElement("div");
      track.className = "feel-result-track";
      track.setAttribute("aria-hidden", "true");
      const fill = document.createElement("div");
      track.append(fill);
      level.append(label, track);
      panel.append(level);
      root.requestAnimationFrame(() => root.requestAnimationFrame(() => { fill.style.width = `${progression.fill}%`; }));
    }
    if (tip) {
      const box = document.createElement("p");
      box.className = "feel-result-tip";
      const head = document.createElement("strong");
      head.textContent = `宝箱の豆知識｜${tip.title}`;
      box.append(head, document.createElement("br"), tip.text);
      panel.append(box);
    }
    const next = document.createElement("button");
    next.type = "button";
    next.className = "feel-result-continue";
    next.textContent = "続ける";
    next.addEventListener("click", closeResult);
    panel.append(next);
    card.append(panel);
    card.addEventListener("click", (event) => { if (event.target === card) closeResult(); });
    returnFocus = document.activeElement;
    document.body.append(card);
    resultCard = card;
    document.addEventListener("keydown", onResultKey, true);
    next.focus({ preventScroll: true });
    sessionChest = false;
  }

  // 保存が成功した解答の直後だけ呼ぶ。時間演習（模試）では正誤を伏せるため呼ばない。
  function onAnswer({ correct, xp = 0, levelUp = false, chestOpened = false, questComplete = false,
    progression = null, adventureDays = null, today = "", anchor = null } = {}) {
    const isCorrect = correct === true;
    sessionAnswers += 1;
    sessionCorrect += isCorrect ? 1 : 0;
    sessionCombo = isCorrect ? sessionCombo + 1 : 0;
    sessionXp += Math.max(0, Number(xp) || 0);
    sessionChest = sessionChest || Boolean(chestOpened);
    if (DAY_PATTERN.test(String(today || ""))) {
      const entry = store.days[today] || { answers: 0, correct: 0, xp: 0 };
      entry.answers += 1;
      entry.correct += isCorrect ? 1 : 0;
      entry.xp += Math.max(0, Number(xp) || 0);
      store.days[today] = entry;
      store = normalizeStore(store);
      writeStore();
    }
    if (adventureDays) syncStreak(adventureDays, today);
    else if (today) syncStreak(lastDays, today);
    play(isCorrect ? "correct" : "wrong", sessionCombo);
    if (levelUp || questComplete) root.setTimeout(() => play("fanfare"), 260);
    else if (chestOpened) play("chest");
    pulse(isCorrect);
    if (isCorrect) popXp(xp, anchor);
    if (!automated() && shouldShowResult({ sessionAnswers, questComplete })) {
      root.setTimeout(() => showResult({ questComplete, progression }), reducedMotion() ? 0 : 650);
    }
  }

  // 全記録リセット後に、消した学習の連続日数が別キーから戻らないようにする。効果音の設定は残す。
  function clearHistory() {
    store = normalizeStore({ muted: store.muted, days: {} });
    writeStore();
    sessionAnswers = 0;
    sessionCorrect = 0;
    sessionXp = 0;
    sessionCombo = 0;
    sessionChest = false;
    lastDays = [];
    renderStreak();
  }

  function toggleSound() {
    store.muted = !store.muted;
    writeStore();
    renderSoundToggle();
    if (!store.muted) play("correct", 1);
  }

  function bind() {
    document.querySelector("#feelSoundToggle")?.addEventListener("click", toggleSound);
    renderSoundToggle();
    renderStreak();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bind, { once: true });
  else bind();

  root.TAKKEN_FEEL = { ...api, onAnswer, syncStreak, toggleSound, clearHistory, isMuted: () => store.muted };
})(typeof window !== "undefined" ? window : null);
