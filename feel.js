"use strict";

// 解答の手触り（効果音・正解の弾み・連続正解の声かけ・連続日数・フリーズ・結果カード）。
// 学習内容と保存セーブには触れない。音はWeb Audio APIで合成し、外部素材を使わない。
// 端末設定（ミュート・日別の手触り記録・フリーズ）は主セーブと別のキーへ置き、読めなくても学習は止めない。
(function exposeFeel(root) {
  const VERSION = 2;
  const STORAGE_KEY = "takken-battle-feel-v1";
  const DAY_LIMIT = 45;
  // 連続日数に使う「学習した日」と「フリーズで守った日」は、日別の集計（45日分）とは別に長く残す。
  // 集計と同じ45日で切ると、ドリルだけの日やフリーズの日が古くなった時点で連続が途切れて見えるため。
  const STREAK_DAY_LIMIT = 1100;
  const RESULT_EVERY = 10;
  const FREEZE_MAX = 2;
  const FREEZE_EVERY = 7;
  const COMBO_CALLS = [3, 5, 10, 15, 20, 30, 50];
  // 長調の音階で、連続正解ごとに一段ずつ上がる（8連目で1オクターブ上に到達）。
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

  // 今日か昨日まで途切れずに学習した日数。今日がまだなら昨日までの連続を「未更新」で返す。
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

  // 休んだ日をフリーズで埋められるか。最後に学習した日から今日までの空白日数がフリーズ以内なら埋める。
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
    return Boolean(questComplete) || (sessionAnswers > 0 && sessionAnswers % RESULT_EVERY === 0);
  }

  // 連続日数の節目。数字が大きいほど特別な一言にする。
  const STREAK_MILESTONES = [[365, "1年連続！合格まで走り切る習慣になりました。"], [100, "100日連続！ここまで続けた人はそう多くありません。"],
    [50, "50日連続！宅建の範囲を一周できるだけの積み重ねです。"], [30, "30日連続！1か月、毎日解き続けました。"],
    [14, "2週間連続！勉強が生活の一部になってきました。"], [7, "1週間連続！フリーズを1個もらえます。"], [3, "3日連続！三日坊主を越えました。"]];
  function streakMilestone(count) {
    const hit = STREAK_MILESTONES.find(([day]) => day === count);
    return hit ? hit[1] : "";
  }

  function comboCall(combo) {
    return COMBO_CALLS.includes(combo) ? `${combo}問連続正解！` : "";
  }

  // 今日を含む週（月曜始まり）の7日。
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

  // JSONバックアップから戻すとき：同じ日は多い方を残し、フリーズで守った日も合わせる。効果音の設定は端末ごと。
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
  // 自動テスト中は結果カードを自動で開かない（既存の操作検証を塞がないため）。音と弾みは残す。
  const automated = () => Boolean(root.navigator?.webdriver);
  let store = readStore();
  let audio = null;
  let sessionAnswers = 0;
  let sessionCombo = 0;
  let lesson = freshLesson();
  let lastDays = [];
  let lastToday = "";
  let resultCard = null;
  let returnFocus = null;
  let lessonMark = Date.now();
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

  const arpeggio = (ctx, notes, gap, last, volume = 0.14, start = 0) => notes.forEach((frequency, index) => {
    tone(ctx, { frequency, start: start + index * gap, length: index === notes.length - 1 ? last : 0.18, volume });
  });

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
    combo(ctx) {
      [1568, 2093].forEach((frequency, index) => tone(ctx, { frequency, start: 0.2 + index * 0.06, length: 0.14, type: "sine", volume: 0.07 }));
    },
    fanfare(ctx) {
      arpeggio(ctx, [523, 659, 784, 1047], 0.09, 0.5);
      tone(ctx, { frequency: 1568, start: 0.27, length: 0.45, type: "sine", volume: 0.05 });
    },
    perfect(ctx) {
      arpeggio(ctx, [523, 659, 784, 1047, 1319], 0.08, 0.6);
      [2093, 2637, 3136].forEach((frequency, index) => tone(ctx, { frequency, start: 0.42 + index * 0.05, length: 0.2, type: "sine", volume: 0.05 }));
    },
    streak(ctx) {
      tone(ctx, { frequency: 220, length: 0.5, type: "sine", volume: 0.08, slideTo: 880 });
      arpeggio(ctx, [587, 740, 880], 0.07, 0.55, 0.12, 0.38);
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

  function floatText(className, text, left, top, life) {
    if (reducedMotion()) return;
    const node = document.createElement("span");
    node.className = className;
    node.setAttribute("aria-hidden", "true");
    node.textContent = text;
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
      bar = document.createElement("div");
      bar.className = "feel-lesson-bar";
      bar.setAttribute("aria-hidden", "true");
      bar.append(document.createElement("div"));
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

  // 表示用：休んだ日をフリーズで守れるなら、まだ使っていなくても連続を生きているとみなす。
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

  // 今日の最初の解答で、休んだ日をフリーズで埋め、7日ごとにフリーズを1個もらう。
  function settleStreak(today) {
    const bridge = bridgeWithFreezes(activeDays().filter((day) => day !== today), store.frozen, store.freezes, today);
    if (bridge.bridged.length) {
      store.frozen = [...store.frozen, ...bridge.bridged];
      store.freezes = bridge.freezesLeft;
    }
    const streak = streakFromDays([...coveredDays(), today], today);
    let earned = false;
    if (streak.count > 0 && streak.count % FREEZE_EVERY === 0 && store.freezeEarnedDay !== today && store.freezes < FREEZE_MAX) {
      store.freezes += 1;
      store.freezeEarnedDay = today;
      earned = true;
    }
    return { usedFreezes: bridge.bridged.length, earned };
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
    lessonMark = Date.now();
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
    row.setAttribute("aria-hidden", "true");
    weekOf(lastToday).forEach(({ label, day }) => {
      const cell = el("span", "feel-week-day");
      cell.dataset.state = covered.has(day) ? "done" : frozen.has(day) ? "frozen" : day > lastToday ? "future" : "missed";
      cell.dataset.today = String(day === lastToday);
      cell.append(el("i", "", covered.has(day) ? "🔥" : frozen.has(day) ? "🧊" : ""), el("b", "", label));
      row.append(cell);
    });
    return row;
  }

  function streakPanel(streak, settle) {
    const panel = el("div", "feel-result-panel feel-streak-panel");
    const flame = el("div", "feel-streak-flame", "🔥");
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

  function statsPanel({ questComplete, progression }) {
    const accuracy = lesson.answers ? Math.round((lesson.correct / lesson.answers) * 100) : 0;
    const perfect = lesson.answers >= 3 && lesson.correct === lesson.answers;
    const seconds = lesson.startedAt ? Math.max(1, Math.round((Date.now() - lesson.startedAt) / 1000)) : 0;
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
    stat("獲得EXP", lesson.xp, "", "xp");
    stat("時間", seconds, "", "time", clock);
    stat("正答率", accuracy, "%", "accuracy");
    panel.append(title, sub, stats);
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
    return { panel, perfect };
  }

  function mountPanel(card, panel, onContinue) {
    const next = el("button", "feel-result-continue", "続ける");
    next.type = "button";
    next.addEventListener("click", onContinue);
    panel.append(next);
    card.replaceChildren(panel);
    next.focus({ preventScroll: true });
  }

  function showResult({ questComplete, progression, settle }) {
    closeResult();
    const card = el("div", "feel-result");
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-modal", "true");
    card.setAttribute("aria-labelledby", "feelResultTitle");
    card.addEventListener("click", (event) => { if (event.target === card) closeResult(); });
    returnFocus = document.activeElement;
    document.body.append(card);
    resultCard = card;
    document.addEventListener("keydown", onResultKey, true);
    const stats = statsPanel({ questComplete, progression });
    if (stats.perfect) root.TAKKEN_QUEST_MAP?.check({ perfect: true, combo: sessionCombo, streak: currentStreak().count, frozenDays: store.frozen.length, today: lastToday });
    const showStats = () => {
      mountPanel(card, stats.panel, closeResult);
      play(stats.perfect ? "perfect" : "fanfare");
    };
    const streak = currentStreak();
    // デュオリンゴの「連続記録」画面にならい、その日の最初の区切りだけ連続日数を大きく見せる。
    if (streak.activeToday && store.streakShownDay !== lastToday) {
      store.streakShownDay = lastToday;
      writeStore();
      mountPanel(card, streakPanel(streak, settle), showStats);
      play("streak");
    } else {
      showStats();
    }
    lesson = freshLesson();
    renderLessonBar();
  }

  // 保存が成功した解答の直後だけ呼ぶ。時間演習（模試）では正誤を伏せるため呼ばない。
  function onAnswer({ correct, xp = 0, levelUp = false, chestOpened = false, questComplete = false,
    progression = null, adventureDays = null, today = "", anchor = null, combo = null } = {}) {
    const isCorrect = correct === true;
    const gained = Math.max(0, Number(xp) || 0);
    sessionAnswers += 1;
    // 通常問題は画面のCOMBO表示と同じ数で音程と声かけを決める。ほかの演習はこの画面を開いている間の連続正解。
    sessionCombo = Number.isInteger(combo) && combo >= 0 ? combo : (isCorrect ? sessionCombo + 1 : 0);
    // 最初の1問を考えた時間も含める（放置した時間を数えないよう3分で頭打ち）。
    if (!lesson.startedAt) lesson.startedAt = Date.now() - Math.min(FIRST_QUESTION_CAP_MS, Date.now() - lessonMark);
    lesson.answers += 1;
    lesson.correct += isCorrect ? 1 : 0;
    lesson.xp += gained;
    lesson.chest = lesson.chest || Boolean(chestOpened);
    if (adventureDays) lastDays = adventureDays;
    if (isDay(today)) lastToday = today;
    let settle = { usedFreezes: 0, earned: false };
    if (isDay(today)) {
      if (!store.days[today]?.answers) settle = settleStreak(today);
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
    const resultDue = !automated() && shouldShowResult({ sessionAnswers: lesson.answers, questComplete });
    play(isCorrect ? "correct" : "wrong", sessionCombo);
    const call = isCorrect ? comboCall(sessionCombo) : "";
    if (call) {
      play("combo");
      floatText("feel-combo-call", call, null, null, 1500);
    }
    if (!resultDue && (levelUp || questComplete)) root.setTimeout(() => play("fanfare"), 260);
    else if (chestOpened) play("chest");
    pulse(isCorrect);
    if (isCorrect) popXp(gained, anchor);
    const streakNow = currentStreak();
    if (isDay(today)) {
      root.TAKKEN_USAGE?.event("study-day", today);
      if (questComplete) root.TAKKEN_USAGE?.event("quest-complete", today);
      [3, 7, 30, 100].filter((day) => streakNow.count >= day).forEach((day) => root.TAKKEN_USAGE?.event(`streak-${day}`));
    }
    root.TAKKEN_QUEST_MAP?.check({ combo: sessionCombo, streak: streakNow.count, frozenDays: store.frozen.length, today });
    if (resultDue) {
      root.setTimeout(() => showResult({ questComplete, progression, settle }), reducedMotion() ? 0 : 650);
    }
  }

  // 全記録リセット後に、消した学習の連続日数やフリーズが別キーから戻らないようにする。効果音の設定は残す。
  function clearHistory() {
    store = normalizeStore({ muted: store.muted });
    writeStore();
    sessionAnswers = 0;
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
    store = mergeStores(store, incoming);
    writeStore();
    renderStreak();
    return true;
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

  root.TAKKEN_FEEL = { ...api, onAnswer, syncStreak, toggleSound, clearHistory, exportData, importData, isMuted: () => store.muted };
})(typeof window !== "undefined" ? window : null);
