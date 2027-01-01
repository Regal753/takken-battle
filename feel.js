"use strict";

// 消音と連続記録は別保存。
(function exposeFeel(root) {
  const VERSION = 2;
  const STORAGE_KEY = "takken-battle-feel-v1";
  const DAY_LIMIT = 45;
  // 45日の集計を超えても連続記録は保持。
  const STREAK_DAY_LIMIT = 1100;
  const RESULT_EVERY = 10;
  const FREEZE_MAX = 2;
  const FREEZE_EVERY = 7;
  const COMBO_CALLS = [3, 5, 10, 15, 20, 30, 50];
  const SCALE_STEPS = [0, 2, 4, 5, 7, 9, 11, 12];
  const WEEKDAYS = ["月", "火", "水", "木", "金", "土", "日"];
  const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
  const isDay = (value) => DAY_PATTERN.test(String(value || ""));

  function comboSemitones(combo) {
    const index = Math.min(SCALE_STEPS.length - 1, Math.max(0, (Number(combo) || 1) - 1));
    return SCALE_STEPS[index];
  }

  function shiftDay(dayKey, delta) {
    const [year, month, day] = dayKey.split("-").map(Number);
    return new Date(Date.UTC(year, month - 1, day + delta)).toISOString().slice(0, 10);
  }

  // 今日が未回答なら昨日まで数える。
  function streakFromDays(dayKeys, today) {
    if (!isDay(today)) return { count: 0, activeToday: false };
    const days = new Set((Array.isArray(dayKeys) ? dayKeys : []).filter(isDay));
    const activeToday = days.has(today);
    let cursor = activeToday ? today : shiftDay(today, -1);
    let count = 0;
    while (days.has(cursor) && count < 3660) {
      count += 1;
      cursor = shiftDay(cursor, -1);
    }
    return { count, activeToday };
  }

  // 空白日数が残数以内ならまとめてフリーズを使う。
  function bridgeWithFreezes(activeDays, frozenDays, freezes, today) {
    const none = { bridged: [], freezesLeft: Math.max(0, Number(freezes) || 0) };
    if (!isDay(today) || none.freezesLeft === 0) return none;
    const covered = new Set([...(activeDays || []), ...(frozenDays || [])].filter(isDay));
    const yesterday = shiftDay(today, -1);
    if (covered.has(today) || covered.has(yesterday)) return none;
    const gap = [];
    let cursor = yesterday;
    while (!covered.has(cursor) && gap.length <= none.freezesLeft) {
      gap.push(cursor);
      cursor = shiftDay(cursor, -1);
    }
    if (gap.length > none.freezesLeft || !covered.has(cursor)) return none;
    return { bridged: gap.reverse(), freezesLeft: none.freezesLeft - gap.length };
  }

  function shouldShowResult({ sessionAnswers = 0, questComplete = false } = {}) {
    return Boolean(questComplete) || sessionAnswers >= RESULT_EVERY;
  }

  const STREAK_MILESTONES = [[365, "1年連続！合格まで走り切る習慣になりました。"], [100, "100日連続！ここまで続けた人はそう多くありません。"],
    [50, "50日連続！宅建の範囲を一周できるだけの積み重ねです。"], [30, "30日連続！1か月、毎日解き続けました。"],
    [14, "2週間連続！勉強が生活の一部になってきました。"], [7, "1週間連続！毎日の積み重ねが形になりました。"], [3, "3日連続！三日坊主を越えました。"]];
  function streakMilestone(count) {
    const hit = STREAK_MILESTONES.find(([day]) => day === count);
    return hit ? hit[1] : "";
  }

  function comboCall(combo) {
    return COMBO_CALLS.includes(combo) ? `${combo}問連続正解！` : "";
  }

  function weekOf(today) {
    if (!isDay(today)) return [];
    const [year, month, day] = today.split("-").map(Number);
    const mondayOffset = (new Date(Date.UTC(year, month - 1, day)).getUTCDay() + 6) % 7;
    return WEEKDAYS.map((label, index) => ({ label, day: shiftDay(today, index - mondayOffset) }));
  }

  function normalizeStore(raw) {
    const store = { version: VERSION, muted: false, days: {}, streakDays: [], freezes: 0, frozen: [], freezeEarnedDay: "", streakShownDay: "" };
    if (!raw || typeof raw !== "object") return store;
    store.muted = raw.muted === true;
    if (raw.combo > 0) store.combo = Math.min(COMBO_CALLS.at(-1) + 1, Math.floor(raw.combo));
    if (isDay(raw.freezeUsed?.day) && raw.freezeUsed.count > 0) {
      store.freezeUsed = { day: raw.freezeUsed.day, count: Math.min(FREEZE_MAX, Math.floor(raw.freezeUsed.count)) };
    }
    Object.entries(raw.days && typeof raw.days === "object" ? raw.days : {})
      .filter(([day]) => isDay(day))
      .sort(([left], [right]) => left.localeCompare(right))
      .slice(-DAY_LIMIT)
      .forEach(([day, value]) => {
        store.days[day] = {
          answers: Math.max(0, Math.floor(Number(value?.answers) || 0)),
          correct: Math.max(0, Math.floor(Number(value?.correct) || 0)),
          xp: Math.max(0, Math.floor(Number(value?.xp) || 0))
        };
      });
    const studied = Object.entries(raw.days && typeof raw.days === "object" ? raw.days : {})
      .filter(([day, value]) => isDay(day) && Number(value?.answers) > 0)
      .map(([day]) => day);
    store.streakDays = [...new Set([...(Array.isArray(raw.streakDays) ? raw.streakDays : []), ...studied].filter(isDay))]
      .sort().slice(-STREAK_DAY_LIMIT);
    store.freezes = Math.min(FREEZE_MAX, Math.max(0, Math.floor(Number(raw.freezes) || 0)));
    store.frozen = [...new Set((Array.isArray(raw.frozen) ? raw.frozen : []).filter(isDay))].sort().slice(-STREAK_DAY_LIMIT);
    store.freezeEarnedDay = isDay(raw.freezeEarnedDay) ? raw.freezeEarnedDay : "";
    store.streakShownDay = isDay(raw.streakShownDay) ? raw.streakShownDay : "";
    return store;
  }

  // 同日は多い方を採用。ミュートは端末ごと。
  function mergeStores(current, incoming) {
    const base = normalizeStore(current);
    if (!incoming || typeof incoming !== "object" || Array.isArray(incoming)) return base;
    const other = normalizeStore({ days: incoming.days, streakDays: incoming.streakDays, frozen: incoming.frozen, freezes: incoming.freezes });
    const days = { ...base.days };
    Object.entries(other.days).forEach(([day, value]) => {
      const mine = days[day] || { answers: 0, correct: 0, xp: 0 };
      days[day] = {
        answers: Math.max(mine.answers, value.answers),
        correct: Math.max(mine.correct, value.correct),
        xp: Math.max(mine.xp, value.xp)
      };
    });
    return normalizeStore({
      ...base,
      days,
      streakDays: [...base.streakDays, ...other.streakDays],
      frozen: [...base.frozen, ...other.frozen],
      freezes: Math.max(base.freezes, other.freezes)
    });
  }

  const api = {
    VERSION, STORAGE_KEY, RESULT_EVERY, FREEZE_MAX, FREEZE_EVERY, SCALE_STEPS,
    comboSemitones, comboCall, streakMilestone, streakFromDays, bridgeWithFreezes, shouldShowResult, weekOf, normalizeStore, mergeStores
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (!root || typeof document === "undefined") return;

  const reducedMotion = () => root.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  // 一覧の自動操作だけ結果を抑制。
  const automated = () => Boolean(root.navigator?.webdriver);
  let store = readStore();
  let audio = null;
  let output = null;
  let pendingResult = null;
  let rewardTimer = 0;
  let sessionCombo = 0;
  let lesson = freshLesson();
  let lastDays = [];
  let lastToday = "";
  let resultCard = null;
  let returnFocus = null;
  let lessonMark = Date.now();
  let pausedAt = 0;
  let studying = false;
  const FIRST_QUESTION_CAP_MS = 180000;

  function freshLesson() {
    return { answers: 0, correct: 0, xp: 0, chest: false, startedAt: 0 };
  }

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
      return true;
    } catch {
      return false;
    }
  }

  function context() {
    if (store.muted) return null;
    try {
      const AudioContext = root.AudioContext || root.webkitAudioContext;
      if (!AudioContext) return null;
      if (!audio || audio.state === "closed") audio = new AudioContext({ latencyHint: "interactive" });
      if (audio.state === "suspended" || audio.state === "interrupted") audio.resume().catch(() => {});
      return audio;
    } catch {
      return null;
    }
  }

  function sound(ctx, name, combo = 1, destination = ctx.destination) {
    const now = ctx.currentTime;
    function voice(hz, offset, length, peak, end = hz, type = "sine") {
      const start = now + offset;
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(hz, start);
      if (end !== hz) osc.frequency.exponentialRampToValueAtTime(end, start + length * .75);
      env.gain.setValueAtTime(0, start);
      env.gain.linearRampToValueAtTime(peak, start + .005);
      env.gain.exponentialRampToValueAtTime(peak * .28, start + length * .31);
      env.gain.exponentialRampToValueAtTime(.0001, start + length);
      osc.connect(env).connect(destination);
      osc.start(start);
      osc.stop(start + length + .01);
    }
    function ping(hz, at, length, level) {
      voice(hz, at, length, level);
      voice(hz * 2.014, at, length * .58, level * .21);
      voice(hz * 3.07, at, .042, level * .13, hz * 2.94);
    }
    switch (name) {
      case "select":
        voice(570, 0, .064, .062, 860);
        voice(1180, 0, .036, .023, 770);
        break;
      case "correct": {
        const base = 658 * 2 ** (comboSemitones(combo) / 24);
        ping(base, 0, .19, .154);
        ping(base * 1.335, .084, .34, .175);
        voice(base * .667, .084, .23, .051);
        break;
      }
      case "wrong":
        voice(342, 0, .155, .133, 290, "triangle");
        voice(669, 0, .13, .042, 560);
        voice(245, .103, .255, .136, 196, "triangle");
        voice(490, .107, .18, .057, 398);
        break;
      case "combo": {
        const hits = combo >= 10 ? 4 : combo >= 5 ? 3 : 1;
        for (let i = 0; i < hits; i++) ping(1130 + i * 213, .205 + i * .048, .2, .073);
        break;
      }
      case "streak":
        voice(236, 0, .29, .095, 844);
        ping(628, .125, .35, .13);
        ping(943, .248, .46, .14);
        break;
      case "chest":
        ping(1410, .25, .14, .06);
        ping(1812, .31, .22, .065);
        break;
      case "perfect":
        voice(419, 0, .29, .095, 1290);
        ping(1660, .41, .24, .085);
        ping(2080, .48, .28, .072);
        // fall through
      case "fanfare":
        ping(554, 0, .28, .14);
        ping(831, .108, .3, .135);
        ping(1110, .228, .5, .145);
        voice(698, .228, .45, .068);
        break;
    }
  }

  // 予約済みの追加音も一緒に消す。
  function fade() {
    if (!output) return;
    const now = output.context.currentTime;
    output.gain.setValueAtTime(1, now);
    output.gain.linearRampToValueAtTime(0, now + .025);
    output = null;
  }

  function play(name, value) {
    const ctx = context();
    if (!ctx) return;
    try {
      if (name !== "combo" && name !== "chest") fade();
      if (!output) {
        output = ctx.createGain();
        output.connect(ctx.destination);
      }
      sound(ctx, name, value, output);
    } catch { /* 無音でも学習を続ける。 */ }
  }

  function pulse(correct) {
    const body = document.body;
    if (!body || reducedMotion()) return;
    body.classList.remove("feel-pulse-correct", "feel-pulse-wrong");
    void body.offsetWidth;
    body.classList.add(correct ? "feel-pulse-correct" : "feel-pulse-wrong");
    root.setTimeout(() => body.classList.remove("feel-pulse-correct", "feel-pulse-wrong"), 900);
  }

  function floatText(className, text, left, top, life) {
    if (reducedMotion()) return;
    const node = el("span", className, text);
    node.setAttribute("aria-hidden", "true");
    if (left !== null) node.style.left = `${Math.round(left)}px`;
    if (top !== null) node.style.top = `${Math.round(top)}px`;
    document.body.append(node);
    root.setTimeout(() => node.remove(), life);
  }

  function popXp(xp, anchor) {
    if (!xp) return;
    const rect = anchor?.getBoundingClientRect?.();
    floatText("feel-xp-pop", `+${xp} EXP`, rect ? rect.left + rect.width / 2 : root.innerWidth / 2,
      rect ? rect.top : root.innerHeight / 3, 1100);
  }

  function renderLessonBar() {
    let bar = document.querySelector(".feel-lesson-bar");
    if (!bar) {
      bar = el("div", "feel-lesson-bar");
      bar.setAttribute("aria-hidden", "true");
      bar.append(el("div"));
      document.body.append(bar);
    }
    bar.hidden = lesson.answers === 0;
    bar.firstChild.style.width = `${Math.min(100, (lesson.answers / RESULT_EVERY) * 100)}%`;
    bar.dataset.combo = String(sessionCombo >= 3);
  }

  function activeDays() {
    return [...new Set([...lastDays, ...store.streakDays])];
  }

  function coveredDays() {
    return [...new Set([...activeDays(), ...store.frozen])];
  }

  // 未消費のフリーズも表示に反映。
  function currentStreak() {
    const projected = bridgeWithFreezes(activeDays(), store.frozen, store.freezes, lastToday);
    const streak = streakFromDays([...coveredDays(), ...projected.bridged], lastToday);
    return { ...streak, protectedBy: projected.bridged.length };
  }

  function renderStreak() {
    const badge = document.querySelector("#feelStreak");
    if (!badge || !lastToday) return;
    const streak = currentStreak();
    badge.dataset.active = String(streak.activeToday);
    badge.dataset.freezes = String(store.freezes);
    badge.dataset.count = String(streak.count);
    badge.querySelector(".feel-streak-count").textContent = String(streak.count);
    const freezeText = store.freezes ? `。フリーズ${store.freezes}個` : "";
    badge.setAttribute("aria-label", streak.activeToday
      ? `${streak.count}日連続で学習中${freezeText}`
      : streak.count ? `${streak.count}日連続。今日1問解くと記録が伸びます${freezeText}` : "連続学習 0日。今日1問解くと記録が始まります");
  }

  function syncStreak(dayKeys, today) {
    lastDays = Array.isArray(dayKeys) ? dayKeys : [];
    if (isDay(today)) lastToday = today;
    renderStreak();
  }

  function settleStreak(today) {
    const bridge = bridgeWithFreezes(activeDays().filter((day) => day !== today), store.frozen, store.freezes, today);
    if (bridge.bridged.length) {
      store.frozen = [...store.frozen, ...bridge.bridged];
      store.freezes = bridge.freezesLeft;
      store.freezeUsed = { day: today, count: bridge.bridged.length };
    }
    const streak = streakFromDays([...coveredDays(), today], today);
    if (streak.count > 0 && streak.count % FREEZE_EVERY === 0 && store.freezeEarnedDay !== today && store.freezes < FREEZE_MAX) {
      store.freezes += 1;
      store.freezeEarnedDay = today;
    }
  }

  function renderSoundToggle() {
    document.querySelector("#questSoundSetting")?.setAttribute("aria-checked", String(!store.muted));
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
    fade();
    lessonMark = Date.now();
    resultCard.close?.();
    resultCard.remove();
    resultCard = null;
    document.removeEventListener("keydown", onResultKey, true);
    if (returnFocus?.isConnected && !returnFocus.disabled) returnFocus.focus({ preventScroll: true });
    returnFocus = null;
  }

  function onResultKey(event) {
    if (event.repeat && ["Enter", " ", "Escape"].includes(event.key)) {
      event.preventDefault();
    } else if (event.key === "Escape") {
      event.preventDefault();
      resultCard?.querySelector(".feel-result-continue")?.click();
    } else if (event.key === "Tab" && resultCard) {
      event.preventDefault();
      resultCard.querySelector(".feel-result-continue")?.focus();
    }
  }

  function countUp(element, target, from = 0, format = String) {
    if (reducedMotion()) {
      element.textContent = format(target);
      return;
    }
    const started = root.performance.now();
    const step = (now) => {
      const progress = Math.min(1, (now - started) / 700);
      element.textContent = format(Math.round(from + (target - from) * (1 - (1 - progress) ** 3)));
      if (progress < 1 && element.isConnected) root.requestAnimationFrame(step);
    };
    root.requestAnimationFrame(step);
  }

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

  function weekRow() {
    const covered = new Set(activeDays());
    const frozen = new Set(store.frozen);
    const row = el("div", "feel-week");
    row.setAttribute("role", "list");
    weekOf(lastToday).forEach(({ label, day }) => {
      const cell = el("span", "feel-week-day");
      cell.dataset.state = covered.has(day) ? "done" : frozen.has(day) ? "frozen" : day > lastToday ? "future" : "missed";
      cell.dataset.today = String(day === lastToday);
      cell.setAttribute("role", "listitem");
      cell.setAttribute("aria-label", `${label}曜日、${covered.has(day) ? "学習済み" : frozen.has(day) ? "フリーズ" : day > lastToday ? "これから" : "未学習"}`);
      if (day === lastToday) cell.setAttribute("aria-current", "date");
      cell.append(el("i", "", covered.has(day) ? "✓" : frozen.has(day) ? "❄" : ""), el("b", "", label));
      row.append(cell);
    });
    return row;
  }

  function streakPanel(streak, settle) {
    const panel = el("div", "feel-result-panel feel-streak-panel");
    const flame = el("div", "feel-streak-flame");
    flame.innerHTML = '<svg viewBox="0 0 40 44"><use href="#q-flame"/></svg>';
    flame.setAttribute("aria-hidden", "true");
    const number = el("strong", "feel-streak-number", String(Math.max(0, streak.count - 1)));
    const title = el("h2", "", "");
    title.id = "feelResultTitle";
    title.append(number, "日連続！");
    const milestone = streakMilestone(streak.count);
    const lead = el("p", `feel-streak-lead${milestone ? " is-milestone" : ""}`, milestone || (streak.count <= 1
      ? "今日から連続記録スタート。明日も1問で記録が伸びます。"
      : "今日も記録を伸ばしました。明日も1問で続きます。"));
    panel.append(flame, title, lead, weekRow());
    const notes = [];
    if (settle.usedFreezes) notes.push(`休んだ${settle.usedFreezes}日はフリーズで守りました🧊`);
    if (settle.earned) notes.push(`${FREEZE_EVERY}日続いたのでフリーズを1個獲得🧊`);
    notes.push(`フリーズ ${store.freezes}/${FREEZE_MAX}（休んだ日を自動で守ります）`);
    notes.forEach((text) => panel.append(el("p", "feel-streak-note", text)));
    root.requestAnimationFrame(() => countUp(number, streak.count, Math.max(0, streak.count - 1)));
    return panel;
  }

  function statsPanel({ questComplete, progression, perfect, lesson, seconds }) {
    const accuracy = lesson.answers ? Math.round((lesson.correct / lesson.answers) * 100) : 0;
    const panel = el("div", `feel-result-panel${perfect ? " is-perfect" : ""}`);
    const title = el("h2", "", perfect ? "パーフェクト！" : questComplete ? "今日のクエスト完走！" : `${lesson.answers}問クリア！`);
    title.id = "feelResultTitle";
    const sub = el("p", "feel-result-sub", perfect
      ? `${lesson.answers}問すべて正解。${questComplete ? "今日のクエストも完走です。" : "この調子です。"}`
      : accuracy >= 80 ? "いいペースです。間違えた問題は弱点に入っています。" : "間違えた問題は弱点に入っています。次の復習で取り返せます。");
    const stats = el("div", "feel-result-stats");
    const stat = (label, value, suffix, tone, format) => {
      const box = el("div", `feel-result-stat is-${tone}`);
      const number = el("strong");
      const amount = el("b", "", "0");
      number.append(amount, suffix);
      box.append(el("span", "", label), number);
      stats.append(box);
      countUp(amount, value, 0, format);
    };
    if (lesson.xp) stat("獲得EXP", lesson.xp, "", "xp");
    else stat("正解数", lesson.correct, `/${lesson.answers}`, "xp");
    stat("時間", seconds, "", "time", clock);
    stat("正答率", accuracy, "%", "accuracy");
    const guide = el("div", "feel-guide");
    guide.setAttribute("aria-hidden", "true");
    guide.innerHTML = '<svg viewBox="0 0 192 170"><use href="#q-guide"/></svg>';
    panel.append(guide, title, sub, stats);
    const streak = currentStreak();
    const streakLine = el("p", "feel-result-streak", `🔥 ${streak.count}日連続　🧊 フリーズ ${store.freezes}/${FREEZE_MAX}`);
    panel.append(streakLine);
    if (progression && Number.isFinite(progression.fill)) {
      const level = el("div", "feel-result-level");
      const track = el("div", "feel-result-track");
      track.setAttribute("aria-hidden", "true");
      const fill = el("div");
      track.append(fill);
      level.append(el("span", "", `Lv.${progression.level}　次まで ${Math.max(0, progression.needed - progression.currentXp)} EXP`), track);
      panel.append(level);
      root.requestAnimationFrame(() => root.requestAnimationFrame(() => { fill.style.width = `${progression.fill}%`; }));
    }
    const tip = lesson.chest || Math.random() < 0.35 ? randomTip() : null;
    if (tip) {
      const box = el("p", "feel-result-tip");
      box.append(el("strong", "", `宝箱の豆知識｜${tip.title}`), document.createElement("br"), tip.text);
      panel.append(box);
    }
    return panel;
  }

  function mountPanel(card, panel, onContinue) {
    const next = el("button", "feel-result-continue", "続ける");
    next.type = "button";
    next.addEventListener("click", onContinue);
    panel.append(next);
    card.replaceChildren(panel);
    next.focus({ preventScroll: true });
  }

  function showResult({ questComplete, progression }) {
    store = readStore();
    closeResult();
    const card = el("dialog", "feel-result");
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-modal", "true");
    card.setAttribute("aria-labelledby", "feelResultTitle");
    const opened = performance.now();
    card.addEventListener("click", (event) => {
      if (event.target === card && performance.now() - opened >= 400) card.querySelector(".feel-result-continue")?.click();
    });
    card.addEventListener("cancel", event => {
      event.preventDefault();
      card.querySelector(".feel-result-continue")?.click();
    });
    returnFocus = document.activeElement;
    document.body.append(card);
    resultCard = card;
    if (card.showModal) card.showModal();
    else card.setAttribute("open", "");
    document.addEventListener("keydown", onResultKey, true);
    const completed = lesson;
    const seconds = Math.max(1, Math.round((Date.now() - completed.startedAt) / 1000));
    const perfect = completed.answers >= 3 && completed.correct === completed.answers;
    lesson = freshLesson();
    renderLessonBar();
    // 表示後にカウントを開始。
    const showStats = () => {
      mountPanel(card, statsPanel({ questComplete, progression, perfect, lesson: completed, seconds }), closeResult);
      play(perfect ? "perfect" : "fanfare");
    };
    const streak = currentStreak();
    if (streak.activeToday && store.streakShownDay !== lastToday) {
      store.streakShownDay = lastToday;
      writeStore();
      mountPanel(card, streakPanel(streak, {
        usedFreezes: store.freezeUsed?.day === lastToday ? store.freezeUsed.count : 0,
        earned: store.freezeEarnedDay === lastToday
      }), showStats);
      play("streak");
    } else {
      showStats();
    }
  }

  function syncLessonClock() {
    const now = Date.now();
    if (studying && !document.hidden) {
      if (pausedAt && lesson.startedAt) lesson.startedAt += Math.max(0, now - pausedAt);
      if (pausedAt) lessonMark = now;
      pausedAt = 0;
      return;
    }
    if (!pausedAt) pausedAt = now;
  }

  function study(active) {
    studying = active;
    syncLessonClock();
    if (active) return;
    root.clearTimeout(rewardTimer);
    fade();
    if (pendingResult) {
      pendingResult = null;
      lesson = freshLesson();
      renderLessonBar();
    }
  }

  function finishResult(complete = false) {
    root.clearTimeout(rewardTimer);
    fade();
    if (!pendingResult) {
      if (complete) play("fanfare");
      return;
    }
    const result = pendingResult;
    pendingResult = null;
    showResult(result);
  }

  function recordMock(day) {
    store = readStore();
    lastToday = day;
    if (store.streakDays.includes(day)) return;
    settleStreak(day);
    store.streakDays = [...new Set([...store.streakDays, day])].sort().slice(-STREAK_DAY_LIMIT);
    writeStore();
    renderStreak();
  }

  // 手応え・ミス分析の確定後に付く分も、解答数を変えずに結果へ反映する。
  function addXp(amount, progression, day, levelUp) {
    store = readStore();
    if (store.days[day]) {
      store.days[day].xp += amount;
      writeStore();
    }
    if (lesson.answers) lesson.xp += amount;
    if (pendingResult) pendingResult.progression = progression;
    else {
      popXp(amount);
      if (levelUp) play("fanfare");
    }
  }

  // 保存成功時のみ。模試は対象外。
  function onAnswer({ correct, xp = 0, levelUp = false, chestOpened = false, questComplete = false,
    progression = null, adventureDays = null, today = "", anchor = null, timed = false, deferResult = false, deferRetry = false } = {}) {
    store = readStore();
    const isCorrect = correct === true;
    const gained = Math.max(0, Number(xp) || 0);
    if (pendingResult) {
      pendingResult = null;
      lesson = freshLesson();
      lessonMark = Date.now();
    }
    root.clearTimeout(rewardTimer);
    sessionCombo = isCorrect ? (store.combo || 0) + 1 : 0;
    if (!lesson.startedAt) lesson.startedAt = Date.now() - Math.min(FIRST_QUESTION_CAP_MS, Date.now() - lessonMark);
    lesson.answers += 1;
    lesson.correct += isCorrect ? 1 : 0;
    lesson.xp += gained;
    lesson.chest = lesson.chest || Boolean(chestOpened);
    if (adventureDays) lastDays = adventureDays;
    if (isDay(today)) lastToday = today;
    if (isDay(today)) {
      if (!store.days[today]?.answers) settleStreak(today);
      store.combo = sessionCombo;
      const entry = store.days[today] || { answers: 0, correct: 0, xp: 0 };
      entry.answers += 1;
      entry.correct += isCorrect ? 1 : 0;
      entry.xp += gained;
      store.days[today] = entry;
      store = normalizeStore(store);
      writeStore();
    }
    renderStreak();
    renderLessonBar();
    const inLesson = root.TAKKEN_ANSWER_CHECK?.isOn();
    const resultDue = !timed && !deferRetry && (inLesson || !automated()) && shouldShowResult({ sessionAnswers: lesson.answers, questComplete });
    pulse(isCorrect);
    play(isCorrect ? "correct" : "wrong", sessionCombo);
    const call = isCorrect ? comboCall(sessionCombo) : "";
    if (call) {
      play("combo", sessionCombo);
      if (!inLesson) floatText("feel-combo-call", call, null, null, 1500);
    }
    if (inLesson) {
      const sheet = document.querySelector(".qcheck");
      if (sheet) sheet.dataset.reward = call || (gained ? `+${gained} EXP` : "");
    }
    if (!resultDue && !call && !store.muted && (levelUp || questComplete)) rewardTimer = root.setTimeout(() => play("fanfare"), 350);
    else if (!call && chestOpened) play("chest");
    if (isCorrect && !inLesson) popXp(gained, anchor);
    const streakNow = currentStreak();
    if (isDay(today)) {
      root.TAKKEN_USAGE?.event("study-day", today);
      if (questComplete) root.TAKKEN_USAGE?.event("quest-complete", today);
      [3, 7, 30, 100].filter((day) => streakNow.count >= day).forEach((day) => root.TAKKEN_USAGE?.event(`streak-${day}`));
    }
    root.TAKKEN_QUEST_MAP?.check({
      combo: store.combo, perfect: lesson.answers === RESULT_EVERY && lesson.correct === lesson.answers,
      streak: streakNow.count, frozenDays: store.frozen.length, today
    });
    if (resultDue) {
      pendingResult = { questComplete, progression };
      // 解説を読み終えるまで待つ。
      if (!inLesson && !deferResult) rewardTimer = root.setTimeout(finishResult, reducedMotion() ? 0 : 650);
    }
  }

  function clearHistory() {
    store = normalizeStore({ muted: store.muted });
    writeStore();
    pendingResult = null;
    root.clearTimeout(rewardTimer);
    sessionCombo = 0;
    lesson = freshLesson();
    lastDays = [];
    renderStreak();
  }

  function exportData() {
    return { version: VERSION, days: store.days, streakDays: store.streakDays, frozen: store.frozen, freezes: store.freezes };
  }

  function importData(incoming) {
    if (!incoming || typeof incoming !== "object") return false;
    store = mergeStores(readStore(), incoming);
    const saved = writeStore();
    renderStreak();
    return saved;
  }

  function toggleSound() {
    store = readStore();
    store.muted = !store.muted;
    writeStore();
    renderSoundToggle();
    if (store.muted) {
      if (!pendingResult) root.clearTimeout(rewardTimer);
      const old = audio;
      output = null;
      audio = null;
      old?.close?.().catch(() => {});
    } else play("select");
  }

  function bind() {
    document.addEventListener("visibilitychange", syncLessonClock);
    root.addEventListener("storage", (event) => {
      if (event.key !== STORAGE_KEY) return;
      store = readStore();
      if (store.muted) fade();
      renderSoundToggle();
      renderStreak();
    });
    document.querySelector("#feelSoundToggle")?.addEventListener("click", toggleSound);
    document.querySelector("#questSoundSetting")?.addEventListener("click", toggleSound);
    renderSoundToggle();
    renderStreak();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bind, { once: true });
  else bind();

  root.TAKKEN_FEEL = { ...api, onAnswer, addXp, onSelect: () => play("select"), study, finishResult, weekRow, syncStreak, recordMock, toggleSound, clearHistory, exportData, importData, isMuted: () => store.muted };
})(typeof window !== "undefined" ? window : null);
